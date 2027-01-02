// The theme of the extension's own pages: the collection and the window under the icon. They share one storage.
export type Theme = 'system' | 'light' | 'dark';

export const THEME = 'theme';

export function theme(): Theme {
  try {
    const kept = localStorage.getItem(THEME);
    return kept === 'light' || kept === 'dark' ? kept : 'system';
  } catch {
    return 'system'; // storage may be turned off
  }
}

/** Puts it on the page, see `data-theme` in the style sheets. */
export function wear(t: Theme = theme()) {
  if (t === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
}

export function keepTheme(t: Theme) {
  try {
    if (t === 'system') localStorage.removeItem(THEME);
    else localStorage.setItem(THEME, t);
  } catch {
    // It holds until the page is closed.
  }
}
