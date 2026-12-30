// Import asks for permissions. A missing local icon never triggers a prompt.
import { dataAddress } from '../bytes';
import { foldersOf } from './bookmarks';

const wanted = { permissions: ['bookmarks', 'favicon'] } satisfies chrome.permissions.Permissions;

export function localIcons() {
  const icons = new Map<string, Promise<string>>();
  /** Chrome's own store of icons; nothing is asked of the site. */
  async function read(page: string) {
    const u = new URL(chrome.runtime.getURL('/_favicon/'));
    u.searchParams.set('pageUrl', page);
    u.searchParams.set('size', '64');
    try {
      const r = await fetch(u);
      return r.ok ? await dataAddress(await r.blob(), 'image/png') : '';
    } catch {
      return '';
    }
  }
  // A page without an icon gets a globe. It differs with the size and the theme, so it is learned from a page that can't exist.
  let globe: Promise<string> | undefined;
  return (page: string) => {
    let job = icons.get(page);
    if (!job) {
      job = (async () => {
        if (!/^https?:\/\//i.test(page)) return '';
        const none = await (globe ??= read(`https://${crypto.randomUUID()}.invalid/`));
        for (const at of new Set([page, new URL(page).origin + '/'])) {
          const icon = await read(at);
          if (icon && icon !== none) return icon;
        }
        return '';
      })().catch(() => '');
      icons.set(page, job);
    }
    return job;
  };
}

export function createBookmarks() {
  let icon = localIcons();
  return {
    /** Chrome asks the person, so it has to be called straight from a press. */
    ask: () => chrome.permissions.request(wanted),
    async folders() {
      icon = localIcons();
      return foldersOf(await chrome.bookmarks.getTree());
    },
    /** A data address, or ''. */
    icon: (page: string) => icon(page),
  };
}
