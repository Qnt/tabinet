# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People who wander the web a lot and want to keep what they liked as something beautiful, not as a line in a list of bookmarks. They meet the product in two situations: on a page they have just enjoyed, and later in the collection, looking through what they kept.

Confirmed by the owner on 2026-12-29. Designers collecting references and people buried in bookmarks may well use it, but they are not who it is made for first.

## Product Purpose

Tabinet is a Chrome extension that turns the open page into a collectible card and keeps the cards in a collection, in place of bookmarks.

It succeeds when the collection is a pleasure to open: people come back to look at their cards and go through them, not only to find a link. Finding a page again must still be quick.

What matters most: the design of the cards, the moment of creation, and speed.

## Positioning

The page itself becomes the card: it pulls back and forms into a crafted object made from its own colors, layout and words, by ordinary code, on the person's own computer. The same page, unchanged, gives the same automatic card, and no AI generation is involved.

It sits between postage stamps, shiny collectible cards, digital things and skeuomorphism. It is not a bookmark manager with thumbnails.

## Operating Context

- **On a site:** a press on the icon opens a small window; "Make a card" forms the card over the page. Nothing is stored until "Okay, save it". A page that already has a card shows it at once.
- **Without looking:** the Save page shortcut keeps a card without showing it, and the icon tells how it went.
- **In the collection:** a grid with search, views (All, Sites, Months) and packs. An opened card can be changed, renamed, turned over for its note, copied as a picture, or followed to its page.
- **Arriving with bookmarks:** the import makes cards with a temporary look at once; "Match to sites" then remakes them from their real pages.
- **Keeping it safe:** the collection lives in this browser and can be saved to a file and loaded back.

## Capabilities and Constraints

- One card per page. At most 2000 cards.
- Fourteen card designs. Any detail can be shuffled or changed by hand, except the edge, which belongs to the material.
- A card is made only from an open page or from a bookmark.
- Cards are made by ordinary code only, with no AI generation.
- No backend, no code from the network, and no permission the product does not need. Nothing runs on a page before the person asks. Access to bookmarks and to all sites is requested only when it is needed.
- The collection stays smooth: no hitches, minimum resources, nothing drawn at rest, and the look is not traded for speed.
- TypeScript, an own WebGL 2 engine, WXT with Vite, IndexedDB, no UI framework.
- Everything in the product is in English (US). Titles and names of sites keep their own language.
- Words on the screen are fixed in `CLAUDE.md`: always "collection", never "hub"; "bookmarks", not "Chrome".

**Undecided:** whether all fourteen designs stay; the trademark check and the domain; a version for phones, sync and a backend; publication in the Chrome Web Store is likely but not dated. `docs/decisions.md` holds the full record and wins over this file on details.

## Brand Commitments

- Name: Tabinet. It may still change, so the code holds it only in `src/name.ts`.
- The icon is to become the mascot. Its design is open: every version of a cabinet was rejected on 2026-12-29. It should seem alive, and saved cards stay in it or near it, never eaten or thrown out.
- The design of the app itself stays as it is for now (owner, 2026-12-29).
- The interface must not look generic or machine-made.
- Words are short and plain. Nobody reads a long text, so an explanation is shown rather than written.
- No site logos as decoration (not confirmed by the owner).

## Evidence on Hand

- A sample collection of 137 pages in `playground/hub`, and a prototype page with photographs of real sites in `playground`.
- A gallery of all the designs with their settings: `bun run gallery`.
- Private prototypes, listed in `docs/history.md`.
- Measurements of speed in `docs/performance.md`, and of the import in `docs/hub.md`.

There are no public users, reviews, press, install counts or prices. Do not invent any.

## Product Principles

1. **Worth coming back to.** Judge a change to the collection by whether it makes looking through the cards more pleasant, then by whether it makes finding faster.
2. **The card is the thing.** Controls stay out of its way and appear when they are wanted.
3. **Things with a world of their own.** A card is a recognizable crafted object with a subject. What is on it matters as much as its material.
4. **Alive but calm.** The moment of creation has punch; everywhere else motion is brief, and nothing moves that the person did not touch.
5. **The person's things stay theirs.** Nothing is stored without consent, deleted cards can be brought back for 30 days, and access is asked for late and given back.

## Accessibility & Inclusion

WCAG 2.2 AA for the interface: buttons, menus, sheets, text, focus and the keyboard. The artwork on the cards is free of it, so a card's title and address must always be available as text outside the picture.

Reduced motion, reduced transparency and higher contrast are respected. Text must hold at up to 1.5 times its size on phones.
