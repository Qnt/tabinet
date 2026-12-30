// The small window with an invented Chrome: what it does when pages, the window or the collection go away at a bad moment.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { createStudio } from '../../src/hub/studio';

type Answer = Record<string, unknown> | Error;
const told = (more: object): Answer => ({
  old: false,
  hidden: false,
  wide: 1250,
  status: 200,
  type: 'text/html',
  at: 'https://a.com/',
  title: '',
  password: false,
  ...more,
});
const names = ['chrome', 'screen', 'addEventListener', 'navigator'] as const,
  was = names.map(n => [n, Object.getOwnPropertyDescriptor(globalThis, n)] as const);
let log: string[],
  leave: () => void,
  shut: (id: number) => void,
  opening: Promise<void>,
  /** Answers to `settled`. The last one is given again and again. */
  pages: Answer[];
const give = (v: unknown) => {
  if (v instanceof Error) throw v;
  return [{ result: v }];
};

beforeEach(() => {
  log = [];
  opening = Promise.resolve();
  pages = [];
  const updated = new Set<(id: number, c: object) => void>(),
    fake = {
      chrome: {
        permissions: {
          request: async () => true,
          remove: async () => {
            log.push('given back');
            return true;
          },
        },
        windows: {
          onRemoved: {
            addListener: (f: typeof shut) => {
              shut = f;
            },
          },
          getCurrent: async () => ({ left: 0, top: 0, width: 1000 }),
          create: async () => {
            await opening;
            return { id: 1, tabs: [{ id: 2 }] };
          },
          remove: async () => {},
        },
        tabs: {
          onUpdated: {
            addListener: (f: (id: number, c: object) => void) => updated.add(f),
            removeListener: (f: (id: number, c: object) => void) => updated.delete(f),
          },
          setZoom: async () => {},
          setZoomSettings: async () => {},
          update: async () => {
            for (const f of updated) f(2, { status: 'complete' });
          },
        },
        scripting: {
          executeScript: async ({ func }: { func: () => unknown }) => {
            const code = String(func);
            if (code.includes('contentType')) {
              log.push('asked');
              return give(pages.length > 1 ? pages.shift() : pages[0]);
            }
            return give(code.includes('hidden') ? new Error('Cannot access contents of the page') : undefined);
          },
        },
      },
      screen: { availWidth: 1000, availHeight: 800 },
      addEventListener: (_: string, f: () => void) => {
        leave = f;
      },
      navigator: { locks: { request: async (_: string, __: object, f: (lock: null) => unknown) => f(null) } },
    };
  for (const n of names) Object.defineProperty(globalThis, n, { value: fake[n], configurable: true, writable: true });
});
afterEach(() => {
  for (const [n, d] of was)
    if (d) Object.defineProperty(globalThis, n, d);
    else Reflect.deleteProperty(globalThis, n);
});
test('the access is given back when the collection is closed before the window is there', async () => {
  opening = new Promise(() => {});
  const s = createStudio();
  leave();
  expect(log).toEqual([]);
  s.open(() => {});
  leave();
  expect(log).toEqual(['given back']);
});

test('the access is given back as soon as the person closes the window', async () => {
  const s = createStudio();
  let gone = false;
  await s.open(() => {
    gone = true;
  });
  shut(9);
  expect(gone).toBe(false);
  shut(1);
  expect([gone, log]).toEqual([true, ['given back']]);
  leave();
  expect(log.length).toBe(1);
});

test('the page before is not taken for the one that was asked for', async () => {
  const s = createStudio();
  await s.open(() => {});
  pages = [told({ old: true }), told({ old: true }), told({ status: 404 })];
  expect(await s.visit('https://a.com/', () => {}, false)).toBeNull();
  expect(log).toEqual(['asked', 'asked', 'asked']);
});

test('a hidden page that extensions are kept off does not hold the pause for ever', async () => {
  const s = createStudio(),
    said: boolean[] = [];
  await s.open(() => {});
  pages = [told({ hidden: true }), new Error('Cannot access contents of the page')];
  expect(await s.visit('https://a.com/', yes => said.push(yes), false)).toBeNull();
  expect(said).toEqual([true, false]);
});
