const LAST = 'lifexp.reloaded';
let quiet = false;

/** A page asked for after a new version went out may be gone. Loading again gets the new one, but never twice in a row. */
export function reloadForNewPages() {
  window.addEventListener('vite:preloadError', (event) => {
    // Fetching ahead is a favour. If it fails, whoever is typing should not notice.
    if (quiet) return event.preventDefault();
    try {
      if (Date.now() - Number(sessionStorage.getItem(LAST) ?? 0) < 20000) return;
      sessionStorage.setItem(LAST, String(Date.now()));
    } catch { return; }
    window.location.reload();
  });
}

/** Fetch the other pages one by one while nothing else is going on. */
export async function fetchQuietly(loaders: (() => Promise<unknown>)[]) {
  for (const load of loaders) {
    quiet = true;
    try { await load(); } catch { /* it is asked for again when opened */ } finally { quiet = false; }
  }
}
