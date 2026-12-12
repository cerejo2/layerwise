# Layerwise design system (v3)

> Tokens, voice and rules. Screens, components and motion come in Phase 6, after the 1b design gate (WORKFLOW §5.5).
> Implementation: [`apps/web/src/styles/tokens.css`](../apps/web/src/styles/tokens.css) and [`index.css`](../apps/web/src/styles/index.css).

## Where it came from

- **v0 (2026-12-06):** generated with `/ui-ux-pro-max:ui-ux-pro-max`: dark-first, orange accent, IBM Plex Sans + JetBrains Mono, self-hosted fonts.
- **v1 (2026-12-07):** an `/unslop:unslop` pass. The v0 screens had the usual template tells: Tailwind's navy slate on every surface, an uppercase tracked eyebrow, a glowing button that jumped on hover, glassy panels with big shadows, a decorative grid behind the page, a rainbow heatmap, and the same orange meaning both "the action" and "this face is a problem". v1 keeps the brand (orange, the layers logo, Plex) and fixes the rest.

## Direction

| | |
|---|---|
| **Product** | A browser tool that asks makers what a 3D-printed part is for, then tells them which way up to print it, with what settings, and why |
| **Character** | Seasoned, close, straight-talking: a friend who has printed a lot and tells you the trade-off without fuss |
| **World** | A workshop at night: the dark textured bed, the hot nozzle, layer lines catching a low light |
| **Moments** | The part on the bed: plastic grey, overhangs in red, the support it would need in teal, turning to its best side. Second, the score map, which goes from the dark ramp up to the nozzle's orange where the best poses are |
| **Signature** | Readouts: every measurement is set like the printer's own display, in JetBrains Mono with tabular figures and the unit in the muted role (`40 × 25 × 10 mm`, `1.8 cm³`, `−38%`) |

The chrome stays quiet so the part is the brightest thing on the screen.

## Voice

**Layerwise speaks in the first person, to you.** It's the friend at the bench, not a product describing itself.

| Do | Don't |
|---|---|
| Diz-me para que serve a peça / Tell me what the part is for | Diz-lhe para que serve a peça / Tell it what the part is for |
| Testei 211 orientações em 38 ms / Tried 211 orientations in 38 ms | 211 orientations were evaluated |
| Já a tinhas bem: esta é a melhor posição / You had it right: this is already the best way up | The original orientation is optimal |
| Não me disseste a carga, por isso assumi… / You didn't tell me the load, so I assumed… | Load direction: default |
| Assenta numa aresta: põe-lhe um brim / Rests on an edge: give it a brim | Warning: unstable base! |

- **PT-PT, "tu".** EN uses plain "you". Both say the same thing; neither copies the other's sentence structure.
- **Say what it costs.** Every recommendation names its price ("precisa de 1,8 cm³ de suporte: é o preço deste objetivo"). Guesses are owned ("assumi").
- **Short and concrete.** Nouns from the workshop (bed, layers, brim, supports), numbers with units.
- **No exclamation marks, no hype** (no "magic", "seamless", "AI-powered"), no emoji in the interface.
- **Punctuation:** headlines, labels, buttons, captions and one-sentence notes end without a full stop. Text of two or more sentences keeps them.
- **Docs and meta** (README, store pages) quote the slogan in the app's voice and describe the project in the third person.

## Colour tokens

One warm ramp for every surface, three text roles, one accent: the orange of the PLA the landing's hook is printed in, as a **fill** (with dark text on it) and a deeper **ink** of it for text and outlines. Contrast checked with the WCAG formula (AA = 4.5:1 for text, 3:1 for controls). Dark is the Workshop, light the Studio (v3, below).

| Token (Tailwind) | Dark | Light | Use | Contrast on `bg` (dark / light) |
|------------------|------|-------|-----|---------------------------------|
| `bg` | `#13110F` | `#E8E4DD` | Page | |
| `viewport` | `#0D0C0A` | `#DDD8CF` | 3D canvas background | |
| `surface` | `#1A1714` | `#F4F1EC` | Panels | |
| `surface-2` | `#24201C` | `#ECE8E1` | Raised: selected cards, active chips, info boxes | |
| `border` | `fg` at 9% | `fg` at 12% | Hairlines | |
| `border-strong` | `#756D63` | `#7C766D` | Form fields, controls | 3.7 / 3.6 |
| `fg` | `#F2ECE4` | `#151413` | Primary text | 16.1 / 14.5 |
| `fg-muted` | `#A39A8E` | `#57524B` | Secondary text | 6.8 / 6.1 |
| `fg-subtle` | `#8F877C` | `#67615A` | Meta and captions only | 5.3 / 4.8 |
| `accent` | `#FF5A1F` | `#E04A10` | Fills: the main action, selection, bars, the best result | 6.0 / 3.2 |
| `accent-ink` | `#FF6A33` | `#A8380A` | Orange text and outlines (the "Best" tag, selected cards, links) | 6.6 / 5.1 |
| `on-accent` | `#151413` | `#151413` | Text on accent | 5.9 / 4.5 |
| `success` | `#4CC38A` | `#17703D` | What a pose gains; the holes repair closed (the pulse in the 3D view) | 8.5 / 4.8 |
| `info` | `#56B6C9` | `#0D6E88` | Load direction | 8.0 / 4.6 |
| `warning` | `#E5A33B` | `#A14A07` | What a pose costs | 8.6 / 4.7 |
| `danger` | `#F2666A` | `#B42318` | Errors; "breaks" on the landing | 6.2 / 5.2 |
| `ring` | `#F2ECE4` | `#151413` | Focus outline (visible over 3D) | 16.1 / 14.5 |

On paper the orange fill is a shade deeper than the hook's plastic so a selected chip still stands 3:1 off the page. On `surface-2` every text role still reaches 4.5:1.

**Score map** (`--lw-heat-0..4`), worse → better: dark `#45403B → #5A4A3D → #8A5A37 → #C45A2A → #FF5A1F`, light `#D3CDC4 → #CFB29B → #D98A55 → #E2622A → #E04A10`. One hue family, so "better" reads as "hotter" without a rainbow. Never the only signal: the top picks are ringed and numbered.

**3D view** (three.js reads these at runtime through `useCssVars`, so the scene follows the theme):

| Token | Dark | Light | Use |
| --- | --- | --- | --- |
| `--lw-part` | `#D4D1CB` | `#A8A49D` | The part's plastic |
| `--lw-overhang` | `#E5484D` | `#DC2626` | Faces that need support. Red, as in most slicers, so orange only ever means "action" or "best" |
| `--lw-support` | `#0E7490` | `#0891B2` | Support the engine measured, drawn under the overhangs |
| `--lw-cut` | `#A0704A` | `#B9773F` | Faces a split leaves and the dowels that join them: the inside of the plastic, a muted tan that is neither the accent nor a warning |
| `--lw-bed-cell` / `--lw-bed-section` | `#24211E` / `#48433E` | `#D3CEC5` / `#A39D94` | Print-bed grid, 10 mm / 50 mm |

Overhang, support and cut faces always come with a text legend in the view.

## Type

| Role | Font | Notes |
|------|------|-------|
| Page titles, the name, the main calls (v3) | Big Shoulders Display (variable), 800 titles, 700 buttons | Upper case, condensed, leading 0.86–0.92 (`.lw-title`, `.lw-btn--lg`, `.sn-display`). Only these: never body text or small labels |
| Body, UI | IBM Plex Sans 400/500 (600 only for rare emphasis) | Hierarchy from size and colour, not weight. Sentence case |
| Readouts (the signature) | JetBrains Mono (variable) | `font-mono tabular`, unit in `fg-subtle` |

Sizes: 12 meta, 14 body and controls, 16 lead, 32–48 page titles in the display face; the landing's headline up to 90 px.

## Shape, depth, motion

| Token | Value | Use |
|-------|-------|-----|
| `rounded-sm/md/lg/xl` | 2 / 3 / 4 / 6 px | Square-ish, like a print off the bed (v3): buttons and tags / controls / cards and panels / large panels. Never pills |
| `shadow-panel` | dark: a 3% inset top highlight; light: `0 1px 2px` at 5% | Depth on dark comes from surface steps and hairlines, not shadows. No glows anywhere |
| `--lw-dur-instant/fast/base/slow/hero` | 100 / 160 / 260 / 480 / 900 ms | Press / hover / panel / model / before → after |
| `ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Every UI transition |
| `ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | Part and camera moves in the 3D view |
| `ease-in` | `cubic-bezier(0.7, 0, 0.84, 0)` | Things leaving (exits faster than entries) |

With `prefers-reduced-motion: reduce`, every duration token becomes `0ms` and CSS transitions are cut. GSAP timelines (Phase 6) must also branch with `gsap.matchMedia()`.

## Rules

From the ui-ux-pro-max checklist (v0):

- Contrast 4.5:1 for text, 3:1 for controls; visible focus everywhere, including over the canvas.
- Touch targets at least 44×44 px (`h-11 min-w-11`).
- SVG icons only, one set, one stroke. Icon-only buttons get an `aria-label`.
- Meaning is never carried by colour alone (heatmap rings and numbers, a check or warning icon next to each reason).
- No raw hex in components: tokens only.
- Responsive check at 375, 768, 1024 and 1440 px, plus the 1366×768 reference laptop.

From the unslop pass (v1), checked on every screen before a UI phase closes (WORKFLOW §5.5):

- Spacing on the 4 px scale; equal things get equal sizes; space inside a group is smaller than between groups.
- No hue gradients, gradient text, glows, coloured shadows, blobs, glass panels or decorative grids. The 3D bed grid is the only grid.
- One accent, used for the main action, the selection and the best result. Nothing else is orange.
- Hover is a colour or surface step; press is a tiny scale down. No `transition-all`, no `hover:scale`, nothing that moves more than a few pixels, no loops on things that aren't live.
- Badges are quiet text; counts and meta are mono and muted.
- Copy follows the voice above.
- Template check: swap "Layerwise" for another product's name. If the screen still fits, push the voice, the moment or the signature harder.

**Phase 6 pass (2026-12-10),** over the screens and motion added in Phase 6 (the drop zone, the waits, the AI's steps, the Showroom, the sign-in page, the 3D moments): two things were orange that aren't the action, the selection or the best. The repair pulse is now `success` (what was fixed), and the sweep over the AI's views is the foreground at 16%. The nozzle in the loading graphic stays orange: it is the logo's layers, printing. The rest passed: the 4 px scale, equal cards at equal sizes, no gradients of hue, glows, glass or decorative grids, hover as a colour step, quiet badges, the voice. The loops that remain are live (a wait, the AI looking) or asked for by §5.3 and §5.4 (a part spinning while you point at it, the sign-in page's three parts).

## v2: the landing as a print, the PC first (2026-12-11)

The owner asked for the landing page, and then the whole site, to be astonishing: out-of-the-box buttons and backgrounds, 3D you can play with, easter eggs, something to touch or watch at every moment, at the level of detail of antigravity.google. A council of five advisors (2026-12-11) agreed on how to do that without turning into the generic: **the engine is the toy, and every effect comes from printing.** The owner then set the focus: **the computer first**; phones get a simpler version that still works, and the desktop extras are not even downloaded there.

What changes from v1:

- **Effects come from printing:** layers building bottom-up in steps, the nozzle, the bed, the infill, the walls, the skirt, supports, a layer shift, a print coming off the bed. The template check now covers effects too: if an effect would fit another product's site (a particle swirl, a glowing blob, a generic cursor trail), it's out.
- **Backgrounds may move, if they are print data** at a scale you can read: the bed grid, the infill the engine recommends, the walls, the skirt around a part. They may answer the pointer on a computer. Still banned: hue gradients, gradient text, glows, glass, blobs, coloured shadows.
- **The pointer and the keyboard are part of the page on a computer** (`(hover: hover) and (pointer: fine)`): the cursor can become the nozzle, buttons can lean towards it, keys can be G-code. Each has a plain fallback: on a phone the page works by touch, and with reduced motion everything is still.
- **The landing shows a still of the part at once;** WebGL starts at the first pointer, scroll, touch or key, so the first screen is never a black wait.
- **Anything that moves by itself for more than 5 s can be paused** (WCAG 2.2.2): the pause in the landing's Z rail, or M84.
- **Numbers say what they are:** measured on your device, worked out by the engine, or my estimate.
- **One button for the whole site** (`components/button.ts`, `.lw-btn` in index.css): on hover the colour prints in from the bottom, six layers in steps with a faint line between them, and unprints the same way; a press squashes a little; on a touch screen the fill prints on press. Primary is the accent; secondary is outlined and prints `surface-2`; ghost is text that steps to `fg`; danger is the danger colour. This replaces v1's "hover is a colour step" for buttons: it is still a colour step, delivered the way a printer would.

## v3: the Snap theme, calm (2026-12-12)

The owner picked Snap for the landing (a council of five weighed it against Molten and Toybox) and asked for the rest of the site to take its theme, calmly. The landing is where things move; every other page is still.

- **Two sets, one per theme.** Dark is the Workshop (warm near-black, a lamp's warmth in the greys, a pegboard and a wooden bench on the landing); light is the Studio (a paper cyclorama). The landing's 3D follows the site's theme; its own set switcher is gone.
- **One orange, the hook's PLA:** `accent` is a fill with dark text on it, `accent-ink` its deeper shade for text and outlines (the table above). Nothing else is orange.
- **The display face** for page titles, the name in the header and a page's main call (`.lw-title`, `.lw-btn--lg`); body and UI stay Plex Sans, readouts JetBrains Mono.
- **Square and flat:** radii of 2 to 6 px; buttons are a hairline or a fill that prints in from the bottom in six steps on hover, a pixel down when pressed. v2's leaning towards the pointer, the sheen and the slab's edge are gone, and so are the cards that leaned.
- **The page behind** every screen but the tool is the landing's set, still: a soft light on the cove (`.lw-cove`, `components/Backdrop.tsx`). v2's moving filament field is gone, and the reading pages have the same backdrop.
- **The landing** (`apps/web/src/snap/`, `docs/redesign/snap.md`): the headline and the call are on screen from the first frame; the film plays on a first visit; its numbers come from the engine at build time, and the break is labelled a simulation.

What v2 introduced and v3 keeps: effects come from printing (the fill that prints in, the layers, the bed), numbers say what they are (measured, worked out by the engine, or my estimate), anything that moves by itself can be stopped or skipped.

*The unslop rules are adapted from unslop by Damir Sokolovsky ([@heydamir](https://x.com/heydamir)), CC BY 4.0.*
