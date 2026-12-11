/**
 * What the story ends with: the settings I'd hand you for the bracket on its side, from the same
 * engine run as the story (story.json), and the three things you can take to the printer.
 */
import type { MaterialId, Setting } from '@layerwise/materials';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { appHref } from '../account/index';
import { Readout } from '../components/ui';
import { useMaterialText } from '../tool/materialText';
import { useSettingFormat } from '../tool/settingsText';
import { sheetKindOf, type SheetKind } from './sheet';
import { SheetPreview } from './SheetPreview';
import type { Story } from './story';
import saved from './story.json';

const story = saved as unknown as Story;
const OUTPUTS = ['file', 'cut', 'report'] as const;

export function Output() {
  const { t, i18n } = useTranslation();
  const fmt = useSettingFormat();
  // The row under the pointer shows in the preview; the infill until then.
  const [kind, setKind] = useState<SheetKind>('infill');
  const walls = Number(story.settings.find((s) => s.key === 'walls')?.value ?? 3);
  const infill = Number(story.settings.find((s) => s.key === 'infill')?.value ?? 20);
  const materials = useMaterialText();
  const lang = i18n.resolvedLanguage ?? 'en';
  const estimate = useMemo(() => {
    const whole = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
    const range = ([lo, hi]: [number, number]) => `${whole.format(lo)}–${whole.format(hi)}`;
    return [
      { key: 'plastic', value: range(story.grams), unit: 'g' },
      { key: 'time', value: range(story.minutes), unit: 'min' },
    ];
  }, [lang]);

  return (
    <section
      aria-labelledby="output-title"
      data-rail="output"
      data-rail-label={t('landing.rail.output')}
      className="mx-auto grid max-w-[1440px] gap-12 px-4 py-[clamp(5rem,10vw,9rem)] sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,32rem)] lg:gap-20 wide:px-12"
    >
      <div data-rise>
        <h2
          key={i18n.resolvedLanguage}
          id="output-title"
          data-print
          className="max-w-[16ch] text-[clamp(2.25rem,1rem+3.6vw,4.5rem)] leading-[1] font-medium tracking-[-0.035em] text-balance"
        >
          {t('landing.output.title')}
        </h2>
        <p data-rise-item className="mt-5 max-w-xl text-lg text-fg-muted text-pretty">
          {t('landing.output.body')}
        </p>
        <ul className="mt-12 grid gap-8 border-t border-border pt-8 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
          {OUTPUTS.map((key) => (
            <li key={key} data-rise-item>
              <h3 className="text-lg font-medium">{t(`landing.output.${key}.title`)}</h3>
              <p className="mt-2 text-fg-muted text-pretty">{t(`landing.output.${key}.body`)}</p>
            </li>
          ))}
        </ul>
      </div>

      <figure
        data-rise
        className="self-start rounded-xl border border-border bg-surface p-6 sm:p-8"
      >
        <figcaption data-rise-item className="font-mono text-sm text-fg-muted">
          {t('landing.output.panel', {
            part: t('landing.partLabel'),
            material: materials.name(story.material as MaterialId),
          })}
        </figcaption>
        <div data-rise-item className="mt-4">
          <SheetPreview kind={kind} walls={walls} infill={infill} />
        </div>
        <dl className="mt-5 divide-y divide-border border-y border-border">
          {story.settings.map((s) => {
            const shown = fmt.value(s as Setting);
            return (
              <div
                key={s.key}
                data-rise-item
                onPointerEnter={() => setKind(sheetKindOf(s.key))}
                className={`-mx-2 flex items-baseline justify-between gap-4 rounded-md px-2 py-3 transition-colors duration-150 ease-out ${kind === sheetKindOf(s.key) ? 'bg-surface-2' : ''}`}
              >
                <dt className="text-fg-muted">{t(`print.key.${s.key}`)}</dt>
                <dd>{typeof shown === 'string' ? shown : <Readout {...shown} />}</dd>
              </div>
            );
          })}
        </dl>
        <dl className="mt-6 grid grid-cols-2 gap-4">
          {estimate.map((e) => (
            <div key={e.key} data-rise-item className="flex flex-col gap-1">
              <dt className="text-sm text-fg-muted">{t(`landing.output.${e.key}`)}</dt>
              <dd className="text-[clamp(1.5rem,1rem+1vw,2rem)] leading-none">
                <Readout value={e.value} unit={e.unit} />
              </dd>
            </div>
          ))}
        </dl>
        <a
          data-rise-item
          href={appHref('#try=shelfBracket')}
          className="group mt-8 inline-flex min-h-11 items-center gap-2 text-fg transition-colors duration-150 ease-out hover:text-accent"
        >
          {t('landing.output.open')}
          <span aria-hidden="true" className="lw-arrow">
            →
          </span>
        </a>
      </figure>
    </section>
  );
}
