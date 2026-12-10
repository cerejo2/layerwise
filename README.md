<div align="center">

# Layerwise

**“Tell me what the part is for. I'll find the orientation, settings and cuts to get there, and tell you why.”**

**[Try it](https://cerejo2.github.io/layerwise/)** · [Português](README.pt.md) · [Workflow](docs/WORKFLOW.md) · Status: phase 1, the engine (v0.2)

</div>

---

## Why

Your slicer can auto-orient a part. It just doesn't know what the part is *for*.

A hook that will hold a bag, a clip that must flex, and a figurine that has to look perfect each want a different way up. Get it wrong and you get prints that snap along the layer lines, faces scarred by supports, and hours of plastic in the bin.

Layerwise asks one question first, **what's the part for?**, and works backwards from the answer.

## What it does

- **Goal-driven orientation.** Strength, looks, speed, least material or balanced. Each goal is scored over hundreds of candidate orientations.
- **Explains every choice.** *"Flipped upside down: the large flat face sits on the bed, so supports drop by 38%."*
- **Shows its thinking.** Your part prints itself in, layer by layer. Ghost copies sweep through hundreds of orientations while a sphere lights up with their scores. Then the part rotates to its best side as the supports melt away and the counter runs to *−38%*.
- **Try it without a file.** A showroom of sample parts (a hook, a bracket, a clip, a gear) you can spin and run straight away.
- **Recognises your part (optional AI).** It works out what the part is, where the load goes and which side must look good. A free AI comes ready with your account (20 analyses a day), or bring your own key (Claude, Gemini), or run fully local with Ollama. Without AI, you answer a few questions instead.
- **Picks the material, or lets you.** PLA, PETG, ABS, ASA, TPU, nylon, PC and carbon-fibre blends, chosen from your goal and where the part will live.
- **Recommends settings.** Layer height, walls, infill density and pattern, supports, brim and temperatures, each with a one-line reason.
- **Compares side by side.** The top 3 options with time, grams, cost, supports, strength and looks.
- **Splits big or wasteful parts.** Cut planes plus pins or dovetails, but only when splitting actually saves time or plastic.
- **Make it in Claude (planned).** Find Layerwise in Claude's connectors, sign in, and ask for a part in words: *"a hook for a backpack, M4 screw, 8 cm"*. Claude makes it, shows it in the chat with its best orientation, and one button opens it here, ready for the print. It runs on your own Claude plan.
- **Works with any slicer.** Exports an oriented 3MF with settings for Bambu Studio, OrcaSlicer and PrusaSlicer, or an oriented STL plus a settings sheet for Cura and the rest.
- **Print-service mode.** A shop sets its printer, filaments and prices once and shares its link. Its clients open a part there, answer the same questions, get a quote as a range and send the job, with no account. The shop takes it from a queue (accept at a price, print, done, collected) and opens each job in the tool with the client's answers.
- **One-click account, private files.** Sign in with Google, GitHub or an email link, no password. A file you open runs in your browser and never leaves your machine unless you choose a cloud AI provider or send it to a shop through its link, after a consent step that says what goes and for how long; your account keeps only the parts you make in Claude and your printer.
- **English and Portuguese.**

## How it works

```mermaid
flowchart LR
  A[Your file] --> B[Repair]
  B --> C[What is it for?]
  C --> D[Score orientations]
  D --> E[Split if worth it]
  E --> F[Settings]
  F --> G[Compare top 3]
  G --> H[Export to your slicer]
```

The engine scores each orientation on overhangs, support volume, how the load runs against the layer lines, build height, bed contact, stability, and which faces end up on supports. Your goal decides the weights. The AI only *recognises and asks*. The geometry makes the decision.

Full design in [WORKFLOW.md](docs/WORKFLOW.md).

## Design

Layerwise should feel as good as it works. Three rules hold it together:

- **In the app, motion explains.** Every animation says something about your part: where the load goes, what the supports cost, why this side faces down. The landing page is where motion gets to show off.
- **One 3D canvas.** The app draws everything in a single WebGL canvas, so a 500k-triangle part stays smooth on an ordinary laptop.
- **Everything has a still version.** With reduced motion turned on, each animation shows its final frame instead.
- **Quiet around the part.** Warm greys and one orange for what matters; the colour goes into the part and the score map. And it talks to you plainly, in the first person.

Motion catalogue, sign-in page and performance budgets: [WORKFLOW.md §5](docs/WORKFLOW.md).

## Supported (planned v1)

| | |
|---|---|
| **Files** | STL, 3MF, OBJ (STEP later) |
| **Materials** | PLA, PETG, ABS, ASA, TPU, PA, PC, CF blends |
| **Export** | 3MF (Bambu Studio, OrcaSlicer, PrusaSlicer), STL + settings sheet (Cura and others), PDF report |
| **AI** | Claude, Gemini, Ollama (local), or none |

## Roadmap

- [x] Phase 0: foundations
- [ ] Phase 1: orientation engine v0 (+ early real-print checkpoint). *Engine, mesh repair, STL/OBJ/3MF and the debug view are built. The 20-part benchmark and the strength check are simulated for now ([benchmark](docs/benchmark.md), [strength](docs/validation-simulated.md)); real OrcaSlicer runs and real prints come next.*
- [ ] Phase 2: objective questions + AI recognition. *The questions screen is built: click a face to put a force on it, mark the faces that show, or let Claude, Gemini or Ollama fill the answers in for you to check. The recognition check passes with simulated answers ([test](packages/ai/src/doneWhen.test.ts)). It hasn't been run against a live model, because that costs API credits.*
- [x] Phase 3: materials and settings. *Ten filaments, "choose for me" from your goal, where the part lives and your printer, and the slicer settings to start from, each with its reason in English and Portuguese. The filament changes the search too: its overhang limit, warping, and TPU's dislike of supports. The values come from datasheets; the real prints in Phase 8 check them.*
- [x] Phase 4: comparison and splitting. *The three options and the pose as loaded side by side, with time, filament and cost as ranges at your price per kg. A part bigger than your bed is cut where it is narrowest, away from the faces and forces you marked, into 2 or 3 pieces joined by dowels (or glue where the wall is too thin); each piece gets its own pose, settings and estimate, and the 3D view shows them apart. The check passes on three large parts and three beds ([split check](docs/split-check.md)): that means my measures, not a slicer. Dovetails come later.*
- [x] Phase 5: export. *A 3MF that opens in PrusaSlicer, OrcaSlicer and Bambu Studio already turned and with its settings on the part; an STL with a settings sheet that says where Cura keeps each one; a PDF report to keep or send. A split part comes as one ZIP, a file per piece and one for the dowels. All 43 exported files read back right ([export check](docs/export-check.md)) and slice in the three slicers with the settings they carry ([slicer check](docs/slicer-check.md)): real runs through their command lines, not yet a print.*
- [ ] Phase 5b: a local MCP server, so your own Claude chat can use the engine on any plan, free included. *Built and tested: your chat app starts it on your computer, it reads the part from disk, gives the top 3 orientations with their reasons, the settings, the split, and writes the 3MF next to the part ([setup](packages/mcp/README.md)). What's left is asking a real Claude Desktop chat. Not on npm yet.*
- [ ] Phase 5c: Layerwise in Claude's connectors. *Claude makes the part from your words, shows it in the chat with its best orientation, and opens it in the app for the print; one-click sign-in. Built so far: Claude writes a recipe, the server builds it and gives a link, and the app opens the part from that link; the remote server with its account check, the one-click sign-in, the consent step and "My parts" in the app. Next: the server deployed and a real chat linked to it, then the card in the chat and the directory listing.*
- [ ] Phase 6: interface, motion, showroom and landing page
- [ ] Phase 7: print-service mode. *Built: the shop's page (`#shop`) with its settings, link, quote preview and queue; the shop link (`#s=<shop>`), where the tool runs on the shop's printer and filaments and gives the quote; sending a job (the file gzipped, one picture, after a consent step) and its status page; a daily clean-up 30 days after a job closes. Checked live with a throwaway shop. Next: the owner's own run from link to "done", the accessibility checks and CAPTCHA before a link goes public.*
- [ ] Phase 8: validation with real prints
- [ ] Phase 9: v1.0 launch

## Stack

React + TypeScript (Vite), three.js (React Three Fiber), Manifold (WASM), Web Workers, Zustand, i18next, Tailwind. GSAP for motion, React Bits for selected components, and Lenis for smooth scrolling on the landing page only. Supabase for accounts (one-click sign-in) and print-service mode. Deployed as a static PWA.

## Development

Needs Node 24+ and pnpm 12. Right now you get two screens. `http://localhost:5173/#ask` is the questions screen: open a test part or your own STL, OBJ or 3MF, tell it what the part is for (or connect an AI), and get the top three orientations with the settings to print them. When the part doesn't fit your bed, it shows where to cut it and how to join the pieces. Then take it to your slicer: a 3MF, an STL with a settings sheet, or a PDF report. `#debug` is the engine's debug view: what it repaired, every pose it tried and why it picked its top three.

```bash
pnpm install
pnpm dev          # app at http://localhost:5173
pnpm test         # Vitest (engine + app)
pnpm lint         # ESLint
pnpm typecheck    # TypeScript
pnpm build        # production build
pnpm bench        # simulated benchmark and the split check → docs/benchmark.md,
                  # docs/validation-simulated.md, docs/split-check.md
pnpm ai:live      # asks the real Claude about 3 test parts → docs/validation-ai.md (billed to you)
```

Flow tests (Playwright, `pnpm e2e`) are not written yet; the questions screen was checked by hand in the browser. Notes for contributors and AI assistants are in [CLAUDE.md](CLAUDE.md); design tokens in [docs/design-system.md](docs/design-system.md).

## A word of caution

Layerwise suggests; it doesn't certify. Don't rely on it for food-contact, medical or safety-critical parts.

## Contributing

Ideas, test prints and broken parts are all welcome. Open an issue with the model, the material, what you expected and what happened. Photos help a lot.

## License

[Apache 2.0](LICENSE). Use it, change it, build on it, even sell it, as long as you keep the credit: the [NOTICE](NOTICE) file has to travel with every copy and every modified version, and changed files must say they were changed.

---

<div align="center">
Built by <a href="https://cerejo2.github.io/cv">Rodrigo Cerejo</a> · Cerejo
</div>
