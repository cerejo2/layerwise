import { useTranslation } from 'react-i18next';
import type { PartSummary } from '../engine/client';
import { useFormat } from '../lib/format';
import { Note } from './ui';

/** What I know about the part, and what I had to fix on the way in. */
export function PartCard({
  part,
  proxyTriangles,
  showFixtureLoad = true,
}: {
  part: PartSummary;
  proxyTriangles?: number;
  /** The debug view runs the fixtures with their own loads; the tool asks instead. */
  showFixtureLoad?: boolean;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const r = part.repair;
  const fixes = (
    [
      ['repairDuplicates', r.duplicatesRemoved],
      ['repairCollapsed', r.collapsedRemoved],
      ['repairFlipped', r.flipped],
      ['repairHoles', r.holesFilled],
    ] as const
  ).filter(([, n]) => n > 0);
  const tidied = fixes.length > 0 || part.invertedWinding;
  const name = part.format === 'fixture' ? t(`fixtures.${part.name}`) : part.name;

  return (
    <div className="rounded-md border border-border bg-surface-2 p-3 text-sm">
      <p className="truncate font-medium" title={name}>
        {name}
      </p>
      <p className="tabular mt-1 font-mono text-xs text-fg-muted">
        {part.format !== 'fixture' && (
          <span className="text-fg-subtle">
            {part.format === 'recipe' ? t('part.fromChat') : part.format.toUpperCase()} ·{' '}
          </span>
        )}
        {t('part.info', {
          triangles: f.int(part.triangles),
          x: f.one(part.size[0]),
          y: f.one(part.size[1]),
          z: f.one(part.size[2]),
        })}
      </p>

      {tidied ? (
        <div className="mt-3">
          <p>{t('part.repairTitle')}</p>
          <ul className="tabular mt-1 flex flex-col gap-1 text-fg-muted">
            {part.invertedWinding && <li>{t('part.inverted')}</li>}
            {fixes.map(([key, n]) => (
              <li key={key}>{t(`part.${key}`, { n: f.int(n) })}</li>
            ))}
          </ul>
        </div>
      ) : (
        r.watertight && <p className="mt-3 text-fg-subtle">{t('part.repairClean')}</p>
      )}

      <ul className="mt-3 flex flex-col gap-1.5 empty:hidden">
        {!r.watertight && (
          <Note tone="warning">{t('part.openEdges', { n: f.int(r.openEdgesAfter) })}</Note>
        )}
        {part.objects > 1 ? (
          <Note tone="info">{t('part.objects', { n: f.int(part.objects) })}</Note>
        ) : (
          r.shells > 1 && <Note tone="info">{t('part.shells', { n: f.int(r.shells) })}</Note>
        )}
        {showFixtureLoad && part.loads && <Note tone="info">{t('part.hasLoad')}</Note>}
        {proxyTriangles !== undefined && (
          <Note tone="info">{t('part.proxy', { n: f.int(proxyTriangles) })}</Note>
        )}
      </ul>
    </div>
  );
}
