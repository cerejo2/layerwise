import type { MetricKey, PoseDescription, Reason } from '@layerwise/core';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/** Numbers, metrics, poses and reasons in the reader's language. */
export function useFormat() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? 'en';
  return useMemo(() => {
    const n0 = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
    const n1 = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
    const n2 = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const metric = (key: MetricKey, v: number): string => {
      switch (key) {
        case 'supportVolume':
          return `${n1.format(v / 1000)} cm³`;
        case 'overhangArea':
        case 'contactArea':
        case 'stairStep':
        case 'cosmeticExposure':
          return `${n1.format(v / 100)} cm²`;
        case 'buildHeight':
          return `${n1.format(v)} mm`;
        case 'tippingRisk':
          return n2.format(v);
        case 'loadAcrossLayers':
          return `${n0.format(v * 100)} %`;
      }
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
      metric,
      pose,
      reason,
    };
  }, [t, lang]);
}
