import { describe, expect, it } from 'vitest';
import { explain, type ExplainInput } from './explain';
import { analyse } from './mesh';
import type { Metrics } from './metrics';
import { box } from './samples';

const a = analyse(box(20, 20, 20));
const base: Metrics = {
  supportVolume: 0,
  overhangArea: 0,
  buildHeight: 20,
  contactArea: 400,
  stairStep: 0,
  tippingRisk: 1,
  loadAcrossLayers: 0.5,
  cosmeticExposure: 0,
};
const input = (metrics: Partial<Metrics>, extra: Partial<ExplainInput> = {}): ExplainInput => ({
  goal: 'balanced',
  analysis: a,
  settings: {},
  down: [1, 0, 0],
  metrics: { ...base, ...metrics },
  baselineDown: [0, 0, -1],
  baseline: base,
  isBest: true,
  ...extra,
});
const codes = (x: ExplainInput) => explain(x).map((r) => r.code);

describe('explain', () => {
  it('always states the costs, even when gains fill the list', () => {
    const r = codes(
      input({
        supportVolume: 900,
        buildHeight: 5,
        contactArea: 4000,
        tippingRisk: 10,
        stairStep: 0,
      }),
    );
    expect(r).toHaveLength(3);
    expect(r).toContain('supportsTradeoff');
    expect(r).toContain('unstableBase');
    expect(r[0]).toBe('heightReduced');
  });

  it('names an alternative with nothing to gain as similar, not best', () => {
    expect(codes(input({}, { isBest: false }))).toEqual(['similarScore']);
    expect(codes(input({}))).toEqual(['bestTradeoff']);
  });

  it('keeps the same pose as "already best"', () => {
    expect(codes(input({}, { down: [0, 0, -1] }))).toEqual(['alreadyBest']);
    expect(codes(input({}, { down: [0, 0, -1], isBest: false }))).toEqual(['asUploaded']);
  });
});
