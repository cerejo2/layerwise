# Submitting the connector to Claude's directory

Everything the form asks for, ready to paste (docs/WORKFLOW.md §3.5, Phase 5c). The form is at
**claude.ai/directory/manage → Submit new → MCP connector**, and it needs a paid Claude plan: the
owner's Pro account submits. Sources: Anthropic's
[submission guide](https://claude.com/docs/connectors/building/submission) and
[review criteria](https://claude.com/docs/connectors/building/review-criteria), read on
10 December 2026.

**Before the form:** add the connector to Claude as a custom connector (Settings → Connectors →
Add custom connector, the address below), sign in, and run every tool once. The form's
"Test & launch" step asks you to confirm that. Suggested run: "make me a hook to hang a backpack
on a door", then "print it strong", then "what settings should I use?", then "make it 300 mm
long and split it for a 220 mm bed". The card should show after `make_part` and `orient`.

## 1. Connection

- Server URL: `https://wpxzxobwkuydvpvlfghw.supabase.co/functions/v1/mcp`
- Everyone uses the same URL (not "Multiple URLs" or "URL pattern").

## 2. Tools

Synced from the server. Each has a title and its annotations:

| Tool | Title | Annotations |
|------|-------|-------------|
| `make_part` | Make a part | readOnlyHint false, destructiveHint false (saves the recipe to the account, never deletes) |
| `orient` | Find the best way up | readOnlyHint true |
| `recommend_settings` | Slicer settings for a pose | readOnlyHint true |
| `split` | Where to cut it | readOnlyHint true |
| `part_mesh` | The part, for the card | readOnlyHint true; hidden from the model (`visibility: ["app"]`), only the card calls it |

## 3. Listing

- **Name** (100 max): `Layerwise`
- **One-liner** (200 max, this is 152):
  `Make functional 3D-printable parts from a description, then find the strongest way to print them: the orientation, the slicer settings and where to cut.`
- **Description** (2,000 max, this is about 1,110):

  > Layerwise makes parts to 3D print on an FDM printer and decides how to print them.
  >
  > Describe a functional part (a hook, a bracket, a spacer, a box with a lid, an adapter) and Claude builds it from simple solids, checks it from seven views and fixes it until it matches. Layerwise then searches about 200 orientations for your goal (strength, little support, a clean visible face, speed) and shows the best three in a card in the chat: the part in 3D on the bed, the reasons for each pose, the support, the height and an estimate of filament, time and cost.
  >
  > It also gives the slicer settings to start from, each with its reason, and tells you where to cut a part too big for your bed, with dowel holes to join the pieces.
  >
  > "Open in Layerwise" opens the part in the web app, where you export a 3MF with the settings for PrusaSlicer, Bambu Studio or OrcaSlicer, or an STL with a settings sheet.
  >
  > Works best for functional parts; organic shapes such as figures are out of reach of a recipe. Layerwise is open source. Parts you make are kept in your Layerwise account as their recipe; you can delete them at any time.

- **Categories** (1 to 5): pick from the form's list the closest to design, making and productivity.
- **Documentation URL**: `https://cerejo2.github.io/layerwise/#claude` (the app's own page, EN and PT: connecting, what to ask, the card, the app, limits, your parts). The technical side is in `packages/mcp/README.md`
- **Privacy policy URL**: `https://cerejo2.github.io/layerwise/#privacy` (covers what is collected, where it is stored, sharing, retention, deletion and contact)
- **Support contact**: the contact address on the privacy page
- **Icon**: `https://cerejo2.github.io/layerwise/icon-512.png` (512 × 512 PNG)
- **URL slug** (permanent): `layerwise`

## 4. Use cases

- **Primary use cases**: design a functional part from a description; choose the orientation to print it strong or with little support; get slicer settings with reasons; split a part too big for the bed.
- **What users need first**: a free Layerwise account (Google or GitHub, one click, at the first tool call). A 3D printer to print the result; nothing to install.
- **Reads, writes or both**: both. `make_part` saves the part's recipe to the person's account; the other tools only read.

## 5. Company

- Name: Layerwise (open-source project)
- Website: `https://cerejo2.github.io/layerwise/`
- Primary contact: the owner's email

## 6. Authentication

- Requirement: required when the server asks. Unsigned calls get a 401 with the protected-resource metadata, and Claude signs in through Supabase Auth's OAuth 2.1 server, with Layerwise's own consent step (`/oauth/consent`).
- Client ID and secret: leave empty if the custom-connector test signed in without them (Claude registers itself). If the form insists, create an OAuth client for Claude in Supabase (Authentication → OAuth Server) and give it there, never in an issue or the repo.

## 7. Data handling

- The API is Layerwise's own: the engine runs inside the Edge Function; Supabase stores the accounts and the recipes (EU, Paris).
- No personal health data. No sponsored content.
- What the connector sees: the recipes Claude writes and the answers to the questions about the part. It never sees the chat; it keeps only the recipes.

## 8. Test & launch

Confirm after the custom-connector run above. No credentials go in the portal.

## 9. Compliance

Read and agree to the seven acknowledgements (Software Directory Policy and Terms, Anthropic's privacy policy for the submission).

## The card (MCP App)

- **Allowed link URIs** for "Open in Layerwise": `https://cerejo2.github.io`
- **Screenshots** (PNG, 1,040 px wide, the card only, made from the real server's answers in a simulated chat app):

| File | Prompt |
|------|--------|
| [directory/1-make.png](directory/1-make.png) | Make me a hook to hang my backpack on the back of a door |
| [directory/2-orient.png](directory/2-orient.png) | It has to hold a heavy backpack: print it strong |
| [directory/3-bracket.png](directory/3-bracket.png) | Make a shelf bracket with a brace and screw holes, and show me how to print it strong |

## If a reviewer asks for test access

Any Google or GitHub account can sign in; there is no test account to share. Sign-in by email
link only reaches the project's team until custom SMTP is set up.

## Things a reviewer may flag

- `make_part`'s answer tells Claude to pass the `part_id` to the other tools and to call `make_part` again if the views are off. That is in the result, not in a tool description (the criteria name descriptions), and it is how the tools fit together; reword it if the review asks.
- The free AI in the app is a separate service and not part of the connector.
