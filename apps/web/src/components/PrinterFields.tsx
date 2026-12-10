/**
 * The printer form: nozzle, enclosure, hardened nozzle and the build volume. The tool keeps the
 * answer in its store; a shop keeps it in its settings (#shop).
 */
import type { Bed } from '@layerwise/core';
import {
  BED_MAX,
  BED_MIN,
  BED_PRESETS,
  NOZZLE_SIZES,
  parseBedSide,
  sameBed,
  type NozzleMm,
  type Printer,
} from '@layerwise/materials';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Chevron, select } from './ui';

export function PrinterFields({
  printer,
  onChange,
}: {
  printer: Printer;
  onChange: (change: Partial<Printer>) => void;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const mm = new Intl.NumberFormat(i18n.resolvedLanguage, { minimumFractionDigits: 1 });
  return (
    <>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}nozzle`} className="text-xs text-fg-muted">
          {t('printer.nozzle')}
        </label>
        <div className="relative w-32">
          <select
            id={`${id}nozzle`}
            value={printer.nozzleMm}
            onChange={(e) => onChange({ nozzleMm: Number(e.target.value) as NozzleMm })}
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
          onChange={(enclosure) => onChange({ enclosure })}
          label={t('printer.enclosure')}
        />
        <Check
          checked={printer.hardenedNozzle}
          onChange={(hardenedNozzle) => onChange({ hardenedNozzle })}
          label={t('printer.hardened')}
        />
      </div>
      <BedSize bed={printer.bed} onChange={(bed) => onChange({ bed })} />
    </>
  );
}

const AXES = ['x', 'y', 'z'] as const;

/** The build volume: a common size, or one typed in. */
function BedSize({ bed, onChange }: { bed: Bed; onChange: (bed: Bed) => void }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const preset = BED_PRESETS.findIndex((b) => sameBed(b, bed));
  const [typing, setTyping] = useState(preset < 0);
  const custom = typing || preset < 0;
  const n = new Intl.NumberFormat(i18n.resolvedLanguage);
  const size = (b: Bed) =>
    t('printer.bedSize', { x: n.format(b.x), y: n.format(b.y), z: n.format(b.z) });
  return (
    <div className="mt-2 flex flex-col gap-1">
      <label htmlFor={`${id}bed`} className="text-xs text-fg-muted">
        {t('printer.bed')}
      </label>
      <div className="relative">
        <select
          id={`${id}bed`}
          value={custom ? 'custom' : String(preset)}
          onChange={(e) => {
            if (e.target.value === 'custom') return setTyping(true);
            setTyping(false);
            onChange(BED_PRESETS[Number(e.target.value)]);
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
              <BedSide
                key={axis}
                axis={axis}
                value={bed[axis]}
                onChange={(mm) => onChange({ ...bed, [axis]: mm })}
              />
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
function BedSide({
  axis,
  value,
  onChange,
}: {
  axis: (typeof AXES)[number];
  value: number;
  onChange: (mm: number) => void;
}) {
  const { t } = useTranslation();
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
          if (mm !== null) onChange(mm);
        }}
        className={`tabular h-11 w-full rounded-md border bg-surface px-3 text-sm text-fg transition-colors duration-150 hover:bg-surface-2 ${
          valid ? 'border-border-strong' : 'border-danger'
        }`}
      />
    </label>
  );
}

export function Check({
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
