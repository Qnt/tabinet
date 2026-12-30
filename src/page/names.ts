// What a site and its page are called, worked out from the title of the page and its address.
import { routeOf } from '../store/address';

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** The whole title without the name of the site at its ends: a bookmark may be called what the person likes, so nothing else is cut. */
export function titleIn(whole: string, { host, name }: { host: string; name: string }): string {
  const site = new Set([host, name, host.split('.').at(-2) ?? host].map(norm)),
    says = (s: string) => site.has(norm(s)),
    [, start, end] = /^(.*\S)\s*(?:\s[|\-–—·•:]\s|\|)\s*(.*)$/.exec(whole) ?? [];
  if (start && end && says(end)) return start;
  const [, first, rest] = /^(.*?\S)\s*(?:\s[|\-–—·•:]\s|\||:\s)\s*(.*)$/.exec(whole) ?? [];
  return first && rest && says(first) ? rest : whole;
}
/** `said`: names the site gives itself, the best first. */
export function namesOf(whole: string, u: { hostname: string; pathname: string; href: string }, said: string[] = []) {
  const host = u.hostname.replace(/^www\./, ''),
    parts = host.split('.');
  const label0 =
    parts.length > 2 && /^(co|com|org|net|gov|ac)$/.test(parts[parts.length - 2])
      ? parts[parts.length - 3]
      : parts[Math.max(0, parts.length - 2)];
  const label = label0 || 'site';
  const bits = whole
    .split(/\s+[|\-–—·•:]\s+|\s*\|\s*|:\s+/)
    .map(s => s.trim())
    .filter(Boolean);
  const home = u.pathname === '/' && !routeOf(u.href) && bits[0] && bits[0].length <= 20 ? bits[0] : '';
  const name =
    [...said, ...bits.filter(b => norm(b) === norm(label) || norm(b) === norm(host)), home].find(
      s => s && s.length <= 20,
    ) || label[0].toUpperCase() + label.slice(1);
  let title = bits.filter(b => norm(b) !== norm(name) && norm(b) !== norm(label))[0] || '';
  if (title.length > 70) title = title.slice(0, 68).replace(/\s+\S*$/, '') + '…';
  return { host, name, title };
}
