const TRACKING =
  /^(utm_.*|fbclid|gclid|gbraid|wbraid|dclid|msclkid|yclid|ymclid|_openstat|igshid|mc_cid|mc_eid|_hsenc|_hsmi|mkt_tok|vero_id|ttclid|twclid)$/i;
const SECRET = /token|session|auth|secret|passw|signature|^(code|state|key|sid|sig|email)$/i;

/** The part after # when it is a page of its own: some sites keep their routes there, as in #/docs/start or #!about. A place on the page is not one. */
export function routeOf(href: string): string {
  const [, route = ''] = /^[^#]*#(!?\/[^#]*|![^#]*)/.exec(href) ?? [];
  return /^!?\/?$/.test(route) ? '' : route; // the front page of such a site is the site itself
}

/** The route without these parameters; the rest stays as the site wrote it. They follow a "?" or, as in #/id=1&key=2, the last "/". */
function cleaned(route: string, drop: RegExp[]): string {
  const ask = route.indexOf('?'),
    is = ask < 0 ? route.indexOf('=') : -1,
    at = ask >= 0 ? ask : is >= 0 ? Math.max(route.lastIndexOf('/', is), route.lastIndexOf('!', is)) + 1 : route.length,
    all = route.slice(ask >= 0 ? at + 1 : at).split('&'),
    left = all.filter(p => !drop.some(r => r.test([...new URLSearchParams(p).keys()][0] ?? '')));
  if (left.length === all.length) return route;
  return route.slice(0, at) + (left.length && ask >= 0 ? '?' : '') + left.join('&');
}

/** Whether both are the same place of a site at this moment: only an ordinary place on the page may differ. */
export const samePlace = (a: string, b: string) => a.split('#')[0] === b.split('#')[0] && routeOf(a) === routeOf(b);

function without(href: string, drop: RegExp[]): string {
  const u = new URL(href);
  if (!/^https?:$/.test(u.protocol)) return '';
  const route = routeOf(`#${cleaned(routeOf(u.href), drop)}`);
  u.hash = u.username = u.password = '';
  // Only a page with something to drop has its query written anew, so an unusual one stays as the site wrote it.
  for (const k of [...u.searchParams.keys()]) if (drop.some(r => r.test(k))) u.searchParams.delete(k);
  return route ? `${u.href}#${route}` : u.href;
}

/** Tells pages apart: one card belongs to one of these. A route after # is a part of it; an ordinary place on the page and advertising tags don't make another page. Empty: not a web page. */
export const pageKey = (href: string) => without(href, [TRACKING]);

/** The address that a card shows to others, as in the receipt's QR code: sign-in data is left out too. */
export const publicAddress = (href: string) => without(href, [TRACKING, SECRET]);

const FILE =
    /\.(pdf|zip|rar|7z|gz|tgz|bz2|xz|tar|dmg|pkg|exe|msi|deb|rpm|apk|iso|jar|crx|xpi|bin|torrent|docx?|xlsx?|pptx?|csv|epub|mobi|psd|ttf|otf|woff2?|mp3|m4a|wav|flac|mp4|m4v|mov|avi|mkv|webm)$/i,
  LEAVING = /(^|[/_.:-]|user)(log|sign)[-_]?(out|off)([/_.-]|$)/i;
/** Whether a page may be opened without the person: a file would only be downloaded, and some addresses sign them out. */
export function opens(page: string): boolean {
  const { pathname, searchParams } = new URL(page);
  return (
    !FILE.test(pathname) &&
    ![pathname, ...routeOf(page).split(/[?&=]/), ...[...searchParams].flat()].some(s => LEAVING.test(s))
  );
}
