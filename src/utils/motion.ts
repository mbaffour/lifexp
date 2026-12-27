import { flushSync } from 'react-dom';

/** Motion is short and never in the way. With "reduce motion" on the device, nothing moves at all. */
export const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
/** Fast off the mark, soft landing. The same curve as --ease in index.css. */
export const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/* ---------- Turning pages ---------- */

type Turn = 'in' | 'out' | 'over';
/** One habit, metric or day is a step in from a list. Everything else sits side by side. */
const depth = (path: string) => (/^\/app\/(habits|metrics|day)\/./.test(path) ? 1 : 0);
export const turnOf = (from: string, to: string): Turn => (depth(to) > depth(from) ? 'in' : depth(to) < depth(from) ? 'out' : 'over');

let turning = 0;
/**
 * Change the page and fade from the old one to the new one, where the browser can. Only the page
 * takes part, so the menu and the top bar can be used the whole time, and a second tap wins.
 * `place` scrolls, once the new page is there and before anyone sees it.
 */
export function turnPage(turn: Turn, change: () => void, place: () => void) {
  const root = document.documentElement, main = () => document.querySelector('.app-main > main');
  const old = main();
  // Behind an open sheet the page simply changes: the sheet going away is movement enough.
  if (!old || !document.startViewTransition || calm() || document.querySelector('dialog[open], .celebrate-backdrop')) { flushSync(change); place(); return; }
  const id = (turning += 1), before = old.getBoundingClientRect().top;
  root.dataset.turn = turn;
  const run = document.startViewTransition(() => {
    flushSync(change);
    place();
    const now = main()?.getBoundingClientRect().top ?? 0;
    // The old page fades where it was, however far it was scrolled, and never over the bars.
    root.style.setProperty('--turn-from', `${before - now}px`);
    root.style.setProperty('--turn-top', `${Math.max(0, now)}px`);
    root.style.setProperty('--turn-bottom', `${document.querySelector<HTMLElement>('.mobile-nav')?.offsetHeight ?? 0}px`);
  });
  run.ready.catch(() => undefined);
  void run.finished.catch(() => undefined).then(() => { if (id === turning) delete root.dataset.turn; });
}

/* ---------- Sheets ---------- */

/** Whether a dialog stands on the bottom edge, or is still on its way up to it. */
export const standsLow = (dialog: HTMLElement) => dialog.getBoundingClientRect().bottom > window.innerHeight - 80;
/** Let a dialog go the way it came, then really close it. */
export function leave(dialog: HTMLDialogElement | null | undefined, speed = 200) {
  if (!dialog?.open || dialog.classList.contains('is-leaving')) return;
  if (calm() || !dialog.animate) return dialog.close();
  // Nothing in it can be pressed twice on the way out.
  dialog.inert = true;
  dialog.classList.add('is-leaving');
  const pulled = dialog.style.transform, low = pulled !== '' || standsLow(dialog);
  const move = dialog.animate(low ? { transform: [pulled || 'translateY(0px)', `translateY(${dialog.offsetHeight + 10}px)`] } : { opacity: [1, 0], transform: ['none', 'translateY(6px)'] }, { duration: low ? speed : 130, easing: low ? 'cubic-bezier(0.4, 0, 0.8, 0.6)' : 'ease-out', fill: 'forwards' });
  const end = () => { if (dialog.open) dialog.close(); dialog.classList.remove('is-leaving'); dialog.inert = false; dialog.style.transform = ''; move.cancel(); };
  move.onfinish = end;
  // A page in the background runs no animations.
  window.setTimeout(() => { if (dialog.classList.contains('is-leaving')) end(); }, speed + 120);
}

/* ---------- Segmented controls ---------- */

/** The chosen pill slides to its new place. One listener does it for every `.seg`, on any page. */
function slidePills(event: Event) {
  const button = (event.target as Element).closest?.('.seg button'), seg = button?.closest('.seg'), old = seg?.querySelector('button.on');
  if (!seg || !old || old === button || calm()) return;
  const from = old.getBoundingClientRect();
  let tries = 0;
  const look = () => {
    const now = seg.querySelector('button.on');
    if (!now || now === old) { if ((tries += 1) < 20 && seg.isConnected) requestAnimationFrame(look); return; }
    const to = now.getBoundingClientRect();
    if (Math.abs(from.top - to.top) < 4) now.animate([{ transform: `translateX(${from.left - to.left}px) scaleX(${from.width / to.width})` }, { transform: 'none' }], { duration: 200, easing: EASE, pseudoElement: '::before' });
  };
  requestAnimationFrame(look);
}

/** Set up once, when the app starts. */
export function startMotion() {
  document.addEventListener('click', slidePills, true);
  // Without a listener for touches, Safari never shows a button as pressed.
  document.addEventListener('touchstart', () => undefined, { passive: true });
  // Pages come back where they were left (see Pages in App.tsx), so the browser should not guess.
  try { window.history.scrollRestoration = 'manual'; } catch { /* an old browser keeps its own way */ }
}

/** For a bar: the filled part is moved, not resized, so it can glide without laying out the page again. */
export const fill = (percent: number) => ({ width: '100%', transform: `translateX(${Math.max(0, Math.min(100, percent)) - 100}%)` });
