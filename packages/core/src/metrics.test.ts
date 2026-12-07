import { describe, expect, it } from 'vitest';
import { analyse } from './mesh';
import { evaluate, overhangMask, supportPillars } from './metrics';
import { box, extrudeProfile, T_PROFILE } from './samples';

const UPRIGHT = [0, 0, -1] as const; // as modelled: -Z on the bed
const FLIPPED = [0, 0, 1] as const;

describe('evaluate: boxes', () => {
  const a = analyse(box(10, 20, 30));

  it('a box needs no support in any axis orientation', () => {
    for (const down of [UPRIGHT, FLIPPED, [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]] as const) {
      const m = evaluate(a, down);
      expect(m.supportVolume).toBeCloseTo(0, 6);
      expect(m.overhangArea).toBe(0);
      expect(m.stairStep).toBe(0);
    }
  });

  it('build height and bed contact follow the face on the bed', () => {
    const standing = evaluate(a, UPRIGHT);
    expect(standing.buildHeight).toBeCloseTo(30);
    expect(standing.contactArea).toBeCloseTo(200);
    const onSide = evaluate(a, [-1, 0, 0]);
    expect(onSide.buildHeight).toBeCloseTo(10);
    expect(onSide.contactArea).toBeCloseTo(600);
  });

  it('footprint span is the diagonal of the first layer, for warping', () => {
    // On its 10 × 20 end: hypot(10, 20). On its side (20 × 30): hypot(20, 30).
    expect(evaluate(a, UPRIGHT).footprintSpan).toBeCloseTo(Math.hypot(10, 20), 6);
    expect(evaluate(a, [-1, 0, 0]).footprintSpan).toBeCloseTo(Math.hypot(20, 30), 6);
    // Balanced on an edge, nothing flat holds it down: the worst, the part's whole diagonal.
    expect(evaluate(a, [Math.SQRT1_2, 0, -Math.SQRT1_2]).footprintSpan).toBeCloseTo(a.diagonal);
  });

  it('flat top area is what faces straight up (for ironing)', () => {
    expect(evaluate(a, UPRIGHT).flatTopArea).toBeCloseTo(200);
    expect(evaluate(a, [-1, 0, 0]).flatTopArea).toBeCloseTo(600);
    expect(evaluate(a, [Math.SQRT1_2, 0, -Math.SQRT1_2]).flatTopArea).toBe(0);
  });

  it('skin area is the top surfaces seen from above (for the filament estimate)', () => {
    expect(evaluate(a, UPRIGHT).skinArea).toBeCloseTo(200);
    expect(evaluate(a, [-1, 0, 0]).skinArea).toBeCloseTo(600);
    // Tilted 45°: the top and one side both face up at 45°, so each shows cos 45° of itself.
    const tilted = evaluate(a, [Math.SQRT1_2, 0, -Math.SQRT1_2]);
    expect(tilted.skinArea).toBeCloseTo((200 + 600) * Math.SQRT1_2, 6);
  });

  it('a tall thin part standing up is a tipping risk', () => {
    const rod = analyse(box(10, 10, 80));
    const standing = evaluate(rod, UPRIGHT);
    const lying = evaluate(rod, [1, 0, 0]);
    expect(standing.tippingRisk).toBeCloseTo(8, 6); // COM 40 mm up, 5 mm from the edge
    expect(lying.tippingRisk).toBeCloseTo(1, 6);
  });
});

describe('evaluate: T-bar (the classic "print it upside down")', () => {
  const a = analyse(extrudeProfile(T_PROFILE, 10));

  it('upright, the two wings need 2 × 10 × 10 × 20 mm³ of support', () => {
    const m = evaluate(a, UPRIGHT);
    expect(m.overhangArea).toBeCloseTo(200);
    expect(m.supportVolume).toBeGreaterThan(4000 * 0.97);
    expect(m.supportVolume).toBeLessThan(4000 * 1.03);
    expect(m.buildHeight).toBeCloseTo(30);
  });

  it('flipped, the bar sits on the bed and nothing needs support', () => {
    const m = evaluate(a, FLIPPED);
    expect(m.supportVolume).toBeCloseTo(0, 6);
    expect(m.overhangArea).toBe(0);
    expect(m.contactArea).toBeCloseTo(300);
  });

  it('the overhang mask marks exactly the wing undersides', () => {
    const mask = overhangMask(a, UPRIGHT);
    let area = 0;
    mask.forEach((v, t) => (area += v ? a.areas[t]! : 0));
    expect(area).toBeCloseTo(200);
  });

  it('a gentler overhang limit asks for less support, never more', () => {
    const strict = evaluate(a, [0.5, 0, -0.85], { overhangAngleDeg: 40 });
    const lenient = evaluate(a, [0.5, 0, -0.85], { overhangAngleDeg: 60 });
    expect(lenient.supportVolume).toBeLessThanOrEqual(strict.supportVolume);
  });
});

describe('evaluate: loads', () => {
  const a = analyse(box(10, 10, 80));

  it('load along Z with Z up is fully across the layers', () => {
    expect(
      evaluate(a, UPRIGHT, { loads: [{ direction: [0, 0, 1] }] }).loadAcrossLayers,
    ).toBeCloseTo(1);
  });

  it('lying down, the same load runs along the layers', () => {
    expect(
      evaluate(a, [1, 0, 0], { loads: [{ direction: [0, 0, 1] }] }).loadAcrossLayers,
    ).toBeCloseTo(0);
  });

  it('without loads, it falls back to the long axis', () => {
    expect(evaluate(a, UPRIGHT).loadAcrossLayers).toBeCloseTo(1);
    expect(evaluate(a, [0, 1, 0]).loadAcrossLayers).toBeCloseTo(0);
  });
});

describe('evaluate: cosmetic faces', () => {
  it('counts cosmetic area that would sit on supports', () => {
    const a = analyse(extrudeProfile(T_PROFILE, 10));
    const all = new Uint8Array(a.triangles).fill(1);
    expect(evaluate(a, UPRIGHT, { cosmeticMask: all }).cosmeticExposure).toBeCloseTo(200);
    expect(evaluate(a, FLIPPED, { cosmeticMask: all }).cosmeticExposure).toBe(0);
  });
});

describe('supportPillars', () => {
  it('draws exactly the support that was measured', () => {
    const a = analyse(extrudeProfile(T_PROFILE, 10));
    const { cell, data, up } = supportPillars(a, UPRIGHT);
    let volume = 0;
    for (let k = 0; k < data.length / 4; k++) {
      volume += data[k * 4 + 3]! * cell * cell;
      expect(data[k * 4 + 2]).toBeCloseTo(0); // upright, every pillar starts on the bed (z = 0)
      expect(data[k * 4 + 3]).toBeCloseTo(20); // and reaches the wing's underside
    }
    expect(volume).toBeCloseTo(evaluate(a, UPRIGHT).supportVolume, 6);
    expect(up).toEqual([-0, -0, 1]);
  });

  it('draws nothing when nothing needs support', () => {
    const a = analyse(extrudeProfile(T_PROFILE, 10));
    expect(supportPillars(a, FLIPPED).data).toHaveLength(0);
  });
});
