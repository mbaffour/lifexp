/** Nothing is open or being typed, so loading the page again loses nothing. */
const idle = () => !document.querySelector('dialog[open], [role="dialog"], .toast-undo, .setup-screen')
  && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '')
  && !/\/(backup|settings|feedback)/.test(location.hash);

export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  const worker = navigator.serviceWorker;

  // A new version is used as soon as nothing is being done. Before, it waited until every window was
  // closed, which for an app on the home screen can take days.
  let changing = false, leaving = false;
  const whenIdle = (then: () => void) => {
    const timer = window.setInterval(() => { if (!idle()) return; window.clearInterval(timer); then(); }, 1500);
  };
  const offer = (registration: ServiceWorkerRegistration) => {
    if (changing || !registration.waiting || !worker.controller) return;
    changing = true;
    whenIdle(() => registration.waiting?.postMessage('use-now'));
  };
  const first = !worker.controller;
  worker.addEventListener('controllerchange', () => {
    if ((first && !changing) || leaving) return;
    leaving = true;
    whenIdle(() => window.location.reload());
  });

  window.addEventListener('load', () => {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`;
    worker.register(swUrl, { updateViaCache: 'none' }).then((registration) => {
      offer(registration);
      registration.addEventListener('updatefound', () => {
        const next = registration.installing;
        next?.addEventListener('statechange', () => { if (next.state === 'installed') offer(registration); });
      });
      document.addEventListener('visibilitychange', () => { if (!document.hidden) registration.update().catch(() => undefined); });
    }).catch((error: unknown) => {
      console.info('LifeXP service worker registration skipped.', error);
    });
  });
}
