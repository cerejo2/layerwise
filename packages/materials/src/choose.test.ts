import { GOALS, type Goal } from '@layerwise/core';
import { describe, expect, it } from 'vitest';
import { chooseMaterial, type ChoiceReason, type MaterialChoice } from './choose';
import { ENVIRONMENTS, MATERIALS, type Environment } from './materials';
import { DEFAULT_PRINTER, blocks, printerIssues, type Printer } from './printer';

const open: Printer = DEFAULT_PRINTER;
const closed: Printer = { ...DEFAULT_PRINTER, enclosure: true };
const workshop: Printer = { ...DEFAULT_PRINTER, enclosure: true, hardenedNozzle: true };

const pick = (goal: Goal, environment: Environment | null, printer: Printer = open) =>
  chooseMaterial({ goal, environment, printer });
const codes = (rs: ChoiceReason[]) => rs.map((r) => r.code);
const alt = (c: MaterialChoice) => c.alternatives.map((a) => a.id);

describe('choose for me', () => {
  it('indoors, with nothing special asked: PLA, the easiest, with PETG next to it', () => {
    for (const goal of ['balanced', 'looks', 'speed', 'material'] as const) {
      for (const env of [null, 'indoors'] as const) {
        const c = pick(goal, env);
        expect(c.pick, `${goal}/${env}`).toBe('PLA');
        expect(codes(c.reasons)).toContain('easiest');
      }
    }
    expect(alt(pick('balanced', null))).toEqual(['PETG']);
  });

  it('outdoors on an open printer: PETG, and it says ASA would be better with an enclosure', () => {
    const c = pick('balanced', 'outdoors');
    expect(c.pick).toBe('PETG');
    expect(c.reasons).toContainEqual({ code: 'betterNeedsEnclosure', params: { other: 'ASA' } });
    const asa = c.alternatives.find((a) => a.id === 'ASA');
    expect(asa?.issues).toEqual(['needsEnclosure']);
    expect(codes(asa?.reasons ?? [])).toContain('uv');
  });

  it('outdoors with an enclosure: ASA, for the sun', () => {
    const c = pick('balanced', 'outdoors', closed);
    expect(c.pick).toBe('ASA');
    expect(codes(c.reasons)).toContain('uv');
  });

  it('near heat on an open printer: PETG, and it is honest about its limit', () => {
    const c = pick('balanced', 'hot');
    expect(c.pick).toBe('PETG');
    expect(c.reasons).toContainEqual({ code: 'heatLimit', params: { c: 70 } });
    expect(alt(c)).toContain('ASA');
  });

  it('near heat with an enclosure: ASA, which softens only around 95 °C', () => {
    const c = pick('balanced', 'hot', closed);
    expect(c.pick).toBe('ASA');
    expect(c.reasons).toContainEqual({ code: 'heat', params: { c: 95 } });
  });

  it('a part that bends: TPU, with PETG for clips and hinges', () => {
    const c = pick('balanced', 'flexes');
    expect(c.pick).toBe('TPU');
    expect(codes(c.reasons)).toContain('flex');
    expect(alt(c)).toContain('PETG');
  });

  it('a part that bends and must be strong: PETG, with TPU if all of it should bend', () => {
    const c = pick('strength', 'flexes');
    expect(c.pick).toBe('PETG');
    expect(codes(c.reasons)).toContain('tough');
    expect(alt(c)).toContain('TPU');
  });

  it('strength indoors: PETG bends before it breaks; PLA is offered, and called brittle', () => {
    const c = pick('strength', 'indoors');
    expect(c.pick).toBe('PETG');
    expect(codes(c.reasons)).toContain('tough');
    const pla = c.alternatives.find((a) => a.id === 'PLA');
    expect(codes(pla?.reasons ?? [])).toContain('brittle');
  });

  it('never suggests TPU for a rigid part', () => {
    for (const goal of GOALS) {
      for (const env of [null, 'indoors', 'outdoors', 'hot'] as const) {
        for (const printer of [open, closed, workshop]) {
          const c = pick(goal, env, printer);
          expect([c.pick, ...alt(c)], `${goal}/${env}`).not.toContain('TPU');
        }
      }
    }
  });

  it('never suggests what the printer cannot print, and never picks what needs an enclosure on an open one', () => {
    for (const goal of GOALS) {
      for (const env of [...ENVIRONMENTS, null]) {
        for (const printer of [open, closed, workshop, { ...workshop, nozzleMm: 0.2 as const }]) {
          const c = pick(goal, env, printer);
          for (const id of [c.pick, ...alt(c)]) {
            expect(printerIssues(id, printer).some(blocks), `${goal}/${env}/${id}`).toBe(false);
          }
          if (!printer.enclosure) expect(MATERIALS[c.pick].enclosure).not.toBe('needed');
          expect(c.reasons.length, `${goal}/${env}`).toBeGreaterThan(0);
          expect(c.alternatives.length).toBeLessThanOrEqual(2);
          expect(alt(c)).not.toContain(c.pick);
        }
      }
    }
  });

  it("in a shop, picks only from the shop's filaments", () => {
    const c = chooseMaterial({
      goal: 'balanced',
      environment: null,
      printer: open,
      offered: ['PETG', 'ABS'],
    });
    expect(c.pick).toBe('PETG');
    expect(alt(c).every((id) => id === 'ABS')).toBe(true);
    // Outdoors, where ASA would win: the shop doesn't offer it, so it isn't named either.
    const out = chooseMaterial({
      goal: 'balanced',
      environment: 'outdoors',
      printer: closed,
      offered: ['PLA', 'PETG'],
    });
    expect(out.pick).toBe('PETG');
    expect(JSON.stringify(out)).not.toContain('ASA');
  });

  it('in a shop that offers only TPU, a rigid part still gets TPU, the only choice', () => {
    const c = chooseMaterial({
      goal: 'balanced',
      environment: null,
      printer: open,
      offered: ['TPU'],
    });
    expect(c.pick).toBe('TPU');
    expect(c.alternatives).toEqual([]);
  });
});
