# Blueprint (`claude/design-blueprint`)

The landing page as a set of engineering drawings: the most "engineer" of the five. Where the
others light the parts, this one draws them.

## What is on the page

1. **Sheet 1, general arrangement.** The NEMA 17 mount as an isometric line drawing: visible
   edges in ink, hidden edges dashed, the faces filled with paper so they hide what's behind them,
   and its overall dimensions with arrows and the size in mm. The edges draw themselves in the
   first time you see them; drag the drawing to turn it. A title block, zone letters and numbers in
   the margin, a double border.
2. **Sheet 2, orientation study.** Four views of the same part, from the engine's real study: as
   drawn, the two runners-up and my pick (stamped "Selected"); faces that would print on air are
   hatched in the markup colour; support, height and load across the layers under each; the
   reasons numbered.
3. **Sheet 3, parts list.** A bill of materials of the eight showpieces; the row you point at (or
   focus) is drawn in third-angle views: top, isometric (turnable, dimensioned), front and side.
4. **Sheet 4, notes and deliverables.** Privacy as the drawing's general notes, the deliverables
   and the three ways in as tables.
5. **The approval.** A stamp, "Show me the part", and a dashed drop zone for your own drawing.

On a computer the pointer is a crosshair across the whole page that reads out where it is on the
sheet in millimetres (at 96 dpi).

## Papers

`?v=cyanotype` (white lines on Prussian blue, yellow markup) · `?v=drafting` (black ink, red
pencil, a non-photo-blue grid) · `?v=cad` (a dark screen, cyan edges, yellow dimensions, magenta
markup).

## Files

`apps/web/src/blueprint/` (BlueprintLanding, Drawing, variant), `apps/web/src/styles/blueprint.css`.
One WebGL canvas draws every view (drei's `View`).

## Status

Done: four sheets and the approval, three papers, reduced motion (drawings shown whole), phones
(the sheets stack). Left: the crosshair could snap to the drawings' corners.
