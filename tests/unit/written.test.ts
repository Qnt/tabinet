import { expect, test } from 'bun:test';
import { callOf, noteOf, TITLE_MAX, titleFor } from '../../src/store/cards';

test('a title given to a card takes the place of the page’s own, and gives it back when emptied', () => {
  const card = { title: 'Page' };
  expect(callOf(card, ' Page ')).toBeNull();
  expect(callOf(card, '  ')).toBeNull();
  const mine = { ...card, ...callOf(card, ' My\n title ') };
  expect(titleFor(mine)).toBe('My title');
  expect(callOf(mine, 'My title')).toBeNull();
  for (const text of ['', 'Page']) {
    const back = { ...mine, ...callOf(mine, text) };
    expect([back.called, titleFor(back)]).toEqual(['', 'Page']);
    expect(back.renamed).toBeGreaterThan(mine.renamed as number);
  }
});

test('a page with a very long title keeps it when nothing is changed', () => {
  const card = { title: 'x '.repeat(TITLE_MAX).trim() };
  expect(callOf(card, card.title)).toBeNull();
  expect(callOf(card, `${card.title}y`)?.called.length).toBeLessThanOrEqual(TITLE_MAX);
});

test('a note is written only when it says something else, and later than the one before', () => {
  expect(noteOf({}, ' ')).toBeNull();
  expect(noteOf({ note: 'Why', noted: 5 }, 'Why ')).toBeNull();
  const ahead = Date.now() + 1e9;
  expect(noteOf({ note: 'Why', noted: ahead }, '')).toEqual({ note: '', noted: ahead + 1 });
});
