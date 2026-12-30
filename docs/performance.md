# Performance

The complaint (2026-12-26, Android phone): lag when cards scroll and when a card opens on a tap. The goal is no freezes, loading or lags, and no visible change from the still picture to the 3D card, with the same look.

## Done

- The bars' frosted glass is drawn in WebGL instead of `backdrop-filter`.
- Scrolling shifts places without laying out again. Sharp pictures are fetched ahead of the scroll, not while flying past, and uploaded one a frame.
- Fonts, materials and the live card's place are prepared in spare time; a card is prepared on hover or touch.
- The live card takes over from the tile, and gives back to it, in the still picture's pose and light.
- A slow graphics card gets fewer pixels only while things move; at rest everything is drawn in full.

## Measured, only in headless Chromium without a graphics card

- Longest block on the first opening, 390 px, processor slowed 4 times: 283 ms before, 41 ms after.
- Blurry large cards while scrolling, 1100 px: 22 to 56% before, about 1% after.
- JavaScript per scroll frame was already about 2 ms, so any gain in scrolling is on the graphics card and is not proven.

## Creating a card and browsing a collection (2026-12-29)

- The desk color uses a numeric key for each of the 343 color bins. Keep the original insertion order for ties. The two layers of the page share one pixel read. The first layer is copied to its canvas before the second pass changes the buffer.
- On the 16 wide and narrow JPEGs in the playground, desk color took 4.97 ms before and 0.48 ms after. Splitting the page took 21.29 ms before and 18.52 ms after. These are averages of per-image medians in headless Chromium, with 11 timed runs for color and five for splitting after two warmups. Color, tile data and both layer PNGs matched for every image. These timings cover only those two functions.
- The next card in the direction of travel starts preparing after the current card settles. It yields to a pending preview and skips the bake if the cached textures and the new card would exceed the texture budget. Opening or resizing a card no longer rewrites its stored picture.
- Export reads the database and builds the backup in a worker. The collection tab performs the same export if the worker is unavailable.
- A second pass on the same 16 screenshots measured 17.04 ms before and 12.45 ms after unrolling the RGB loop (five timed splits per image, average of medians). Both PNG layers and the tile lists matched exactly. Timings are local to that run.
- Snapshot readback uses a 64 KiB lookup table for color and alpha. A capture owns its buffers until the GPU finishes. One completed capture can be reused for 1.5 seconds at the same size.
- In a settled grid of at least 120 cards, drawing, texture selection and hit testing share a list around the viewport and predicted stop. A layout change invalidates it. An open pack uses the same window. Dragging and layout transitions still have the full list available.
- Missing thumbnails are queued by card. The collection loads the backup helpers and the page color reader on demand.

## Interaction and texture preparation (2026-12-29)

- A focused card can change without laying out the collection again. A search whose results may have changed still gets a full update. When the live canvas has taken over, the grid can keep its last frame while the card gains depth.
- In a pack, prioritize the sharp pictures at the destination. Previously the last cards in drawing order could take up all the slots, even when far offscreen. In a demo with 2,000 distinct picture keys at 1100 × 720, a jump of 24,000 px requested all four visible pictures, previously none. The settled frame checked 28 candidates instead of 2,000. Moving the pointer 20 times in the empty margin triggered zero grid frames, previously 20.
- In the same demo with 4× CPU throttling, alternating left and right at the top of the grid took 0.60 ms per key before and 0.12 ms after (median of 11 batches of 30 events). This measures synchronous event handling only.
- GPU fence polling can take longer than a 2 ms drawing budget even for four rows. Estimate the reporting delay on small strips and let the frame wait overlap the fence. Small CPU drawing steps can share a frame. A requested preview adopts the foreground budget, a replacement design cancels its predecessor, and the stored picture can wait for the live bake.
- In headless Chromium with SwiftShader, the median time for `Objects.prepare` at 420 × 500 went from 2,167 ms to 183 ms with small slices, and from 232 ms to 101 ms with normal slices. Each median covers three rounds of pearl, patch and foil, with one warmup per material before the small-slice runs. Each run created and freed a fresh object. The test excludes compilation at startup and time to display the card. Hardware GPU timings and frame rates remain unmeasured.

## Shared artwork and font loading (2026-12-30)

- The Chrome build went from 1,410,958 to 1,059,304 bytes before compression. The collection and overlay now use one copy of the artwork on disk. The next pass also shared the renderer and card UI, bringing the build to 954,412 bytes.
- In headless Chromium, loading all seven faces and tracing a short string at zero offset took 2.8 ms for “Example” (previously 4.5 ms) and 3.9 ms for “Пример ABC” (previously 4.3 ms). Each median covers 31 fresh loads after four warmups. These timings exclude GPU work and opening the card.
- All 1,858 glyph records matched the original fonts for widths, bounds and point coordinates. All 28 reference PNGs matched.
- After the second pass, quick save injected 39,730 bytes of scripts instead of about 522 kB. Opening a card also needs the renderer, so the scripts for a first visual opening grew by about 25 kB.
- A local smoke test in headless Chromium saved a card without the renderer, then loaded the renderer and opened and closed the saved card on the same page. On a minimal page with a prepared JPEG, the median time to evaluate the reader and overlay and make the card went from 3.0 ms before both passes to 2.8 ms (19 samples per build). This excludes extension calls, screenshot capture and storage.

## Shader size and color sampling (2026-12-30)

- The third pass brought the Chrome build to 918,164 bytes. On a fresh page, showing a card injects 518,089 bytes (originally 522,147, then 547,661). Quick save injects 39,304 bytes. These counts include the page reader and exclude screenshot data.
- The build removes comments and redundant spaces inside GLSL templates. All 53 shader strings retained the same tokens and all 28 reference PNGs matched.
- The page and its picture regions reuse a 72 KiB histogram and key buffer per read. Sorting only the occupied keys preserves the original tie order. In headless Chromium, the mean of median times for reading colors dropped from 0.38 to 0.19 ms per portrait. Each of 16 JPEGs was sampled with all nine portrait layouts, five timed batches per image after two warmups. All 144 results matched.
- Keep the full-size canvas copy before downsampling. Directly scaling the bitmap gave different pixels under SwiftShader.

## Glyph packing and title layout (2026-12-30)

- The fourth pass brought the Chrome build to 898,285 bytes and the scripts for a first visual opening to 498,210 bytes. Quick save stayed at 39,304 bytes.
- Store a bound in half units only if decoding reproduces the exact original number. Other bounds retain their float64 values. Point flags are grouped at the end of each glyph to compress better. All 1,858 glyphs and paths matched the preceding build.
- Candidate line breaks no longer allocate arrays of glyph positions. In headless Chromium, 1,400 layout calls for a nine-word title (200 rounds across seven faces) took 7.7 ms instead of 12.4 ms, median of 39 batches after six warmups. This excludes drawing. All 1,386 comparisons of title dimensions and all 28 reference PNGs matched.

## Next

- Run "Speed test" behind "..." on the hub's demo page (`bun run hub`) on a real Mac and a phone. It takes about 20 s and shows frame rate, late frames and time to 3D.
- If it still lags, look at the light shader (depth ray, shading) and the 3 s drift after a card opens.
