/**
 * The questions on "Tell me what the part is for" (WORKFLOW §4): goal, forces, visible faces,
 * where it lives, material, and the printer. Every answer can come from the user or the AI; the AI's are marked
 * until the user touches them.
 */
import { GOALS, type Bed, type Vec3 } from '@layerwise/core';
import {
  BED_MAX,
  BED_MIN,
  BED_PRESETS,
  ENVIRONMENTS,
  MATERIAL_IDS,
  MATERIALS,
  NOZZLE_SIZES,
  blocks,
  parseBedSide,
  printerIssues,
  sameBed,
  type MaterialId,
  type NozzleMm,
} from '@layerwise/materials';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Chevron, chip, chipOff, chipOn } from '../components/ui';
import {
  MAX_MARKED_LOADS,
  clearCosmetic,
  flipLoad,
  materialChoice,
  removeLoad,
  selectLoad,
  setEnvironment,
  setGoal,
  setLoadDirection,
  setMaterial,
  setPickMode,
  setPrinter,
  useTool,
} from './store';
import { useMaterialText } from './materialText';

/** Preset directions for the keyboard (and for anyone who'd rather pick than drag). */
const DIRECTIONS: [string, Vec3][] = [
  ['down', [0, 0, -1]],
  ['up', [0, 0, 1]],
  ['forward', [0, -1, 0]],
  ['back', [0, 1, 0]],
  ['left', [-1, 0, 0]],
  ['right', [1, 0, 0]],
];

const close = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] > 0.9998; // ~1°

export function Questions() {
  const { t } = useTranslation();
  const s = useTool();
  const ready = s.regions !== null;

  return (
    <div className="flex flex-col gap-6">
      <Question label={t('tool.q.goal')} fromAI={s.goalFromAI}>
        <div role="group" aria-label={t('tool.q.goal')} className="flex flex-wrap gap-2">
          {GOALS.map((g) => (
            <button
              key={g}
              type="button"
              aria-pressed={s.goal === g}
              onClick={() => setGoal(g)}
              className={`${chip} ${s.goal === g ? chipOn : chipOff}`}
            >
              {t(`goals.${g}`)}
            </button>
          ))}
        </div>
      </Question>

      <Question
        label={t('tool.q.loads')}
        fromAI={s.loads.some((l) => l.fromAI)}
        hint={t('tool.q.loadsHint')}
      >
        <PickToggle mode="load" label={t('tool.q.markLoads')} disabled={!ready} />
        {s.loads.length === 0 ? (
          <p className="mt-3 text-sm text-fg-muted text-pretty">{t('tool.q.loadsNone')}</p>
        ) : (
          <ol className="mt-3 flex flex-col gap-2">
            {s.loads.map((load, i) => {
              const normal = s.regions?.regions[load.region]?.normal;
              const intoFace: Vec3 | null = normal ? [-normal[0], -normal[1], -normal[2]] : null;
              const preset =
                intoFace && close(load.direction, intoFace)
                  ? 'face'
                  : (DIRECTIONS.find(([, v]) => close(load.direction, v))?.[0] ?? 'custom');
              const selected = s.selectedLoad === i;
              return (
                <li
                  key={i}
                  className={`rounded-md border p-3 transition-colors duration-150 ${
                    selected ? 'border-accent bg-surface-2' : 'border-border'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => selectLoad(selected ? null : i)}
                      className="flex min-h-11 items-center gap-2 rounded-sm text-sm font-medium"
                    >
                      <span
                        className={`size-2 rounded-full ${selected ? 'bg-accent' : 'bg-info'}`}
                        aria-hidden="true"
                      />
                      <span className="whitespace-nowrap">
                        {t('tool.load.title', { n: i + 1 })}
                      </span>
                    </button>
                    <span className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => flipLoad(i)}
                        className="min-h-11 rounded-md px-2 text-sm text-fg-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg"
                      >
                        {t('tool.load.flip')}
                      </button>
                      <button
                        type="button"
                        onClick={() => removeLoad(i)}
                        className="min-h-11 rounded-md px-2 text-sm text-fg-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg"
                      >
                        {t('tool.load.remove')}
                      </button>
                    </span>
                  </div>
                  {load.fromAI && (
                    <p className="-mt-1 mb-1 text-xs text-fg-subtle">{t('tool.fromAI')}</p>
                  )}
                  <label htmlFor={`load-dir-${i}`} className="sr-only">
                    {t('tool.load.direction')}
                  </label>
                  <div className="relative mt-1">
                    <select
                      id={`load-dir-${i}`}
                      value={preset}
                      onChange={(e) => {
                        const v = e.target.value;
                        const dir =
                          v === 'face' ? intoFace : DIRECTIONS.find(([k]) => k === v)?.[1];
                        if (dir) setLoadDirection(i, dir);
                      }}
                      className="h-11 w-full cursor-pointer appearance-none rounded-md border border-border-strong bg-surface pr-9 pl-3 text-sm text-fg transition-colors duration-150 hover:bg-surface-2"
                    >
                      {preset === 'custom' && (
                        <option value="custom" disabled>
                          {t('tool.dir.custom')}
                        </option>
                      )}
                      {intoFace && <option value="face">{t('tool.dir.face')}</option>}
                      {DIRECTIONS.map(([k]) => (
                        <option key={k} value={k}>
                          {t(`tool.dir.${k}`)}
                        </option>
                      ))}
                    </select>
                    <Chevron />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {s.loads.length >= MAX_MARKED_LOADS && s.pickMode === 'load' && (
          <p className="mt-2 text-xs text-fg-muted text-pretty">{t('tool.q.loadsFull')}</p>
        )}
      </Question>

      <Question label={t('tool.q.looks')} fromAI={s.cosmeticFromAI} hint={t('tool.q.looksHint')}>
        <div className="flex flex-wrap items-center gap-2">
          <PickToggle mode="looks" label={t('tool.q.markLooks')} disabled={!ready} />
          {s.cosmetic.length > 0 && (
            <button
              type="button"
              onClick={clearCosmetic}
              className="min-h-11 rounded-md px-3 text-sm text-fg-muted transition-colors duration-150 hover:bg-surface-2 hover:text-fg"
            >
              {t('tool.q.clear')}
            </button>
          )}
        </div>
        <p className="tabular mt-2 text-sm text-fg-muted">
          {t('tool.q.looksCount', { n: s.cosmetic.length })}
        </p>
      </Question>

      <Question label={t('tool.q.environment')} fromAI={s.environmentFromAI}>
        <div role="group" aria-label={t('tool.q.environment')} className="flex flex-wrap gap-2">
          {[...ENVIRONMENTS, null].map((env) => (
            <button
              key={env ?? 'unknown'}
              type="button"
              aria-pressed={s.environment === env}
              onClick={() => setEnvironment(env)}
              className={`${chip} ${s.environment === env ? chipOn : chipOff}`}
            >
              {t(`tool.env.${env ?? 'unknown'}`)}
            </button>
          ))}
        </div>
      </Question>

      <Question label={t('tool.q.material')} fromAI={s.materialFromAI} htmlFor="material">
        <div className="relative">
          <select
            id="material"
            value={s.material}
            onChange={(e) => setMaterial(e.target.value as MaterialId | 'auto')}
            className={select}
          >
            <option value="auto">{t('tool.material.auto')}</option>
            {(['plain', 'fibre'] as const).map((group) => (
              <optgroup key={group} label={t(`materials.groups.${group}`)}>
                {MATERIAL_IDS.filter((m) => MATERIALS[m].stiff === (group === 'fibre')).map((m) => (
                  <option key={m} value={m}>
                    {t(`materials.names.${m}`)}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <Chevron />
        </div>
        {s.material === 'auto' ? <ChoiceNote /> : <PrinterIssues material={s.material} />}
      </Question>

      <PrinterQuestion />
    </div>
  );
}

const select =
  'h-11 w-full cursor-pointer appearance-none rounded-md border border-border-strong bg-surface pr-9 pl-3 text-sm text-fg transition-colors duration-150 hover:bg-surface-2';

/** What stands between the user's printer and this material, worst first. */
function PrinterIssues({ material }: { material: MaterialId }) {
  const text = useMaterialText();
  const printer = useTool((s) => s.printer);
  const issues = printerIssues(material, printer).sort((a, b) => +blocks(b) - +blocks(a));
  if (issues.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-col gap-1 text-xs text-pretty">
      {issues.map((issue) => (
        <li key={issue} className={blocks(issue) ? 'text-warning' : 'text-fg-muted'}>
          {text.issue(issue, material)}
        </li>
      ))}
    </ul>
  );
}

/** "Choose for me", live: what I'd use with the answers so far, why, and what else works. */
function ChoiceNote() {
  const { t } = useTranslation();
  const text = useMaterialText();
  const goal = useTool((s) => s.goal);
  const environment = useTool((s) => s.environment);
  const printer = useTool((s) => s.printer);
  const choice = useMemo(
    () => materialChoice({ goal, environment, printer }),
    [goal, environment, printer],
  );
  return (
    <div className="mt-3 rounded-md border border-border p-3">
      <p className="text-sm font-medium">
        {t('choice.title', { material: text.name(choice.pick) })}
      </p>
      <ul className="mt-1 flex flex-col gap-1 text-xs text-fg-muted text-pretty">
        {choice.reasons.map((r) => (
          <li key={r.code}>{text.reason(r)}</li>
        ))}
        {choice.issues.map((i) => (
          <li key={i}>{text.issue(i, choice.pick)}</li>
        ))}
      </ul>
      {choice.alternatives.length > 0 && (
        <>
          <p className="mt-3 text-xs text-fg-subtle">{t('choice.also')}</p>
          <ul className="mt-1 flex flex-col gap-1">
            {choice.alternatives.map((a) => (
              <li key={a.id} className="flex flex-wrap items-baseline gap-x-2">
                <button
                  type="button"
                  onClick={() => setMaterial(a.id)}
                  className="min-h-11 rounded-sm text-sm text-accent underline-offset-4 hover:underline"
                >
                  {t('choice.use', { material: text.name(a.id) })}
                </button>
                <span className="text-xs text-fg-muted text-pretty">
                  {a.reasons.length > 0
                    ? text.reason(a.reasons[0])
                    : a.issues[0] && text.issue(a.issues[0], a.id)}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function PrinterQuestion() {
  const { t, i18n } = useTranslation();
  const printer = useTool((s) => s.printer);
  const mm = new Intl.NumberFormat(i18n.resolvedLanguage, { minimumFractionDigits: 1 });
  return (
    <Question label={t('tool.q.printer')} fromAI={false} hint={t('tool.q.printerHint')}>
      <div className="flex flex-col gap-1">
        <label htmlFor="nozzle" className="text-xs text-fg-muted">
          {t('printer.nozzle')}
        </label>
        <div className="relative w-32">
          <select
            id="nozzle"
            value={printer.nozzleMm}
            onChange={(e) => setPrinter({ nozzleMm: Number(e.target.value) as NozzleMm })}
            className={`${select} tabular`}
          >
            {NOZZLE_SIZES.map((n) => (
              <option key={n} value={n}>
                {mm.format(n)} mm
              </option>
            ))}
          </select>
          <Chevron />
        </div>
      </div>
      <div className="mt-2 flex flex-col">
        <Check
          checked={printer.enclosure}
          onChange={(enclosure) => setPrinter({ enclosure })}
          label={t('printer.enclosure')}
        />
        <Check
          checked={printer.hardenedNozzle}
          onChange={(hardenedNozzle) => setPrinter({ hardenedNozzle })}
          label={t('printer.hardened')}
        />
      </div>
      <BedSize />
    </Question>
  );
}

const AXES = ['x', 'y', 'z'] as const;

/** The build volume: a common size, or one typed in. */
function BedSize() {
  const { t, i18n } = useTranslation();
  const bed = useTool((s) => s.printer.bed);
  const preset = BED_PRESETS.findIndex((b) => sameBed(b, bed));
  const [typing, setTyping] = useState(preset < 0);
  const custom = typing || preset < 0;
  const n = new Intl.NumberFormat(i18n.resolvedLanguage);
  const size = (b: Bed) =>
    t('printer.bedSize', { x: n.format(b.x), y: n.format(b.y), z: n.format(b.z) });
  return (
    <div className="mt-2 flex flex-col gap-1">
      <label htmlFor="bed" className="text-xs text-fg-muted">
        {t('printer.bed')}
      </label>
      <div className="relative">
        <select
          id="bed"
          value={custom ? 'custom' : String(preset)}
          onChange={(e) => {
            if (e.target.value === 'custom') return setTyping(true);
            setTyping(false);
            setPrinter({ bed: BED_PRESETS[Number(e.target.value)] });
          }}
          className={`${select} tabular`}
        >
          {BED_PRESETS.map((b, i) => (
            <option key={i} value={i}>
              {size(b)}
            </option>
          ))}
          <option value="custom">{t('printer.bedCustom')}</option>
        </select>
        <Chevron />
      </div>
      {custom && (
        <>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {AXES.map((axis) => (
              <BedSide key={axis} axis={axis} />
            ))}
          </div>
          <p className="mt-1 text-xs text-fg-muted">
            {t('printer.bedRange', { min: n.format(BED_MIN), max: n.format(BED_MAX) })}
          </p>
        </>
      )}
    </div>
  );
}

/** One side of a typed bed. Saved as soon as it reads as a sensible size. */
function BedSide({ axis }: { axis: (typeof AXES)[number] }) {
  const { t } = useTranslation();
  const value = useTool((s) => s.printer.bed[axis]);
  const [draft, setDraft] = useState(String(value));
  const valid = parseBedSide(draft) !== null;
  return (
    <label className="flex flex-col gap-1 text-xs text-fg-muted">
      {t(`printer.axis.${axis}`)}
      <input
        type="number"
        inputMode="numeric"
        min={BED_MIN}
        max={BED_MAX}
        value={draft}
        aria-invalid={!valid}
        onChange={(e) => {
          setDraft(e.target.value);
          const mm = parseBedSide(e.target.value);
          if (mm !== null) setPrinter({ bed: { ...useTool.getState().printer.bed, [axis]: mm } });
        }}
        className={`tabular h-11 w-full rounded-md border bg-surface px-3 text-sm text-fg transition-colors duration-150 hover:bg-surface-2 ${
          valid ? 'border-border-strong' : 'border-danger'
        }`}
      />
    </label>
  );
}

function Check({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-pretty">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 shrink-0 cursor-pointer accent-accent"
      />
      {label}
    </label>
  );
}

function Question({
  label,
  fromAI,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  fromAI: boolean;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  // A heading of the questions panel, under its h1 (a field's label when it names one).
  const Label = htmlFor ? 'label' : 'h2';
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <Label {...(htmlFor ? { htmlFor } : {})} className="text-sm font-medium">
          {label}
        </Label>
        {fromAI && <span className="text-xs text-fg-subtle">{t('tool.fromAI')}</span>}
      </div>
      {hint && <p className="mb-3 text-xs text-fg-muted text-pretty">{hint}</p>}
      {children}
    </section>
  );
}

/** Turns picking on the 3D view on and off; one mode at a time. */
function PickToggle({
  mode,
  label,
  disabled,
}: {
  mode: 'load' | 'looks';
  label: string;
  disabled: boolean;
}) {
  const { t } = useTranslation();
  const on = useTool((s) => s.pickMode === mode);
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={() => setPickMode(on ? null : mode)}
      className={`${chip} ${on ? chipOn : chipOff}`}
    >
      {on ? t('tool.q.done') : label}
    </button>
  );
}
