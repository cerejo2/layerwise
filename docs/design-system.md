# Layerwise design system (v0, Phase 0)

> Tokens only. Screens, components and motion come in Phase 6, after the 1b design gate (WORKFLOW §5.5).
> Implementation: [`apps/web/src/styles/tokens.css`](../apps/web/src/styles/tokens.css) and [`index.css`](../apps/web/src/styles/index.css).

## Where it came from

Generated with `/ui-ux-pro-max:ui-ux-pro-max` (2026-12-06), then adjusted for this product:

| Decision | Source | Adjustment |
|----------|--------|------------|
| **Style: Dark Mode (OLED)**, dark-first | Design-system search ("3D printing engineering tool dark technical viewport"). Its anti-pattern list says: no light-mode default | A light theme exists too (PDF reports, bright rooms), but dark is the default |
| **Base palette:** slate `#0F172A` background, `#1B2336` cards, `#94A3B8` muted text, white focus ring | Same search | Added a deeper `viewport` tone for the 3D canvas |
| **Accent: orange `#F97316`** | Colour search: the warm orange accent on dark palettes | The "hot nozzle" colour for the main action. Green `#22C55E` (the "run green" in the search) became *success*: improvements like "−38% supports" |
| **Type: IBM Plex Sans + JetBrains Mono** | Typography search, "Developer Mono" pairing | Swapped roles: Plex Sans for headings and body (mono headings read as "hacker tool"); JetBrains Mono for numbers, units and labels |
| **Fonts are self-hosted** (`@fontsource`) | Not from the search | Google Fonts would contact Google on every visit and break offline use. Both conflict with "private by default" and the PWA |

The search had no product match for a 3D/CAD tool, and its suggested page pattern (documentation landing) doesn't fit, so both were set aside.

## Colour tokens

Contrast ratios checked with the WCAG formula (AA = 4.5:1 for text, 3:1 for UI controls).

| Token (Tailwind) | Dark | Light | Use | Contrast on `bg` (dark / light) |
|------------------|------|-------|-----|---------------------------------|
| `bg` | `#0F172A` | `#F8FAFC` | Page | |
| `viewport` | `#0B1120` | `#E2E8F0` | 3D canvas background | |
| `surface` | `#1B2336` | `#FFFFFF` | Cards, panels | |
| `surface-2` | `#272F42` | `#F1F5F9` | Raised or selected | |
| `border` | `#334155` | `#E2E8F0` | Decorative dividers only | |
| `border-strong` | `#64748B` | `#64748B` | Form fields, controls | ≥ 3:1 |
| `fg` | `#F8FAFC` | `#0F172A` | Text | 17.1 / 17.1 |
| `fg-muted` | `#94A3B8` | `#475569` | Secondary text | 7.0 / 7.2 |
| `accent` | `#F97316` | `#C2410C` | Main action, brand | 6.4 / 5.0 |
| `on-accent` | `#0F172A` | `#FFFFFF` | Text on accent | 6.4 / 5.2 |
| `success` | `#22C55E` | `#15803D` | Improvements ("−38% supports") | 7.8 / 4.8 |
| `info` | `#22D3EE` | `#0E7490` | Load arrows, highlights | 9.9 / 5.1 |
| `warning` | `#F59E0B` | `#B45309` | Warp risk, caveats | 8.3 / 4.8 |
| `danger` | `#EF4444` | `#B91C1C` | Errors, unprintable | 4.7 / 6.2 |
| `ring` | `#FFFFFF` | `#0F172A` | Focus outline (visible over 3D) | 17.9 / 17.1 |

**Score heatmap** (orientation sphere, Phase 1 debug viewer → Phase 6 swarm): `--lw-heat-0..4` = `#1E3A8A → #0891B2 → #22C55E → #FACC15 → #F97316` (low → high). Never the only signal: the best candidate is also labelled.

**3D view** (three.js reads these at runtime through `useCssVars`, so the scene follows the theme):

| Token | Dark | Light | Use |
| --- | --- | --- | --- |
| `--lw-part` | `#CBD5E1` | `#94A3B8` | The part's plastic |
| `--lw-overhang` | `#F97316` | `#C2410C` | Faces that need support (same hue as the accent: "this is the problem") |
| `--lw-support` | `#0E7490` | `#22D3EE` | Support pillars the engine measured, drawn under the overhangs |
| `--lw-bed-cell` / `--lw-bed-section` | `#1E293B` / `#475569` | `#CBD5E1` / `#94A3B8` | Print-bed grid, 10 mm / 50 mm |

Overhang and support always come with a text legend in the view.

## Type

| Role | Font | Notes |
|------|------|-------|
| Headings, body, UI | IBM Plex Sans 400/500/600/700 | `font-sans`; body 16px, line-height 1.5; `text-balance` on headings |
| Numbers, units, labels | JetBrains Mono (variable) | `font-mono` + `.tabular` so comparison columns line up |

A display face for the landing hero is chosen in Phase 6 (`/superdesign:superdesign`).

## Shape, depth, motion

| Token | Value | Use |
|-------|-------|-----|
| `rounded-sm/md/lg/xl` | 6 / 10 / 16 / 24 px | Chips / controls / cards / large panels |
| `shadow-panel` | inset hairline + soft drop | Floating panels over the viewport |
| `shadow-glow` | accent ring + glow | The one focal element per screen, at most |
| `--lw-dur-instant/fast/base/slow/hero` | 100 / 160 / 260 / 480 / 900 ms | Press / hover / panel / model / before → after |
| `ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | Things entering |
| `ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | Part and camera moves |
| `ease-in` | `cubic-bezier(0.7, 0, 0.84, 0)` | Things leaving (exits faster than entries) |

With `prefers-reduced-motion: reduce`, every duration token becomes `0ms` and CSS transitions are cut. GSAP timelines (Phase 6) must also branch with `gsap.matchMedia()`.

## Rules (from the ui-ux-pro-max checklist)

- Contrast 4.5:1 for text, 3:1 for controls; visible focus everywhere, including over the canvas.
- Touch targets at least 44×44 px (`h-11 min-w-11`).
- SVG icons only, no emoji. Icon-only buttons get an `aria-label`.
- Hover and press feedback in 150–300 ms; never instant, never slow.
- Meaning is never carried by colour alone (heatmap labels, success text next to green).
- No raw hex in components: tokens only.
- Responsive check at 375, 768, 1024 and 1440 px, plus the 1366×768 reference laptop.
