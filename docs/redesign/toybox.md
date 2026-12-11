# Toybox (`claude/design-toybox`)

Printed parts as toys: bright plastic, thick ink outlines, hard offset shadows, things to grab,
throw, peel and drop. Light where Molten is dark; flat stickers where Molten is cinematic.

## What is on the page

1. **The toy box.** Real rigid-body physics (cannon-es, boxes and cylinders for the parts): the
   eight showpieces tumble onto the bed in pastel plastic with soft shadows. Grab one and throw it;
   click the floor to drop another there; "Shake the box" makes everything jump. The headline's
   words are stickers you can pull off; they spring back.
2. **A band of tape** with the filaments and numbers, slanted, running.
3. **Watch me choose, as a comic strip.** Three panels you can drag around: as drawn (a toon render
   with overhangs in red), every way up (a slot machine that spins the part through every pose the
   engine really tried, slowing onto my pick, the counter running), my pick (with the engine's
   reasons as tags). All drawn by `toon.ts`, a small software renderer on a 2D canvas.
4. **The sticker board.** The eight showpieces as toon stickers on a dotted cutting mat: drag them
   anywhere, tap one to read about it and open it in the tool; "Tidy up" puts them back.
5. Output cards in the palette, a privacy speech bubble with a turning "Stays here" badge, three
   chunky ways in, and a cardboard box whose flaps open when you bring a file to it.

## Palettes

`?v=candy` (pastel PLA on cream) · `?v=pop` (saturated on electric blue) · `?v=bauhaus`
(primaries on paper, square corners). Switcher in the header; one chip that cycles on phones.

## Files

`apps/web/src/toybox/` (ToyLanding, ToyScene, world, toon, Sticker, Reel, tones, variant),
`apps/web/src/styles/toybox.css`, `apps/web/src/showpieces/` (shared). Motion for React
(`motion/react`) runs the springs and every drag.

## Status

Done: all sections, three palettes, reduced motion (the pile shown settled, no springs on entry,
the reel shows my pick), phone layout. Left: a still of the pile before WebGL starts.
