# Architecture

## Where things are

- `src/name.ts` holds the product's name. It may still change, so don't write it anywhere else in the code.
- `src/engine` draws the cards. `cards.ts` makes up a card (plain data), `objects.ts` turns it into a picture with WebGL 2, `shaders.ts` holds the materials, `scenes.ts`, `graffiti.ts`, `neon.ts` and `lettering.ts` draw the contents and the words.
- `src/card` shows a card: `stage.ts` is the creation animation, `view.ts` is the card with its buttons and menu, `rows.ts` is the rows of the menu, `entry.ts` is what gets saved.
- A card just made is not stored until the person presses "Okay, save it" (`keep` in `view.ts`); then it flies into the toolbar (`fly`) while the desk turns back into the page. A press beside it does nothing, Escape or "Close card" lets it go (`discard`).
- Beside "Okay, save it" lies the note of a new card (`memo` in `view.ts`), never required. Its keys are taken at the window before the card or the site hears them (`write`, `hush`). It goes to the store only with the card, and only if it was changed (`note` of `SaveMessage`).
- If the page already has a card, `view.ts` shows it at once (`known`), with the ordinary buttons. There is no second card and no choice: Shuffle makes the stored one anew from the page as it is now (`rolled`), and every change is stored at once. The button that opens the card in the hub shows up when the place the card lives in has `hub()`.
- A card and its menu also work without a site: `createCardView(env, { bare: true })`, then `take()` and `clear()` instead of `load()` and `open()`. The canvas is transparent, and the place adds its own buttons through `actions`. See `playground/bare.ts` for an example.
- A new design always forms over the old one the way its material does (`recast` in `stage.ts`): another version, another material, a step back. Sliders and colours change the card at once. The next version is prepared ahead (`foresee` in `view.ts`).
- `outlines.ts` reads the card fonts with opentype.js during the build. The browser inflates the selected faces, opens the Cyrillic subset on a Latin miss and reads contours only for requested glyphs. Preserve the order of points, bounds and rounding after positioning. To record a baseline before an engine change, run `node tests/browser/designs.ts --record` on the original code, then compare on the same browser.
- `src/page` reads the open page: blocks, colours, portrait.
- `src/store` keeps the collection: `address.ts` decides whether two addresses are one page (a route after `#`, as in `#/docs`, is a part of the page, an ordinary place on it is not), `cards.ts` is the database in the browser (version 2 added the deleted cards, which wait 30 days in a store of their own; write a card only through `keep`, so that a page is never in both), `backup.ts` saves the collection to a file and loads it back (its buttons are in the hub, behind the three dots).
- `src/engine/backs.ts` is the other side of every card: one more bake for the same light. It is passed to `make` by the hub only, so a page that makes a card does not load it.
- `src/hub` is the hub: a grid of cards, and packs in folders of frosted plastic. `hub.ts` coordinates the grid and keyboard, `motion.ts` updates springs, `interaction.ts` handles hit testing, and `groups.ts` groups the cards. `textures.ts` loads visible thumbnails first and recycles offscreen layers. `painter.ts` draws batches of cards with WebGL 2, `layouts.ts` lays out the grid, `opened.ts` shows an open card with the same `src/card` as on a site, `back.ts` is its other side with the note, `label.ts` the title on hover. `source.ts` describes where cards come from: a sample of 50 pages in `playground/hub`, and `kept.ts` over `src/store` in the extension. The hub draws a card without a ready picture itself in its spare time and stores the picture.
- What the keyboard has chosen in the hub is `keyed`, the same card as `hover` until the pointer moves. Give the focus back to the cards with `home`, never with `stage.focus()`, or the person loses their place. `tell(text)` shows a message, only for what went wrong; what has worked goes to screen readers with `say(text)`.
- `src/entrypoints/hub` is the hub page of the extension. It opens from the button beside a card, from the window under the icon and from the icon's right-click menu. The extension can't read the page of a bookmark from its address alone, so `borrow.ts` makes up a layout for its card.
- `importer.ts` in `src/hub` is the import of bookmarks: the invitation in an empty collection, the button behind "..." and the sheet with the folders. `bookmarks.ts` works out what is new and what only joins a pack, without asking the browser or writing; `browser.ts` asks Chrome for the permissions, the folders and the icons; `bring` in `kept.ts` writes everything in one step. Such cards are marked `early` until the person changes them or they are made from their page.
- `remake.ts` in `src/hub` makes the `early` cards from their sites: the sheet that explains it, the queue and the line over the bar. `sheet.ts` and `sheet.css` are what all sheets share, `deleted.ts` with the deleted cards too: the look, the keys and the presses beside them. `studio.ts` is the small window: it opens a page, waits until it looks finished (`settled`), leaves out errors, robot checks and sign-in pages (`refused`), reads and photographs it, and gives the access back. `remake` in `hub.ts` and `kept.ts` puts the result into the card (`remade` in `entry.ts`).
- `src/entrypoints/popup` is the window under the icon: make a card (or show or close it) and open the collection. It only asks: `background.ts` does the work, since the window is gone at the first click elsewhere.
- `src/shortcuts.ts` names the keyboard shortcuts of the manifest: Make a card (Alt+Shift+M) and Save page (Alt+Shift+S). Both are answered in `background.ts`. Save page makes the same card as "Make a card" would (`make` in `overlay.ts`) without showing it, so the icon tells how it went: "+1", a tick for a page that has a card, "no".
- The title a person gives a card is kept beside the page's own (`called` and `renamed` in `cards.ts`), so making the card anew never touches it. Whatever shows a title asks `titleFor`.
- An open card must survive a change of the window's size: some browsers hide their bars by themselves. `overlay.ts` stretches the stage at every step and then lays the photo anew (`stretch` and `reload` in `view.ts`, `refit` in `photo.ts`).
- Scrolling the hub only shifts what `plan` has laid out (`scrollTo` in `hub.ts`); anything else goes through `plan`. Sharp pictures are not fetched while the list flies past, and go to the graphics card one a frame. The first opening is prepared in spare time (`warm`).
- The glass of the bars, its tint too, is drawn in `painter.ts`, not with `backdrop-filter`: its place and opacity are read from the page while a bar fades or changes (`panes` in `hub.ts`).
- On a slow graphics card a moving card is lit in fewer pixels (`quality` in `stage.ts`) from the same bake; at rest it is always drawn in full.
- In the hub only the card under the pointer moves, springs don't overshoot, and nothing is drawn at rest. There is only one live card, the open one: `objects.ts` has one WebGL context per page.
- The live card takes over from its tile, and gives back to it, in the pose and light of the still picture (`opened.ts` `frame`, `stage.carry`); only then it gets its depth. Keep `LIST` in `stage.ts` equal to the pose of the stored pictures, or the change shows.
- Sharp pictures are fetched a screen ahead of the scroll and where a thrown list will stop (`sharpen` in `hub.ts`). A graphics card that is too slow gets fewer pixels only while things move fast (`lighten`).
- "Speed test" behind "..." of the demo page scrolls and opens cards by itself and shows the frame times.
- `src/overlay` and `src/entrypoints` make the extension out of all this.
- `playground` is the prototype page. It uses the same files from `src/card` as the extension.

## What is easy to break

- Everything a person sees is in English.
- A saved card is drawn from the old portrait of its page, a new card from a fresh one. The portrait changes only together with the card.
- A note typed just before the page closes does not reach the database; it waits in `localStorage` for the next visit (`drafts` in `kept.ts`).
- The same card data must always give the same picture. Don't change the order of random numbers in `cards.ts` and `scenes.ts`. `cards.test.ts` catches this.
- While `prepare` is running, don't ask WebGL for its state (`getParameter`, `isTexture`): the page freezes.
- Only the background script and the extension's own pages open the database. Inside a site, `indexedDB` belongs to the site, so the layer over a page saves a card by sending a message.
- WXT also reads the files in `src/entrypoints` in Node. Keep code that needs CSS or a browser elsewhere and only call it from there.
- `chrome.permissions.request` works only straight from a press: don't wait for anything before it (`begin` in `importer.ts` and `remake.ts`).
- Only a window that can be seen is photographed: covered, minimized or on another desktop it is `document.hidden`. The collection itself may be in the background, where its timers are slow, so waiting for a page is done inside that page.
- The functions given to `chrome.scripting.executeScript` in `studio.ts` run in the page: they can't use anything from outside themselves.
- The extension is meant for the Chrome Web Store: no code from the network and no permissions it doesn't need.
- The collection and the overlay share the card renderer, markup and styles in `art.js`. Quick save only needs `quick.js` and `overlay.js`. Load `art.js` in the same JavaScript world before showing a card, even if the overlay is already installed. The demos bundle these resources directly. Nothing runs on a site before the user invokes the extension.

### Chrome Sync

Open the collection menu and choose **Cloud sync → Turn on** on each device. Use the same extension ID and Chrome account, with sync for extensions enabled. The switch is local to each device and defaults to off. The byte counter measures Chrome’s sync storage on this device. It cannot confirm delivery to another device. When browser sync is disabled Chrome keeps the data locally.

The first connection merges active cards by page and packs by ID. Later edits, notes, custom titles, designs, pins, pack assignments and deletions travel with the collection. A concurrent edit takes precedence over deletion. Removed cards go to local trash. Favicons, pictures and trash stay on the device. Turning sync off leaves both copies intact. Keep a file backup before connecting multiple collections.

The limit is 450 active cards. Existing larger collections stay intact. If a merge exceeds 450 cards or the compressed data plus metadata exceeds Chrome’s quota, sync pauses without truncating the collection. Shorten notes or remove cards and use **Sync now**. Making room starts it again by itself, and a failed read or write is retried every five minutes. If the copy in Chrome Sync disappears, after a reset or in another account, nothing is uploaded until **Sync now** is pressed.
