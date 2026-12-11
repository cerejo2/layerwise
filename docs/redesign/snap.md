# Snap (`claude/design-snap`)

The landing page opens on a film: a part breaking because it was printed the way it was drawn.
Then it explains itself, and only then the site.

## The film (the first screen, about ten seconds, plays once)

A spool hanger (a recipe: plate, shank, fillets, bends, bar, tip, two M5 holes) is bolted under a
length of 2020 extrusion and holds a 1 kg spool of filament. Printed as drawn, its layers stack up
the shank and the spool pulls straight down.

1. A wide shot, the spool swaying on the bar; "A spool hanger, printed as drawn".
2. The camera closes in on the shank under the fillets: that layer turns milky (stress whitening,
   with crazes), the legend says the layers stack up and the spool pulls down.
3. A crack runs across the shank, along the layer; it lets go, in slow motion (the HUD says so),
   with a flash, a shake, chips thrown off the break.
4. The bottom piece and the spool fall, tilting; the spool hits the bench, bounces, kicks up dust
   and rolls towards you; the broken piece, still through the spool's hole, drops and swings round
   to hang from it. The stub rings on the extrusion.
5. "It let go along a layer", what happened in two sentences, "Show me why", "Watch it again".

Everything is a function of the film's clock (`intro.ts`), so the page can slow it, skip it,
scrub it and run it backwards. The pieces are the same recipe cut by Manifold at the layer that
fails; the break's face is painted by the shader as what's really inside: two walls and 20%
rectilinear infill, air between the lines.

## The story (pinned, scrolled)

1. **Look at the break**: the camera looks up at the stub's fracture face.
2. **Back to before it broke**: the film runs backwards with your scroll.
3. **The pull runs across the layers**: the layers in x-ray bands, the pull as an arrow.
4. **I tried N ways up**: the hook leaves the extrusion and lies on a textured PEI bed in the
   engine's pick; every pose the engine tried around it, as dots, bigger and brighter where it's
   stronger; the real numbers as drawn and my pick (support, height, load across the layers).
5. **Printed again, on its side**: the old hook goes, a hotend prints the new one layer by layer
   (the newest layer glows); its lines now run the length of the hook.
6. **Same part. It holds**: back on the extrusion, the spool back on it, the engine's reasons;
   drag the spool down and let go: it springs back.

## Then the site

How I'd do it with yours (three steps), what you take to the printer, privacy, three ways in, and
"Show me the part" with a file picker; files dropped anywhere open in the tool.

## Sets

`?v=studio` (orange PLA, kraft spool, white cyclorama) · `?v=workshop` (yellow PETG, black spool,
pegboard and a wooden bench, a warm lamp) · `?v=night` (translucent cyan PETG, magenta filament,
coloured rim lights).

## Honest numbers

The engine studies the hook live (the support, heights, load across the layers, the number of
poses and the time are measured here). The film is an illustration: no forces or breaking loads
are claimed. The spool is labelled 1 kg because that's what a spool holds.

## Files

`apps/web/src/snap/` (SnapLanding, Scene, stage, intro, story, hook, build, plastic, props, set,
looks, director, motion, variant), `apps/web/src/styles/snap.css`. `?at=4.1` (in dev) holds the
film at a second.

## Status

Done: the film, the six beats, three sets, phones, reduced motion (the broken still, the story as
stills, no autoplay). Left: sound for the snap, off by default.
