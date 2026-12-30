# Tabinet

Sites become collectible cards. Press the icon, and the open page moves back, regroups and turns into a card in enamel, watercolor, glass, foil, embroidery or another of fourteen designs. Every card grows out of the layout and colors of its own page. The cards are kept in a collection, in place of bookmarks.

![A collection of cards made from sites](store/images/1-collection.jpg)

- Shuffle the design or edit every detail by hand
- Leave a note on the back of a card
- Search, sort by site or month, pin, and drag cards into packs
- Import bookmarks; they are never changed
- Optional sync through Chrome Sync, off until you turn it on

No account, no server, no analytics. The collection stays on your device: see the [privacy policy](store/privacy.html).

## Try it

The extension is not in the Chrome Web Store yet. To run it from the source you need [Bun](https://bun.sh) and Node 22.18 or newer:

```sh
bun install
bun run build
```

Then open `chrome://extensions`, turn on Developer mode, press "Load unpacked" and choose `.output/chrome-mv3`. A Firefox build without sync and import comes from `bun run build:firefox`.

## Commands

| Command | What it does |
| --- | --- |
| `bun install` | installs the dependencies |
| `bun run dev` | runs the extension in a browser and updates it as you edit |
| `bun run build` | builds the extension into `.output/chrome-mv3` |
| `bun run lab` | prototype page: three invented sites turn into cards |
| `bun run lab:photograph` | photographs the invented sites again after a change in `playground/sites` or `src/page` |
| `bun run lab:build` | the same page in `playground/dist` |
| `bun run hub` | hub page with a sample collection |
| `bun run hub:build` | the same page in `playground/hub/dist` |
| `bun run hub:draw` | draws the pictures of the sample collection again, after the engine began to choose other designs |
| `bun run compact` | renders 18 comparisons across all materials in `playground/compact/dist/index.html` with Playwright, without running the extension |
| `bun run compact:budget [backup.json]` | checks lossless binary portraits and collection metadata against Chrome Sync quotas, excluding local favicons in a blank Chromium page. With no file, tries 1,000 simulated cards and smaller collections. No storage writes or uploads. |
| `bun run compact:budget --brotli` | compares Brotli quality 11 locally in Bun with the same storage envelope. The browser also uses Brotli. |
| `bun run compact:budget --compare` | tests all eight combinations of relative timestamps, indexed colors and block deltas. Writes the interactive breakdown and raw results to `playground/compact/dist/storage.html` and `storage.json`. |
| `bun run store:draw` | draws the icon into `public/icon` and the pictures for the Chrome Web Store into `store/images`, from the demo collection |
| `bun run store:text` | puts the product name into the store listing and the privacy policy, in `store/dist` |
| `bun run gallery` | gallery of all the designs with their settings |
| `bun run gallery:build` | the same page in `playground/gallery/dist` |
| `bun run check` | checks types, code style and unused code with Knip |
| `bun run test` | quick checks of cards, addresses and backups |
| `bun run test:browser` | the built extension in a real browser, after `build`; `CHROMIUM` can hold the path to Chromium |
| `bun run test:designs` | compares 28 canvas PNGs with the saved hashes using SwiftShader on the same Chrome version |
| `bun run test:cloud` | after a Chrome build, tests two isolated profiles with a manual relay between their sync areas |
| `bun run test:collection` | checks the demo grid, page reader and IndexedDB in a temporary browser profile |
| `bun run test:keys` | the demo collection by keyboard: focus, deleting, leafing through open cards |
| `bun run test:import` | the import of bookmarks and cards from their sites, on the built collection page with an invented `chrome`, without running the extension; after `build` |
| `bun run test:lab` | a page that already has a card, and a card without a site as in the hub; after `lab:build` |

## Taking part

Bug reports and pull requests are welcome. For a new design or a change of the interface, please open an issue first. `docs/architecture.md` says where things are and what is easy to break; `bun run check` and `bun run test` should pass. By sending a change you agree to publish it under the license of the project.

## License

The code is under the [GNU General Public License, version 3](LICENSE) only. The name Tabinet, the icon (`store/icon.svg`, `store/icon-small.svg`, `public/icon`) and the pictures in `store/images` are not covered by it: a changed version needs a name and an icon of its own.

The fonts are under the SIL Open Font License, brotli-wasm under Apache 2.0 and tiny-inflate under MIT; their texts are in `public/licenses`.

The names of sites in the sample collection belong to their owners, who have no connection with this project.
