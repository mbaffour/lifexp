import type { ThemeName } from '../types';

/** A copy of the look, kept where index.html can read it before anything is drawn. */
const LOOK = 'lifexp.look.v1';
const dark = () => window.matchMedia('(prefers-color-scheme: dark)');
export const plainTheme = (theme: ThemeName) => (theme === 'system' ? (dark().matches ? 'dark' : 'light') : theme);

/** Put a theme and accent on the page, and follow the device while the theme says so. */
export function applyLook(theme: ThemeName, accent: string) {
  const root = document.documentElement;
  const paint = () => {
    root.dataset.theme = plainTheme(theme);
    root.style.setProperty('--accent', accent);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim());
  };
  paint();
  try { localStorage.setItem(LOOK, JSON.stringify({ theme, accent })); } catch { /* storage is blocked: the look still applies */ }
  if (theme !== 'system') return undefined;
  const watch = dark();
  watch.addEventListener('change', paint);
  return () => watch.removeEventListener('change', paint);
}
