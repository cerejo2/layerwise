/**
 * Settings and estimate for any pose of the part, from the current answers, and the estimate as
 * readouts. The settings card shows one pose; the comparison shows four with the same figures.
 */
import type { Metrics } from '@layerwise/core';
import {
  estimatePrint,
  recommendSettings,
  type Estimate,
  type SettingsAdvice,
} from '@layerwise/materials';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useTool } from './store';

export interface PosePlan {
  advice: SettingsAdvice;
  estimate: Estimate;
}

/** What is printed, when it isn't the whole part: one piece of a split. */
export interface Body {
  volume: number;
  surfaceArea: number;
}

/** Null until there is a part to measure. */
export function usePosePlanner(): ((metrics: Metrics, body?: Body) => PosePlan) | null {
  const goal = useTool((s) => s.goal);
  const material = useTool((s) => s.searchMaterial);
  const printer = useTool((s) => s.printer);
  const environment = useTool((s) => s.environment);
  const partVolume = useTool((s) => s.part?.volume);
  const surfaceArea = useTool((s) => s.part?.surfaceArea);
  const pricePerKg = useTool((s) => s.prices[s.searchMaterial]);

  return useMemo(() => {
    if (partVolume === undefined || surfaceArea === undefined) return null;
    return (metrics: Metrics, body?: Body) => {
      const volume = body?.volume ?? partVolume;
      const advice = recommendSettings({
        goal,
        material,
        printer,
        environment,
        metrics,
        partVolume: volume,
      });
      const estimate = estimatePrint({
        volume,
        surfaceArea: body?.surfaceArea ?? surfaceArea,
        metrics,
        advice,
        material,
        printer,
        pricePerKg,
      });
      return { advice, estimate };
    };
  }, [goal, material, printer, environment, partVolume, surfaceArea, pricePerKg]);
}

export interface Shown {
  value: string;
  unit: string;
}

export interface ShownEstimate {
  grams: Shown;
  time: Shown;
  cost: Shown;
}

/**
 * Estimates as ranges, one unit and one precision per figure across the whole list, so a row of
 * the comparison never mixes minutes and hours.
 */
export function useEstimateFormat(): (list: Estimate[]) => ShownEstimate[] {
  const { i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? 'en';
  return useMemo(() => {
    const whole = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
    const one = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const two = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const range = (f: Intl.NumberFormat, lo: number, hi: number) =>
      `${f.format(lo)}–${f.format(hi)}`;

    return (list) => {
      const gramsMax = Math.max(...list.map((e) => e.grams[1]));
      const minutesMax = Math.max(...list.map((e) => e.minutes[1]));
      const grams = gramsMax < 10 ? one : whole;
      // Minutes read better up to three hours; past that, hours.
      const hours = minutesMax >= 180;
      return list.map((e) => ({
        grams: { value: range(grams, e.grams[0], e.grams[1]), unit: 'g' },
        time: hours
          ? { value: range(one, e.minutes[0] / 60, e.minutes[1] / 60), unit: 'h' }
          : { value: range(whole, e.minutes[0], e.minutes[1]), unit: 'min' },
        cost: { value: range(two, e.cost[0], e.cost[1]), unit: '€' },
      }));
    };
  }, [lang]);
}
