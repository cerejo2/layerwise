# Layerwise: Build Workflow

> Status: draft v0.2 · Owner: Rodrigo Cerejo (Cerejo) · Updated: 2026-12-08
>
> This is the working plan: what the product does, how the engine thinks, and the order we build it in.
> The README is the public face. This file is the map.

---

## 0. Decisions so far

| # | Decision | Choice | Why |
|---|----------|--------|-----|
| D1 | Product | Goal-driven print assistant for FDM printers | Slicers auto-orient; none ask *what the part is for* and explain the trade-off |
| D2 | Users | Hobbyists **and** print services / farms | Hobbyists bring reach, farms bring a real workflow (intake → quote → queue) |
| D3 | Platform | Web app, runs **entirely in the browser** | No install, free hosting, a file from your disk never leaves the machine. The account (D11) stores what you make in the chat and your printer, never a file you open |
| D4 | AI | Recognises the part (what it is, where the load goes, which faces matter) | Turns "upload a mesh" into "answer one question" |
| D5 | AI providers | Pluggable, bring-your-own-key: Claude (default), Gemini, local Ollama | Open source can't pay for everyone's tokens; farms can stay 100% local |
| D6 | Business model | Fully open source | Reach, trust, portfolio |
| D7 | Languages | README in EN (+ PT copy); UI in EN and PT | Community is English-first; home market is Portuguese |
| D8 | Materials (v1) | PLA, PETG, ABS, ASA, TPU, PA (nylon), PC, CF-filled variants | The popular ones; user picks, or the AI picks from the goal |
| D9 | Physical validation | Test prints at NERD (DETI, Univ. Aveiro) | No printer at home for now |
| D10 | Visual ambition | "Incredible": rich motion and 3D, where in the tool **motion explains the engine** and the landing page is the showreel | Council review (2026-12-06): the wow moment is watching *your* part find its best side, not a decorative background |
| D11 | Accounts | **The tool asks for an account, and it takes one click**: Google or GitHub, or a link by email, through Supabase Auth. No password, no form. Changed on 2026-12-08 (was: no account outside farm mode) | The owner's call, for the connector (D16): each person links Claude to their own Layerwise account, so a part made in the chat opens in the app on any device. A one-click sign-in keeps the friction low. The sign-in page gets the 3D treatment (§5.4) |
| D12 | Design skills | Six skills, each assigned to a phase (§5.5). Only design tokens come before the Phase 1b gate | Design helps the engine (debug viewer → search animation) instead of delaying it |
| D13 | Licence | **Apache 2.0** for the whole repo, with a NOTICE file crediting the author (changed from MIT on 2026-12-07, before the first public push) | The owner's call: anyone may use, change and sell it, but the credit must stay. MIT only keeps a line inside the code; Apache's NOTICE has to travel with every copy and derivative, and it adds a patent grant |
| D14 | Toolchain | Node 26, pnpm 12 workspaces, Vite 8, React 19, Tailwind 4, Vitest 5, TypeScript pinned to 6.0 | TypeScript 7 (native) isn't supported by typescript-eslint yet (`<6.1`) |
| D15 | Design tokens | Dark-first slate, "hot nozzle" orange accent, IBM Plex Sans + JetBrains Mono, self-hosted fonts ([design-system.md](design-system.md)) | From `ui-ux-pro-max`, checked for WCAG AA; self-hosting keeps fonts private and offline |
| D16 | Layerwise in your chat | A **remote connector** in Claude's directory (Phase 5c, §3.5). Each person finds it, connects it to their Layerwise account, and asks Claude for a part: Claude makes it from a recipe, the result shows in the chat with the best orientation, and one button opens it in the app for the print. The local server (Phase 5b) stays for Claude Code, Cursor and files on disk | Only a remote connector is listed in the directory and works in Claude's chat (Desktop, web, phone); local servers load only in Claude Code and Cowork. It runs on each person's own Claude plan, so Layerwise pays for no AI. No file from the disk goes to the server: the part is born in the chat |
| D17 | Free AI in the app | **A free AI comes picked, with no key**: the app sends the seven views to a Layerwise Edge Function (`ai`), which asks free tiers in turn (Gemini, then Groq, then OpenRouter's free models) with the owner's keys, moving on at a 429, a 5xx or a timeout and pausing a provider that ran out. 20 analyses a day per account; a consent dialog first. Bring-your-own-key and Ollama stay. Changed on 2026-12-09 (was: keys only, D5) | The owner's call: most people have no API key, and free tiers cost nothing. The account (D11) keeps the free quota fair; the keys never reach the browser |
| D18 | A client's file reaches the shop | **Through a shop's link, and only there, the client's file goes to the shop**: gzipped, to a private Storage bucket on the Layerwise Supabase project that only that shop and the client can read, after a consent step that says what goes, to whom and for how long. Deleted when the shop deletes the job, at the latest 30 days after it is collected, declined or withdrawn. Clients have no account: an anonymous Supabase session, started when they send. Approved 2026-12-10 with the Phase 7 plan | A shop can't print a file it never receives. Everywhere else a file from the disk still stays in the browser (D3) |

**Still open:** domain name, logo, reference laptop for the frame-rate budget, where the connector is hosted (§3.5).

---

## 1. Product workflow (what the user goes through)

### 1.1 Maker flow

```mermaid
flowchart LR
  A[Drop STL / 3MF / OBJ<br/>or pick a sample part] --> B[Check & repair mesh]
  B --> C{AI key set?}
  C -- yes --> D[AI recognises the part]
  C -- no --> E[Manual questions]
  D --> F[Confirm goal, load, looks, material]
  E --> F
  F --> G[Search orientations]
  G --> H{Too big or too wasteful?}
  H -- yes --> I[Propose split + connectors]
  H -- no --> J[Recommend settings]
  I --> J
  J --> K[Compare top 3 side by side]
  K --> L[Export for my slicer + report]
```

1. **Drop the file, or pick a sample part.** STL, 3MF or OBJ (STEP comes later). Pick a printer profile: bed size, nozzle and enclosure yes/no. No file at hand? The Showroom (§5.3) runs the whole flow on a sample part.
2. **Mesh check.** Non-manifold edges, flipped normals, holes, unit guess (mm vs inch). Auto-repair with a clear "we fixed X" message.
3. **Recognise (AI, optional).** Six rendered views plus basic geometry go to the model, which returns what the part is, its likely load directions, its cosmetic faces and a suggested goal and material. The user always confirms or edits this.
4. **Ask the main objective.** It is the heart of the product. One screen:
   - **Goal:** Strength · Looks · Speed · Least material · Balanced
   - **Where does the force go?** Click a face or drag an arrow on the model. The AI pre-fills this.
   - **Which side must look good?** Click faces.
   - **Where will it live?** Indoors · Outdoors/sun · Hot (car, near a motor) · Flexes/bends
   - **Material:** pick one, or "choose for me".
5. **Search.** The engine scores hundreds of orientations against the goal (§2).
6. **Split, if it pays off.** Triggered when the part doesn't fit the bed, or when supports exceed a threshold. The engine proposes cut planes plus connectors (pins, dovetails) and shows the savings.
7. **Settings.** Layer height, walls, infill density and pattern, top/bottom layers, supports (type and where), brim, temperatures. Every value comes with a one-line reason.
8. **Compare.** The top 3 options side by side: time, grams, €, support volume, a strength score and a looks score, each with its "why".
9. **Export.** A 3MF already oriented, with slicer settings embedded where the format allows (Bambu Studio / OrcaSlicer / PrusaSlicer), a rotated STL plus a settings sheet for Cura and others, and a PDF report.

### 1.2 Print-service / farm flow

```mermaid
sequenceDiagram
  participant C as Client
  participant L as Layerwise (shop link)
  participant S as Print service
  S->>L: Owner signs in (3D sign-in page), sets prices
  C->>L: Upload part + answer the objective questions (no account)
  L->>L: Orient, estimate, quote
  L->>C: Instant quote (range) + options
  C->>S: Accept quote
  S->>L: Job enters queue
  S->>S: Print, mark done
  L->>C: Status updates
```

- **Shop link:** `#s=<shop>` in the app (`layerwise.app/s/<shop>` once there is a domain). The client answers the same objective questions, so the service finally knows *why* the part exists.
- **Auto-quote:** grams × €/kg + machine hours × €/h + fixed handling + margin. The shop sets every price.
- **Queue:** jobs with status (new → accepted → printing → done → collected), the chosen orientation and settings attached.
- **Shareable report:** if the service doesn't want the queue, it gets a link or PDF with the recommendation.

The core stays client-side. **Farm mode** is an optional module backed by Supabase (open source, self-hostable), so each shop owns its data. The shop owner signs in with the same one-click account as everyone (D11). The shop's clients use its link without one: when they send a part, the app starts an anonymous session in their browser, and the job's status page (`#job=<id>`) works in that browser. Their file reaches the shop only then, after a consent step (D18). Status by email comes later.

---

## 2. Engine design

### 2.1 Pipeline

```
mesh ─▶ repair ─▶ analyse (normals, areas, BVH, convex hull, PCA)
     ─▶ candidates ─▶ metrics per candidate ─▶ score by goal ─▶ Pareto front
     ─▶ local refine ─▶ top 3 ─▶ explanations ─▶ settings ─▶ export
```

All heavy work runs in Web Workers. Above ~500k triangles we score on a decimated copy and validate the winners on the full mesh.

### 2.2 Candidate orientations

- Large flat faces from the convex hull, grouped by normal: each one is "this face on the bed".
- ± principal axes (PCA), plus the 6 axis-aligned orientations.
- ~200 directions on a Fibonacci sphere for coverage.
- Local refinement around the best 10.
- Rotation about Z only matters for bed fit and multi-part packing, so it is solved last.

### 2.3 Metrics

| Metric | How | Matters most for |
|--------|-----|------------------|
| **Overhang area** | Downward faces steeper than the material's limit | Looks, Least material |
| **Support volume** | Overhang area projected down to bed/model (raycast via BVH) | Least material, Speed, Looks |
| **Load vs layers** | Angle between the load direction(s) and Z. Tension across layers is the weak case | Strength |
| **Build height** | Z extent → layer count → time | Speed |
| **Bed contact** | First-layer area and shape | Adhesion; warping for ABS/ASA/PA |
| **Cosmetic exposure** | Cosmetic faces touching supports, or facing down | Looks |
| **Stair-stepping** | Area of shallow slopes (visible layer steps) | Looks |
| **Stability** | Centre of mass height vs footprint (tall/thin parts tip over) | All |
| **Holes & bridges** | Horizontal round holes, long unsupported bridges | Looks, Strength |

Each goal is a weight vector over these metrics. Initial weights live in `packages/core/src/objectives.ts`. They are **guesses until the NERD tests (§7)** and get tuned from real prints.

### 2.4 Build-strategy rules ("print it upside down" and friends)

Rules run after scoring and either nudge the score or add an explanation:

- **Biggest flat face down,** unless that face is cosmetic and the bed texture would ruin it (and vice versa: a smooth PEI or glass bed can *be* the best surface).
- **Chamfers print, fillets don't.** A fillet on the bottom edge becomes an overhang, so flip the part when that helps.
- **Round holes:** vertical axis prints round; horizontal needs a teardrop or a reorientation.
- **Clips, snap-fits and living hinges:** layer lines must run *along* the flex.
- **Threads and pins:** axis vertical.
- **Text and embossing:** facing up or sideways, never on supports.
- **Tall and thin:** add a brim, lower the speed, or propose a split.
- **TPU:** avoid supports at almost any cost; prefer orientations with zero overhangs.
- **ABS/ASA/PA:** penalise big, sharp-cornered footprints (warping); suggest brim or enclosure.

### 2.5 Materials (starting values, always check the spool)

| Material | Overhang limit | Warp risk | Nozzle °C | Bed °C | Notes |
|----------|---------------|-----------|-----------|--------|-------|
| PLA | ~50° | Low | 200–220 | 55–65 | Default. Weak in heat (car, sun) |
| PETG | ~45° | Low–med | 230–250 | 70–85 | Tough, a bit stringy; good outdoors |
| ABS | ~45° | High | 240–260 | 90–110 | Needs an enclosure; fumes |
| ASA | ~45° | High | 240–260 | 90–110 | Like ABS, UV-resistant: the outdoor pick |
| TPU | ~35° | Low | 210–230 | 30–60 | Flexible; slow; avoid supports |
| PA (nylon) | ~45° | High | 250–280 | 70–90 | Strong, tough; must be dried |
| PC | ~45° | Very high | 260–300 | 100–120 | Heat-resistant; hard to print |
| *-CF (PLA/PETG/PA) | as base | Lower than base | as base +5 | as base | Stiff; abrasive, needs a hardened nozzle |

**"Choose for me" logic:** environment + goal → material. Outdoors → ASA/PETG. Heat → PETG/ASA/PC. Flexes → TPU, or PETG/PA for snap-fits. Stiffness → CF variant. If the user's printer has no enclosure, ABS/ASA/PC/PA drop down the list.

> Safety copy: Layerwise never claims a part is food-safe or safe for load-bearing/safety use. The report says so.

### 2.6 Settings recommendation

| Goal | Layer height | Walls | Infill | Notes |
|------|-------------|-------|--------|-------|
| Strength | 0.20 | 4–6 | 25–40% gyroid/cubic | Walls matter more than infill |
| Looks | 0.12–0.16 | 3 | 15% | Slower outer wall; ironing on flat tops |
| Speed | 0.28 | 2 | 10–15% | Bigger nozzle suggested if available |
| Least material | 0.20 | 2 | 8–12% lightning* | Minimal supports, tree style |
| Balanced | 0.20 | 3 | 15–20% gyroid | |

\*Lightning infill exists in Cura, OrcaSlicer and Bambu Studio. Fall back to a sparse pattern elsewhere.

What the rules add to the table (`packages/materials/src/settings.ts`):

- **Nozzle.** The layer heights above are for 0.4 mm. Other nozzles scale them (half the nozzle, 0.7 of it for speed; looks stays at 0.12–0.16) and every height stays within 25–75% of the nozzle, in 0.02 mm steps. When the nozzle limits it, the reason says so.
- **Walls and skins.** Strength 5 walls, looks and balanced 3, speed and least material 2. Top and bottom are about 0.8 and 0.6 mm thick (1 mm each for strength), counted in layers of the chosen height.
- **Supports.** Off when the pose needs less than 0.2% of the part's volume; otherwise tree for looks, least material, marked faces and TPU, normal for the rest.
- **Brim.** 8 mm when nothing flat touches the bed; 5 mm (8 for PC) for high-warp filaments, or a warping one with a first layer over 100 mm; 5 mm for a tall part on a small base (tipping risk ≥ 3).
- **Temperatures and fan.** Inside the filament's range: hotter and less fan for strength, cooler and more fan for looks, the top for speed, the middle otherwise. Warping filaments get the hottest bed.
- **Speed.** A word, not mm/s (that depends on the printer): slow for TPU and for parts that might come loose or wobble, fast for speed, a slower outer wall for looks.
- **Ironing.** Only for looks, and only with at least 1 cm² of flat top facing straight up.
- **Before you print.** What the printer lacks (enclosure, hardened nozzle), drying, fumes, heat and sun where the part lives, marked faces on supports, and the safety line.

### 2.7 Splitting

- **Triggers:** bigger than the bed, support volume above X% of the part volume, or the best orientation for one region fights the best for another.
- **Planes:** perpendicular to the principal axes, placed at minimum cross-sections; avoid cosmetic and load faces.
- Each piece is re-oriented on its own.
- **Connectors:** pin holes (with tolerance), dovetails, or glue-only. Made with Manifold booleans.
- **Show the win:** "Split in 2 → −62% supports, −1h40, adds 1 glue joint."

### 2.8 Estimates

- **v1 (heuristic):** filament = (shell volume + infill % × inner volume) × density. Time = extruded volume ÷ volumetric flow + per-layer overhead + travel factor. Shown as a **range**, never a fake exact number.
- **v2:** real slicing in the browser with an open-source engine (candidate: Kiri:Moto, licence to be confirmed) for exact numbers.

### 2.9 Explanations

Every option comes with up to 3 human sentences, generated from the metric deltas against the runner-up:

> "Flipped upside down: the large flat face sits on the bed, so supports drop by 38%."
> "Layer lines now run along the hook, so the load pulls along them instead of across them."

These are templates in EN/PT. The AI may rephrase them, but never invents numbers.

---

## 3. AI layer

### 3.1 Role

The AI **recognises and asks**. Geometry decides; the AI never sets the final orientation.

### 3.2 Providers (free, or bring your own key)

| Provider | Use | Browser notes |
|----------|-----|---------------|
| Free AI (default, D17) | Recognition with no key: 20 analyses a day per account | The browser sends the views to the `ai` Edge Function with the person's sign-in; the server holds the free-tier keys and asks Gemini, Groq and OpenRouter in turn |
| Claude (default) | Fast model for recognition, bigger model for hard parts | Direct browser calls need Anthropic's direct-browser-access header; the key stays in the user's browser |
| Gemini | Free-tier alternative | Browser-callable |
| Ollama (local) | Farms with client confidentiality | User sets `OLLAMA_ORIGINS` to allow the site |
| None | Manual questions | Everything else still works |

One interface, `AIProvider.recognise(views, geometry) → PartInsight`, so adding a provider is one file.

**The free AI (D17), `packages/ai/src/free` and `supabase/functions/ai`:**

- One request format for all of them: OpenAI chat completions, which Gemini, Groq and OpenRouter each accept. Gemini gets the seven views and a JSON Schema; the others take few images per request, so they get the same views on one sheet (4 × 2, each still labelled) and plain JSON mode or the prompt alone.
- Fallback: each provider has 20 s. A 429 pauses it (for its `Retry-After`, or 5 minutes, at most a day) in the `ai_cooldowns` table, so the next requests skip it; a bad key or a missing model pauses it for an hour; a 5xx, a timeout or an answer that doesn't read as a PartInsight moves on without a pause. The answer is checked with the same schema before it goes back, and the app reads it again.
- Limit: `ai_take` counts one analysis before the providers are asked, in one statement, so parallel requests can't pass 20; `ai_refund` gives it back when they all fail. Only the function (service role) may call either; a browser only reads its own day's count, for the usage bar.
- Secrets: `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` (a provider without its key is left out); `GEMINI_MODEL`, `GROQ_MODEL`, `OPENROUTER_MODEL` and `AI_ORDER` change models and order without a deploy. Free tiers change often: check each console. One account per provider, never several to stretch a limit.
- Tests: the router, the handler and the Supabase calls against fake fetches, the migration on a local Postgres, the bundle in the edge check. No provider is called from the repo.

### 3.3 Contract

```jsonc
// What the model returns (packages/ai/src/schema.ts). Read field by field: anything invalid is
// dropped and asked by hand. Vectors are objects because structured outputs have no tuples.
{
  "object": "wall shelf bracket",
  "confidence": 0.82,
  "loads": [{
    "direction": { "x": 0, "y": 0, "z": -1 },   // part frame: +Z up, front faces −Y
    "applied_at": { "x": 0.5, "y": 0.5, "z": 1 }, // bounding-box fractions
    "where": "top of the arm, under the shelf",
    "type": "bending"
  }],
  "cosmetic_faces": ["front"],
  "functional_features": ["2 screw holes, horizontal"],
  "environment_guess": "indoors",
  "suggested_goal": "strength",
  "suggested_material": "PETG",
  "questions": ["Will it hold more than 5 kg?"]
}
```

### 3.4 Guardrails

- Below 0.6 confidence → ask, don't assume: nothing is filled in, the guess is shown, and the user can still take it. With Claude in auto mode, Haiku answers first and Opus is asked when Haiku is unsure.
- Loads land on a real face: the one nearest the model's `applied_at` that the force pushes into. Directions within 20° of that face's normal or an axis snap onto it. The user sees the arrow and can flip, turn or remove it.
- Everything the AI fills in is marked "suggested" until the user touches it, and one button takes it all back.
- What leaves the browser: seven 512 px views (six sides and a three-quarter view) and a few numbers (size, volume, area, triangle count, centre of mass, largest flat faces). Never the file, its name or the mesh. A dialog lists this before the first request to each cloud provider. Ollama sends nothing out.
- The free AI sends the same views (and the sheet made from them) through Layerwise's Edge Function, which keeps nothing of the part, only the day's count per account. Its dialog says that free tiers may use what they receive to train their models, and not to use it for a part that must stay private.
- Keys stay in the browser: in the tab's session unless the user ticks "remember on this device", and only ever sent to their own provider.

### 3.5 Layerwise in your chat: the connector (Phases 5b and 5c)

The providers above need an API key, paid per use. Most people have a chat account instead, often Claude on a free or Pro plan. A chat plan can't be spent from inside another app, and using a chat login that way is against the terms. MCP turns it around: the person stays in their own chat, and the chat calls Layerwise.

**The flow (Phase 5c):**

1. The person searches "Layerwise" in Claude's connectors (Settings → Plugins), turns it on and signs in to Layerwise in one click (D11). From then on it is in every chat of theirs, on their own plan.
2. They ask for a part in words, with measures or a photo: *"a hook for a backpack, M4 screw, 8 cm"*.
3. Claude calls `make_part` with a **recipe**: boxes, cylinders, spheres, extruded and revolved profiles, holes, unions and cuts, in millimetres. The server builds it with Manifold and returns the seven views, so Claude checks it and fixes the recipe until the part is right.
4. The result shows **in the chat** as a card (an MCP App): the part in 3D, the top 3 orientations with their reasons, the estimate. Claude can also call the engine's tools (`orient`, `recommend_settings`, `split`) on it.
5. **"Open in Layerwise"** saves the part to the person's account and opens the app with it loaded, signed in. From there it is the app's flow: questions, orientation, settings, split, the 3MF.

**What the server keeps:** the recipes made in the chat (small JSON, rebuilt on demand), with the account. Never a file from the person's disk; those still stay in the browser (D3).

**Limits, said up front:** Claude builds functional parts well (brackets, hooks, boxes, spacers, adapters, lids). Organic shapes (figures, sculptures) are out of reach of a recipe; for those the person brings a file to the app.

**Pieces:**

- `make_part` and the recipe format: a schema the engine checks (sizes, closed, printable), the same in the server and in the app.
- The server over HTTP (MCP Streamable HTTP), the same tools as the local one plus `make_part`.
- Auth: Supabase Auth with Google, GitHub and email link; Supabase's OAuth 2.1 server (public beta) signs the connector in. Our own consent screen in the app.
- The app: the sign-in page (§5.4), "my parts", and opening a part from the chat.
- The MCP App card. Entry points and embedded sites in the directory need a Verified listing; the card inside a conversation does not.
- Hosting: the MCP server, the app (static) and Supabase (free tier at the start). Costs are the owner's call before anything goes live.
- The directory: submitted by the owner's own Pro account (Free accounts can't submit). Needs the repo public, a README, the licence, the data-handling answers and a contact email; Anthropic scans every version and a person reviews the first.

**The local server (Phase 5b, built):** `packages/mcp`, built to `dist/layerwise-mcp.mjs`. Claude Code, Cursor and VS Code start it from a config entry; Claude Desktop too, by hand. It works on files on disk:

- **Tools:**
  - `analyse_part`: reads a file from disk and returns the repair report, sizes and the seven views (the software renderer in `packages/mcp/src/views.ts`, no browser);
  - `orient`: the top 3 poses for a goal, with the numbers and the reasons;
  - `recommend_settings`;
  - `split`: where to cut and the dowels;
  - `export`: writes the 3MF, STL and sheet next to the part (Phase 5's package).
- **Prompts:** `print_this_part`: how to read the views and place the loads, and what to ask the user. The chat model does the AI card's job (§3.1); the engine still decides.
- **Privacy:** the file never leaves the computer. The chat sees the same summary and views a cloud provider sees today (§3.4), and the user chose that chat.
- **Tests:** unit tests, an MCP client talking to the server in memory, and the server started as its own process over stdio (what the Inspector would do, in CI). No model and no API credits.

---

## 4. Architecture

| Layer | Choice |
|-------|--------|
| App | Vite + React + TypeScript |
| 3D | three.js via React Three Fiber + drei; `three-mesh-bvh` for raycasts |
| Geometry | `manifold-3d` (WASM) for repair, cuts and connectors; own TS for metrics |
| Workers | Web Workers + Comlink |
| State | Zustand |
| Files | STL/OBJ/3MF loaders; own 3MF writer (fflate zip) |
| i18n | i18next (EN, PT) |
| Styling | Tailwind + design tokens (see §5) |
| Motion | GSAP (tool + landing), React Bits (selected components, copied into the repo), Lenis (landing only). All lazy-loaded (§5.6) |
| Tests | Vitest (engine), Playwright (flows) |
| Farm mode | Supabase (auth for shop owners only, Postgres + RLS, storage) |
| Hosting | Cloudflare Pages or GitHub Pages; installable PWA (works offline) |

```
layerwise/
├─ apps/
│  └─ web/                 # the app + landing
├─ packages/
│  ├─ core/                # engine: analyse, candidates, metrics, score, split
│  ├─ materials/           # material DB (JSON) + rules
│  ├─ ai/                  # providers + PartInsight schema
│  ├─ export/              # 3MF / STL / report writers
│  ├─ mcp/                 # local MCP server over the engine (Phase 5b, §3.5)
│  └─ farm/                # quote maths, job statuses, shop checks (the Supabase calls live in apps/web/src/farm)
├─ fixtures/models/        # CC-licensed test parts (with attribution)
└─ docs/
```

`packages/core` is pure TypeScript with no DOM, so it runs in workers, in tests and in a future CLI or slicer plugin.

---

## 5. Design, motion and 3D (making it incredible)

> **In the tool, motion explains. On the landing page, motion sells.** If an animation in the tool says nothing about the part, it moves to the landing page or it goes. (Council review, 2026-12-06.)

The goal is a tool people screenshot and share: full of movement and good-looking 3D, where every movement teaches something about the part.

### 5.1 Where the wow lives

| Zone | What it is | Motion budget |
|------|-----------|---------------|
| **Landing page** | The showreel and the Upwork case study | Full: cinematic 3D hero, scroll-driven scenes, smooth scroll, text effects, WebGL backgrounds |
| **Showroom + sign-in** | The first screen with sample parts (§5.3); the farm-owner sign-in page (§5.4) | High: live 3D scene; a decorative background is allowed (no user mesh competing for the GPU) |
| **The tool** (Drop → Ask → Compare → Export) | Where the work happens | Purposeful: every animation shows the engine or the part; a single WebGL canvas |

**Owner's notes for Phase 6 (2026-12-10):**
- **Never a still, empty wait.** Whatever you do, you see it progressing: every wait shows what is happening and moves (steps, a count, a skeleton of what is coming), with a reduced-motion still. Done (2026-12-10, the first step of Phase 6), with shared pieces in `components/Progress.tsx` (a bar, a skeleton, steps): the part printing in while it loads and between pages; the AI card's steps; the search's and the cut's bars (sweeping while Manifold loads, filling with the pieces); a bar while the 3MF or PDF is made; My parts and the consent page as skeletons; the email sign-in counting while it waits, and carrying on by itself when the link signs in in another tab.
- **The landing page's reference is [antigravity.google](https://antigravity.google/)**: its scale, pacing and motion. It sets the feel, not the look: our own brand, copy and media, nothing copied from it.

**Landing replaced (2026-12-12):** the root is now Snap (`apps/web/src/snap/`, `docs/redesign/snap.md`): a film of a spool hanger letting go along a layer, the story of why, your turn, then the site. The rest of the site takes its theme, calmly (design-system.md → v3): the filament field, the leaning buttons and cards, and the landing below are gone.

**Landing page done (2026-12-11),** `apps/web/src/landing/`, now the root of the site (the first screen for everyone):
- **The story of one real part.** A pinned stage, four screens of scroll: the shelf bracket as drawn, with the support it would need and the shelf's weight as an arrow; then the engine's own search, the part turning upside down and onto its back while the readouts count (support, height, how the weight meets the layers, ways tried, up to 199); then my pick, on its side, the layers striped along the load. Every number comes from the engine: `pnpm showroom` also writes `landing/story.json`, and `story.test.ts` fails when it goes stale. Scroll positions live in `timeline.ts` (pure, tested); the 3D and the DOM read one shared progress.
- **What you take to the printer:** the pick's settings from the same run (layer, walls, infill, supports, temperatures, plastic and time) and the three outputs. Then the Showroom's shelf, the privacy sentence revealed word by word with the scroll (React Bits' ScrollReveal, adapted), the three ways in (browser, chat, shop) and the drop zone.
- **Motion:** GSAP ScrollTrigger and Lenis, on GSAP's ticker, loaded after the page has painted and only here. The 3D (one R3F canvas, frames on demand) starts at the first scroll, touch, pointer or key, or a quiet moment three seconds in, so the headline is first. Reduced motion: no pin and no smooth scroll; the pick stands still and the three steps are a plain list with the numbers. A "Skip to the settings" button jumps past the story.
- **Checked** in a cloud container: Lighthouse 95 · 100 · 100 · 91 on a phone, 100 · 100 · 100 · 91 on a desktop; axe finds nothing (motion, reduced motion, light theme); desktop, phone, reduced motion and light theme reviewed in screenshots ([phase6-budgets.md](phase6-budgets.md)).
- **v2 (2026-12-11), the computer first.** The owner asked for the whole site to be astonishing (buttons, backgrounds, 3D you can play with, easter eggs, something to touch at every moment) and then set the focus on the computer, with phones kept working. A council of five advisors set the rule: the engine is the toy and every effect comes from printing (design-system.md → v2). Built:
  - **Your turn:** on a computer the first screen's bracket answers the pointer: drag to turn it, click a face to lay it on the bed; the engine measures each pose live (overhangs, support pillars, height, how the weight meets the layers) and "Now show me yours" runs my real search on your computer, timed, with every pose as a dot on the side of the part it would put down; the part turns until my pick's dot touches the bed, and you see how many of my poses yours beats (scored together, `landing/play.ts`, tested).
  - **The filament field** (`lib/field.ts`, `components/Backdrop.tsx`): short beads of filament laid like a toolpath behind every page but the tool and the pages for reading; around the pointer they part into a ring and heat to the accent, cooling behind it; a click sends a ring out. 2D canvas, only while something moves.
  - **Buttons and cards are printed slabs** (`components/button.ts`, `.lw-btn`, `.lw-card`, `lib/buttons3d.ts`), site-wide: a layered edge, a fill that prints in in six steps, a lean and a sheen that follow the pointer; the main calls are magnetic.
  - **Titles that print** (SplitText, line by line in ten layers), a **Z rail** that counts layers as you scroll and jumps to sections, **cards** for the three ways in with drawings that reprint, the privacy sentence **inside its five walls**, a **slicer-like preview** on the settings sheet, the **skirt** round the drop zone.
  - **The name printed in layers** at the foot, with a layer shift on hover and the last letter finishing as you arrive; the page **speaks G-code** on a printer's display (G28, M84, M17, M300, M117, M115) and the Konami code reprints it (`landing/firmware.ts`, tested); a **404** where the page didn't stick to the bed.
  - Checked: Lighthouse 93 · 100 · 100 · 91 on a phone and 100 · 100 · 100 · 91 on a desktop; axe clean (motion, reduced motion, light).

### 5.2 Motion catalogue (the tool)

Every item has a reduced-motion version: its final frame, or two still panels.

| Moment | What moves | What it explains | Reduced motion |
|--------|-----------|------------------|----------------|
| **Print-in reveal** | The dropped part builds up layer by layer (a clipping plane rising like a nozzle pass) | "This is about layers", in one second | Part appears whole |
| **Mesh repair** | Fixed edges and holes pulse once, then settle | What "we fixed 3 holes" means | Fixed areas outlined |
| **Search swarm** | Ghost copies of the part rotate through the candidates while an orientation sphere paints itself as a score heatmap | The progress bar *is* the explanation: hundreds of options, scored live | Heatmap sphere only, no ghosts |
| **Goal switch** | Choosing Strength → Looks re-orients the part smoothly | Instant cause and effect | Snap to the new pose |
| **Load + layers** | Arrows flow along the load; layer lines are striped across the part | Load along the layers vs across them | Static arrows and stripes |
| **Before → after** (the money shot) | The part rotates from its upload pose to the best pose; support columns shrink; a counter runs to "−38% supports" | The core promise in one shot | Before and after panels, side by side, with the numbers |
| **Compare top 3** | Three mini viewports; choosing one expands it (GSAP Flip) | Keeps context while choosing | Instant layout change |
| **Split** | Exploded view: pieces slide apart along the cut plane, then pins or dovetails appear | Makes the split readable | Exploded still |
| **Export** | The part settles onto a print bed; the file card slides in | Closure | Static success state |
| **Micro-interactions** | Buttons, counters, text reveals, toasts | Feel | Fades only |

**Share card (stretch):** a 5-second loop of the before → after shot with the headline number, exported as MP4 or GIF for Reddit, Printables and the shop report. **Done (2026-12-10):** under the export card when the pose saves support. The 3D view replays the turn while a 2D canvas copies each frame (straight after it is drawn: a WebGL canvas keeps no picture once shown) and writes the number over it; MediaRecorder makes an MP4 in Chrome and Safari, a WebM in Firefox. No GIF: a GIF of 5 s at 30 fps would be ten times the size. Reduced motion: a PNG of the chosen pose with the number.

**Swarm performance:** ghosts are instanced copies of a decimated mesh (target ≤ 20k triangles). Workers send candidates in batches, and the ghosts switch off when the frame rate drops below the budget (§5.6). The Phase 1 debug viewer (§6) is the first version of this scene.

### 5.3 Showroom (the first screen)

The first screen, once signed in, is the drop zone plus a shelf of 4–6 sample parts (hook, wall bracket, snap clip, gear, phone stand, vase) in one 3D scene.

- Hovering spins a part. Clicking runs the whole flow on it with results cached from the real engine at build time, so it's instant.
- Sample parts are our own models, or CC-licensed with attribution. No recognisable characters or brands.
- The same scene component powers the landing hero and the sign-in page.

**Done (2026-12-10).** On the first screen, under the drop zone, in place of the goals list (since 2026-12-11 the shelf is a section of the landing page, under the story, and the drop zone is the landing's last section):
- Six parts, each a lesson: shelf bracket and clip (support gone), mushroom and lid (upside down), wall hook (on its side), gear (already right).
- Their poses come from the real engine, worked out as the tool does for a part opened with the forces it was made for (the hook's pull down, the bracket's shelf load), placed where the engine would place them. `pnpm showroom` writes them to `apps/web/src/showroom/shelf.json`, and `shelf.test.ts` fails when they go stale, so the first screen never loads the engine. Each caption quotes the engine's numbers ("On its side · no support, where it needed 32.4 cm³").
- One WebGL canvas over the cards, loaded after the page; the cards and captions are HTML, there at once, with a skeleton where each part will be. The camera is orthographic, one unit to a CSS pixel, so each part is drawn over its card. Not drei's `View`: its off-screen check assumes a full-screen canvas.
- Once the shelf is in view, each part turns from the pose it came in to the engine's, one after another; pointing at a card, or focusing it, spins that part. Reduced motion: every part already in its pose, nothing turning.
- A card is a link, `#try=<part>`. It goes through sign-in like `#ask`, opens the part, and places those forces (their arrows are there, to change or remove), and runs the real search once the part has printed in. The hook's caption leads with the strength lesson: the layers run along the load; the search takes under 0.3 s on these parts, so it runs live instead of from a cache.
- The sign-in page reuses it (§5.4): the 3D pieces are shared in `src/showroom/` (`PartOnBed`, `ShowroomCanvas`, `stages.ts`).

### 5.4 Sign-in page (Phase 5c, the 3D treatment in Phase 6)

Everyone signs in here, in one click (D11): people using the tool, the connector's consent step, and print-service owners. The page gets the full 3D treatment:

- **Layout:** the form on the left (email magic link, plus Google/GitHub, through Supabase Auth); the 3D scene on the right. On mobile, the scene becomes a short banner above the form.
- **Scene:** three sample parts (hook, bracket, clip) loop from "upload pose" to "best pose", each with a one-line caption: *"Strength: the layer lines now run along the hook."* It reuses the Showroom component.
- **Background:** one React Bits WebGL background is allowed here; it pauses when the tab is hidden.
- **Clients** coming through a shop link never see this page.
- **Reduced motion or a weak GPU:** a still render of the three parts in their best pose.

**Done (2026-12-10).** The form on the left, as before, with what the account keeps under it; on the right the Showroom's wall hook, shelf bracket and clip, one at a time: each builds up layer by layer (the tool's print-in), turns to the engine's pose and rests with its caption, then the next. The loop waits while the tab is hidden. On a phone the scene is a short banner above the form. Reduced motion: the three parts side by side, still, in their poses, with their captions. The 3D loads after the form, with a skeleton in its place.
- Not done: the React Bits background. It is allowed here, not asked for, and it would be a second WebGL context and a dependency for decoration only. The weak-GPU check goes with the §5.6 budgets.
- The connector's consent page keeps its own layout: it is a decision about access, not a showcase.

### 5.5 Design skills in the workflow

🚦 **Gate:** only `ui-ux-pro-max` and `unslop` (on tokens and copy) run before Phase 1b passes. Everything else waits until the strength ranking has been checked against real prints. A beautiful app that recommends the wrong orientation is worse than a plain one that gets it right.

Order: design system → screens → components → motion → scroll → landing, and an `unslop` check to close every UI phase.

| # | Skill | When | Job | Limits |
|---|-------|------|-----|--------|
| 1 | `/ui-ux-pro-max:ui-ux-pro-max` | Phase 0 (one evening); review pass in Phase 6 | Style, palette, type pairing and UX rules for a technical-but-spectacular tool → design tokens in Tailwind, so even the Phase 1 debug viewer uses them | Tokens only in Phase 0, no screens |
| 2 | `/superdesign:superdesign` | Phase 6; Phase 7 for the sign-in page | 2–3 variants each of Showroom/Drop, Ask, Compare, Export and the sign-in page; pick one per screen | Exploration only; production code is written in the repo |
| 3 | `/react-bits:react-bits` | Phase 6 | DOM text effects, animated counters, cards, micro-interactions; WebGL backgrounds for the landing page and sign-in page | No WebGL background inside the tool (a second WebGL context fights the R3F canvas). Check each component's dependencies before adding it |
| 4 | `/gsap:gsap` | Phase 6 | Timelines for the §5.2 catalogue (print-in, before → after, Flip in Compare, exploded split); ScrollTrigger on the landing page | Every animation sits in `gsap.matchMedia()` with a reduced-motion branch and is cleaned up with `gsap.context()` on unmount; lazy-loaded |
| 5 | `/lenis:lenis` | Phase 6 (landing) | Smooth scroll on the landing page, synced with ScrollTrigger and driven by GSAP's ticker | Landing page only. Never on the tool or a 3D canvas, where the wheel drives the camera |
| 6 | `/motionsites-web-builder:motionsites-web-builder` | Optional teaser after 1b (§6, 1c); full landing page in Phase 6 | The landing page: spec, real media, build, then the screenshot-and-fix loop until it averages 8+ | Landing page only; original copy and media |
| 7 | `/unslop:unslop` | Phase 1 (direction, tokens and voice, done 2026-12-07); the closing check of every UI phase from 2 to 7; the polish pass in Phase 6 | Audit each screen against the slop signs, fix spacing → colour → icons → copy → type → layout → details → visuals → motion, and keep the direction in [design-system.md](design-system.md) | Changes craft, never features or section order. Runs after the other skills, not instead of them. Before 1b: tokens and copy only |

**Why unslop runs every phase, not once at the end:** the look is decided screen by screen. If each UI phase ends with the check, Phase 6 is polish and motion on screens that already work, not a rewrite of screens built in a generic style. The voice (the app speaks in the first person, to you) is part of the check.

### 5.6 Budgets ("done when" for Phase 6)

"Incredible" has to be testable, or Phase 6 never ends.

- **Frame rate:** 60 fps target, never below 30 fps, during the before → after shot with a 500k-triangle part on the reference laptop (integrated GPU, 1366×768; pick the actual machine in Phase 0).
- **One WebGL context** in the tool.
- **Bundle:** GSAP and React Bits load lazily, outside the tool's first load. Lenis never ships to the tool.
- **Adaptive quality:** when the frame rate drops, effects step down (no ghosts, lower pixel ratio, no shadows) before interaction suffers.
- **Reduced motion:** every §5.2 item has its still version, tested with the OS setting on.
- **No blank wait:** anything that takes more than about 300 ms shows its progress, as in the notes under §5.1.
- **Accessibility:** keyboard-usable, WCAG AA contrast, visible focus over 3D scenes, usable at 1366×768.
- **Lighthouse:** ≥ 90 on the landing page and on the tool's first screen.
- **People:** 5 strangers finish the flow unaided, and at least 4 of them can say *why* the part was flipped. That's how we know the motion did its job.

**Checked 2026-12-10** ([phase6-budgets.md](phase6-budgets.md)): one WebGL context in the tool, no GSAP, React Bits or Lenis in the app, adaptive quality (pixel ratio, then the ghost copies), the reduced-motion stills, no blank wait, axe and Lighthouse accessibility clean, Lighthouse 95–97 on the first screen. Left: the frame rate on the reference laptop (open the tool with `?fps`), and the 5 strangers.

---

## 6. Development phases

Rough pace: evenings and weekends next to studies and work. Weeks are estimates.

| Phase | Goal | Done when | Est. |
|-------|------|-----------|------|
| **0. Foundations** | Monorepo, CI, lint, i18n skeleton, licence, design tokens (`ui-ux-pro-max`, §5.5) | `pnpm dev` shows an empty app styled with the tokens; CI green; reference laptop chosen | 1 wk |
| **1. Engine v0** | Load, repair, candidates, metrics, scoring, plus a **debug viewer** (candidate ghosts and the score-heatmap sphere, unstyled) | On 20 fixture parts, our "least material" pick matches or beats OrcaSlicer's auto-orient in support volume on ≥ 15; the debug viewer shows why the winner won | 3–4 wks |
| **1b. NERD checkpoint** ⚠️🚦 | 3 parts × 2 orientations printed and broken/measured | Strength ranking agrees with reality on ≥ 2 of 3. **Opens the design gate (§5.5)** | 1 day |
| *1c. Teaser landing (optional)* | One page with the before → after shot (`motionsites-web-builder` + `gsap`) | Live on a URL; only if the Upwork case study matters more than early users | 2–3 evenings |
| **2. Ask + AI** | Objective screen, face picking, provider adapters | Bracket, hook and phone stand recognised with a correct load direction | 2 wks |
| **3. Materials + settings** | Material DB, rules, "choose for me" | Every setting has a reason string, EN + PT | 1–2 wks |
| **4. Compare + split** | Top-3 view, estimates, split + connectors | A part bigger than the bed gets a printable 2–3 piece split | 2–3 wks |
| **5. Export** | 3MF for Bambu/Orca/Prusa, STL + sheet, PDF report | Exported 3MF opens oriented with settings in all three slicers | 1–2 wks |
| **5b. MCP (local)** | `layerwise-mcp`: the engine as tools for the user's own chat (§3.5) | In Claude Desktop, asking to orient a part on disk for strength gives the top 3 with reasons and saves a 3MF next to it; the file never leaves the computer | 1 wk |
| **5c. Connector + accounts** | `make_part` and the recipe, the remote server, one-click sign-in (Supabase Auth), the card in the chat, opening a part in the app; then the directory submission (§3.5) | Someone who has never seen Layerwise finds it in Claude's connectors, signs in with Google, asks for a hook in words, sees it in the chat with its best orientation, and opens it in the app ready to export the 3MF | 3–4 wks |
| **6. UI + motion** | Screens, Showroom, the 3D sign-in page (§5.4), the §5.2 motion catalogue, landing page; skills 2–6 of §5.5 | Every budget in §5.6 met | 4 wks |
| **7. Farm mode** | Shop link, quote, queue, on the accounts of 5c ([the plan](phase7-plan.md), approved 2026-12-10) | A test shop owner signs in and takes a job from link to "done" | 3 wks |
| **8. Validation** | Full protocol at NERD (§7) | Weights tuned; results published in `docs/validation.md` | 2 wks |
| **9. Launch** | v1.0 | Posted on r/3Dprinting, Printables, Show HN; case study on Upwork | 1 wk |

> ⚠️ Phase 1b is deliberately early. If the strength scoring is wrong, everything built on top of it is wrong too. One afternoon at NERD after Phase 1 is cheap insurance; the full validation stays in Phase 8.
>
> 🚦 It is also the **design gate**: before 1b, design means tokens only. The debug viewer in Phase 1 counts as engine work. It exists to see why the score picked an orientation, and Phase 6 polishes it into the search-swarm animation.

### Progress (updated 2026-12-10)

| Phase | State | What's left for "done when" |
|-------|-------|------------------------------|
| 0 | ✅ Built: monorepo, tokens, EN/PT, CI. Public at [cerejo2/layerwise](https://github.com/cerejo2/layerwise) since 2026-12-07, CI green | Reference laptop not chosen |
| 1 | 🟡 Engine v0, repair, STL/OBJ/3MF, 20 test parts and the debug viewer built and tested (101 tests). Benchmark and 1b **simulated** (below) | Run the 20 parts through real OrcaSlicer; the 1b prints at NERD; the 500k-triangle timing on the reference laptop |
| 2 | 🟡 Questions screen (`#ask`), face picking, the free AI (D17, picked by default) and the Claude/Gemini/Ollama adapters, built and tested (153 tests). Done-when check passes with **simulated** answers (below) | A check against a live model. Not planned: it costs API credits, and the project doesn't spend any. `pnpm ai:live` stays for anyone who runs it with their own key. The free AI is deployed (the `ai` Edge Function and the `free_ai` migration) and goes live once the owner adds at least one provider key to Supabase's Edge Function secrets: `GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY` |
| 3 | ✅ Filament table, printer profile, "choose for me", the filament in the search, and recommended settings with a reason each (205 tests). Done-when passes on the 20 parts (below) | Nothing for "done when". The values are datasheet starting points; the Phase 8 prints check them |
| 4 | ✅ Bed size, estimates as ranges, the side-by-side comparison, where to cut (core), the cut and dowels (Manifold, `packages/cut`), each piece searched, the split card and the exploded view (257 tests). Done-when passes on 3 large parts × 3 beds, on my measures (below) | Nothing for "done when" as defined: "printable" means it passes the split check, not a slicer. The pieces now slice in all three slicers (Phase 5 below); printing them is owed. Dovetails come later |
| 5 | ✅ The part as it will print, the 3MF with PrusaSlicer's and Bambu/Orca's per-object settings, the STL with a settings sheet (Cura's names, EN/PT), the PDF report, the export card (338 tests). Done-when passes: the 43 exported files open in PrusaSlicer 2.9.7, OrcaSlicer 2.5.3 and Bambu Studio 2.9.2 with the pose and settings kept, and slice with them (below) | Nothing for "done when". Checked through the slicers' command lines, not yet looked at in their windows; no print yet |
| 5b | 🟡 `layerwise-mcp`: the five tools and the prompt over the same engine as the app, the bundle a chat app starts with `node`, setup for Claude Desktop, Claude Code, Cursor and VS Code (357 tests). The server side of done-when passes over stdio (below) | The chat itself: asking Claude Desktop to orient a part for strength (the owner's Pro plan). That runs in the owner's own Claude Desktop. Not on npm. The connector everyone can find is Phase 5c |
| 5c | 🟡 Built: the recipe (`packages/cut/src/recipe.ts`: checked, built with Manifold, carried in a link), `make_part` and the `make_this_part` prompt, the app opening a part from the chat's link (`#make=`); the remote server as the `mcp` Edge Function (the same tools over HTTP, signed in through Supabase), one-click sign-in (Google, GitHub, email link), My parts (`#parts`) keeping the chat's parts in the account, the consent step (`/oauth/consent`), and the app's "Use Layerwise in Claude" section with the connector's address; the card in the chat (an MCP App: the part in 3D, the best three poses, "Open in Layerwise"), checked in a simulated chat app | Seeing the card in Claude itself (the owner's check); the email link for everyone (custom SMTP: Supabase's own only sends to the team); the directory submission from the owner's Pro account, with every answer and the screenshots ready in [directory-submission.md](directory-submission.md) |
| 6 | 🟡 Started 2026-12-10 **before 1b**: the owner opened the gate (§5.5) for the work that doesn't depend on the strength ranking. Done: no blank wait (§5.1 notes); from §5.2 the print-in (a clipping plane rising in 36 bands as the part appears in 3D), the before → after (the part turns from the pose it was opened in to the chosen one, the support it would have needed there shrinking down to the bed as the support saved counts up), the goal switch (the pose turns between options), the layers striped across the part on the bed, a chosen force arrow tapping its face, the Compare highlight sliding between columns (CSS, not Flip: Compare is a table, not three viewports) and the saved file rising in; the search swarm (core passes each pose it evaluates to onProgress; the worker sends them in batches; copies of the part turn through the newest poses while a sphere fills with one dot per pose coloured by its support; a search faster than 1.4 s replays its real poses at a watchable pace; reduced motion: the sphere only, nothing held back; no copies above 20k triangles); the mesh-repair pulse (core keeps its patches as the mesh's last triangles, tested; once the part has printed in they light up once in the success green, seen through the part, and fade (orange stays for the action and the best); reduced motion: a still tint for 2 s); the split (the part stands whole for a moment, the pieces slide apart along the cuts, then the dowels grow in the gaps; reduced motion: the pieces apart, still); the micro-interactions (a press is a tiny scale down on every button, counters count up, notes rise in). The §5.2 catalogue is done, the share card too: a 5-second clip of the before → after with the support saved counting up, recorded from the 3D view as it replays (MP4 where the browser can, WebM where not), or a still picture with reduced motion; made and saved in the browser. The Showroom (§5.3): six sample parts on the first screen turning to the engine's poses, opened with the forces they were made for and searched with one click. The sign-in page in 3D (§5.4): three of them printing in and turning, one after another, beside the form. The §5.6 budgets checked ([phase6-budgets.md](phase6-budgets.md)) except the two that need the reference laptop and people. The unslop pass over all of it (design-system.md). 3D motion runs in R3F's frame loop; GSAP stays for DOM timelines (Flip in Compare). The landing page (§5.1, 2026-12-11, built before the 1b prints at the owner's call): the scroll story of the shelf bracket with the engine's numbers, what you take to the printer, the shelf, privacy, the three ways in; GSAP ScrollTrigger and Lenis there only; Lighthouse 95 on a phone, axe clean | The frame rate on the reference laptop and the 5 strangers (§5.6); `/unslop:unslop` on the landing page (the skill isn't in the cloud session) |
| 7 | 🟡 Started 2026-12-10, the owner's call (the gate opened as for Phase 6; [the plan](phase7-plan.md)). Done: `packages/farm`, the quote (filament, machine time, handling once, the margin, the minimum; a range widened to 10 cents), the job statuses and who may move them, the shop settings' checks (21 tests). The database (`supabase/migrations/20261210*_farm*.sql`, applied): `shops` and `jobs` with row-level security, `move_job` and `withdraw_job`, the daily caps, the private `jobs` bucket; `supabase/tests/farm_policies.sql` runs 36 checks as an owner, another owner, two anonymous clients and a visitor on the real project, rolled back (all pass; it caught two policy bugs, fixed in the follow-up migrations). `#shop`: open a shop (name, link, note, the tool's printer form, the filaments with €/kg, the prices), open or closed, the link to copy, a quote preview for a sample part, and the queue (filters, storage used, the moves with the final price and note, opening a job in the tool with the client's answers and pose, deleting). `#s=<name>`: the tool in shop mode (the shop's printer, only its filaments, no sign-in, no cost or export cards) with a quote card. Sending: the consent step, the anonymous session, the gzipped file and a 512 px picture, `#job=<id>` with withdrawing. `farm-clean` (pg_cron, daily) deletes the files and jobs closed over 30 days ago and stale anonymous users; anonymous sessions get no free AI and no parts. The privacy page covers shops. Turnstile (CAPTCHA) is wired in for the email link and a client's first send, off until a site key is set. Checked live on the real project with a throwaway shop: send, withdraw, accept at a price, printing, open in the tool, done, delete, then cleaned up | The live run with the owner's own sign-in (the shop side); axe, Lighthouse and `/unslop:unslop` on the new pages; `/superdesign:superdesign` variants for `#shop`; before a shop link goes public, the owner turns on Turnstile (a Cloudflare site key as the `TURNSTILE_SITE_KEY` repository variable, the secret in Supabase) |

**Small changes asked on 2026-12-10** (from the owner's first live tries):
- A file can be dropped anywhere on the home page or the tool, and the tool's file button is a dashed drop area. While a part loads, the viewport shows it printing layer by layer (§5.2's print-in, in CSS: `PrintingLayers`), with the printed part as the reduced-motion still.
- The AI card says "Ask the AI · 20 free a day" when the free AI is picked, and a saved provider that has lost its key falls back to the free AI.
- While the AI works, the card lists the real steps (the views drawn, the AI looking at them with the seconds counting, the answers to fill) over the seven views it was sent. The model's reasoning isn't shown: none of the providers sends it before the answer.
- Forces marked by hand go up to eight; the AI still suggests at most three.
- The free AI's first live run failed on all three providers (Gemini 503, Groq's model renamed, OpenRouter cut off at 20 s). Gemini now retries once after a 503, OpenRouter gets 45 s, Groq uses `qwen/qwen3.8-27b`.

**Phase 1, what exists** (`packages/core`, `#debug` in the app):

- Files in: STL (binary + ASCII), OBJ (polygons fanned, negative indices) and 3MF (several objects, components and units; the ZIP is inflated with the browser's own `DecompressionStream`). Files out: STL, OBJ, 3MF.
- Repair, with a report the app shows: welds vertices, drops zero-area and duplicate triangles, makes the winding consistent per shell (inside-out files turned the right way), closes holes up to 200 edges.
- Analysis: volume, centre of mass, principal axes, flat faces.
- 20 test parts built in code (`fixtures.ts`): T-bar, hook, brackets, bridge, rod, mushroom, cup, knob, pulley, gear, plate, drone arm, standoff, clip, phone stand, enclosure, lid, ball, key fob. All watertight, one shell each.
- Candidates: upload pose, 6 axes, flat faces, principal axes, 160-point Fibonacci sphere, then a refinement ring (6° tilts) around each goal's top 3. About 180–210 poses per part.
- Metrics per pose: support volume (column rasterisation, 96 columns across, pillars stop on the part below), overhang area, height, bed contact, stair-stepping, tipping risk, load across layers (long axis if no load is given), marks on cosmetic faces.
- Scoring: min-max normalised per metric, goal weights (§2.3). Top 3 at least 20° apart, with mirror twins removed (same outcome on every metric = one option). Ties keep the upload pose.
- Reasons as codes + numbers, translated in the app. Costs are always shown ("needs about 1.8 cm³ of support", "rests on an edge").
- Big meshes: over 120k triangles, the search runs on a vertex-clustering proxy and says so; the 3D view keeps the full mesh.
- Speed in Node: a 96k-triangle sphere, 211 poses in about 1.3 s; a 499k-triangle sphere: repair 1.6 s, analysis 0.14 s, 220 poses in 1.6 s on its simplified copy (Ryzen 5 5600, one thread). Test parts take 10–55 ms.
- Debug viewer: engine in a Web Worker; any of the 20 parts or your own STL/OBJ/3MF; what repair did; part on the bed with overhangs in red and the measured support pillars; pose switches lift, turn and land the part (instant with reduced motion); score map of every pose; top 3 with reasons; full metrics of any pose.

**Phase 1, simulated validation** (`pnpm bench` writes both reports):

- [docs/benchmark.md](benchmark.md): the 20 parts, our "least material" pick against a Tweaker-3-style auto-orient written here, both measured by an independent voxel slicer model (`slicer.ts`). Result: 19 of 20 match or beat it (target 15), better on none. On 17 parts both picks need no support at all, so it mostly shows the engine finds a support-free pose when there is one. The one loss is the hex standoff, and it is the weights, not the measuring: under "least material" the engine lays it down for a wider, steadier base (bed contact 139 vs 49 mm², tipping 1.7 vs 3.8) and pays 0.17 cm³ of support, where upright needs none. Stability and contact carry 0.2 of that goal's weight; Phase 8 tunes it with real prints.
- [docs/validation-simulated.md](validation-simulated.md): Phase 1b on paper. Tsai-Hill with textbook PLA strengths, 3 virtual specimens per pose with 8% scatter, on the hook, the shelf bracket and the rod. Result: 3 of 3 agree (target 2): the engine's pick breaks at about twice the load of the export pose on all three. That factor is the 50/25 MPa ratio put into the model, so it confirms the logic, not the size of the gain.
- Neither replaces the real thing. The opponent is not OrcaSlicer and the yardstick is a model, not a slicer; the strength check only shows the engine agrees with the theory it was built on. The real Orca runs and the NERD prints still decide.

**Phase 2, what exists** (`packages/ai`, `#ask` in the app):

- Questions: goal; forces (up to 3); faces that show; where it lives; material or "pick for me". Built with tokens and copy only (the design gate is still closed): static arrows, no GSAP.
- Faces you can click: the mesh is split into faces by a flood fill that stops at 25° creases and at 50° of drift from the seed (`regions.ts`), so a cylinder wall is one face and a box has six. Picking goes through a BVH and repaints only the faces whose highlight changed.
- Forces: a click puts an arrow straight into the face; dragging the arrow turns it, snapping to the face or an axis within 20° (`snap.ts`). Flip, remove, or pick a direction from a list (keyboard).
- The search takes the answers: forces replace the long-axis guess, marked faces become the cosmetic mask.
- AI: one interface, four providers (none, Claude, Gemini, Ollama), each loaded only when picked. Claude uses structured outputs; Haiku 5.5 first, Opus 5.5 when unsure, with the server-side fallback on Opus. Gemini lists the models your key can use; Ollama lists what you have pulled. Errors are named (key, rate limit, network, Ollama unreachable, model, refused, incomplete, server).
- The seven views are drawn by the page's own renderer into an off-screen target, so the tool keeps one WebGL context.

**Phase 2, the done-when check:**

- [packages/ai/src/doneWhen.test.ts](../packages/ai/src/doneWhen.test.ts) runs every step after the model for real (a reply in the Messages API's shape, reading it, placing the load, searching with it) on the shelf bracket, the hook and the phone stand. The answers are **simulated**: written by hand in the model's format ([simulated.ts](../packages/ai/src/simulated.ts)). It shows the pipeline turns a right answer into the right force on the right face, and that a wrong direction or an unsure answer fails.
- `pnpm ai:live` asks the real Claude the same question and writes `docs/validation-ai.md`, labelled live, with the model and date. It is billed to whoever runs it, so CI never runs it, and neither does the project: there is no live result. Node has no GPU, so its views come from a small software renderer (`packages/mcp/src/views.ts`, shared with the MCP server) with the app's framing and colours.

**Phase 3, what exists** (`packages/materials`, the questions and results in `#ask`):

- Ten filaments (§2.5): PLA, PETG, ASA, ABS, TPU, PA, PC and the PLA, PETG and PA carbon-fibre blends, each with overhang limit, warp risk, temperatures, fan, enclosure, drying, fumes, heat and sun resistance.
- Your printer, kept in the browser: nozzle (0.2–0.8 mm), closed or open, hardened nozzle or brass. It flags what a filament needs that the printer lacks, and blocks what would damage it (fibre on brass, or through a 0.2 mm nozzle).
- "Choose for me" from the goal, where the part lives and the printer: a pick with its reasons, up to two alternatives, and a note when a better filament needs an enclosure you don't have. The pick updates live as you answer.
- The filament changes the search: its overhang limit decides what needs support, TPU counts supports much more, and warping filaments prefer a shorter first layer and a steadier base. A new measure, the first layer's span, carries that, with its own reason ("shorter first layer").
- Recommended settings for the option on the bed (§2.6), each with its reason, then what to sort out before printing and the safety line. One more measure feeds them: the flat area facing straight up, for ironing.

**Phase 3, the done-when check:**

- [packages/materials/src/doneWhen.test.ts](../packages/materials/src/doneWhen.test.ts) runs the 20 parts through the real search with each filament's limit, takes the pose each goal picks, and asks for settings under every place and 16 printer set-ups: 80 000 combinations. Every one gets all thirteen settings, each with a reason, inside the filament's ranges and the nozzle's limits, and between them they reach every reason the rules have.
- [apps/web/src/i18n/locales.test.ts](../apps/web/src/i18n/locales.test.ts) checks that every reason and warning has words in English and Portuguese, with exactly the parameters the rules send.

**Phase 4, what exists** (`packages/core/src/split.ts`, `packages/cut`, the results in `#ask`):

- Your bed size, kept with the printer. Poses that don't fit aren't offered while any does; the check allows any angle on the bed (Carver's condition) and 3 mm of margin.
- Time, filament and cost for every pose, always as a range (§2.8), from the recommended settings, at a price per kg you can change and that is kept.
- Side by side: the three options and the pose as loaded, with time, filament, cost, support, height, and strength and looks from 0 to 100 against every pose tested. A column is a choice.
- Where to cut (core, plain TypeScript): cross-sections along the principal axes and the bed's axes; the cut goes where the part is narrowest, never across a marked face and at least 10 mm from a force. Two pieces when two do it, three when they don't. Every piece must fit lying steady: on its cut face or a flat face, never tilted on a corner or stood on a thin edge (at most 3 times taller than its base is wide).
- When to cut: the part fits in no pose (automatic), or the pose on the bed needs support over a quarter of the part's volume (an offer). For support, a cut through a narrowing is kept only if the pieces need half the support or less.
- The cut (Manifold, WASM, 543 KB, loaded only when a part is cut): each piece closed, with dowel holes 0.15 mm wider than the dowel and at least 2 mm of wall around and below, a pair where there is room, one where not, glue only where none fits. The dowels are printed apart, lying on a small flat.
- Each piece goes through the same search with the same answers: the marked faces and the forces follow the triangles they were on.
- The split card: why, the gain line («−62% de suporte face à peça inteira, +2 cavilhas»), the dowels to print, each piece's settings, and a table of the pieces with their total. The 3D view shows the pieces apart along their cuts, with the cut faces and dowels in their own colour. It is a still: the animation is Phase 6's.

**Phase 4, the done-when check:**

- [packages/cut/src/check.ts](../packages/cut/src/check.ts) cuts three large parts that are not among the 20 (a 400 mm rail, a 330 mm tube, a 300 × 300 carpenter's square) for beds of 180, 220 and 256 mm, and measures every piece without reusing the cutting code: 2 or 3 pieces, closed, fitting and steady in the pose the search picks, every hole as planned with its wall intact, and the volume conserved minus the holes. Result: 9 of 9 ([docs/split-check.md](split-check.md)). A test runs the same check in CI.
- `pnpm bench --stl <dir>` writes the pieces as STL, each in the pose the search picked and turned to fit the bed, with the dowels lying on their flat, ready to slice by hand.
- "Printable" means it passes these measures. Since Phase 5 the pieces also slice in all three slicers; none has been printed.

**Phase 5, what exists** (`packages/export`, the export card in `#ask`):

- The part as it will print: turned so the chosen side is down, on z = 0, and turned about the vertical only when that is the only way it fits the bed. Every file starts from it.
- 3MF: one object per print, already in the bed frame, with the per-object settings each slicer reads (`Slic3r_PE_model.config` for PrusaSlicer, `model_settings.config` for Bambu Studio and OrcaSlicer), from their source at the pinned releases. No project configuration, so the user's printer profile stays. Temperatures, fan and speeds belong to the filament and the printer, so they go on the sheet, not in the file. The Application line says Layerwise.
- STL and sheet: the part turned, and a plain-text sheet in English or Portuguese with each setting, its reason and where Cura 5.14 keeps it (in Cura's own words).
- PDF report: written here, no library. The pictures of the part, the numbers, why this pose, a table of settings per piece, what to check before printing. Standard fonts, A4, a page number on every page.
- The export card: 3MF, STL + sheet, PDF. A split part gives one ZIP with a file per piece and one plate of dowels.

**Phase 5, the done-when check:**

- [packages/export/src/check.ts](../packages/export/src/check.ts) exports the 20 test parts (each in the pose the engine picks for its goal, goals and five materials in turn) and every piece and dowel plate of the split check, as the app does, and reads each file back from its bytes: the app's own 3MF reader opens it, every object keeps its triangles and volume, stands on z = 0 inside the bed, and carries exactly the settings for both slicer families; the STL of the same pose reads back the same. Result: 43 of 43 ([docs/export-check.md](export-check.md)).
- `pnpm slicer-check` opens those 43 files in PrusaSlicer 2.9.7, OrcaSlicer 2.5.3 and Bambu Studio 2.9.2 through their command lines: each loads and saves the file as its own (pose and every setting kept), then slices it on a printer with the file's bed (the layer height in the G-code is the object's, and ironing is there when asked). Real runs ([docs/slicer-check.md](slicer-check.md)).
- Not checked: the files in the slicers' windows, and printing.

**Phase 5b, what exists** (`packages/mcp`, setup in [its README](../packages/mcp/README.md)):

- The same engine as the app, in Node: the file is read from disk (STL, OBJ, 3MF, up to 500 MB) and repaired in memory, the search and the settings are the app's, and so are the words: the reasons, settings and notes come from the app's EN/PT locale files.
- `analyse_part` gives the sizes, the repair report and the seven views as PNG, each after its name, so the chat model reads the part the way the AI card does (§3.1). `orient` gives the top 3 and the pose as loaded, with reasons and ranges of filament, time and cost; `recommend_settings` the settings for one option; `split` the cut and the dowels; `export` writes next to the part (or in a folder it is given), never over an existing file. Every result also comes as structured data.
- The forces are directions in the file's own frame, with an optional point as fractions of the box; the server finds the faces they act on, as a click in the app does.
- No answer means a default the chat is told about: balanced, PLA, a 220 × 220 × 250 mm bed, no forces.
- Built with esbuild into `dist/` (the dynamic imports of the AI providers stay as chunks that never load); Manifold stays outside and loads only when a part is cut.

**Phase 5b, the check so far:**

- In tests ([server.test.ts](../packages/mcp/src/server.test.ts), [stdio.test.ts](../packages/mcp/src/stdio.test.ts)): a client lists the tools and the prompt, gets the seven views, orients the hook for strength with a force (three options, reasons in words, the estimate), answers in Portuguese, writes the 3MF next to the part and reads it back, and turns a wrong path into an error the chat can read. Over stdio, the server started as a chat app starts it cuts the 220 mm rail into pieces and writes each one next to it.
- By hand, the built bundle started from another folder: the hook analysed (7 views, 0.4 s), oriented for strength in Portuguese (191 poses, 36 ms), exported to a 3MF next to it; the rail split for a 220 mm bed.
- Not checked yet: a real chat. Asking Claude Desktop on the free plan is the owner's step, in their own app.

**Phase 5c, what exists so far:**

- The recipe: `{ v: 1, name, steps }`, each step a box (optionally with rounded upright edges), cylinder or cone, sphere, extruded outline or revolved outline, turned, moved, repeated and mirrored, then added, cut away or kept as the overlap, in order. Millimetres and degrees; at most 200 steps, 500 solids, 1000 mm. `checkRecipe` says which step is wrong and why, in words the model can act on; `buildRecipe` builds it with Manifold and reports what still goes wrong (nothing left, pieces that don't touch).
- The link: the recipe as URL-safe text after `#make=`, so it reaches the app without passing through any server. A hook of five steps is a link of about 600 characters.
- `make_part` checks and builds the recipe, returns the size, volume, the seven views and a `part_id` (`made:…`) that the other tools take as a path, and the "Open in Layerwise" link (`LAYERWISE_APP_URL`, the local app until there is a public one). A part made in the chat exports to `~/Layerwise` unless given a folder.
- The app: a `#make=` link builds the part in the engine worker and opens it in the questions screen, marked "Made in Claude"; from there it is the usual flow. A broken link says so and leaves the part on screen.
- The remote server (`packages/mcp/src/http.ts`, `remote.ts`): MCP over Streamable HTTP, stateless, for a Supabase Edge Function. Without a token it answers 401 with the address of its OAuth metadata (RFC 9728), which names Supabase Auth as the sign-in; every token is checked against Supabase Auth. It offers `make_part`, `orient`, `recommend_settings` and `split` (no disk, so no `analyse_part` or `export`), and keeps each part made in the chat as a row of `parts` (name and recipe) under the caller's own token. Tested with a real MCP client over an in-process fetch, two accounts that can't see each other's parts, and the built bundle run as the function runs it (`pnpm --filter layerwise-mcp check:edge`).
- The bundle for the function: Manifold goes in, and its WASM as a module of base64 text, so the function needs no file beside it. The Pages workflow commits it to the `connector` branch when it changes, and `supabase/functions/mcp/index.ts` imports it through jsDelivr pinned to that commit (Supabase's deploy fetches imports only from known hosts; GitHub Pages is not one), so a deploy uploads one small file.
- Supabase: project `wpxzxobwkuydvpvlfghw` in Paris, free plan. The `parts` table with row-level security (each account reads, adds and deletes only its own rows; `supabase/migrations/`). Auth: Site URL `https://cerejo2.github.io/layerwise`, redirects allowed to that site and to `http://localhost:5173`, the OAuth 2.1 server on with its consent step at `/oauth/consent`. Dynamic client registration is on (2026-12-09, the owner's call), so Claude and ChatGPT register themselves; since anyone can register an app under any name, the consent step shows the host the answer goes back to. Sign-in providers on: Google (Cloud project `layerwise-517121`, published), GitHub (OAuth app "Layerwise") and the email link; their secrets live only in Supabase.
- The app (`apps/web/src/account/`): sign-in with Google, GitHub or an email link, in plain fetch with PKCE, so a sign-in comes back as `?code=` and never touches the hash. The tool (`#ask`, `#make=`) asks for it and comes back to the same part after. The consent step shows who is asking, what it will and won't be able to do, and who is signed in; "My parts" lists, opens and deletes; the privacy page says what is kept, where, and how to delete it. Tested against a fake Supabase (PKCE pair, the code exchange, the email link and its errors, one refresh for two callers, a refused refresh signing out, the consent calls, the parts calls with the person's token).
- Hosting: GitHub Pages builds the app under `/layerwise/` and copies it to `oauth/consent/` and `404.html`.

**Known limits, on purpose for v0:**

- Support is a straight-down pillar model, not a slicer's tree supports. It is meant to rank poses, not to predict grams; the real Orca benchmark will show how far off it is.
- The benchmark and the 1b check are simulated (see above). Every simulated number is labelled as simulated, in the docs and in the README.
- A 3MF with several objects is treated as one part printed together; the app says how many objects it merged.
- On meshes over 120k triangles the figures come from the simplified copy, so they are close, not exact.
- No bridging rule yet: a flat ceiling between two walls counts as overhang, though slicers often bridge it.
- With no stated load (no force marked, no AI), "strength" still assumes the load runs along the part's longest axis.
- Only a force's direction reaches the metrics; where it acts is shown and kept, but the load metric doesn't use it yet.
- A pose resting on an edge (no flat face on the bed) gets the maximum tipping risk and an "unstable" warning; the settings then add an 8 mm brim and slow it down. The ranking can still pick such a pose for looks (the pulley does), so it is shown, not hidden.
- The settings are rules over datasheet ranges, not a slicer profile: nothing per brand, no retraction, flow or speeds in mm/s. They are where to start, and the card says to check the spool.
- Normal or tree supports follow the goal, not the shape of the overhang.
- A dowel hole lying sideways counts as overhang in the support measure, though a slicer usually bridges a 5 mm hole; a split can show a little more support for it.
- Joints are dowels or glue. Dovetails, and pins printed onto one piece, come later.
- At most three pieces: a part that needs four says so instead.
- The split for support only tries cuts through narrowings; a part without one is never split to save support.
- The pieces' total leaves the dowels out (a few grams).

---

## 7. Validation protocol (NERD)

- **Parts:** a hook (tension across layers), a bracket (bending), a clip (flex), a vase-like shell (looks) and an overhang-heavy figure (supports).
- **Per part:** Layerwise's top pick vs a slicer auto-orient vs a deliberately bad orientation.
- **Measure:** actual print time and grams (from the printer or slicer), break load (luggage scale or weights until failure), and a looks score (3 people, blind, 1–5).
- **Same** printer, filament spool and nozzle for every print. Log everything in `docs/validation.md` with photos.
- **Success:** predicted ranking matches measured ranking in ≥ 80% of comparisons.

---

## 8. Risks

| Risk | Impact | Mitigation |
|------|--------|------------|
| Scoring wrong without real prints | High | Phase 1b checkpoint; publish validation data |
| Slicers add goal-based orientation | Med | Our moat is the whole flow: explain + split + farm intake + any slicer |
| Huge meshes freeze the browser | Med | Workers, decimation, progress UI |
| Vendor 3MF settings formats change | Med | Isolate per-vendor writers; fixture tests per slicer version |
| Patents on stress-based orientation (e.g. Autodesk US10239258) | Low–med | Use the common layer-vs-load heuristic, not their cross-section stress method; get a proper check before any commercial use (not legal advice) |
| Name clash: "LayerWise" was a Belgian metal-printing company (acquired by 3D Systems) | Low–med | Check EUIPO/USPTO trademarks before buying a domain |
| AI keys scare users | Med | Works fully without AI; Ollama for local |
| Scope creep | High | Phases are gates: don't start the next until "done when" is met |
| Simulated results read as real ones | Med | Simulated reports say so in their title and first paragraph; real Orca runs and NERD prints replace them before any claim goes public |
| Design work eats engine time | High | Design gate at 1b (§5.5); tokens only before it; §5.6 budgets make "incredible" testable, so Phase 6 has an end |
| Motion tanks the frame rate on integrated GPUs | Med | One WebGL context in the tool, decimated instanced ghosts, adaptive quality, lazy-loaded libraries |
| A sign-in screen scares off hobbyists | Med | One click (Google, GitHub or an email link), no form; the 3D sign-in page shows what you get before you sign in (§5.4) |
| The connector's server costs money or goes down | Med | Free tiers at the start; the server keeps only small recipes; the local server and the app work without it |
| Claude's recipe makes a part that looks right and isn't | Med | The server checks it (closed, printable, sizes as asked) and shows Claude the views; the person sees it in 3D before opening it |
| Too many animation engines in the bundle | Low–med | GSAP is the only animation engine in the tool; check each React Bits component's dependencies before adding it |

---

## 9. Working with Claude Code

- **One phase = one GitHub milestone;** each row in §6 becomes 3–8 issues.
- **`CLAUDE.md`** at the root: stack, commands, conventions, "never touch X".
- **Phase prompt template:**

```
Phase <N>: <name>
Goal: <one line from §6>
Done when: <criteria from §6>
Context: docs/WORKFLOW.md §<sections>
Constraints: packages/core stays DOM-free; tests first for metrics; EN+PT strings
Plan first, wait for my OK, then implement issue by issue.
```

- Engine work: tests before code (Vitest with the fixture parts).
- Design work: load each skill in the phase §5.5 assigns to it: `/ui-ux-pro-max:ui-ux-pro-max` in Phase 0, `/unslop:unslop` on tokens and copy before 1b and as the closing check of every UI phase after it, the rest from Phase 6, once the 1b gate has opened. UI phase prompts add two lines:

```
Skills: /superdesign:superdesign → /react-bits:react-bits → /gsap:gsap → /lenis:lenis (landing) → /motionsites-web-builder:motionsites-web-builder (landing) → /unslop:unslop (closing check)
Budgets: docs/WORKFLOW.md §5.6 (60 fps target, one WebGL context, reduced-motion stills, lazy-loaded motion libs)
```

---

## 10. Open questions

1. ~~**Licence**~~ **Decided (D13): Apache 2.0 with a NOTICE file.** Permissive, so others can use and change it, but the credit has to stay. It rules out copying GPL code (Tweaker-3 and friends): the engine stays our own.
2. **Domain:** `layerwise.app`? Check after the trademark search.
3. **NERD:** confirm access, filament budget and dates for 1b and Phase 8.
4. **Printer profiles:** which 10 printers ship in v1? (Bambu A1/P1S/X1, Prusa MK4/Core One, Creality K1/Ender-3 V3, Elegoo, Anycubic, Voron.)
5. ~~**Accounts beyond farm mode?**~~ **Decided (D11, 2026-12-08): everyone signs in, in one click.** The account keeps the parts made in the chat and the printer; files from the disk still stay in the browser.
6. **Reference laptop** for the §5.6 frame-rate budget: a real machine with an integrated GPU, chosen in Phase 0.
7. **Teaser landing (1c):** worth doing only if the Upwork case study matters more than early users.
8. **Remote MCP (claude.ai web, ChatGPT)?** Needs a public server and sends the mesh to it (§3.5). Only if a server exists for another reason, with its own consent step.
