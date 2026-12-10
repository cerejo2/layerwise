/**
 * What goes to the printer for the chosen pose: the whole part, or a split's pieces and its
 * dowels, each with its settings and estimate. The export writes them; a shop's quote prices them.
 */
import type { Vec3 } from '@layerwise/core';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useFormat } from '../lib/format';
import { usePosePlanner, type PosePlan } from './estimates';
import { partFileBase } from './files';
import { useTool } from './store';

/** One thing to print: the whole part, a piece, or one dowel size. */
export interface Target {
  /** In file names. */
  name: string;
  /** As the sheet and the report call it. */
  label: string;
  positions?: Float32Array;
  down: Vec3;
  plan: PosePlan;
  copies: number;
  dowel: boolean;
  /** For dowels: how many to print, as the split card says it. */
  note?: string;
}

export function usePrintTargets() {
  const { t } = useTranslation();
  const f = useFormat();
  const planner = usePosePlanner();
  const s = useTool();
  const partLabel =
    s.source?.kind === 'fixture' ? t(`fixtures.${s.source.id}`) : (s.source?.name ?? '');
  const base = partFileBase(partLabel);
  const split = s.split.kind === 'done' ? s.split.split : null;
  const pieces = split && (split.reason === 'bed' || s.splitView) ? split : null;
  const current = s.search?.evaluations[s.selected] ?? null;

  const targets = useMemo((): Target[] | null => {
    if (!planner || !current) return null;
    if (!pieces) {
      if (s.ranking && !s.ranking.fits) return null;
      return [
        {
          name: base,
          label: partLabel,
          down: current.down,
          plan: planner(current.metrics),
          copies: 1,
          dowel: false,
        },
      ];
    }
    const sizes = pieces.prints.length;
    return [
      ...pieces.pieces.map((p, i) => ({
        name: t('export.file.piece', { n: i + 1 }),
        label: t('split.piece', { n: i + 1 }),
        positions: p.positions,
        down: p.down,
        plan: planner(p.metrics, { volume: p.volume, surfaceArea: p.surfaceArea }),
        copies: 1,
        dowel: false,
      })),
      ...pieces.prints.map((d) => ({
        name:
          sizes > 1
            ? `${t('export.file.dowels')}-${String(d.diameter).replace('.', '_')}mm`
            : t('export.file.dowels'),
        label: t('export.dowel', { d: f.one(d.diameter), l: f.one(d.length) }),
        positions: d.positions,
        down: [0, 0, -1] as Vec3,
        plan: planner(d.metrics, { volume: d.volume, surfaceArea: d.surfaceArea }),
        copies: d.count,
        dowel: true,
        note: t('split.dowels', { count: d.count, d: f.one(d.diameter), l: f.one(d.length) }),
      })),
    ];
  }, [planner, current, pieces, s.ranking, base, partLabel, t, f]);
  return { targets, partLabel, base, pieces };
}
