# Cards: designs, creation, menu

## Taste

- Recognisable crafted things win: a circuit board, a retro computer, graffiti, embroidery, watercolour, a receipt, a postage stamp. New designs should be things with a subject and a world of their own, not one more surface.
- Flat vector abstractions were rejected. So were all natural materials, layered paper, the city map, the pocket screen and the instant photo with a flower. Chrome was removed for now because of its content: the content of a card matters as much as its material.
- Captions are readable, in lettering that matches the card.
- No details that were not asked for.

## Designs

Keys in the code: `engraving`, `pearl`, `tile` (ceramics, neutral), `patch` (embroidery), `enamel`, `foil` (hologram), `water` (watercolour mountains), `receipt` (QR code to the page), `glass` (glass blocks), `screen` (retro computer), `insert` (gum insert in the manner of Turbo, vertical), `board` (circuit board), `graffiti` (a piece of a painted wall), `neon` (the sign of a bar at night).

- Names and setting labels are in `src/engine/cards.ts` (labels up to 15 characters), print is in `scenes.ts`.
- Depth: the light shader follows the ray from the eye to the front, relief, side or hole. `deep` of a material holds its lowest and highest point, thickness and widening downwards; `bend` curls papers. This costs 1.3 to 3 times more per frame in a software renderer.
- Graffiti (`src/engine/graffiti.ts`): the name is the piece, pictures and panels are patches of older paint, the number of tags is a setting, the address is the signature. The wall is bare brick, painted brick or concrete. Neither a broken edge nor a perfectly smooth one looked right: whole courses meet the edges, every brick ends a little further out or in, joints stand back, the arris has lost its paint; concrete keeps a straight cut that has crumbled in places and shows gravel. The letters are always the same fat rounded throw-up: blockbuster, wildstyle, tag and stencil were tried and left out, so there is no choice of letters.
- Neon (`src/engine/neon.ts`): the name in letters of thick coloured glass with a burning tube inside, a double frame of thin bare tubes in a second gas, and a backing that catches the light. No animation. It took four versions: a dark box with rain and a city was too much cyberpunk; a brick wall with a picture, a ring of lamps, an arrow and switching parts was too much in one card; a lone word on a dark plate was too little. The word stays the brightest thing on the card.
  - Frame: stepped corners as in Art Deco, round, or none; the address stands in paint in a gap of its lower side. Lines of light above and below the word, one for every heading, three to five, as many as there is room for. Electrodes, clips and four screws.
  - Backing: ribbed metal, glazed tiles or old enamel with chips and rust. Its colour is a deep tone of the frame's gas, ribs and tiles mirror the tubes.
  - The alphabet is our own (`LETTERS`: strokes of one width, Latin, Cyrillic, figures): the glass is a wide stroke, the tube a narrow one along the same line, with electrodes at its ends. A letter it lacks is left out; if nothing is left, the address is written.
  - Real signs looked at: Moulin Rouge, Dot's Flowers and the Motel sign in the Neon Museum in Las Vegas, the Portland Oregon sign, a pharmacy in red capitals (Pallas Apotheke), Sarenka and Hotel in the Neon Museum in Warsaw. What they share: one word in one gas, letters with a body, and the light falling on a dark surface.
  - Two gases: the letters get the first of the site's three colours that is not grey, at its clearest, the frame the next one that differs enough, otherwise a colour from the other side of the wheel. A grey page gets the red of neon. Red and orange burn yellow in the middle, the rest nearly white.
- Lean: an open card turns about 15° when the pointer is at its edge (`REACH` in `stage.ts`), a tile in the collection leans by `TILT` in `hub.ts`. The light follows only part of the way (`glow` in `objects.ts`), otherwise a hologram loses its rainbow.
- Dark sites are painted at night; on the insert the site's name takes the place of the gum's name, and cm³, HP and km/h stand for the page's area, number of items and length.

## Variants

- An automatic card (seed 0) takes one of 3 to 5 composed looks of its material (`VARIANTS` in `src/engine/cards.ts`), and so does a material chosen by hand (`wear`). The page picks it by its address, so it always gets the same one; `likes` makes some more likely for its kind of letters and for round or square corners. Colors still come from the site. Shuffle is not limited to them.
- Every variant was looked at on six sites. Left out or changed: whatever covers the name (a postmark, rust, chipped paint), print too pale to read, a lone neon word, and twins that look the same in the grid. About half of the watercolors and circuit boards keep the colors of their site.

## Creation and menu

- The card forms in about 1.3 s, each material in its own way. The page takes a breath, is pulled together with a slight roll, smaller than the card will be, comes up to the eye while the material spreads, and drops on the desk at 0.9 s (`beat` in `stage.ts`); a wave of light in the card's colour runs over the desk and the card sways. The way back has none of this.
- While the pointer is on a control (the buttons, the menu) the card lies straight; it leans only after a pointer that is over it or around it.
- A new card has an apricot "Okay, save it" under it, also while the menu is open beside it (not on a phone). Pressed, the card draws back for 0.15 s, then is thrown to the right and up through the edge of the window, to where the icons are, with a roll, a trail and a flash of its colour at the edge, 0.78 s in all (`course` in `view.ts`). At that flash the extension's icon shows "+1" in the same colour for 1.2 s (`caught` in `background.ts`). The page under it must not move. With reduced motion everything just fades.
- Left of that button, in the same row as wide as the card, is a quiet field "Add a note". It does not take the focus. Enter in it goes on to the button, Escape leaves only the field, and closing the card drops the note. On a narrow window it is out of sight while the menu is open, and keeps its text.
- A press on the front of a card does nothing but is answered, on a site and in the collection: the body gives way under the finger and springs back, and the material does what such a thing would. Lines of an engraving tremble, colors run over the nacre, one tile goes down and the rest knock, stitches sink, enamel hums with a glint, foil opens a rainbow, wet paint ripples and dries, thermal paper keeps a fingerprint for two seconds, glass blocks light up one after another, the tube loses its picture, gum blows a bubble, a signal runs along the copper, a can sprays, a neon tube flickers. In the collection the same press also turns the card over, so there the answer is seen for as long as the front is. With reduced motion there is only a soft light under the finger.
- Otherwise only the card is visible. Small buttons appear on hover and open the menu. No permanent side panel or bottom buttons.
- Another version, another material and a step back form over the old card by the material's own motion, about 0.5 s, without a turn (only the gum insert turns). Sliders and colours change at once.
- No locks in the menu, they overloaded it. Changes made by hand survive "Shuffle" quietly; "Original" lets them go.
- Words and percentages in the menu show only on hover, drag or focus.
- `src/card/assets/previews.webp` holds ready-made menu pictures. All but graffiti and neon still show the look from before real depth; redo them when materials change.
- Raise "Version N" in `playground/index.html` with every update of the prototype page.
