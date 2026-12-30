// The service worker is the only writer to Chrome Sync. Import the web bindings without
// the package's eager initialization so the codec stays unloaded while sync is off.
import init, * as codec from '../../node_modules/brotli-wasm/pkg.web/brotli_wasm.js';
import { pageKey } from './address';
import { applyCloud, type Collection, onLocalWrite, readAll } from './cards';
import { CARD_LIMIT, FULL } from './limits';
import { type Clock, descends, portable, reconcile, same } from './reconcile';
import { readSnapshot, SYNC_BYTES, snapshot } from './snapshot';

const HEAD = 'collection.head',
  PREFIX = 'snapshot.4.',
  RETRY = 'collection-retry';
const GONE = 'Missing previous cloud snapshot';
const empty: Collection = { cards: [], groups: [] };
interface Head {
  size: number;
  digest: string;
  clock: Clock;
}
interface Copy {
  head: Head;
  items: Record<string, string>;
}
let local: typeof chrome.storage.local, cloud: typeof chrome.storage.sync;
let ready: ReturnType<typeof init> | undefined;
async function digest(items: Record<string, string>) {
  const data = Object.keys(items)
    .sort()
    .map(k => items[k])
    .join('');
  return btoa(
    String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data)))),
  );
}
async function remote(values: Record<string, unknown>): Promise<Copy | undefined> {
  const head = values[HEAD] as Head | undefined;
  if (!head) {
    if (Object.keys(values).some(k => k.startsWith(PREFIX))) throw Error('Incomplete cloud snapshot');
    return;
  }
  if (!Number.isInteger(head.size) || head.size < 1 || head.size > 512 || !head.clock)
    throw Error('Invalid cloud header');
  const entries = Object.entries(head.clock);
  if (!entries.length || entries.some(([id, n]) => !/^[0-9a-f-]{36}$/.test(id) || !Number.isSafeInteger(n) || n < 1))
    throw Error('Invalid cloud revision');
  const items: Record<string, string> = {};
  for (let i = 0; i < head.size; i++) {
    const value = values[PREFIX + i];
    if (typeof value !== 'string') throw Error('Missing chunk');
    items[PREFIX + i] = value;
  }
  if ((await digest(items)) !== head.digest) throw Error('Waiting for matching chunks');
  return { head, items };
}
function status(text: string) {
  return local.set({ syncStatus: text });
}
const enabled = async () => (await local.get('syncEnabled')).syncEnabled === true;
async function run(asked: boolean) {
  const prefs = await local.get(['syncEnabled', 'syncBase', 'syncDevice']);
  if (!prefs.syncEnabled) return;
  const prior = prefs.syncBase as Copy | undefined;
  const device = typeof prefs.syncDevice === 'string' ? prefs.syncDevice : crypto.randomUUID();
  if (!prefs.syncDevice) await local.set({ syncDevice: device });
  const [here, values] = await Promise.all([readAll(), cloud.get(null)]);
  if (here.cards.length > CARD_LIMIT) throw Error(FULL);
  const incoming = await remote(values);
  // Chrome Sync was reset or belongs to another account now. Nothing is sent there again
  // unless the person asks with Sync now.
  if (!incoming && prior && !asked) throw Error(GONE);
  const current = portable(here);
  if (!incoming && !here.cards.length && !here.groups.length)
    return status('Ready. Add a card or wait for Chrome Sync.');
  await (ready ??= init().catch(e => {
    ready = undefined;
    throw e;
  }));
  const previous = prior?.head.clock ?? {},
    clock = incoming?.head.clock ?? {};
  const related = descends(clock, previous);
  const other = incoming ? await readSnapshot(incoming.items, codec) : empty;
  if (
    other.cards.some(c => !c.page || pageKey(c.page) !== c.page || !Array.isArray(c.groups)) ||
    new Set(other.cards.map(c => c.page)).size !== other.cards.length ||
    new Set(other.groups.map(g => g.id)).size !== other.groups.length
  )
    throw Error('Invalid cloud collection');
  // Chrome may deliver a complete older revision after a newer one. Reassert the
  // local state in that case so old records do not undo confirmed deletions.
  const staleRevision = !related && descends(previous, clock);
  const base =
    prior && related
      ? prior.head.digest === incoming?.head.digest
        ? other
        : await readSnapshot(prior.items, codec)
      : empty;
  const next = staleRevision ? current : reconcile(current, other, base);
  const publish = !incoming || !related || !same(next, other);
  let copy = incoming;
  if (publish) {
    const result = await snapshot(next, undefined, codec);
    const items = result.items;
    if (!items) return status('Sync paused. The compressed collection exceeds 100 KB. Local changes are safe.');
    if (!same(await readSnapshot(items, codec), next)) throw Error('Verification failed');
    const revisions = { ...clock };
    for (const [id, n] of Object.entries(previous)) revisions[id] = Math.max(n, revisions[id] ?? 0);
    revisions[device] = (revisions[device] ?? 0) + 1;
    const head = { clock: revisions, size: result.count, digest: await digest(items) };
    const extras = Object.keys(values).filter(k => k !== HEAD && !k.startsWith(PREFIX));
    const used = extras.length ? await cloud.getBytesInUse(extras) : 0;
    if (result.bytes + HEAD.length + JSON.stringify(head).length + used > SYNC_BYTES)
      return status('Sync paused. The collection exceeds Chrome’s storage quota. Local changes are safe.');
    copy = { head, items };
  }
  if (!copy || !(await enabled())) return;
  // A remote update or a local edit can arrive while the WASM encoder is busy.
  if (!same(values, await cloud.get(null))) {
    schedule();
    return;
  }
  if (!same(current, next)) {
    if (!(await applyCloud(here, next))) {
      schedule();
      return;
    }
  } else if (publish && !same(here, await readAll())) {
    schedule();
    return;
  }
  if (publish) {
    if (!(await enabled())) return;
    await cloud.set({ [HEAD]: copy.head, ...copy.items });
    const stale = Object.keys(values).filter(k => k.startsWith(PREFIX) && !(k in copy.items));
    if (stale.length) await cloud.remove(stale);
  }
  await local.set({ syncBase: copy });
  const bytes = await cloud.getBytesInUse(null);
  await status(
    'Chrome Sync · ' +
      next.cards.length +
      ' of ' +
      CARD_LIMIT +
      ' cards · ' +
      bytes.toLocaleString('en-US') +
      ' of 102,400 bytes',
  );
}
let timer: ReturnType<typeof setTimeout> | undefined;
let running = false,
  again = false,
  manual = false;
function schedule(delay = 1500) {
  clearTimeout(timer);
  timer = setTimeout(async () => {
    timer = undefined;
    if (running) {
      again = true;
      return;
    }
    running = true;
    const asked = manual;
    manual = false;
    try {
      // The alarm outlives a worker that Chrome stops halfway. It stays only after a failure
      // that time can mend: a quiet collection must not be read again and again.
      if (await enabled()) await chrome.alarms.create(RETRY, { periodInMinutes: 5 });
      let mends = false;
      try {
        await run(asked);
      } catch (e) {
        console.warn('Collection sync', e);
        const why = e instanceof Error ? e.message : '';
        mends = why !== FULL && why !== GONE;
        await status(
          why === FULL
            ? 'Sync paused. The combined collection exceeds ' + CARD_LIMIT + ' cards. Make room and retry.'
            : why === GONE
              ? 'Sync paused. The copy in Chrome Sync is gone. Sync now uploads this collection again.'
              : 'Sync paused. Couldn’t verify or save the collection. Retrying automatically.',
        );
      }
      if (!mends && !timer && !again) await chrome.alarms.clear(RETRY);
    } finally {
      running = false;
      if (again) {
        again = false;
        schedule();
      }
    }
  }, delay);
}

export function startCloud() {
  local = chrome.storage.local;
  cloud = chrome.storage.sync;
  for (const area of [local, cloud]) area.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => {});
  const configure = async () => {
    if (await enabled()) schedule(0);
    else {
      clearTimeout(timer);
      await chrome.alarms.clear(RETRY);
    }
  };
  onLocalWrite(() => schedule());
  chrome.runtime.onMessage.addListener((message, sender) => {
    if (sender.id !== chrome.runtime.id || sender.url?.split('#')[0] !== chrome.runtime.getURL('hub.html')) return;
    if (message?.kind === 'collection-changed') schedule();
    if (message?.kind === 'sync-now') {
      manual = true;
      schedule(0);
    }
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.syncEnabled) void configure();
    if (area === 'sync' && Object.keys(changes).some(k => k === HEAD || k.startsWith(PREFIX))) schedule();
  });
  chrome.alarms.onAlarm.addListener(a => {
    if (a.name === RETRY) schedule(0);
  });
  chrome.runtime.onStartup.addListener(configure);
  chrome.runtime.onInstalled.addListener(configure);
}
