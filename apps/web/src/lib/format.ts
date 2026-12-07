import type { MetricKey, PoseDescription, Reason } from '@layerwise/core';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/** The three figures each option card shows. */
export const SUMMARY_METRICS: MetricKey[] = ['supportVolume', 'buildHeight', 'contactArea'];

/** Numbers, metrics, poses and reasons in the reader's language. */
export function useFormat() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? 'en';
  return useMemo(() => {
    const n0 = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
    const n1 = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
    const n2 = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    /** A metric split into its number and unit, so the unit can be set quieter. */
    const metricParts = (key: MetricKey, v: number): { value: string; unit: string } => {
      switch (key) {
        case 'supportVolume':
          return { value: n1.format(v / 1000), unit: 'cm³' };
        case 'overhangArea':
        case 'contactArea':
        case 'stairStep':
        case 'cosmeticExposure':
          return { value: n1.format(v / 100), unit: 'cm²' };
        case 'buildHeight':
        case 'footprintSpan':
          return { value: n1.format(v), unit: 'mm' };
        case 'tippingRisk':
          return { value: n2.format(v), unit: '' };
        case 'loadAcrossLayers':
          return { value: n0.format(v * 100), unit: '%' };
      }
    };

    const metric = (key: MetricKey, v: number): string => {
      const { value, unit } = metricParts(key, v);
      return unit ? `${value} ${unit}` : value;
    };

    const pose = (p: PoseDescription): string =>
      t(`pose.${p.kind}`, { deg: n0.format(p.angleDeg) });

    const reason = (r: Reason): string => {
      const params: Record<string, string> = {};
      for (const [k, v] of Object.entries(r.params ?? {})) params[k] = n1.format(v);
      return t(`reasons.${r.code}`, params);
    };

    return {
      int: (v: number) => n0.format(v),
      one: (v: number) => n1.format(v),
      two: (v: number) => n2.format(v),
      metric,
      metricParts,
      pose,
      reason,
    };
  }, [t, lang]);
}
