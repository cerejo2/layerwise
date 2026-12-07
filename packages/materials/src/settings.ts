/**
 * Recommended slicer settings for the chosen pose (WORKFLOW §2.6). Plain rules, each value with
 * the one-line reason the app shows next to it. Starting values: the spool and the slicer's own
 * profile have the last word, and the app says so.
 */
import type { Goal, Metrics } from '@layerwise/core';
import { MATERIALS, warpRank, warps, type Environment, type MaterialId } from './materials';
import { printerIssues, type Printer, type PrinterIssue } from './printer';

/** The order the app lists them in. */
export const SETTING_KEYS = [
  'layerHeight',
  'walls',
  'topLayers',
  'bottomLayers',
  'infill',
  'infillPattern',
  'supports',
  'brim',
  'nozzleTemp',
  'bedTemp',
  'fan',
  'speed',
  'ironing',
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

/** Settings whose value is a word, not a number. The app translates each one. */
export const SETTING_OPTIONS = {
  infillPattern: ['gyroid', 'grid', 'lightning'],
  supports: ['off', 'normal', 'tree'],
  speed: ['normal', 'slowOuter', 'slow', 'fast'],
  ironing: ['off', 'on'],
} as const;

/** Every reason a setting can give. The app translates each one (locales test). */
export const SETTING_REASONS = [
  'layerStrength',
  'layerLooks',
  'layerStairs',
  'layerSpeed',
  'layerDefault',
  'nozzleLimit',
  'wallsStrength',
  'wallsLooks',
  'wallsLight',
  'wallsBalanced',
  'topShell',
  'bottomShell',
  'shellStrength',
  'infillStrength',
  'infillLooks',
  'infillSpeed',
  'infillMaterial',
  'infillBalanced',
  'gyroid',
  'grid',
  'lightning',
  'noOverhangs',
  'supportsNormal',
  'supportsTree',
  'supportsTpu',
  'brimNone',
  'brimWarp',
  'brimTall',
  'brimUnstable',
  'tempStrength',
  'tempLooks',
  'tempSpeed',
  'tempMiddle',
  'bedWarp',
  'bedMiddle',
  'fanFixed',
  'fanStrength',
  'fanLooks',
  'fanMiddle',
  'speedTpu',
  'speedTall',
  'speedUnstable',
  'speedFast',
  'speedLooks',
  'speedNormal',
  'ironingOn',
  'ironingNoTop',
  'ironingNotLooks',
] as const;
export type SettingReasonCode = (typeof SETTING_REASONS)[number];

/** Things to know before printing that aren't a single setting. */
export const SETTING_WARNINGS = [
  'dryRequired',
  'dryRecommended',
  'fumes',
  'heatLimit',
  'uvPoor',
  'brittle',
  'cosmeticOnSupports',
] as const;
export type SettingWarningCode = (typeof SETTING_WARNINGS)[number];

/** material: a material id. c: °C. cm2, cm3, mm: sizes. min, max, nozzle: mm. */
export type NoteParams = Record<string, number | string>;

export interface SettingReason {
  code: SettingReasonCode;
  params?: NoteParams;
}

export interface SettingWarning {
  code: SettingWarningCode;
  params?: NoteParams;
}

export interface Setting {
  key: SettingKey;
  /** mm, layers, %, °C (brim: mm, 0 = none), or one of SETTING_OPTIONS[key]. */
  value: number | string;
  reason: SettingReason;
}

export interface SettingsAdvice {
  settings: Setting[];
  /** What the printer lacks for this filament (printer.ts). */
  issues: PrinterIssue[];
  warnings: SettingWarning[];
}

export interface SettingsInput {
  goal: Goal;
  material: MaterialId;
  printer: Printer;
  environment: Environment | null;
  /** The chosen pose. */
  metrics: Metrics;
  /** mm³, to tell real support from a few stray columns. */
  partVolume: number;
}

const LAYER_STEP = 0.02;
/**
 * Below this much gently sloped top (mm², weighted as in metrics.ts), 0.16 mm layers look as
 * good as 0.12. A 40 mm ball scores about 60.
 */
const STAIRS_WORTH_THIN = 25;
/** Ironing a flat top smaller than this (mm²) isn't worth the time. */
const IRON_MIN = 100;
/** Tipping risk from here up is a tall part on a small base. */
const TALL = 3;
/** Tipping risk of a part resting on an edge (metrics.ts MAX_TIPPING). */
const UNSTABLE = 10;
/** A first layer this long (mm) lifts at the corners even in mildly warping filaments. */
const LONG_FIRST_LAYER = 100;
/** mm² of marked face on supports worth a warning (0.1 cm², the smallest figure shown). */
const COSMETIC_WORTH_SAYING = 10;

type Pattern = (typeof SETTING_OPTIONS.infillPattern)[number];
const INFILL: Record<Goal, readonly [number, SettingReasonCode, Pattern]> = {
  strength: [30, 'infillStrength', 'gyroid'],
  looks: [15, 'infillLooks', 'gyroid'],
  speed: [12, 'infillSpeed', 'grid'],
  material: [10, 'infillMaterial', 'lightning'],
  balanced: [20, 'infillBalanced', 'gyroid'],
};

const round = (x: number, digits: number) => Number(x.toFixed(digits));
const round5 = (x: number) => Math.round(x / 5) * 5;
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const cm2 = (mm2: number) => round(mm2 / 100, 1);

export function recommendSettings(x: SettingsInput): SettingsAdvice {
  const m = MATERIALS[x.material];
  const { goal, metrics: p, printer } = x;
  const settings: Setting[] = [];
  const put = (
    key: SettingKey,
    value: number | string,
    code: SettingReasonCode,
    params?: NoteParams,
  ) => settings.push({ key, value, reason: params ? { code, params } : { code } });

  // Layer height: by goal, scaled to the nozzle, kept within 25–75% of it.
  const n = printer.nozzleMm;
  const minLayer = round(Math.ceil((0.25 * n) / LAYER_STEP - 1e-9) * LAYER_STEP, 2);
  const maxLayer = round(Math.floor((0.75 * n) / LAYER_STEP + 1e-9) * LAYER_STEP, 2);
  const stairs = goal === 'looks' && p.stairStep >= STAIRS_WORTH_THIN;
  const [wanted, layerWhy]: [number, SettingReasonCode] =
    goal === 'looks'
      ? stairs
        ? [0.12, 'layerStairs']
        : [0.16, 'layerLooks']
      : goal === 'speed'
        ? [0.7 * n, 'layerSpeed']
        : [0.5 * n, goal === 'strength' ? 'layerStrength' : 'layerDefault'];
  const layer = round(clamp(round(wanted, 2), minLayer, maxLayer), 2);
  if (layer !== round(wanted, 2))
    put('layerHeight', layer, 'nozzleLimit', { nozzle: n, min: minLayer, max: maxLayer });
  else put('layerHeight', layer, layerWhy, stairs ? { cm2: cm2(p.stairStep) } : undefined);

  // Walls, then solid skins of about the same thickness whatever the layer height.
  if (goal === 'strength') put('walls', 5, 'wallsStrength');
  else if (goal === 'looks') put('walls', 3, 'wallsLooks');
  else if (goal === 'speed' || goal === 'material') put('walls', 2, 'wallsLight');
  else put('walls', 3, 'wallsBalanced');

  const [topMm, bottomMm] = goal === 'strength' ? [1, 1] : [0.8, 0.6];
  const layers = (mm: number) => Math.ceil(mm / layer - 1e-9);
  if (goal === 'strength') {
    put('topLayers', layers(topMm), 'shellStrength', { mm: topMm });
    put('bottomLayers', layers(bottomMm), 'shellStrength', { mm: bottomMm });
  } else {
    put('topLayers', layers(topMm), 'topShell', { mm: topMm });
    put('bottomLayers', layers(bottomMm), 'bottomShell', { mm: bottomMm });
  }

  // Infill and its pattern.
  const [infill, infillWhy, pattern] = INFILL[goal];
  put('infill', infill, infillWhy);
  put('infillPattern', pattern, pattern);

  // Supports: none when nothing real needs them; tree when fewer marks or less plastic matter.
  const significant = Math.max(1, 0.002 * x.partVolume);
  if (p.supportVolume <= significant) put('supports', 'off', 'noOverhangs');
  else {
    const cm3 = Math.max(0.1, round(p.supportVolume / 1000, 1));
    if (m.flexible) put('supports', 'tree', 'supportsTpu', { cm3 });
    else if (goal === 'looks' || goal === 'material' || p.cosmeticExposure > 0)
      put('supports', 'tree', 'supportsTree', { cm3 });
    else put('supports', 'normal', 'supportsNormal', { cm3 });
  }

  // Brim: a part on an edge, a warping filament, or a tall part on a small base.
  const rank = warpRank(m.warp);
  if (p.tippingRisk >= UNSTABLE || p.contactArea <= 0) put('brim', 8, 'brimUnstable');
  else if (rank >= warpRank('high') || (warps(m) && p.footprintSpan >= LONG_FIRST_LAYER))
    put('brim', rank >= warpRank('veryHigh') ? 8 : 5, 'brimWarp', { material: m.id });
  else if (p.tippingRisk >= TALL) put('brim', 5, 'brimTall');
  else put('brim', 0, 'brimNone');

  // Temperatures and fan, inside the filament's ranges.
  const [nLo, nHi] = m.nozzleC;
  if (goal === 'strength') put('nozzleTemp', clamp(nHi - 5, nLo, nHi), 'tempStrength');
  else if (goal === 'looks') put('nozzleTemp', clamp(nLo + 5, nLo, nHi), 'tempLooks');
  else if (goal === 'speed') put('nozzleTemp', nHi, 'tempSpeed');
  else
    put('nozzleTemp', clamp(round5((nLo + nHi) / 2), nLo, nHi), 'tempMiddle', {
      min: nLo,
      max: nHi,
    });

  const [bLo, bHi] = m.bedC;
  if (warps(m)) put('bedTemp', bHi, 'bedWarp');
  else
    put('bedTemp', clamp(round5((bLo + bHi) / 2), bLo, bHi), 'bedMiddle', { min: bLo, max: bHi });

  const [fLo, fHi] = m.fanPct;
  if (fLo === fHi) put('fan', fLo, 'fanFixed', { material: m.id });
  else if (goal === 'strength') put('fan', fLo, 'fanStrength');
  else if (goal === 'looks') put('fan', fHi, 'fanLooks');
  else put('fan', clamp(round5((fLo + fHi) / 2), fLo, fHi), 'fanMiddle', { min: fLo, max: fHi });

  // Speed.
  if (m.flexible) put('speed', 'slow', 'speedTpu');
  else if (p.tippingRisk >= UNSTABLE || p.contactArea <= 0) put('speed', 'slow', 'speedUnstable');
  else if (p.tippingRisk >= TALL) put('speed', 'slow', 'speedTall');
  else if (goal === 'speed') put('speed', 'fast', 'speedFast');
  else if (goal === 'looks') put('speed', 'slowOuter', 'speedLooks');
  else put('speed', 'normal', 'speedNormal');

  // Ironing: only for looks, only with a flat top worth smoothing.
  if (goal !== 'looks') put('ironing', 'off', 'ironingNotLooks');
  else if (p.flatTopArea >= IRON_MIN)
    put('ironing', 'on', 'ironingOn', { cm2: cm2(p.flatTopArea) });
  else put('ironing', 'off', 'ironingNoTop');

  return { settings, issues: printerIssues(m, printer), warnings: warningsFor(x) };
}

function warningsFor(x: SettingsInput): SettingWarning[] {
  const m = MATERIALS[x.material];
  const material = m.id;
  const out: SettingWarning[] = [];
  if (m.dry === 'required') out.push({ code: 'dryRequired', params: { material } });
  if (m.dry === 'recommended') out.push({ code: 'dryRecommended', params: { material } });
  if (m.fumes) out.push({ code: 'fumes', params: { material } });

  const minHeatC = x.environment === 'hot' ? 80 : x.environment === 'outdoors' ? 60 : null;
  if (minHeatC !== null && m.heatC < minHeatC)
    out.push({ code: 'heatLimit', params: { material, c: m.heatC } });
  if (x.environment === 'outdoors' && m.uv === 'poor')
    out.push({ code: 'uvPoor', params: { material } });
  if (x.environment === 'flexes' && !m.flexible && (!m.tough || m.stiff))
    out.push({ code: 'brittle', params: { material } });

  if (x.metrics.cosmeticExposure >= COSMETIC_WORTH_SAYING)
    out.push({ code: 'cosmeticOnSupports', params: { cm2: cm2(x.metrics.cosmeticExposure) } });
  return out;
}
