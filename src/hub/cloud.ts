import { CARD_LIMIT } from '../store/limits';
import type { Hub } from './hub';
import { createSheet } from './sheet';

export function createCloud($: <T extends HTMLElement = HTMLElement>(id: string) => T, hub: Hub) {
  const enter = $<HTMLButtonElement>('cloud'),
    toggle = $<HTMLButtonElement>('cloud-toggle'),
    retry = $<HTMLButtonElement>('cloud-retry');
  const panel = createSheet(hub, $('cloud-sheet'), () => panel.shut());
  const local = chrome.storage.local;
  let enabled = false;
  async function refresh() {
    const state = await local.get(['syncEnabled', 'syncStatus']);
    enabled = state.syncEnabled === true;
    toggle.textContent = enabled ? 'Turn off' : 'Turn on';
    retry.hidden = !enabled;
    const status = typeof state.syncStatus === 'string' ? state.syncStatus : '';
    $('cloud-status').textContent = enabled ? status || 'Checking collection…' : 'Off on this device';
    enter.textContent = enabled && status.startsWith('Sync paused') ? 'Cloud sync · Paused' : 'Cloud sync';
    $('cloud-detail').textContent = enabled
      ? 'Turning sync off keeps this collection and the copy in Chrome Sync.'
      : 'Turn on sync on each device to merge collections. Changes and deletions then apply across devices.';
  }
  enter.hidden = false;
  enter.onclick = () => {
    panel.open($('more'), $('cloud-close'));
    void refresh();
  };
  $('cloud-close').onclick = () => panel.shut();
  toggle.onclick = async () => {
    toggle.disabled = true;
    try {
      await local.set({ syncEnabled: !enabled, syncStatus: 'Checking collection…' });
      await refresh();
    } finally {
      toggle.disabled = false;
    }
  };
  retry.onclick = async () => {
    await local.set({ syncStatus: 'Checking collection…' });
    await chrome.runtime.sendMessage({ kind: 'sync-now' }).catch(() => {});
  };
  $('cloud-info').textContent =
    'Chrome Sync stores card URLs, designs, notes and packs. Use the same Chrome account with extension sync enabled. Up to ' +
    CARD_LIMIT +
    ' cards, within 100 KB.';
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.syncEnabled || changes.syncStatus)) {
      void refresh();
      const message = changes.syncStatus?.newValue;
      if (typeof message === 'string' && message.startsWith('Sync paused') && $('cloud-sheet').hidden)
        hub.tell(message);
    }
  });
  void refresh();
}
