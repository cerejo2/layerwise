/** Slicer settings as the panels show them: a value with its unit, or a word, and the reason. */
import { isMaterialId, type NoteParams, type Setting } from '@layerwise/materials';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useMaterialText } from './materialText';

/** Settings values and their reasons in the reader's language. */
export function useSettingFormat() {
  const { t, i18n } = useTranslation();
  const text = useMaterialText();
  const lang = i18n.resolvedLanguage ?? 'en';
  return useMemo(() => {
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
}
