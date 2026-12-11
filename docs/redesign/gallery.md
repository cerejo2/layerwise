# Gallery (`claude/design-gallery`)

The parts as a collection on an endless wall. Where Molten is a film and Toybox a toy, Gallery is
a museum: editorial serif type, catalogue numbers, frames, and nothing moving that you didn't move.

## What is on the page

- **The wall.** One screen, no scroll: drag in any direction (mouse, touch, a trackpad's two
  fingers, the wheel, the arrow keys), with momentum; the wall steps back a little while it moves
  fast, like a camera pulling out. The title hangs at the origin, two frames wide; around it the 28
  pieces (8 showpieces and the engine's 20 test parts) in their frames, numbered "No. 01" to
  "No. 28", turning slowly, and cards of words between them (what you take to the printer, your
  file stays here, three ways in). The coordinates of where you are sit in the corner; "Back to
  the title" appears once you've wandered.
- **The plate.** Click a part (or pick it from the Index): the wall steps back, the part comes
  forward large, the engine studies it on the spot (strength when it carries a load, a balance
  otherwise), and the part turns from how it was drawn to my pick while the table fills in: support,
  height and load across the layers, as drawn and my pick, the reasons, and how many ways I tried
  in how many ms. "Open it in the tool" (#try= for a test part, #make= for a showpiece).
- One WebGL canvas (an orthographic camera in CSS pixels) draws every visible part exactly in its
  frame; the frames, labels and words are HTML.

## Rooms

`?v=museum` (plaster casts on warm white, faint layer lines) · `?v=noir` (dark casts lit from
above, a gold rim) · `?v=riso` (two fluorescent inks in halftone, a little out of register, the
headline misregistered too).

## Files

`apps/web/src/gallery/` (GalleryLanding, stage, items, study, variant), `apps/web/src/styles/gallery.css`.

## Status

Done: the wall, the plates, the index, three rooms, keyboard, phone (seen from further back).
Left: focus moving to the plate's dialog and back to the frame on close.
