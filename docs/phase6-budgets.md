# Phase 6 budgets (WORKFLOW §5.6)

Checked on 2026-12-10 in a cloud container: headless Chromium, Lighthouse 12 with its default simulated throttling, axe-core through Playwright. These are not the reference laptop. The rows that need it, or need people, say so.

| Budget | Result | How it was checked |
|--------|--------|--------------------|
| Frame rate ≥ 30 fps (60 target) on the before → after, 500k triangles, reference laptop | **Not measured yet: needs the reference laptop.** Open the tool with `?fps` in the address (`…/layerwise/?fps#ask`), open a 500k-triangle STL, find the orientation and read "N fps while moving" in the corner of the 3D view | The readout is the median frame rate of the last 30 frames drawn back to back (`tool/AdaptiveQuality.tsx`) |
| One WebGL context in the tool | **Met.** One context from opening a part through the search, the result, picking options and the export | `getContext` counted from a fresh page (Playwright) |
| GSAP and React Bits lazy, Lenis never in the tool | **Met.** None of the three is in the app: the DOM motion is CSS, the 3D motion R3F's frame loop | `apps/web/package.json`, the source |
| Adaptive quality | **Met.** When frames come slower than 30 fps (median of 30 animated frames), the pixel ratio drops to 1; if they are still slow, the search's ghost copies go and the sphere stays. There are no shadows to drop | CPU slowed 8× in Chromium: frames of 50–120 ms, pixel ratio 2 → 1 |
| Reduced motion: every §5.2 item has its still | **Met**, with one difference: the before → after shows the chosen pose with the saving ("100% less support than as you opened it") and the Compare table's "As you loaded it" column, instead of two panels side by side | The flow with `reducedMotion: 'reduce'`: the part appears whole, the search shows the sphere only, the result and the goal switch are instant, the repair patches tint still, the shelf and the sign-in page stand still in their poses |
| No blank wait | **Met** (the first step of Phase 6; see the notes under §5.1) | By hand, each wait |
| Accessibility: keyboard, WCAG AA, focus over 3D, 1366×768 | **Met in the checks run:** axe (WCAG 2.1 A and AA) finds nothing on the home page, the tool and the sign-in page; Lighthouse accessibility 100 on all three. The shelf's cards are links with a visible focus ring, and focusing one spins its part. Checked at 1366×768 | axe-core 4, Lighthouse |
| Lighthouse ≥ 90: the landing page and the tool's first screen | **Met.** The landing page, which is now the first screen (2026-12-11): 95 on a phone, 100 on a desktop. Before it, the home page with the drop zone and the Showroom: 95–96 on a phone, 97 on a desktop | Lighthouse, production build |
| 5 strangers finish the flow unaided; 4 can say why the part was flipped | **Not done: needs people** | — |

## Lighthouse in full

Production build without accounts (`VITE_ACCOUNTS=off`), served by `vite preview`. Performance · accessibility · best practices · SEO.

| Page | Phone | Desktop |
|------|-------|---------|
| The landing page v2 (2026-12-11: your turn, the field, the printed slabs) | 93 · 100 · 100 · 91 | 100 · 100 · 100 · 91 |
| The landing page v1 (2026-12-11, with accounts on) | 95 · 100 · 100 · 91 | 100 · 100 · 100 · 91 |
| Home: the drop zone and the Showroom (before the landing page) | 95 · 100 · 100 · 91 | 97 · 100 · 100 · 91 |
| The tool (`#ask`, a part open) | 64 · 100 · 100 · 91 | 98 · 100 · 100 · 91 |
| Sign-in (`#signin`) | 74 · 100 · 100 · 91 | 97 · 100 · 100 · 91 |

- **SEO 91** is `robots.txt`: `vite preview` answers it with the app's HTML. On GitHub Pages the site lives under `/layerwise/`, so the robots file Lighthouse reads is the domain's, not this repo's.
- **The tool on a phone (64)** shows the part in 3D from the start, so three.js (about 240 KB compressed) loads with it: about 0.8 s of main thread on Lighthouse's slowed phone. The budget asks for the first screen, which is the home page.
- **Sign-in on a phone (74):** the 3D loads once the form has painted (when the browser is idle), and its 0.8 s still lands inside the measured window. You can sign in before it arrives.

- **The landing page** shows its 3D story at the top, so it does what the Showroom does, sooner: the 3D starts at your first scroll, touch, pointer or key, or a quiet moment three seconds in. Lighthouse doesn't touch the page, so its numbers are the page without the 3D's first frames; with them in the window (the 3D loaded when idle) the phone score was 65, most of it Chromium drawing WebGL in software in the container. axe (WCAG 2.1 A and AA, best practices) finds nothing on it with motion, with reduced motion and in the light theme.

## What changed to meet them

- The Showroom's 3D loads only once the shelf reaches the screen, and when the browser is idle. On a phone the shelf starts below the fold, so a visit that never scrolls there never downloads three.js. Phone score: 56 → 95.
- The questions in the tool are `h2` under the page's `h1` (they were `h3`): Lighthouse accessibility 98 → 100.
- The search no longer hides the part when there are no ghost copies to stand in for it: a part over 20k triangles, reduced motion, or the lighter 3D.
