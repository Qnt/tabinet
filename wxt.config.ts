import { resolve } from 'node:path';
import { defineConfig } from 'wxt';
import { outlines } from './outlines.ts';
import { shaders } from './shaders.ts';
import { NAME } from './src/name';
import { MAKE, SAVE } from './src/shortcuts';

// Share the packaged WASM file with the classic background script.
// Otherwise Vite embeds a base64 copy in the service worker.
const brotliAsset = () => ({
  name: 'brotli-asset',
  enforce: 'pre' as const,
  transform(code: string, id: string) {
    if (id.endsWith('/brotli-wasm/pkg.web/brotli_wasm.js'))
      return code.replace("new URL('brotli_wasm_bg.wasm', import.meta.url)", "self.location.origin + '/brotli.wasm'");
  },
});
export default defineConfig({
  hooks: {
    'build:publicAssets'(wxt, files) {
      files.push({ absoluteSrc: resolve('LICENSE'), relativeDest: 'licenses/LICENSE.txt' });
      if (wxt.config.browser !== 'chrome') return; // only the sync needs the codec
      files.push({
        absoluteSrc: resolve('node_modules/brotli-wasm/pkg.web/brotli_wasm_bg.wasm'),
        relativeDest: 'brotli.wasm',
      });
    },
  },
  srcDir: 'src',
  vite: () => ({
    define: { 'import.meta.env.SHARED_ART': 'true' },
    plugins: [brotliAsset(), outlines(), shaders()],
  }),
  manifest: ({ browser }) => ({
    name: `${NAME}: sites become cards`,
    description: 'The open site moves back and turns into a collectible card. Shuffle its design or edit every detail.',
    minimum_chrome_version: '116',
    // The locally packaged Brotli codec needs WebAssembly. JavaScript stays self-only.
    content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';" },
    icons: { 16: 'icon/16.png', 32: 'icon/32.png', 48: 'icon/48.png', 128: 'icon/128.png' },
    permissions: [
      ...(browser === 'chrome' ? (['storage', 'alarms'] as const) : []),
      'activeTab',
      'contextMenus',
      'scripting',
      'unlimitedStorage',
    ],
    // Never asked for at installation: the first two by the import of bookmarks, the sites when its cards are made from them, and given back after.
    ...(browser === 'chrome'
      ? { optional_permissions: ['bookmarks', 'favicon'], optional_host_permissions: ['<all_urls>'] }
      : {}),
    // Alt+Shift: with Ctrl or Command most letters are taken by the browser, with Alt alone they type signs on a Mac.
    commands: {
      [MAKE]: { suggested_key: { default: 'Alt+Shift+M' }, description: 'Make a card' },
      [SAVE]: { suggested_key: { default: 'Alt+Shift+S' }, description: 'Save page' },
    },
    action: { default_title: 'Make a card from this site' },
  }),
});
