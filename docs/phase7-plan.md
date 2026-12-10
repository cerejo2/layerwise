# Phase 7: Farm mode, the plan

Written 2026-12-10, for the owner's OK, and approved the same day. Issues 1–7 are built; the checks run so far are at the end.

```
Phase 7: Farm mode
Goal: shop link, quote, queue, on the accounts of 5c
Done when: a test shop owner signs in and takes a job from link to "done"
Context: docs/WORKFLOW.md §1.2 (the flow), D2, D3, D11, §4 (Supabase for farm mode), §5.4, §5.5
Constraints: packages/core stays DOM-free; tests first for the quote maths; EN+PT strings
```

## What the owner decides first

Each has a recommendation; the plan below assumes it.

1. **Open the gate.** Phase 6's "done when" waits on things only the owner can do: the frame rate on the reference laptop, the 5 strangers, and the landing page after the 1b prints. WORKFLOW §8 says a phase starts when the last one is done. *Recommended:* open it for Phase 7 the way Phase 6 was opened before 1b, because nothing in Phase 7 depends on those three.
2. **A client's file goes to the shop (new decision, D18).** Today a file from the disk never leaves the browser (D3). A shop has to receive the file to print it. *Recommended:* the file goes, gzipped, to a private Storage bucket on the Layerwise Supabase project, readable only by that shop and the client. Before it goes, a consent step says what is sent, to whom, and for how long. It is deleted when the shop deletes the job, and at the latest 30 days after the job is collected, declined or withdrawn. Nothing else changes: outside a shop link, files still stay in the browser.
3. **Clients have no account.** §1.2 says the shop's clients use the link without one. *Recommended:* Supabase's anonymous sign-in.
   - The app starts it silently when the client presses "Send", so it creates no user just for opening the link.
   - The client gets a session with no email and no form, and row-level security keeps their jobs apart, as for `parts`.
   - The cost: the status page works only in that browser. The page says so; linking an email so the job follows them to another device comes later.
   - *Alternative:* the usual one-click account for clients too. Simpler and harder to abuse, but it is the friction §1.2 wanted to avoid.
4. **Status by link, not by email, in v0.** Supabase Auth only sends its own sign-in emails. Sending status emails needs a mail service and a key in Supabase's secrets. *Recommended:* the client keeps the status page (`#job=<id>`); email updates come later, for instance through Resend's free tier.
5. **No payment in the app.** The shop is paid the way it is paid today. The quote is a range, and the shop sets the final price when it accepts.
6. **One shop per account and one printer per shop in v0.** Staff accounts, several printers and a shop's own domain come later.

The owner also does two things in the Supabase dashboard:
- **Now:** turn on anonymous sign-ins (Authentication → Sign In / Providers).
- **Before a shop link is shared in public:** CAPTCHA (Cloudflare Turnstile), which Supabase strongly recommends for anonymous sign-ins. The app sends the token on the email link and on a client's first send once the site key is set: the repository variable `TURNSTILE_SITE_KEY`, which the Pages build passes as `VITE_TURNSTILE_SITE_KEY`. Cloudflare's script loads only at those moments.

## The flow

**The shop owner** signs in as everyone does (D11) and opens `#shop`.
- First time, "Open a shop":
  - name and link name (`#s=<name>`, 3–40 lowercase letters, digits and hyphens);
  - a short note for clients (turnaround, pick-up);
  - the printer (the same printer form as the tool: bed, nozzle, enclosure);
  - the filaments it offers, each with €/kg;
  - the machine's €/h, handling per job, margin %, a minimum price, and the currency;
  - open or closed.
- The page then shows the link to copy, and a preview of the quote a client gets for a sample part.

**The client** opens the shop link.
1. They see the shop's name and note. There is no sign-in page: §5.4 already says clients never see it.
2. They drop the file and answer the usual questions. The search runs on the shop's printer, with only the shop's filaments to choose from.
3. Under the result, a **quote card** shows the range with its parts (filament, machine time, handling) and a quantity.
   - A part too big for the shop's bed is quoted as its split pieces.
4. **"Send to <shop>"** opens the consent step. It covers:
   - what goes: the file, the answers, the chosen pose, one picture, a note, an optional email;
   - who sees it: only that shop;
   - how long it is kept;
   - how to delete it.
5. On "Send":
   - the anonymous session starts;
   - the job row is written;
   - the file goes up gzipped, with one 512 px picture from the views the app already draws.
6. The **status page** (`#job=<id>`) shows where the job is: sent, accepted at a price, printing, done, collected (or declined, with the shop's note). Until the shop accepts the job, the client can withdraw it, and that deletes the file.

**Back at the shop,** the queue on `#shop` lists the jobs by status:
- each shows the picture, name, quantity, filament, quote, note, contact and age;
- it refreshes every 30 s while visible, and on focus;
- the owner moves a job through new → accepted (with the final price) → printing → done → collected, or declines it with a note;
- **opening a job** loads its file into the tool with the client's answers and pose, so the owner exports the 3MF or the PDF as usual.

## The quote (`packages/farm`, DOM-free, tests first)

```
per copy:  filament = grams × €/kg ÷ 1000      machine = hours × €/h
total:     max(minimum, ((filament + machine) × quantity + handling) × (1 + margin))
```

The estimate is already a range (grams and minutes from `@layerwise/materials`), so the quote is a range too, rounded to 10 cents. A split's pieces are summed, dowels included.

The package also holds:
- the job statuses and which moves are allowed. The database enforces the same moves.
- the shop settings' checks: link name, prices within sane bounds, at least one filament.

## The data (one migration, row-level security on everything)

- **`shops`:**
  - columns: owner, link name (unique), name, note, printer, prices, currency, open, dates;
  - anyone may read an open shop: its prices are public anyway, since the quote is worked out in the client's browser;
  - only its owner may change it;
  - only a permanent (not anonymous) user may open one: a restrictive policy on `is_anonymous`.
- **`jobs`:**
  - columns: shop, client (`auth.uid()`), status, part name, file and picture paths, file size, answers, pose, estimate, quote, quantity, note, contact, final price, the shop's note, dates;
  - the client may add a job (only as `new`, only to an open shop) and read their own;
  - the shop's owner reads its jobs;
  - statuses change only through two functions:
    - `move_job`, for the owner, which checks the move and sets the final price and note;
    - `withdraw_job`, for the client, while the job is `new`;
  - nobody updates a job's row directly.
- **Limits:**
  - a trigger caps 10 jobs a day per client and 100 new jobs a day per shop;
  - the note is capped at 1000 characters;
  - JSON columns have size checks, as in `parts`.
- **Storage:**
  - a private bucket `jobs`, 50 MB per file (the free plan's ceiling), gzip and JPEG only;
  - paths are `<shop>/<job>/part.<ext>.gz` and `picture.jpg`;
  - the job's client may upload, only while the job is `new`;
  - the client and the shop's owner may read and delete.
- **Clean-up:** a daily scheduled function (`farm-clean`, run by `pg_cron`). It deletes, through the Storage API (Supabase advises against deleting storage rows in SQL):
  - jobs collected, declined or withdrawn more than 30 days ago, and their files;
  - anonymous users older than 30 days with no job left. Supabase doesn't remove them by itself.

## Issues, in order

1. **`packages/farm`:** the quote, the statuses and the shop checks, with Vitest first.
2. **The database:**
   - the migration (tables, bucket, policies, functions, limits);
   - a SQL check file that runs each policy as the owner, a client, another client and a stranger, inside a transaction that is rolled back, against the real project;
   - the owner turns on anonymous sign-ins.
3. **`#shop`, setup:** open a shop, prices, printer, filaments, the link, open and closed, the quote preview.
4. **`#s=<name>`, the client's tool:** the tool in shop mode (the shop's printer and filaments, no sign-in page), the quote card.
5. **Sending and the status page:** the consent step, the anonymous session, the gzipped upload with its picture, `#job=<id>`, withdrawing a job.
6. **`#shop`, the queue:** the list, the moves, the final price and note, opening a job in the tool, deleting.
7. **Privacy and clean-up:** `farm-clean`, the privacy page, D18 in WORKFLOW, the privacy rule in CLAUDE.md, the README.
8. **Done-when check and polish:**
   - the live run;
   - `/superdesign:superdesign` variants for `#shop` before issue 3 (§5.5 uses it for new screens);
   - `/unslop:unslop` as the closing check;
   - axe and Lighthouse on the new pages.

## How it is checked

- `packages/farm`: unit tests, among them the worked quote examples written down here before the code.
- The app's farm code: plain `fetch` as in `src/account/`, tested against a fake Supabase like `auth.test.ts`.
- The policies: the SQL checks in issue 2, run on the real project.
- **Done when, live.** In one browser the owner signs in, opens a test shop and copies its link. In a private window, a client sends a part through it. The owner then accepts the job, opens it in the tool, exports the 3MF and moves it to done, and the client's status page shows "done". I can drive the client's side myself (an anonymous session needs no inbox); the owner's side needs a real sign-in, so the owner runs it, or gives me a test account.

## Risks

- **The free Supabase project pauses after 7 days without activity.** A shop's link would stop working. A shop that depends on it needs the paid plan, or its own Supabase project (farm mode is meant to be self-hostable: the migration and functions are all in the repo).
- **Storage is 1 GB on the free plan.** That is about 100 jobs of 10 MB gzipped. Gzip, the 30-day clean-up and the daily caps keep it in check, and the queue shows the shop how much it uses.
- **Anonymous sign-ins can be abused.** Supabase caps them at 30 an hour per IP. Add CAPTCHA before a link goes public, plus the daily caps.
- **A shop sets prices that are wrong.** The quote says it comes from the shop, and the final price is the shop's when it accepts.

## Not in v0

- Payments.
- Status by email.
- Several shops per account, or several printers per shop.
- Staff accounts.
- `layerwise.app/s/<shop>` (it waits for the domain).
- Live updates through Supabase Realtime (polling is enough for one shop).
- Linking a client's email so the job follows them to another device.

## Checked so far (2026-12-10)

In a cloud container: headless Chromium, axe-core 4 through Playwright, Lighthouse 12 with its default throttling, a production build pointed at a fake Supabase (one open shop, three jobs). Not the reference laptop.

| Page | axe (WCAG 2.1 A and AA), dark and light | Lighthouse accessibility | Lighthouse performance, desktop / phone |
|---|---|---|---|
| `#shop` (queue and settings) | nothing found | 100 | 99 / 92 |
| `#s=<name>` (the client's tool) | nothing found | 100 | 99 / 63 |
| `#job=<id>` (the status page) | nothing found | 100 | 100 / 92 |
| `#privacy` | nothing found | 100 | 100 / 96 |

- The client's tool on a phone scores like the tool itself (64 in Phase 6): the part is in 3D from the start, so three.js loads with it.
- Best practices lose points to the fake server (its CORS wildcard, a 404 on the free AI, a large test picture), not to the app.
- Fixed on the way: the whole page moved 7 px sideways when the queue made it tall enough for a scrollbar (CLS 0.87 on desktop, now none; the scrollbar's room is kept from the start, which helps every page on Windows); the settings no longer jump down when the queue arrives; a shop's client with no account was offered the free AI and then told their session had ended, and now reads that it comes with an account.
- Live, on the real project, with a throwaway shop: a client's send, withdraw (the files deleted), a second send, the shop accepting at a price with a note, printing, opening the job in the tool, done, deleting; then everything removed. The shop's side ran with a session made for the test, not the owner's sign-in.

