/**
 * `pnpm ai:live`: the live half of the Phase 2 "done when". Asks Claude to recognise the shelf
 * bracket, the hook and the phone stand from their seven views, puts each load on the part the
 * way the app does, and writes docs/validation-ai.md.
 *
 * It calls the real API and is billed to your account: three requests of about 4,000 input
 * tokens each, more if auto mode asks Opus. Credentials: `ant auth login` or ANTHROPIC_API_KEY.
 *
 *   pnpm ai:live                    auto mode (Haiku 5.5, Opus 5.5 when unsure)
 *   pnpm ai:live --mode best        Opus 5.5 only (also: fast)
 *   pnpm ai:live --views <dir>      also writes the PNGs that were sent, to look at
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import {
  checkRecognition,
  DIRECTION_TOLERANCE_DEG,
  DONE_WHEN_PARTS,
  EXPECTED,
  loadPart,
  type RecognitionCheck,
} from '../packages/ai/src/doneWhen';
import { isAIError } from '../packages/ai/src/errors';
import { summariseGeometry } from '../packages/ai/src/geometry';
import { createClaudeProvider } from '../packages/ai/src/providers/claude';
import { CLAUDE_MODES, type ClaudeMode, type RecogniseResult } from '../packages/ai/src/types';
import type { Vec3 } from '../packages/core/src/index';
import { renderViewsNode } from '../packages/mcp/src/views';

const root = resolve(import.meta.dirname, '..');
const { values } = parseArgs({
  options: { mode: { type: 'string', default: 'auto' }, views: { type: 'string' } },
});
const mode = CLAUDE_MODES.find((m) => m === values.mode);
if (!mode) {
  console.error(`--mode must be one of ${CLAUDE_MODES.join(', ')}`);
  process.exit(2);
}

interface Row {
  id: (typeof DONE_WHEN_PARTS)[number];
  result: RecogniseResult | null;
  check: RecognitionCheck | null;
  error: string | null;
}

const fmtVec = (v: Vec3) => `(${v.map((x) => x.toFixed(2)).join(', ')})`;

async function run(): Promise<void> {
  // No key passed: the SDK finds `ant auth login` or ANTHROPIC_API_KEY itself.
  const provider = createClaudeProvider({ mode: mode as ClaudeMode });
  const rows: Row[] = [];
  for (const id of DONE_WHEN_PARTS) {
    const { analysis } = loadPart(id);
    const views = renderViewsNode(analysis.positions);
    if (values.views) {
      const dir = resolve(values.views, id);
      mkdirSync(dir, { recursive: true });
      for (const v of views)
        writeFileSync(join(dir, `${v.name}.png`), Buffer.from(v.base64, 'base64'));
    }
    process.stdout.write(`${id}: asking… `);
    try {
      const result = await provider.recognise({
        views,
        geometry: summariseGeometry(analysis, { shells: 1, closed: true }),
        locale: 'en',
      });
      const check = checkRecognition(id, result.insight);
      rows.push({ id, result, check, error: null });
      console.log(check.pass ? 'pass' : 'FAIL', `(${result.model})`);
    } catch (e) {
      const message = isAIError(e) ? `${e.code}: ${e.message}` : String(e);
      rows.push({ id, result: null, check: null, error: message });
      console.log('error', message);
      if (isAIError(e) && e.code === 'auth') {
        console.error('\nNo usable credentials. Run `ant auth login` (or set ANTHROPIC_API_KEY).');
        process.exit(1);
      }
    }
  }
  writeFileSync(join(root, 'docs', 'validation-ai.md'), report(rows));
  const passed = rows.filter((r) => r.check?.pass).length;
  console.log(`\n${passed} of ${rows.length} passed. Wrote docs/validation-ai.md`);
  if (passed < rows.length) process.exitCode = 1;
}

function report(rows: Row[]): string {
  const today = new Date().toISOString().slice(0, 10);
  const tokens = rows.reduce(
    (s, r) => s + (r.result ? r.result.usage.inputTokens + r.result.usage.outputTokens : 0),
    0,
  );
  const passed = rows.filter((r) => r.check?.pass).length;
  const lines = rows.map((r) => {
    if (!r.result || !r.check) return `| ${r.id} | error: ${r.error ?? ''} | | | | | ✗ |`;
    const i = r.result.insight;
    const c = r.check;
    const said = i ? `${i.object} (${Math.round(i.confidence * 100)} %)` : 'unreadable answer';
    const load = i?.loads[0]
      ? `${fmtVec(i.loads[0].direction)}${i.loads[0].where ? `, “${i.loads[0].where}”` : ''}`
      : 'none';
    const err = c.directionErrorDeg === null ? '–' : `${c.directionErrorDeg.toFixed(1)}°`;
    const model = `${r.result.model}${r.result.escalated ? ' (escalated)' : ''}`;
    return `| ${r.id} | ${said} | ${load} | ${err} | ${c.rightFace ? 'yes' : 'no'} | ${model} | ${c.pass ? '✓' : '✗'} |`;
  });
  return `# Phase 2 check with a live model

**Live run, ${today}.** These answers come from Claude through the API, mode \`${mode}\`. Nothing
here is simulated; the simulated half of the check is \`packages/ai/src/doneWhen.test.ts\`.

Done when (WORKFLOW §6): the shelf bracket, the hook and the phone stand are recognised with a
correct load direction. A part passes when the model is sure enough for the app to pre-fill
(confidence ≥ 0.6), its first load lands on the right face once snapped, and the snapped
direction is within ${DIRECTION_TOLERANCE_DEG}° of the right one:

${DONE_WHEN_PARTS.map((id) => `- ${id}: ${EXPECTED[id].what}`).join('\n')}

| Part | What it said | Load it gave (direction, where) | Direction error | Right face | Model | Pass |
| --- | --- | --- | --- | --- | --- | --- |
${lines.join('\n')}

**${passed} of ${rows.length} passed.** ${tokens.toLocaleString('en')} tokens in total.

The views were drawn by \`packages/mcp/src/views.ts\` (no GPU in Node): same framing, colours and
light as the app, without the edge lines and the in-image label the browser adds. Each view is
named in text right before its image, as in the app. Rerun with \`pnpm ai:live\`.
`;
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
