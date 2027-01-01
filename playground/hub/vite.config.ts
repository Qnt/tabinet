import { defineConfig } from 'vite';
import { outlines } from '../../outlines.ts';
import { NAME } from '../../src/name.ts';

// The prototype page of the collection: the hub of the extension with a sample instead of the database.
export default defineConfig({
  root: import.meta.dirname,
  base: './',
  plugins: [
    outlines(),
    { name: 'product-name', transformIndexHtml: html => html.replaceAll('%NAME%', NAME) },
    // The page is shown in a closed frame, where a style asked for this way could be refused.
    {
      name: 'plain-links',
      transformIndexHtml: { order: 'post', handler: html => html.replaceAll(' crossorigin', '') },
    },
  ],
  build: { outDir: 'dist', emptyOutDir: true, target: 'chrome116' },
});
