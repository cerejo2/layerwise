/**
 * Export (WORKFLOW §1.1 step 9): the part as it will print, for the slicer. A 3MF that
 * PrusaSlicer, OrcaSlicer and Bambu Studio open turned and with the settings; an STL and a sheet
 * for Cura and the rest; a PDF report to keep or send. A split goes out piece by piece, with the
 * dowels on a plate of their own. Everything is made here, in the browser: the worker writes the
 * slicer files, the page draws the pictures and the report.
 */
import type { Vec3 } from '@layerwise/core';
import type { Sheet, SheetLang, Report, ReportBlock } from '@layerwise/export';
import { blocks as blocksPrint, type Estimate, type Setting } from '@layerwise/materials';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { panel } from '../components/ui';
import { getEngine } from '../engine/client';
import { useFormat } from '../lib/format';
import { renderShot } from './capture';
import { useEstimateFormat, usePosePlanner, type PosePlan } from './estimates';
import { useMaterialText } from './materialText';
import { useSettingFormat } from './settingsText';
import { useTool } from './store';
import { Bar } from '../components/Progress';

type Kind = '3mf' | 'stl' | 'pdf';
type Status =
  | { kind: 'idle' }
  | { kind: 'working'; what: Kind }
  | { kind: 'saved'; what: Kind; name: string }
  | { kind: 'error'; what: Kind };

/** One thing to print: the whole part, a piece, or one dowel size. */
interface Target {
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

const button =
  'inline-flex min-h-11 w-full items-center justify-center rounded-md border px-4 text-sm font-medium transition-colors duration-150 ease-out cursor-pointer disabled:cursor-not-allowed disabled:opacity-50';
const primary = `${button} border-accent bg-accent text-on-accent hover:bg-accent/90`;
const secondary = `${button} border-border-strong text-fg hover:bg-surface-2`;

/** Safe in a file name on every system; accents stay. */
const fileSafe = (s: string) =>
  [...s.normalize('NFC')]
    .filter((c) => c >= ' ')
    .join('')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '') || 'part';

const sumEstimates = (list: { estimate: Estimate; copies: number }[]): Estimate => {
  const add = (key: 'grams' | 'minutes' | 'cost'): [number, number] => [
    list.reduce((s, e) => s + e.estimate[key][0] * e.copies, 0),
    list.reduce((s, e) => s + e.estimate[key][1] * e.copies, 0),
  ];
  return { ...list[0].estimate, grams: add('grams'), minutes: add('minutes'), cost: add('cost') };
};

function save(name: string, bytes: Uint8Array, type: string) {
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function ExportCard() {
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const fmt = useSettingFormat();
  const text = useMaterialText();
  const estimateFormat = useEstimateFormat();
  const planner = usePosePlanner();
  const s = useTool();
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  const lang: SheetLang = i18n.resolvedLanguage?.startsWith('pt') ? 'pt' : 'en';
  const partLabel =
    s.source?.kind === 'fixture' ? t(`fixtures.${s.source.id}`) : (s.source?.name ?? '');
  const base = fileSafe(partLabel.replace(/\.(stl|3mf|obj)$/i, ''));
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

  if (s.step !== 'result' || !targets) return null;
  const busy = status.kind === 'working' || s.split.kind === 'working';
  const material = s.searchMaterial;
  const printerLine = t('export.sheet.printer', {
    nozzle: f.one(s.printer.nozzleMm),
    bed: `${f.int(s.printer.bed.x)} × ${f.int(s.printer.bed.y)} × ${f.int(s.printer.bed.z)}`,
  });

  const shown = (v: { value: string; unit: string } | string) =>
    typeof v === 'string' ? v : v.unit ? `${v.value} ${v.unit}` : v.value;
  const row = (x: Setting) => ({
    setting: x,
    label: t(`print.key.${x.key}`),
    value: shown(fmt.value(x)),
    reason: fmt.note(`print.reason.${x.reason.code}`, x.reason.params),
  });
  const notes = (plan: PosePlan) => [
    ...[...plan.advice.issues]
      .sort((a, b) => +blocksPrint(b) - +blocksPrint(a))
      .map((i) => text.issue(i, material)),
    ...plan.advice.warnings.map((w) => fmt.note(`print.warning.${w.code}`, w.params)),
  ];

  const sheet = (tg: Target): Sheet => ({
    lang,
    title: t('print.title', { material: text.name(material) }),
    about: [
      `${partLabel} · ${t(`goals.${s.goal}`)}`,
      ...(pieces ? [tg.note ?? tg.label] : []),
      printerLine,
    ],
    intro: t('print.intro'),
    inCura: t('export.sheet.inCura'),
    rows: tg.plan.advice.settings.map(row),
    before: { title: t('print.before'), lines: notes(tg.plan) },
    notes: [t('export.sheet.slicers'), t('print.safety')],
  });

  const objects = (withSheets: boolean, writeSheet?: (sh: Sheet) => string) =>
    targets.map((tg) => ({
      name: tg.name,
      label: tg.label,
      positions: tg.positions,
      down: tg.down,
      settings: tg.plan.advice.settings,
      copies: tg.copies,
      ...(withSheets && writeSheet ? { sheet: writeSheet(sheet(tg)) } : {}),
    }));

  async function report(): Promise<Report> {
    const engine = getEngine();
    const printed = targets!.filter((tg) => !tg.dowel);
    const placed = await engine.placed(
      printed.map((tg) => ({ positions: tg.positions, down: tg.down })),
      s.printer.bed,
    );
    // One picture at a time, letting the page paint in between.
    const shots: Uint8Array[] = [];
    for (const p of placed) {
      shots.push(await renderShot([p]));
      await new Promise((r) => requestAnimationFrame(() => r(null)));
    }
    const before = await renderShot([s.part!.positions]);

    const total = estimateFormat([
      sumEstimates(targets!.map((tg) => ({ estimate: tg.plan.estimate, copies: tg.copies }))),
    ])[0];
    const numbers = [
      { label: t('print.estimate.grams'), value: `${total.grams.value} ${total.grams.unit}` },
      { label: t('print.estimate.time'), value: `${total.time.value} ${total.time.unit}` },
      { label: t('print.estimate.cost'), value: `${total.cost.value} ${total.cost.unit}` },
    ];
    if (!pieces && s.ranking) {
      numbers.push({
        label: `${t('compare.row.strength')} · ${t('compare.row.looks')}`,
        value: `${f.int(s.ranking.ratings.strength[s.selected])} · ${f.int(s.ranking.ratings.looks[s.selected])}`,
      });
    }

    const out: ReportBlock[] = [
      {
        kind: 'images',
        items: [
          ...shots.map((jpeg, i) => ({
            jpeg,
            caption: pieces ? printed[i].label : t('export.report.onBed'),
          })),
          { jpeg: before, caption: t('export.report.asLoaded') },
        ],
      },
      { kind: 'numbers', items: numbers },
      { kind: 'paragraph', text: t('print.estimate.note'), muted: true },
      {
        kind: 'facts',
        items: [
          [t('export.report.goal'), t(`goals.${s.goal}`)],
          [t('export.report.material'), text.name(material)],
          [
            t('export.report.environment'),
            s.environment ? t(`tool.env.${s.environment}`) : t('tool.env.unknown'),
          ],
          [t('export.report.printer'), printerLine],
        ],
      },
      { kind: 'heading', text: t('export.report.why') },
    ];
    if (pieces) {
      out.push({ kind: 'paragraph', text: t('split.intro') });
      out.push({
        kind: 'list',
        items: [
          ...pieces.prints.map((d) =>
            t('split.dowels', { count: d.count, d: f.one(d.diameter), l: f.one(d.length) }),
          ),
          ...(pieces.glueOnly > 0 ? [t('split.glue', { count: pieces.glueOnly })] : []),
        ],
      });
    } else {
      const option = s.ranking?.options.find((o) => o.index === s.selected);
      if (option) {
        out.push({ kind: 'paragraph', text: f.pose(option.pose) });
        out.push({ kind: 'list', items: option.reasons.map((r) => f.reason(r)) });
      } else out.push({ kind: 'paragraph', text: t('export.report.asLoadedWhy') });
    }
    for (const tg of targets!) {
      out.push({
        kind: 'heading',
        text: pieces ? `${t('export.report.settings')}: ${tg.label}` : t('export.report.settings'),
      });
      out.push({
        kind: 'table',
        head: [t('export.report.setting'), t('export.report.value'), t('export.report.reason')],
        widths: [0.26, 0.18, 0.56],
        rows: tg.plan.advice.settings.map((x) => {
          const r = row(x);
          return [r.label, r.value, r.reason];
        }),
      });
    }
    const before_ = [...new Set(targets!.flatMap((tg) => notes(tg.plan)))];
    if (before_.length > 0) {
      out.push({ kind: 'heading', text: t('print.before') });
      out.push({ kind: 'list', items: before_ });
    }
    out.push({ kind: 'paragraph', text: t('print.safety'), muted: true });

    const date = new Intl.DateTimeFormat(i18n.resolvedLanguage, { dateStyle: 'long' });
    return {
      title: t('export.report.title'),
      subtitle: `${partLabel} · ${date.format(new Date())}`,
      blocks: out,
      footer: t('export.report.footer'),
      created: new Date(),
    };
  }

  async function run(what: Kind) {
    setStatus({ kind: 'working', what });
    // Let the button show it's working before the writers start.
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    try {
      const ex = await import('@layerwise/export');
      let name: string;
      if (what === 'pdf') {
        const bytes = ex.writeReport(await report());
        name = `${base}-${t('export.file.report')}.pdf`;
        save(name, bytes, 'application/pdf');
      } else {
        const file = await getEngine().exportFiles({
          format: what,
          base,
          zipName: `${base}-${what}.zip`,
          bed: s.printer.bed,
          objects: objects(what === 'stl', ex.writeSheet),
          sheetName: t('export.file.settings'),
        });
        name = file.name;
        save(name, file.bytes, name.endsWith('.zip') ? 'application/zip' : 'model/3mf');
      }
      setStatus({ kind: 'saved', what, name });
    } catch {
      setStatus({ kind: 'error', what });
    }
  }

  const choices: { what: Kind; label: string; note: string; style: string }[] = [
    {
      what: '3mf',
      label: t('export.threemf.label'),
      note: t('export.threemf.note'),
      style: primary,
    },
    { what: 'stl', label: t('export.stl.label'), note: t('export.stl.note'), style: secondary },
    { what: 'pdf', label: t('export.pdf.label'), note: t('export.pdf.note'), style: secondary },
  ];

  return (
    <section aria-labelledby="export-title" className={`${panel} p-5`}>
      <h2 id="export-title" className="text-sm font-medium">
        {t('export.title')}
      </h2>
      <p className="mt-1 text-xs text-fg-muted text-pretty">
        {!pieces
          ? t('export.intro')
          : t(pieces.prints.length > 0 ? 'export.introPieces' : 'export.introPiecesGlue', {
              count: pieces.pieces.length,
            })}
      </p>
      <ul className="mt-4 flex flex-col gap-4">
        {choices.map((c) => (
          <li key={c.what} className="flex flex-col gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(c.what)}
              className={c.style}
            >
              {status.kind === 'working' && status.what === c.what ? t('export.working') : c.label}
            </button>
            {status.kind === 'working' && status.what === c.what && <Bar />}
            <p className="text-xs text-fg-muted text-pretty">{c.note}</p>
            {pieces && c.what !== 'pdf' && (
              <p className="text-xs text-fg-muted text-pretty">
                {t(pieces.prints.length > 0 ? 'export.zipNote' : 'export.zipNoteGlue')}
              </p>
            )}
            <p aria-live="polite" className="text-xs text-pretty empty:hidden">
              {status.kind === 'saved' && status.what === c.what && (
                <span className="lw-rise inline-block text-success">
                  {t('export.saved', { name: status.name })}
                </span>
              )}
              {status.kind === 'error' && status.what === c.what && (
                <span className="text-danger">{t('export.error')}</span>
              )}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
