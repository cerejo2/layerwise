# Redesign night: five directions, one branch each

The owner asked (2026-12-11) for several branches, each with a landing page that looks nothing like
the others: animated, 3D, interactive backgrounds, things to drag everywhere, built to catch the eye.
Each branch is one direction with **2 or 3 style variants** you switch between on the page
(the switcher sits in the corner; `?v=<name>` in the address opens one directly).

Every branch starts from `claude/modest-curie-y4c356` (main + `motion` installed + the shared showpieces in `apps/web/src/showpieces/`: eight complex, specific parts written as recipes, built with Manifold and studied by the real engine) and replaces only
what the root of the site shows. The tool (`#ask`), the account pages and farm mode stay as they are,
so each branch still builds, tests and lints green.

| Branch | Direction | Variants | Status |
|---|---|---|---|
| `claude/design-molten` | Molten: a cinematic WebGL foundry, the part printed live by a glowing nozzle you steer | Ember · Chrome · Resin | planned |
| `claude/design-toybox` | Toybox: bright printed toys with real physics you grab and throw, sticker UI, springs | Candy · Pop · Bauhaus | done: [#3](https://github.com/cerejo2/layerwise/pull/3) |
| `claude/design-gallery` | Gallery: an endless canvas of the 20 test parts you drag in every direction, editorial serif | Museum · Noir · Riso | done: [#4](https://github.com/cerejo2/layerwise/pull/4) |
| `claude/design-blueprint` | Blueprint: an engineering drawing on a drafting table; sheets you pan, drag and zoom | Cyanotype · Drafting · CAD | done: [#5](https://github.com/cerejo2/layerwise/pull/5) |
| `claude/design-firmware` | Firmware: the site as a printer's CRT terminal, ASCII 3D, draggable windows, G-code prompt | Phosphor · Amber · LCD | done: [#6](https://github.com/cerejo2/layerwise/pull/6) |

## Decision (2026-12-12)

The finalists were Molten, Toybox and Snap; a council of five advisors weighed them. **Snap**
became the landing on `claude/site-snap` (draft PR into main), with the rest of the site in its
theme, calmly: see `snap.md` and design-system.md → v3. The other branches stay as they are, open
draft PRs, for reference.

## Rules that still hold in every branch

- EN and PT for every string (`locales.test.ts`), the app's voice (first person, "tu", no hype, no `!`).
- No raw hex in components: each direction has its own tokens file (`styles/<direction>.css`).
- Reduced motion gets a designed still; WebGL waits for the first frame to paint; one WebGL context.
- `packages/core` untouched. Parts come from core's real fixtures, numbers from the real engine (story.json, shelf.json).
- Commits by cerejo2.

## Resuming

If a session stops halfway, the table above says which branch is where; each branch has its own
`docs/redesign/<direction>.md` with what is done and what is left.
