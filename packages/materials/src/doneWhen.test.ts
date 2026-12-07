/**
 * Phase 3 done-when (WORKFLOW §6): "every setting has a reason string, EN + PT".
 *
 * This half runs on the 20 test parts with the poses the engine really picks: every goal ×
 * filament × place × printer gets all thirteen settings, each value sane for the filament and
 * the nozzle, each with a reason code. The other half, that every code the rules can give has
 * words in both languages with the right parameters, is apps/web/src/i18n/locales.test.ts.
 */
import { FIXTURES, GOALS, analyse, orient, rank, type OrientResult } from '@layerwise/core';
import { describe, expect, it } from 'vitest';
import { ENVIRONMENTS, MATERIAL_IDS, MATERIALS } from './materials';
import { DEFAULT_PRINTER, NOZZLE_SIZES, PRINTER_ISSUES, type Printer } from './printer';
import {
  SETTING_KEYS,
  SETTING_OPTIONS,
  SETTING_REASONS,
  SETTING_WARNINGS,
  recommendSettings,
} from './settings';
import { goalWeights, overhangDegFor } from './weights';

const PRINTERS: Printer[] = NOZZLE_SIZES.flatMap((nozzleMm) =>
  [false, true].flatMap((enclosure) =>
    [false, true].map((hardenedNozzle) => ({
      ...DEFAULT_PRINTER,
      nozzleMm,
      enclosure,
      hardenedNozzle,
    })),
  ),
);

describe('Phase 3 done-when: every setting has a reason', () => {
  it('on the 20 test parts, for every goal, filament, place and printer', () => {
    const reasons = new Set<string>(SETTING_REASONS);
    const warnings = new Set<string>(SETTING_WARNINGS);
    const issues = new Set<string>(PRINTER_ISSUES);
    const options = SETTING_OPTIONS as Record<string, readonly string[]>;
    const used = new Set<string>();
    const problems: string[] = [];
    let checked = 0;

    for (const f of FIXTURES) {
      const a = analyse(f.build());
      // One search per overhang limit: filaments that share it share the candidate poses.
      const searches = new Map<number, OrientResult>();
      for (const material of MATERIAL_IDS) {
        const deg = overhangDegFor(material);
        let result = searches.get(deg);
        if (!result) {
          result = orient(a, { overhangAngleDeg: deg, sphereSamples: 120, loads: f.loads });
          searches.set(deg, result);
        }
        const m = MATERIALS[material];
        for (const goal of GOALS) {
          const best = rank(result, goal, { weights: goalWeights(goal, material) }).options[0];
          const metrics = result.evaluations[best.index].metrics;
          for (const environment of [null, ...ENVIRONMENTS]) {
            for (const printer of PRINTERS) {
              const where = `${f.id}/${material}/${goal}/${environment}/${printer.nozzleMm}`;
              const advice = recommendSettings({
                goal,
                material,
                printer,
                environment,
                metrics,
                partVolume: a.volume,
              });
              checked++;

              const keys = advice.settings.map((s) => s.key).join();
              if (keys !== SETTING_KEYS.join()) problems.push(`${where}: settings ${keys}`);
              for (const s of advice.settings) {
                used.add(s.reason.code);
                if (!reasons.has(s.reason.code))
                  problems.push(`${where}: ${s.key} has no known reason`);
                if (typeof s.value === 'string') {
                  if (!options[s.key]?.includes(s.value))
                    problems.push(`${where}: ${s.key}=${s.value}`);
                } else if (!Number.isFinite(s.value) || s.value < 0) {
                  problems.push(`${where}: ${s.key}=${s.value}`);
                }
              }

              const value = (key: string) =>
                advice.settings.find((s) => s.key === key)?.value as number;
              const layer = value('layerHeight');
              if (layer < 0.25 * printer.nozzleMm - 1e-9 || layer > 0.75 * printer.nozzleMm + 1e-9)
                problems.push(`${where}: layer ${layer} on a ${printer.nozzleMm} mm nozzle`);
              const inside = (v: number, [lo, hi]: readonly [number, number]) => v >= lo && v <= hi;
              if (!inside(value('nozzleTemp'), m.nozzleC))
                problems.push(`${where}: nozzle ${value('nozzleTemp')}`);
              if (!inside(value('bedTemp'), m.bedC))
                problems.push(`${where}: bed ${value('bedTemp')}`);
              if (!inside(value('fan'), m.fanPct)) problems.push(`${where}: fan ${value('fan')}`);

              for (const w of advice.warnings)
                if (!warnings.has(w.code)) problems.push(`${where}: ${w.code}`);
              for (const i of advice.issues) if (!issues.has(i)) problems.push(`${where}: ${i}`);
            }
          }
        }
      }
    }

    expect(problems.slice(0, 10)).toEqual([]);
    expect(checked).toBe(
      FIXTURES.length * MATERIAL_IDS.length * GOALS.length * 5 * PRINTERS.length,
    );
    // The real parts reach every rule, not only the synthetic cases in settings.test.ts.
    expect(SETTING_REASONS.filter((c) => !used.has(c))).toEqual([]);
  }, 60_000);
});
