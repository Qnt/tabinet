// The words for the Chrome Web Store with the product's name in them, in store/dist: bun run store:text
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { NAME } from '../src/name.ts';

const at = (path: string) => new URL(path, import.meta.url);
mkdirSync(at('./dist/'), { recursive: true });
for (const file of ['listing.md', 'privacy.html'])
  writeFileSync(at(`./dist/${file}`), readFileSync(at(`./${file}`), 'utf8').replaceAll('%NAME%', NAME));
