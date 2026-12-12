# Layerwise: notes for Claude Code

Goal-driven 3D-print assistant that runs entirely in the browser. The plan is [docs/WORKFLOW.md](docs/WORKFLOW.md); read the relevant section before starting a phase.

## Layout

```
apps/web/        Vite + React app
  src/snap/      the landing page, the site's root: the film of a spool hanger, printed as drawn,
                 letting go along a layer (stage.ts, intro.ts), the scroll story that explains it
                 (story.ts), your turn (yours.ts, YourTurn.tsx); the hook and the engine's study
                 come from pnpm showroom (film.json, meshes.json); GSAP and Lenis only here
  src/components/button.ts, src/components/Backdrop.tsx, src/styles/tokens.css
                 the site's calm buttons, the landing's set (still) behind every page but the
                 tool, and the two themes: Workshop (dark) and Studio (light) (design-system.md → v3)
  src/tool/      the questions screen (#ask): store, 3D picking, AI card and dialogs
  src/account/   the one-click account (Supabase Auth, plain fetch), the connector's consent
                 step (/oauth/consent), My parts (#parts), the privacy page (#privacy)
  src/debug/     the engine's debug view (#debug)
  src/showroom/  the sample parts (#try=<part> opens one in the tool) and the three turning on the
                 sign-in page
  src/farm/      farm mode: #shop (the shop's settings and queue), #s=<shop> (the tool for its
                 clients, with the quote and Send), #job=<id> (the client's status page); plain fetch
packages/core/   the engine: pure TypeScript, no DOM
packages/materials/  the filament table, the printer profile, "choose for me", the settings rules
packages/cut/    cutting a part along core's planes with Manifold (WASM, loaded on demand), dowel holes, the split check;
                 the recipe Claude writes to make a part (recipe.ts: check, build, the #make= link)
packages/export/ the part as it will print, the 3MF with each slicer's settings, the STL and sheet, the PDF report
packages/ai/     AI providers (the free AI, Claude, Gemini, Ollama), the answer schema, the prompt;
                 src/free is the free AI's server side (the router, the `ai` Edge Function's handler)
packages/mcp/    layerwise-mcp: the engine as MCP tools for the user's own chat, in Node;
                 the software view renderer (views.ts) lives here too; http.ts and remote.ts
                 are the connector (the same server over HTTP, signed in through Supabase)
packages/farm/   farm mode's rules: the shop's quote, the job statuses, the shop settings' checks;
                 DOM-free, tests first
supabase/        the Edge Functions (mcp: the connector; ai: the free AI; farm-clean: farm mode's
                 daily clean-up), the migrations, tests/farm_policies.sql, config.toml
scripts/         Node scripts: benchmark, slicer-check, ai-live
docs/            WORKFLOW.md (the plan), design-system.md (tokens)
```

New packages are created in the phase that needs them, not before.

## Commands

```
pnpm install
pnpm dev            # app at http://localhost:5173
pnpm test           # Vitest, every package
pnpm typecheck      # tsc --noEmit, every package
pnpm lint           # ESLint (flat config at the root)
pnpm format         # Prettier (Markdown is excluded on purpose)
pnpm build          # typecheck + production build
pnpm bench          # simulated benchmark + 1b check + split check + export check →
                    # docs/benchmark.md, docs/validation-simulated.md, docs/split-check.md,
                    # docs/export-check.md
                    # (--stl <dir> also writes the 20 test parts and the split pieces as STL;
                    #  --3mf <dir> writes every exported 3MF and a manifest, for slicer-check)
pnpm showroom       # the Showroom's poses from the real engine → apps/web/src/showroom/shelf.json,
                    # and the landing's film → apps/web/src/snap/film.json and meshes.json
                    # (run it when shelf.test.ts or film.test.ts says they're stale)
pnpm slicer-check   # opens those 3MF files in real PrusaSlicer, OrcaSlicer and Bambu Studio
                    # (--in <dir> --work <dir> --prusa <exe> --orca <exe> --bambu <exe>)
                    # → docs/slicer-check.md. The slicers are not in the repo: download them
pnpm --filter layerwise-mcp build   # dist/layerwise-mcp.mjs, what a chat app starts
                    # with node (setup: packages/mcp/README.md), and the connector's bundle
                    # in supabase/functions/mcp/bundle/ (git-ignored, published by Pages)
pnpm --filter layerwise-mcp check:edge  # runs that bundle as the Edge Function does
pnpm ai:live        # live Phase 2 check against Claude → docs/validation-ai.md
                    # spends API credits: never run it, and never call a paid AI API from here
```

CI (`.github/workflows/ci.yml`) runs format:check, lint, typecheck, test and build. Keep it green.

## Rules

- **`packages/core` stays DOM-free.** Its tsconfig has no `DOM` lib, so `document`/`window` fail to compile. It must run in workers, tests and a future CLI.
- **Engine work: tests before code** (Vitest with fixture parts).
- **Every user-facing string exists in EN and PT.** `apps/web/src/i18n/locales.test.ts` fails if the key sets differ.
- **Voice: the app speaks in the first person, to you** ("Diz-me para que serve a peça", "Testei 211 orientações"). PT-PT with "tu". No exclamation marks, no hype, no full stop on headlines, labels or one-sentence notes. Details in `docs/design-system.md` → Voice.
- **No raw hex in components.** Use the token utilities (`bg-surface`, `text-fg-muted`, `border-border-strong`, `text-accent`...). Tokens live in `apps/web/src/styles/tokens.css`; rationale in `docs/design-system.md`.
- **Accounts are one click (D11, since 2026-12-08).** Google, GitHub or an email link through Supabase Auth; never a password or a form. The account keeps the parts made in the chat (recipes) and the printer, never a file opened from disk.
- **Motion rules (WORKFLOW §5):** in the tool, every animation explains the part or the engine; one WebGL context in the tool; every animation has a reduced-motion still; GSAP/React Bits lazy-loaded; Lenis only on the landing page.
- **Design gate:** before Phase 1b passes, design work means tokens and copy only. Skills per phase are in WORKFLOW §5.5; every UI phase ends with an `/unslop:unslop` check.
- **Simulated is labelled simulated.** The benchmark opponent is a Tweaker-style auto-orient written here, not OrcaSlicer, and the 1b check is Tsai-Hill on paper. Never present those numbers as real runs or prints.
- **Privacy:** user meshes never leave the browser unless the user picks a cloud AI provider. Even then only the seven rendered views and the geometry summary go, after the consent dialog.
  The free AI (D17) is one of those: its views pass through the `ai` Edge Function, which keeps only each account's count for the day. Its provider keys live in Supabase's secrets, never in the repo or the browser.
  The MCP server reads and writes files on the user's computer only; the chat sees what the tools return (numbers, text, the seven views).
  Farm mode (D18) is the one exception for files: through a shop's link, after the consent step, the client's file goes gzipped to the private `jobs` bucket, with one picture. Only that shop and the client's browser can read it; `farm-clean` deletes it at the latest 30 days after the job closes. Clients get an anonymous session, which can't use the free AI or keep parts.
- **Manifold loads on demand.** `@layerwise/cut` imports `manifold-3d` only inside `loadManifold()`, so the WASM reaches the browser only when a part is cut. Where to cut is decided in core, in plain TypeScript.
- **AI providers load on demand.** `@layerwise/ai`'s index must not import a provider or zod statically: the SDKs only reach the browser when the user picks that provider (`load.ts`).
- **The free AI is never called from here.** Its tests use fake fetches; a live request spends the shared free quota and needs the owner's keys, which only Supabase has.

## Versions and gotchas

- Node 26 (`.nvmrc`), pnpm 12 (`packageManager` in package.json).
- **TypeScript is pinned to `~6.0`.** typescript-eslint 8.x supports `<6.1`; move to TypeScript 7 only when it does.
- **`noUncheckedIndexedAccess` is off on purpose.** The web app type-checks core's source directly (no build step), and the engine's typed-array kernels would need `!` on every read. Bounds are covered by the engine tests instead.
- The repo lives in a OneDrive folder. If `pnpm install` or a build fails with `EPERM`/`EBUSY`, pause OneDrive sync and retry.
- Shell is Windows PowerShell 5.1: chain with `;`, not `&&`.

## Phase prompt template

```
Phase <N>: <name>
Goal: <one line from WORKFLOW §6>
Done when: <criteria from WORKFLOW §6>
Context: docs/WORKFLOW.md §<sections>
Constraints: packages/core stays DOM-free; tests first for metrics; EN+PT strings
Plan first, wait for my OK, then implement issue by issue.
```
