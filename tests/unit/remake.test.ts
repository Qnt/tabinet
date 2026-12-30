import { expect, test } from 'bun:test';
import samples from '../../playground/samples.json';
import { remade, roll } from '../../src/card/entry';
import type { Portrait } from '../../src/engine/types';
import { refused } from '../../src/hub/studio';
import { opens } from '../../src/store/address';

const [one, two] = samples as unknown as Portrait[];

test('a card made from its page keeps the material with its details and takes the name and the colors', () => {
  const was = { ...roll(one, 5), name: 'Guess' },
    now = remade(was, two),
    own = roll(two, 0, { style: was.style });
  expect(now.name).toBe(two.name);
  expect(now.colors).toEqual(own.colors);
  expect({ ...now, name: '', colors: null, lines: null, time: null }).toEqual({
    ...was,
    name: '',
    colors: null,
    lines: null,
    time: null,
  } as never);
});

test('files and ways out are never opened', () => {
  for (const page of [
    'https://a.com/',
    'https://a.com/blog/logo-design',
    'https://a.com/a.html?f=x.pdf',
    'https://a.com/?q=log+out+of+work',
  ])
    expect(opens(page)).toBe(true);
  for (const page of [
    'https://a.com/x.PDF',
    'https://a.com/v1.2.tar.gz',
    'https://a.com/user/logout',
    'https://a.com/Sign-Out?x=1',
    'https://a.com/wp-login.php?action=logout&_wpnonce=1',
    'https://a.com/?logout=1',
    'https://a.com/index.php?route=account/logout',
    'https://a.org/wiki/Special:UserLogout',
    'https://a.com/#/logout',
  ])
    expect(opens(page)).toBe(false);
});

test('what a site shows in place of the page is not taken for the page', () => {
  const page = 'https://a.com/doc/1',
    ok = { status: 200, type: 'text/html', at: page, title: 'Document', password: false };
  expect(refused(page, ok)).toBe(false);
  expect(refused(page, { ...ok, password: true })).toBe(false); // a field in the corner of the page itself
  expect(refused(page, { ...ok, status: undefined, at: 'https://a.ru/doc/1' })).toBe(false);
  expect(refused(page, { ...ok, status: 404 })).toBe(true);
  expect(refused(page, { ...ok, type: 'application/pdf' })).toBe(true);
  expect(refused(page, { ...ok, title: 'Just a moment...' })).toBe(true);
  expect(refused(page, { ...ok, at: 'https://accounts.google.com/v3/signin' })).toBe(true);
  expect(refused(page, { ...ok, at: 'https://a.com/welcome', password: true })).toBe(true);
  expect(refused('https://a.com/#/doc', { ...ok, at: 'https://a.com/#/login', password: true })).toBe(true);
  expect(refused('https://a.com/#/doc', { ...ok, at: 'https://a.com/#/doc', password: true })).toBe(false);
  expect(refused('https://a.com/login', { ...ok, at: 'https://app.a.com/login', password: true })).toBe(false);
});
