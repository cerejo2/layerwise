/**
 * Phase 2 "done when", with SIMULATED answers (simulated.ts, written by hand, not model output).
 *
 * Everything after the model runs for real: the HTTP answer in the Messages API's shape, reading
 * it, putting the load on a real face, and the search that uses it. `pnpm ai:live` asks the real
 * model the same question and writes docs/validation-ai.md.
 */
import {
  angleDeg,
  maskFromRegions,
  orient,
  rank,
  regionsFacing,
  VIEW_NAMES,
} from '@layerwise/core';
import { describe, expect, it } from 'vitest';
import { checkRecognition, DONE_WHEN_PARTS, EXPECTED, loadPart } from './doneWhen';
import { summariseGeometry } from './geometry';
import { createClaudeProvider } from './providers/claude';
import { parseInsight } from './schema';
import { SIMULATED_ANSWERS, SIMULATED_UNSURE } from './simulated';
import { CONFIDENCE_ASK, type RecogniseInput } from './types';

/** A Messages API reply carrying the SIMULATED answer, served without any network. */
function simulatedClaude(answer: unknown): typeof fetch {
  return (async () =>
    new Response(
      JSON.stringify({
        id: 'msg_simulated',
        type: 'message',
        role: 'assistant',
        model: 'claude-haiku-5-5',
        content: [{ type: 'text', text: JSON.stringify(answer) }],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 3200, output_tokens: 300 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    )) as typeof fetch;
}

describe('Phase 2 done when (SIMULATED answers)', () => {
  for (const id of DONE_WHEN_PARTS) {
    it(`${id}: recognised, load ${EXPECTED[id].what}, and the search uses it`, async () => {
      const { analysis, regions } = loadPart(id);
      const input: RecogniseInput = {
        // The pixels don't matter to a simulated answer; the views' names and order do.
        views: VIEW_NAMES.map((name) => ({
          name,
          mediaType: 'image/png',
          base64: 'iVBORw0KGgo=',
          width: 512,
          height: 512,
        })),
        geometry: summariseGeometry(analysis, { shells: 1, closed: true }),
        locale: 'en',
      };
      const provider = createClaudeProvider({
        apiKey: 'sk-ant-test',
        mode: 'fast',
        fetch: simulatedClaude(SIMULATED_ANSWERS[id]),
      });
      const { insight } = await provider.recognise(input);

      const check = checkRecognition(id, insight);
      expect(check.sure).toBe(true);
      expect(check.rightFace).toBe(true);
      expect(check.directionErrorDeg).toBeLessThan(2);
      expect(check.pass).toBe(true);

      // The faces it says must look good exist on the part.
      const cosmetic = regionsFacing(analysis, regions, insight!.cosmeticSides);
      expect(cosmetic.length).toBeGreaterThan(0);

      // The search runs with the answers. For strength, the top pick keeps the layers along the
      // recognised load as well as any pose the search tried.
      const result = orient(analysis, {
        loads: [{ direction: check.placed!.direction }],
        cosmeticMask: maskFromRegions(regions, cosmetic),
      });
      const ranked = rank(result, insight!.goal ?? 'balanced');
      expect(ranked.options.length).toBeGreaterThan(0);
      if (insight!.goal === 'strength') {
        const best = Math.min(...result.evaluations.map((e) => e.metrics.loadAcrossLayers));
        expect(ranked.options[0].evaluation.metrics.loadAcrossLayers).toBeLessThanOrEqual(
          best + 0.05,
        );
      }
    });
  }

  it('a load pointing the wrong way fails the check', () => {
    const { insight } = parseInsight(
      JSON.stringify({
        ...SIMULATED_ANSWERS.shelfBracket,
        loads: [{ ...SIMULATED_ANSWERS.shelfBracket.loads[0], direction: { x: 1, y: 0, z: 0 } }],
      }),
    );
    const check = checkRecognition('shelfBracket', insight);
    expect(check.pass).toBe(false);
    if (check.placed) expect(angleDeg(check.placed.direction, [0, 0, -1])).toBeGreaterThan(20);
  });

  it('an unsure answer fills nothing: the app asks instead', () => {
    const { insight } = parseInsight(JSON.stringify(SIMULATED_UNSURE));
    expect(insight!.confidence).toBeLessThan(CONFIDENCE_ASK);
    expect(checkRecognition('hook', insight).pass).toBe(false);
  });
});
