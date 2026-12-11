# Molten (`claude/design-molten`)

A foundry at night. One WebGL scene behind the whole landing page; hot plastic is the only light.

## What is on the page

1. **The first screen.** A NEMA 17 motor mount (a showpiece recipe, built with Manifold in the
   engine worker) prints live on a textured bed: the newest layer glows white-hot and cools as the
   cut rises, the cap shows the infill, a nozzle rasters over it. The live readout gives Z and the
   layer count as it goes. Heavy Archivo type, the second line in outline; the letters under the
   pointer squeeze and thin out, as if the nozzle pressed them.
2. **The study (pinned).** The engine studies the same mount for real on the visitor's computer:
   as drawn (overhangs blush red, the belt's pull across the layers), every way up (the part
   tumbles, the counter runs to the number of poses tried), my pick (printed again, scrubbed by the
   scroll, with the engine's reasons).
3. **The ring.** Eight showpieces print themselves in as you arrive; drag anywhere to turn the ring,
   or the arrows. The front one is named, with what makes it hard, and opens in the tool via #make=.
4. **What you take to the printer**: cards that tilt and heat where the pointer is.
5. **Privacy**: each word comes out hot and cools as you read on.
6. **Three ways in**: rows that fill with heat from the bottom in steps and run as a marquee.
7. **The last screen**: a diagrid lamp shade prints behind "Show me the part", scrubbed by scroll.

Everywhere: the pointer lays a bead of filament that cools (filament.ts), and lights the layer
lines like a raking lamp; drag anywhere (not on a control) to turn the bed, with momentum.

## Moods

`?v=ember` (matte PLA, orange heat) · `?v=chrome` (polished, blue-white heat) · `?v=silk`
(two-tone silk PLA, magenta heat). Switcher in the header; one chip that cycles on small screens.

## Files

`apps/web/src/molten/` (MoltenLanding, Scene, foundry, partMaterial, bedMaterial, filament, motion,
director, variant), `apps/web/src/styles/molten.css`, `apps/web/src/showpieces/` (shared).
`?nofx` turns the bloom off, for a slow GPU.

## Status

Done: all seven sections, three moods, reduced motion (prints shown finished, no Lenis, no
filament), phone layout. Left: a poster still for the hero before WebGL starts; a GPU budget pass.
