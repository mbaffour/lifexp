/** The number on the app's icon. It belongs to this device, so it is not part of Settings that sync. */
const KEY = 'lifexp.badge.v1';
type Badged = Navigator & { setAppBadge?: (count?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
export const canBadge = () => 'setAppBadge' in navigator;
export const badgeOn = () => canBadge() && localStorage.getItem(KEY) === 'on';
/** An iPhone only shows a number once messages are allowed. Says whether it worked. */
export async function setBadge(on: boolean) {
  if (on && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
  const allowed = !on || !('Notification' in window) || Notification.permission === 'granted';
  localStorage.setItem(KEY, on && allowed ? 'on' : '');
  if (!on) showBadge(0, true);
  return allowed;
}
export function showBadge(left: number, force = false) {
  if (!force && !badgeOn()) return;
  const app = navigator as Badged;
  void (left ? app.setAppBadge?.(left) : app.clearAppBadge?.())?.catch(() => undefined);
}
