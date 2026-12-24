import { useSyncExternalStore } from 'react';

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let waiting: InstallEvent | null = null;
const watchers = new Set<() => void>(), tell = () => watchers.forEach((watch) => watch());

/** Browsers offer installing once, early. Keep the offer until the person asks for it in Settings. */
export function keepInstallOffer() {
  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); waiting = event as InstallEvent; tell(); });
  window.addEventListener('appinstalled', () => { waiting = null; tell(); });
}
export const useInstallOffer = () => useSyncExternalStore((watch) => { watchers.add(watch); return () => watchers.delete(watch); }, () => waiting);
export async function install() {
  const offer = waiting;
  if (!offer) return false;
  waiting = null;
  await offer.prompt();
  const done = (await offer.userChoice).outcome === 'accepted';
  tell();
  return done;
}
export const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || Boolean((navigator as { standalone?: boolean }).standalone);
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1);
