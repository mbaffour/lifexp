/** Where sync goes unless someone runs their own server (see sync-server/README.md). Empty: ask. */
export const DEFAULT_SERVER = (import.meta.env.VITE_SYNC_URL as string | undefined) ?? '';

/** An address someone typed, tidied, or undefined if records should not go there. */
export function readServer(text: string) {
  try {
    const url = new URL(/^https?:\/\//i.test(text.trim()) ? text.trim() : `https://${text.trim()}`);
    const local = ['localhost', '127.0.0.1'].includes(url.hostname);
    return (url.protocol === 'https:' || local) && (local || url.hostname.includes('.')) ? url.origin : undefined;
  } catch { return undefined; }
}

/** The link in the square code. What comes after # is never sent to a web server. */
export const joinLink = (code: string, server: string) => `${location.origin}${import.meta.env.BASE_URL}#/app?join=${code}${server === DEFAULT_SERVER ? '' : `&at=${encodeURIComponent(server)}`}`;

/** A code that came with a link, kept only until it is used or this page closes. */
let brought: { code: string; server: string } | undefined;
export function bring(search: string) {
  const query = new URLSearchParams(search), code = query.get('join');
  if (code) brought = { code, server: readServer(query.get('at') ?? '') ?? '' };
  return Boolean(code);
}
export const broughtCode = () => brought;
export const forgetCode = () => { brought = undefined; };
