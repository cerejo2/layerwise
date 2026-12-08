/**
 * The app's own words, in English or Portuguese, for what the tools return: the same strings the
 * questions screen shows (apps/web/src/i18n/locales), formatted the same way, so a chat that
 * calls Layerwise reads the reasons the app would give.
 */
import type { Goal, MetricKey, PoseDescription, Reason } from '@layerwise/core';
import {
  isMaterialId,
  type MaterialId,
  type NoteParams,
  type PrinterIssue,
  type Setting,
} from '@layerwise/materials';
import en from '../../../apps/web/src/i18n/locales/en.json' with { type: 'json' };
import pt from '../../../apps/web/src/i18n/locales/pt.json' with { type: 'json' };

export const LANGS = ['en', 'pt'] as const;
export type Lang = (typeof LANGS)[number];

type Tree = { [key: string]: string | Tree };
const TREES: Record<Lang, Tree> = { en: en as Tree, pt: pt as Tree };

function lookup(lang: Lang, key: string): string {
  let node: string | Tree | undefined = TREES[lang];
  for (const part of key.split('.')) {
    if (typeof node !== 'object') return key;
    node = node[part];
  }
  return typeof node === 'string' ? node : key;
}

/** i18next's plural keys: `_one` when the count is 1, `_other` otherwise. */
export function t(lang: Lang, key: string, params: Record<string, string | number> = {}): string {
  const count = params.count;
  const plural = typeof count === 'number' ? `${key}_${count === 1 ? 'one' : 'other'}` : undefined;
  const raw = plural && lookup(lang, plural) !== plural ? lookup(lang, plural) : lookup(lang, key);
  return raw.replace(/\{\{(\w+)\}\}/g, (_, name: string) =>
    params[name] === undefined ? `{{${name}}}` : String(params[name]),
  );
}

/** Numbers, poses, metrics, reasons and settings, as the app writes them. */
export function textFor(lang: Lang) {
  const n0 = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
  const n1 = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const n2 = new Intl.NumberFormat(lang, { maximumFractionDigits: 2 });
  const layer = new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const materialName = (id: MaterialId) => t(lang, `materials.names.${id}`);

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
      case 'footprintSpan':
        return `${n1.format(v)} mm`;
      case 'tippingRisk':
        return n2.format(v);
      case 'loadAcrossLayers':
        return `${n0.format(v * 100)}%`;
    }
  };

  const note = (key: string, params: NoteParams = {}): string => {
    const shown: Record<string, string> = {};
    for (const [k, v] of Object.entries(params))
      shown[k] =
        typeof v === 'number' ? n2.format(v) : isMaterialId(v) ? materialName(v) : String(v);
    return t(lang, key, shown);
  };

  const settingValue = (s: Setting): string => {
    const v = s.value;
    if (typeof v === 'string') return t(lang, `print.option.${s.key}.${v}`);
    switch (s.key) {
      case 'layerHeight':
        return `${layer.format(v)} mm`;
      case 'infill':
      case 'fan':
        return `${n2.format(v)}%`;
      case 'nozzleTemp':
      case 'bedTemp':
        return `${n2.format(v)} °C`;
      case 'brim':
        return v === 0 ? t(lang, 'print.option.brim.off') : `${n2.format(v)} mm`;
      default:
        return n2.format(v);
    }
  };

  return {
    lang,
    int: (v: number) => n0.format(v),
    one: (v: number) => n1.format(v),
    t: (key: string, params?: Record<string, string | number>) => t(lang, key, params),
    goal: (g: Goal) => t(lang, `goals.${g}`),
    materialName,
    metric,
    pose: (p: PoseDescription) => t(lang, `pose.${p.kind}`, { deg: n0.format(p.angleDeg) }),
    reason: (r: Reason): string => {
      const params: Record<string, string> = {};
      for (const [k, v] of Object.entries(r.params ?? {})) params[k] = n1.format(v);
      return t(lang, `reasons.${r.code}`, params);
    },
    settingLabel: (s: Setting) => t(lang, `print.key.${s.key}`),
    settingValue,
    settingReason: (s: Setting) => note(`print.reason.${s.reason.code}`, s.reason.params),
    note,
    issue: (i: PrinterIssue, id: MaterialId) =>
      t(lang, `printer.issue.${i}`, { material: materialName(id) }),
  };
}

export type Text = ReturnType<typeof textFor>;
