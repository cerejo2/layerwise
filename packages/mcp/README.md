# layerwise-mcp

Layerwise's engine as MCP tools, for the chat you already use. Two ways in:

- **The connector:** a server on the web that Claude, ChatGPT, Gemini and Grok connect to with one address. Nothing to install: you sign in with your Layerwise account, ask for a part in words, and the chat makes it, finds how to print it and gives a link that opens it in the app. The parts you make are kept in your account.
- **The local server:** your chat app starts it on your computer (Claude Desktop, Claude Code, Codex, Gemini CLI, Cursor, VS Code). It reads a part from disk, picks how to print it for what matters to you and writes the 3MF next to it. The file never leaves the computer, and it needs no account.

## In your chat (the connector)

The address: `https://wpxzxobwkuydvpvlfghw.supabase.co/functions/v1/mcp`. It speaks MCP over Streamable HTTP and signs people in with OAuth 2.1 (Supabase Auth, with dynamic client registration), so a chat app that supports remote MCP servers finds where to sign in by itself.

| Chat | Where | Notes |
|------|-------|-------|
| **Claude** | Settings → Connectors → Add custom connector, paste the address | Claude shows the card (below) |
| **ChatGPT** | Settings → Apps: create an app with the address and OAuth. Turn on developer mode in the advanced settings if there's no way to add one | A paid plan; some plans allow it only in developer mode ([OpenAI's help](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt)) |
| **Gemini** | gemini.google.com → Settings → Connected apps → Custom apps → add one with the address | Rolling out ([Google's help](https://support.google.com/gemini/answer/17209137)); Gemini CLI works meanwhile (below) |
| **Grok** | grok.com → Connectors → new connector → Custom, with the address | On Grok Business and Enterprise an admin may have to add it in console.x.ai first |

Menus move: if a step doesn't match, look for "custom connector" or "custom app" in the chat's settings. In every one of them you then sign in with Google, GitHub or an email link, and say yes on Layerwise's consent page.

The command-line agents reach the same address:

```
claude mcp add --transport http layerwise https://wpxzxobwkuydvpvlfghw.supabase.co/functions/v1/mcp
gemini mcp add --transport http layerwise https://wpxzxobwkuydvpvlfghw.supabase.co/functions/v1/mcp
```

(in Gemini CLI, `/mcp auth layerwise` signs you in.)

It offers `make_part`, `orient`, `recommend_settings` and `split`; there is no disk, so no `analyse_part` or `export`: "Open in Layerwise" exports the file in the app.

## On your computer (the local server)

It is not on npm yet. For now you build it from this repository:

```
pnpm install
pnpm --filter layerwise-mcp build
```

That writes `packages/mcp/dist/layerwise-mcp.mjs` and the chunks it loads. It needs Node 22 or later and stays inside the repository: Manifold, which cuts the parts, is loaded from `packages/mcp/node_modules`.

Use the full path to `dist/layerwise-mcp.mjs` in your checkout. In JSON on Windows, write it with `\\` or `/`.

**Claude Desktop.** Settings → Developer → Edit Config opens `claude_desktop_config.json`. Add the server and restart the app:

```json
{
  "mcpServers": {
    "layerwise": {
      "command": "node",
      "args": ["C:/path/to/layerwise/packages/mcp/dist/layerwise-mcp.mjs"]
    }
  }
}
```

**Claude Code:**

```
claude mcp add layerwise -- node /path/to/layerwise/packages/mcp/dist/layerwise-mcp.mjs
```

**Codex** (OpenAI's agent, in the terminal and the IDE):

```
codex mcp add layerwise -- node /path/to/layerwise/packages/mcp/dist/layerwise-mcp.mjs
```

**Gemini CLI:**

```
gemini mcp add layerwise node /path/to/layerwise/packages/mcp/dist/layerwise-mcp.mjs
```

**Cursor:** the same `mcpServers` block as Claude Desktop, in `.cursor/mcp.json` (one project) or `~/.cursor/mcp.json` (every project).

**VS Code:** in `.vscode/mcp.json`:

```json
{
  "servers": {
    "layerwise": {
      "type": "stdio",
      "command": "node",
      "args": ["/path/to/layerwise/packages/mcp/dist/layerwise-mcp.mjs"]
    }
  }
}
```

Then ask, for example: "Orient C:\parts\hook.stl for strength, it holds a bag hanging from the tip", or "Make me a hook for a backpack, M4 screw, 8 cm".

## Tools

| Tool | What it does |
|------|--------------|
| `make_part` | Builds a new part from a recipe the chat writes: boxes, cylinders, spheres, extruded and revolved outlines, each added, cut away or kept as the overlap. Gives the size, the volume, seven views to check it, a `part_id` the other tools take in place of a path, and a link that opens it in the Layerwise app |
| `analyse_part` | Reads an STL, OBJ or 3MF, repairs it in memory and gives the sizes, the repair report and seven views of the part, so the chat can see what it is and where the forces go |
| `orient` | Searches about 200 orientations for the goal (strength, looks, speed, least material or balanced) and gives the top 3, each with support, height, bed contact, the reasons, and a range of filament, time and cost. The pose as loaded comes too, to compare |
| `recommend_settings` | The slicer settings to start from for one of those options and the filament, each with its reason, and what to check before printing |
| `split` | For a part bigger than the bed: where to cut, the pieces and the dowels |
| `export` | Writes the 3MF (with PrusaSlicer's and Bambu Studio/OrcaSlicer's per-object settings) or an STL with a settings sheet, next to the part or in a folder you name. A part that doesn't fit the bed comes as one file per piece and one for the dowels. Nothing is overwritten: a second export gets `-2` |

In a chat app that shows MCP Apps (Claude does), `make_part` and `orient` also show a card: the part in 3D on the bed, the best three poses with their reasons and estimate, and "Open in Layerwise". The card's page is `ui://layerwise/part.html` (`src/card`, bundled by `build.mjs` with the app's design tokens) and it gets the triangles from `part_mesh`, a tool the chat app hides from the model.

Every tool takes `lang: "pt"` for the reasons and settings in Portuguese. Two prompts walk the chat through it: `print_this_part` for a file on disk, `make_this_part` for a part described in words.

The link points at `http://localhost:5173/` (the app run with `pnpm dev`) until the app has a public address; set `LAYERWISE_APP_URL` in the server's environment to change it. A part made in the chat has no file next to it, so `export` writes it to `~/Layerwise` unless you name a folder.

## How the connector runs

The same server runs as a Supabase Edge Function (`supabase/functions/mcp`). People sign in to their Layerwise account (Supabase Auth's OAuth 2.1 server, the consent step in the app at `/oauth/consent`, which names the chat app asking), and each part made in the chat is kept in their account as its recipe. Calls without a token get a 401 that points at `/.well-known/oauth-protected-resource`, which names Supabase Auth as the authorization server; its metadata has the registration endpoint chat apps use to register themselves.

To ship a new version:

1. Push to `main`. The Pages workflow builds the bundle and commits it to the `connector` branch when it changed.
2. Put that commit in the two imports of `supabase/functions/mcp/index.ts`.
3. Deploy the function with JWT checks off (`verify_jwt = false`, it checks tokens itself), with the Supabase CLI or the Supabase connector.

`pnpm --filter layerwise-mcp check:edge` runs the bundle the way the function does, before you push.

The same build writes `layerwise-ai.mjs` beside it: the free AI's Edge Function (`supabase/functions/ai`, code in `packages/ai/src/free`). It ships the same way, pinned to a `connector` commit in its own import, and the edge check runs it too, against simulated providers.

## What goes where

With the local server, the file is read and written on your computer. The chat app sees what the tools return: numbers, text and the seven small views from `analyse_part`. Those reach the model your chat app uses, the same as anything you paste into that chat. With the connector, the chat sends the recipe it wrote and gets back the same kind of answer; the recipe is kept in your account.

## Tests

```
pnpm --filter layerwise-mcp test
```

The engine on test parts written to a temporary folder, the whole server through an MCP client in memory, and the server started as its own process over stdio, the way a chat app starts it. No model is called.
