# Snap: the landing page (`apps/web/src/snap/`)

Picked on 2026-12-12 from the redesign branches (see PLAN.md) and made the site's root. The landing
says what Layerwise does in one line, then shows it on film: a part breaking because it was printed
the way it was drawn. Then it explains itself, lets you try, and only then the site.

## The first screen

From the first frame: the headline (**Which way up you print it decides if it holds**), free,
nothing to install, the slicers it opens in, and Open a part in the header (on a phone too). The
3D comes after the first paint and fades in on its first frame; until then the page is the set's
colour, with the words on it.

## The film (about ten seconds, a first visit only)

A slim spool hanger, the kind people print for their filament (a recipe: a plate bolted under a
2020 extrusion with two M3 bolts, a 5 × 6 mm shank, 8 mm fillets, two bends, the bar, a rounded
tip), holds a 1 kg spool. Printed as drawn, its layers stack up the shank, and the spool pulls
straight down, 60 mm out.

1. A wide shot, the spool swaying on the bar; "A spool hanger, printed as drawn".
2. The camera closes in on the shank under the fillets; the headline steps back. That layer turns
   milky (stress whitening, with crazes); the legend says the layers stack up and the spool pulls
   down. The HUD says **Simulation**, and slow motion when it slows.
3. A crack runs across the shank, along the layer; it lets go, with a flash, a shake, chips.
4. The bottom piece and the spool fall; the spool hits the bench, bounces, kicks up dust and
   rolls towards you; the broken piece swings round to hang from it. The stub rings.
5. "It let go along a layer", why in two sentences, Show me why, Open a part.

The film is a function of its clock (`intro.ts`), so the page can slow it, skip it, scrub it and
run it backwards. It plays once: after that (`localStorage` `lw-snap-seen`) the page opens on its
last frame, and Watch it again brings it back. Reduced motion: the last frame, no autoplay.

## The story (pinned, scrolled)

1. **Look at the break**: the stub's fracture face, painted as what's inside a print: two walls
   and 20% rectilinear infill, air between the lines.
2. **Back to before it broke**: the film runs backwards with your scroll.
3. **The pull runs across the layers**: the layers in x-ray bands, the pull as an arrow, and my
   estimate of the stress (below).
4. **I tried 206 ways up**: the hook lies on a PEI bed the way the engine would print it; every
   pose it tried is a dot where that pose's top would point, bigger and brighter where it's
   stronger, the pick at the top; the real numbers as drawn and my pick.
5. **Printed again, on its side**: a hotend prints it layer by layer; the newest layers are still
   wet (glossy, not glowing: PLA at 210 °C doesn't glow).
6. **Same part. It holds**: back on the extrusion, the spool back on it, the engine's reasons;
   drag the spool down and let go.

## Your turn

A fresh hook on its own bed along the bench, its layers in two tones and the spool's pull as an
arrow down onto its bar. Three ways up first: **as drawn** (breaks), **leaning 48°** ("de bico",
the best of the poses leaning it 40–50°) and **my pick** (on its side); a slider through all 206
from best to worst; or a click on any dot round it, which turns the hook so that dot is on top.
Drag to walk round the bed. For each: whether it holds and with how much to spare, how the pull
meets the layers, the strength there against the stress, support, height, its rank for the job.
`yours.ts` (tested) holds the rules; `YourTurn.tsx` the panel.

Why not lean it? For this hook, on its side already puts the pull along every layer. Leaning it
48° crosses the layers at an angle: it would hold (40 against 29 MPa) with less to spare, and it
stands 17 times taller (104 against 6 mm). Leaning pays off when a part is pulled two ways at
once; the engine tries those poses every time and picks one when it wins.

## Honest numbers

- `pnpm showroom` runs the real engine on the hook (`film.ts`) and saves the study in `film.json`
  (every pose: its rating for strength in PLA, support, height, how much of the pull crosses the
  layers) and the hook, whole and in its two pieces, in `meshes.json`. `film.test.ts` fails when
  they go stale. The page loads neither Manifold nor the engine.
- The stress is my estimate, labelled as such: σ = 6·F·L / (t·w²) with F = 1.25 kg × g, L = 60 mm,
  a 6 × 5 mm section: about 29 MPa where the shank bends. The strength there is Tsai-Hill with
  typical PLA (50 MPa along the layers, 25 across, 30 shear), the same numbers the engine's
  strength check uses. As drawn: 25 < 29, it breaks; on its side: 50 > 29, it holds (1.7×).
  `hook.test.ts` checks that the lesson holds.
- The break is a simulation and the HUD says so.

## Sets

The 3D follows the site's theme: **Studio** when light (orange PLA, a kraft spool, a paper
cyclorama) and **Workshop** when dark (the same hook, a black spool, a pegboard and a wooden bench
under a warm lamp). Colours from `styles/snap.css`, which takes the words' colours from the site's
tokens; numbers from `looks.ts`.

## Files

`SnapLanding.tsx` (the page), `SnapHeader.tsx`, `YourTurn.tsx`, `Scene.tsx` (the canvas, the
pointer in your turn), `stage.ts` (the 3D), `intro.ts` (the break), `clock.ts`, `dims.ts`,
`story.ts`, `yours.ts`, `hook.ts` (the recipe, the estimate), `film.ts` + `filmData.ts` (the
saved study), `plastic.ts`, `props.ts`, `set.ts`, `looks.ts`, `director.ts`, `motion.ts`. `?at=4.1`
(in dev) holds the film at a second.

## Left

Sound for the snap, off by default.
