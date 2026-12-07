/**
 * The slicer settings I'd start from for the option on the bed (WORKFLOW §2.6), each with its
 * reason, then what to sort out before printing. Recomputed on the main thread: it's a handful
 * of rules over the pose's metrics.
 */
import {
  blocks,
  isMaterialId,
  recommendSettings,
  type NoteParams,
  type Setting,
} from '@layerwise/materials';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Readout, panel } from '../components/ui';
import { useMaterialText } from './materialText';
import { useTool } from './store';

export function SettingsCard() {
  const { t, i18n } = useTranslation();
  const text = useMaterialText();
  const goal = useTool((s) => s.goal);
  const material = useTool((s) => s.searchMaterial);
  const printer = useTool((s) => s.printer);
  const environment = useTool((s) => s.environment);
  const metrics = useTool((s) => s.search?.evaluations[s.selected]?.metrics);
  const partVolume = useTool((s) => s.part?.volume);

  const advice = useMemo(
    () =>
      metrics && partVolume !== undefined
        ? recommendSettings({ goal, material, printer, environment, metrics, partVolume })
        : null,
    [goal, material, printer, environment, metrics, partVolume],
  );

  const lang = i18n.resolvedLanguage ?? 'en';
  const fmt = useMemo(() => {
    const num = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
    const layer = new Intl.NumberFormat(lang, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

    /** A number as a readout (value and a quieter unit), or a word. */
    const value = (s: Setting): { value: string; unit: string } | string => {
      const v = s.value;
      if (typeof v === 'string') return t(`print.option.${s.key}.${v}`);
      switch (s.key) {
        case 'layerHeight':
          return { value: layer.format(v), unit: 'mm' };
        case 'infill':
        case 'fan':
          return { value: num.format(v), unit: '%' };
        case 'nozzleTemp':
        case 'bedTemp':
          return { value: num.format(v), unit: '°C' };
        case 'brim':
          return v === 0 ? t('print.option.brim.off') : { value: num.format(v), unit: 'mm' };
        default:
          return { value: num.format(v), unit: '' };
      }
    };

    const note = (key: string, params: NoteParams = {}): string => {
      const shown: Record<string, string> = {};
      for (const [k, v] of Object.entries(params)) {
        shown[k] =
          typeof v === 'number' ? num.format(v) : isMaterialId(v) ? text.name(v) : String(v);
      }
      return t(key, shown);
    };
    return { value, note };
  }, [lang, t, text]);

  if (!advice) return null;
  const issues = [...advice.issues].sort((a, b) => +blocks(b) - +blocks(a));
  const hasNotes = issues.length > 0 || advice.warnings.length > 0;

  return (
    <section aria-labelledby="print-title" className={`${panel} p-5`}>
      <h2 id="print-title" className="text-sm font-medium">
        {t('print.title', { material: text.name(material) })}
      </h2>
      <p className="mt-1 text-xs text-fg-muted text-pretty">{t('print.intro')}</p>

      <dl className="mt-3 divide-y divide-border border-y border-border">
        {advice.settings.map((s) => (
          <div key={s.key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-3">
            <dt className="text-sm">{t(`print.key.${s.key}`)}</dt>
            <dd className="text-right text-sm">
              <SettingValue shown={fmt.value(s)} />
            </dd>
            <dd className="col-span-2 mt-1 text-xs text-fg-muted text-pretty">
              {fmt.note(`print.reason.${s.reason.code}`, s.reason.params)}
            </dd>
          </div>
        ))}
      </dl>

      {hasNotes && (
        <div className="mt-4">
          <h3 className="text-sm font-medium">{t('print.before')}</h3>
          <ul className="mt-2 flex flex-col gap-1 text-xs text-pretty">
            {issues.map((i) => (
              <li key={i} className={blocks(i) ? 'text-warning' : 'text-fg-muted'}>
                {text.issue(i, material)}
              </li>
            ))}
            {advice.warnings.map((w) => (
              <li key={w.code} className="text-fg-muted">
                {fmt.note(`print.warning.${w.code}`, w.params)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-4 text-xs text-fg-subtle text-pretty">{t('print.safety')}</p>
    </section>
  );
}

function SettingValue({ shown }: { shown: { value: string; unit: string } | string }) {
  return typeof shown === 'string' ? shown : <Readout {...shown} />;
}
