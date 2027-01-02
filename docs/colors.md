# Colors

How palettes are made and tried. The colors the extension wears now are in `src/card/palette.css`, `src/hub/hub.css` and, for what the graphics card draws, `src/hub/inks.ts`: the palette Herbarium, chosen on 2027-01-02 out of the twenty below. `tests/unit/oklch.test.ts` checks that they are the same.

## The color picker

"Colors" behind "..." of the demo page (`bun run hub`). Twenty palettes, both themes, and sliders for the ground, the controls, the words, the accent and the five folders; the whole collection changes at once. "Pick from screen" takes a color from any picture on the screen, "Copy colors" puts the palette into the clipboard. Each palette keeps its changes in this browser until "Reset".

- `playground/hub/colors.ts` is the panel, `palettes.ts` the palettes and how a few colors make all the others (`wearing`), `oklch.ts` the arithmetic.
- It is an internal tool and stays on the demo page: nothing in `src` refers to it, so it never gets into the extension. All it needs from there is `tint` of the hub and the numbers in `inks.ts`.
- The panel is plain grey on purpose, a colored frame changes how the colors beside it look.
- Not recolored: the red of deleting, the drawings in the sheet "Match to sites", the darkness behind a sheet.

## Rules for a palette

Herbarium and the last fourteen palettes follow them, and `tests/unit/oklch.test.ts` measures them. The five after the first were mixed by eye: the accents of Apricot, Pistachio and Museum drawer are too pale on the light ground.

| Rule | Measured | Why |
| --- | --- | --- |
| Ground, controls and words share one hue | by the recipe | People find pairs of a similar hue more harmonious, and like them more when their lightness differs [1]. Radix pairs a tinted grey with its accent [2] |
| The ground is calm | chroma under 0.035 | Color belongs to the cards. Our own choice, tried on the collection: at 0.04 a light ground looked like a pastel and argued with them |
| Controls are lighter than the ground in both themes | by more than 0.05 | On a dark ground what is nearer is brighter [3] |
| One accent, much clearer than the ground | chroma at least twice as high | A figure is liked more when its hue differs from the ground [1], and color used sparingly keeps its meaning [3] |
| The accent can be seen | at least 3 to 1 on ground and controls | WCAG 1.4.11 [4] |
| Words can be read | 7 to 1, quiet ones and those on the accent 4.5 to 1 | WCAG 1.4.3; Apple advises 7 to 1 for its own colors [3] |
| The dark theme is mixed apart | accents lighter; the strongest ones of the light theme get less chroma | Dark themes are not inversions [3]; saturated colors vibrate on a dark ground [5] |
| Folders differ | 0.08 apart in OKLab, 0.04 for the red-green blind, 0.05 from the ground | Likeable and easy to tell apart pull in opposite directions [6], so lightness differs along with hue. The numbers are ours. A folder always has its name too |
| Lightness is measured in OKLCH, never in HSL | | HSL calls yellow and blue equally light [7] |

There is little evidence for "complementary colors are harmonious" [1]: an opposite hue is good for the accent, not for the ground.

What science does not give: a formula for a beautiful palette. In [1] 48 people rated pairs of plain squares, and they agreed only in part. The palettes start from real things (a matchbox, celadon, a blueprint); their numbers are ours, not measured from the things themselves.

1. Schloss and Palmer, 2011, [Aesthetic response to color combinations](https://pmc.ncbi.nlm.nih.gov/articles/PMC3037488)
2. Radix, [Composing a palette](https://www.radix-ui.com/colors/docs/palette-composition/composing-a-palette)
3. Apple, [Color](https://developer.apple.com/design/human-interface-guidelines/color) and [Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode)
4. W3C, [Non-text contrast](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast)
5. Google, [Dark theme](https://m2.material.io/design/color/dark-theme)
6. Gramazio, Laidlaw and Schloss, 2017, [Colorgorical](https://connorgr.github.io/pdf/gramazio-2016-ccd.pdf); color blindness after Machado and others, 2009
7. Stripe, [Designing accessible color systems](https://stripe.com/blog/accessible-color-systems)
