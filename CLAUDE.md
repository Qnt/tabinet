# Tabinet

A Chrome extension that turns the open page into a collectible card. Cards are kept in a collection ("hub" in the code), in place of bookmarks. What matters most: the design of the cards, the moment of creation, and speed.

- `docs/architecture.md`: where things are and what is easy to break, read it first
- `docs/cards.md`: the fourteen designs, creation, menu
- `docs/hub.md`: the collection page and its bottom bar
- `docs/performance.md`: speed, what was done and how it was measured

## Working rules

- Everything in the product, the code and the documents is in English (US). Titles and names of sites keep their own language.
- Cards are made by ordinary code only, no AI generation.
- Performance is a priority: no hitches, minimum resources, and the look stays the same.
- The interface must not look generic. Menus, motion and UI follow the skills at https://github.com/emilkowalski/skills.
- Before a pull request: `bun run check`, `bun run test`, `bun run build` and `bun run test:lab`.
- In the code the product's name is written only in `src/name.ts`.
- When the engine starts drawing the same card differently, raise `LOOK` in `src/store/cards.ts`, so stored pictures are redrawn.
- No code from the network and no extra permissions: the extension is meant for the Chrome Web Store.
- No pictures of other people's sites and no icons of theirs in the repository. The sites of the prototype page are invented.

## Words on the screen

card, collection (never "hub"), pack, design, material, page, site, Shuffle, Original, Undo (of a design only), Edit, Close, Ungroup, Keep, Add to pack, Pin, Unpin, Make a card, "Okay, save it", Show card, Close card, Theme (System, Light, Dark), Save page, Open collection, Front, Back (the sides of a card), Turn over, Turn back, Add a note, Edit title, Copy picture, Picture copied, Import bookmarks, Match to sites, Recently deleted, Restore, Delete forever, temporary look (of a card nobody has made from its page yet). Dates look like "December 12", with the year only when it is not the current one.
