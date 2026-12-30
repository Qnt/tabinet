import { expect, test } from 'bun:test';
import { pageKey, publicAddress, samePlace } from '../../src/store/address';

test('the same page with another fragment or advertising tags has the same key', () => {
  const page = 'https://example.com/a?id=7';
  for (const same of [`${page}#top`, `${page}&utm_source=x&utm_medium=y`, `${page}&fbclid=1#a`, `${page}&yclid=2`])
    expect(pageKey(same)).toBe(page);
});

test('other paths and parameters are other pages', () => {
  const keys = ['/', '/a', '/a?id=1', '/a?id=2', '/a?code=1', '/a?code=2'].map(p => pageKey(`https://example.com${p}`));
  expect(new Set(keys).size).toBe(keys.length);
});

test('an unusual query stays as the site wrote it', () => {
  expect(pageKey('https://example.com/?a=b%20c&d')).toBe('https://example.com/?a=b%20c&d');
});

test('the public address carries no sign-in data', () => {
  expect(publicAddress('https://me:pw@example.com/a?id=7&access_token=x&sid=1#k')).toBe('https://example.com/a?id=7');
});

test('pages that are not on the web have no address', () => {
  expect(pageKey('file:///home/me/a.html')).toBe('');
  expect(publicAddress('about:blank')).toBe('');
});

test('a route after # is a part of the page, a place on it is not', () => {
  const bare = 'https://example.com/';
  for (const same of ['#', '#top', '#/', '#!', '#!/', '#/?utm_source=x', '#:~:text=a', '#/access_token=x&state=y'])
    expect(publicAddress(bare + same)).toBe(bare);
  const pages = ['#/a', '#/b', '#/a?id=1', '#/a?id=2', '#!a', '#!/a', '?x=1#/a', ''].map(p => pageKey(bare + p));
  expect(new Set(pages).size).toBe(pages.length);
  expect(pageKey(`${bare}#/a#chapter`)).toBe(`${bare}#/a`);
  expect(pageKey(pages[2])).toBe(pages[2]);
});

test('a route loses advertising tags, and sign-in data where others see it', () => {
  const page = 'https://example.com/?a=1&utm_medium=m#/docs?q=b%20c&utm_source=x&token=t';
  expect(pageKey(page)).toBe('https://example.com/?a=1#/docs?q=b%20c&token=t');
  expect(publicAddress(page)).toBe('https://example.com/?a=1#/docs?q=b%20c');
  expect(publicAddress('https://example.com/#/in/id=1&access_token=x')).toBe('https://example.com/#/in/id=1');
  expect(publicAddress('https://example.com/#!/docs?sid=1')).toBe('https://example.com/#!/docs');
});

test('another route is another place, another anchor is not', () => {
  expect(samePlace('https://a.com/x#one', 'https://a.com/x')).toBe(true);
  expect(samePlace('https://a.com/#/x', 'https://a.com/#/y')).toBe(false);
  expect(samePlace('https://a.com/', 'https://a.com/#/y')).toBe(false);
  expect(samePlace('https://a.com/#/x', '')).toBe(false);
});
