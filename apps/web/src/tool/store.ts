/**
 * The tool's state: the part, the answers to "what is it for?", the AI's suggestion and the
 * search. Zustand, because the 3D scene (inside the canvas) and the panels (outside it) both
 * read and change the same answers (WORKFLOW §4).
 */
import {
  CONFIDENCE_ASK,
  createProvider,
  isAIError,
  MAX_LOADS,
  type AIErrorCode,
  type Environment,
  type Locale,
  type MaterialId,
  type RecogniseResult,
} from '@layerwise/ai';
import { isGoal, type FixtureId, type Goal, type Vec3 } from '@layerwise/core';
import {
  DEFAULT_PRINTER,
  chooseMaterial,
  overhangDegFor,
  parsePrices,
  parsePrinter,
  type MaterialChoice,
  type Printer,
} from '@layerwise/materials';
import { create } from 'zustand';
import { loadAISettings, providerConfig, saveAISettings, type AISettings } from '../ai/settings';
import {
  getEngine,
  progress,
  transfer,
  type PartSummary,
  type PoseView,
  type RankSummary,
  type RegionsView,
  type SearchSummary,
} from '../engine/client';
import { captureViews } from './capture';

const PRINTER_KEY = 'layerwise.printer';

function loadPrinter(): Printer {
  try {
    return parsePrinter(JSON.parse(localStorage.getItem(PRINTER_KEY) ?? 'null'));
  } catch {
    return DEFAULT_PRINTER;
  }
}

const PRICES_KEY = 'layerwise.prices';

function loadPrices(): Record<MaterialId, number> {
  try {
    return parsePrices(JSON.parse(localStorage.getItem(PRICES_KEY) ?? 'null'));
  } catch {
    return parsePrices(null);
  }
}

export type Step = 'ask' | 'result';
/** What a click on the part does right now. */
export type PickMode = 'load' | 'looks' | null;
export type Source = { kind: 'fixture'; id: FixtureId } | { kind: 'file'; name: string };

export interface AnswerLoad {
  region: number;
  /** Where the arrow touches the part, mm, part frame. */
  point: Vec3;
  /** Unit force direction, part frame. */
  direction: Vec3;
  fromAI: boolean;
}

export type AIStatus =
  | { kind: 'idle' }
  | { kind: 'rendering' }
  | { kind: 'asking' }
  /** sure: confident enough to pre-fill. applied: its answers are filled in right now. */
  | { kind: 'done'; result: RecogniseResult; sure: boolean; applied: boolean }
  | { kind: 'error'; code: AIErrorCode; detail: string };

export type PartStatus =
  { kind: 'empty' } | { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string };

export type SearchStatus =
  | { kind: 'idle' }
  | { kind: 'searching'; done: number; total: number }
  | { kind: 'error'; message: string };

interface Answers {
  goal: Goal;
  goalFromAI: boolean;
  loads: AnswerLoad[];
  selectedLoad: number | null;
  cosmetic: number[];
  cosmeticFromAI: boolean;
  environment: Environment | null;
  environmentFromAI: boolean;
  material: MaterialId | 'auto';
  materialFromAI: boolean;
}

const NO_ANSWERS: Answers = {
  goal: 'balanced',
  goalFromAI: false,
  loads: [],
  selectedLoad: null,
  cosmetic: [],
  cosmeticFromAI: false,
  environment: null,
  environmentFromAI: false,
  material: 'auto',
  materialFromAI: false,
};

export interface ToolState extends Answers {
  source: Source | null;
  part: PartSummary | null;
  regions: RegionsView | null;
  partStatus: PartStatus;
  step: Step;
  pickMode: PickMode;
  hovered: number | null;
  ai: AIStatus;
  settings: AISettings;
  /** Kept across parts and visits (localStorage). */
  printer: Printer;
  /** € per kg of each filament, for the cost estimate. Kept like the printer. */
  prices: Record<MaterialId, number>;
  search: SearchSummary | null;
  /** The material the last search ran with (its overhang limit and weights). */
  searchMaterial: MaterialId;
  ranking: RankSummary | null;
  selected: number;
  pose: PoseView | null;
  searchStatus: SearchStatus;
}

const initial: ToolState = {
  ...NO_ANSWERS,
  source: null,
  part: null,
  regions: null,
  partStatus: { kind: 'empty' },
  step: 'ask',
  pickMode: null,
  hovered: null,
  ai: { kind: 'idle' },
  settings: loadAISettings(),
  printer: loadPrinter(),
  prices: loadPrices(),
  search: null,
  searchMaterial: 'PLA',
  ranking: null,
  selected: 0,
  pose: null,
  searchStatus: { kind: 'idle' },
};

export const useTool = create<ToolState>()(() => initial);
const set = useTool.setState;
const get = useTool.getState;

/** Each async flow takes a ticket; an answer for an old ticket is dropped. */
let ticket = 0;
let aiAbort: AbortController | null = null;

const neg = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];

// --- The part --------------------------------------------------------------------------------

async function loadPart(source: Source, load: () => Promise<PartSummary>): Promise<void> {
  const id = ++ticket;
  aiAbort?.abort();
  set({
    ...NO_ANSWERS,
    source,
    partStatus: { kind: 'loading' },
    step: 'ask',
    pickMode: null,
    hovered: null,
    ai: { kind: 'idle' },
    search: null,
    ranking: null,
    pose: null,
    searchStatus: { kind: 'idle' },
  });
  try {
    const part = await load();
    if (id !== ticket) return;
    set({ part, regions: null, partStatus: { kind: 'ready' } });
    const regions = await getEngine().regions();
    if (id !== ticket) return;
    set({ regions });
  } catch (err) {
    if (id === ticket) set({ partStatus: { kind: 'error', message: (err as Error).message } });
  }
}

export const loadFixture = (id: FixtureId) =>
  loadPart({ kind: 'fixture', id }, () => getEngine().loadFixture(id));

export async function loadFile(file: File): Promise<void> {
  const bytes = await file.arrayBuffer();
  return loadPart({ kind: 'file', name: file.name }, () =>
    getEngine().loadFile(transfer(bytes, [bytes]), file.name),
  );
}

// --- Answers ---------------------------------------------------------------------------------

export const setGoal = (goal: Goal) => set({ goal, goalFromAI: false });
export const setEnvironment = (environment: Environment | null) =>
  set({ environment, environmentFromAI: false });
export const setMaterial = (material: MaterialId | 'auto') =>
  set({ material, materialFromAI: false });
export const setPickMode = (pickMode: PickMode) => set({ pickMode, hovered: null });
export const setHovered = (hovered: number | null) => {
  if (get().hovered !== hovered) set({ hovered });
};

/** A click on a face while marking forces: an arrow straight into it. */
export function addLoadAt(region: number, point: Vec3): void {
  const { regions, loads } = get();
  if (!regions) return;
  const load: AnswerLoad = {
    region,
    point,
    direction: neg(regions.regions[region].normal),
    fromAI: false,
  };
  // Full: the newest replaces the last, so a misclick is easy to fix.
  const next = loads.length < MAX_LOADS ? [...loads, load] : [...loads.slice(0, -1), load];
  set({ loads: next, selectedLoad: next.length - 1 });
}

export function setLoadDirection(index: number, direction: Vec3): void {
  set({
    loads: get().loads.map((l, i) => (i === index ? { ...l, direction, fromAI: false } : l)),
  });
}

export const flipLoad = (index: number) =>
  setLoadDirection(index, neg(get().loads[index].direction));

export function removeLoad(index: number): void {
  const loads = get().loads.filter((_, i) => i !== index);
  set({ loads, selectedLoad: loads.length > 0 ? Math.min(index, loads.length - 1) : null });
}

export const selectLoad = (index: number | null) => set({ selectedLoad: index });

export function toggleCosmetic(region: number): void {
  const { cosmetic } = get();
  set({
    cosmetic: cosmetic.includes(region)
      ? cosmetic.filter((r) => r !== region)
      : [...cosmetic, region],
    cosmeticFromAI: false,
  });
}

export const clearCosmetic = () => set({ cosmetic: [], cosmeticFromAI: false });

type ChoiceAnswers = Pick<ToolState, 'goal' | 'environment' | 'printer'>;

/** "Choose for me" with the answers so far. */
export const materialChoice = (s: ChoiceAnswers): MaterialChoice =>
  chooseMaterial({ goal: s.goal, environment: s.environment, printer: s.printer });

/** The material the search and the settings use: the user's, or mine. */
export const usedMaterial = (s: ChoiceAnswers & Pick<ToolState, 'material'>): MaterialId =>
  s.material === 'auto' ? materialChoice(s).pick : s.material;

export function setPrinter(patch: Partial<Printer>): void {
  const printer = { ...get().printer, ...patch };
  try {
    localStorage.setItem(PRINTER_KEY, JSON.stringify(printer));
  } catch {
    // Private mode or storage full: it still works for this visit.
  }
  set({ printer });
}

export function setPrice(material: MaterialId, perKg: number): void {
  const prices = { ...get().prices, [material]: perKg };
  try {
    localStorage.setItem(PRICES_KEY, JSON.stringify(prices));
  } catch {
    // Same as the printer: it still works for this visit.
  }
  set({ prices });
}

// --- AI ----------------------------------------------------------------------------------------

export function updateSettings(patch: Partial<AISettings>): void {
  const settings = { ...get().settings, ...patch };
  saveAISettings(settings);
  set({ settings });
}

export function cancelRecognise(): void {
  aiAbort?.abort();
  aiAbort = null;
  set({ ai: { kind: 'idle' } });
}

/** Renders the views, asks the picked AI, and pre-fills what it is sure of. */
export async function recognise(locale: Locale): Promise<void> {
  const cfg = providerConfig(get().settings);
  if (!cfg || !get().part) return;
  const id = ticket;
  aiAbort?.abort();
  const abort = new AbortController();
  aiAbort = abort;
  set({ ai: { kind: 'rendering' } });
  try {
    // Let the status paint before the renderer blocks for a moment.
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    const views = captureViews();
    const geometry = await getEngine().geometry();
    const provider = await createProvider(cfg);
    if (!provider || id !== ticket || abort.signal.aborted) return;
    set({ ai: { kind: 'asking' } });
    const result = await provider.recognise({ views, geometry, locale }, abort.signal);
    if (id !== ticket || abort.signal.aborted) return;
    const sure = result.insight !== null && result.insight.confidence >= CONFIDENCE_ASK;
    if (sure) await applyInsight(result, id);
    if (id !== ticket) return;
    set({ ai: { kind: 'done', result, sure, applied: sure } });
  } catch (err) {
    if (id !== ticket || abort.signal.aborted) return;
    set({
      ai: isAIError(err)
        ? { kind: 'error', code: err.code, detail: err.message }
        : { kind: 'error', code: 'invalid', detail: (err as Error).message },
    });
  } finally {
    if (aiAbort === abort) aiAbort = null;
  }
}

/** Fills the answers the user has not touched, marked as the AI's, ready to confirm or edit. */
async function applyInsight(result: RecogniseResult, id: number): Promise<void> {
  const insight = result.insight;
  if (!insight) return;
  const engine = getEngine();
  const placed = await engine.placeHints(
    insight.loads.map((l) => ({ direction: l.direction, at: l.at })),
  );
  const facing = insight.cosmeticSides.length > 0 ? await engine.facing(insight.cosmeticSides) : [];
  if (id !== ticket) return;
  const s = get();
  const aiLoads: AnswerLoad[] = placed.flatMap((p) =>
    p ? [{ region: p.region, point: p.point, direction: p.direction, fromAI: true }] : [],
  );
  const userLoads = s.loads.filter((l) => !l.fromAI);
  set({
    loads: userLoads.length > 0 ? s.loads : aiLoads,
    selectedLoad: userLoads.length > 0 ? s.selectedLoad : aiLoads.length > 0 ? 0 : null,
    cosmetic: s.cosmetic.length > 0 && !s.cosmeticFromAI ? s.cosmetic : facing,
    cosmeticFromAI: s.cosmetic.length > 0 && !s.cosmeticFromAI ? false : facing.length > 0,
    ...(insight.goal && isGoal(insight.goal) ? { goal: insight.goal, goalFromAI: true } : {}),
    ...(insight.environment && s.environment === null
      ? { environment: insight.environment, environmentFromAI: true }
      : {}),
    ...(insight.material && s.material === 'auto'
      ? { material: insight.material, materialFromAI: true }
      : {}),
  });
}

/** Takes back everything the AI filled in; keeps what the user set. */
export function undoInsight(): void {
  const s = get();
  const loads = s.loads.filter((l) => !l.fromAI);
  set({
    loads,
    selectedLoad: loads.length > 0 ? 0 : null,
    ...(s.cosmeticFromAI ? { cosmetic: [], cosmeticFromAI: false } : {}),
    ...(s.goalFromAI ? { goal: NO_ANSWERS.goal, goalFromAI: false } : {}),
    ...(s.environmentFromAI ? { environment: null, environmentFromAI: false } : {}),
    ...(s.materialFromAI ? { material: 'auto' as const, materialFromAI: false } : {}),
    ai: s.ai.kind === 'done' ? { ...s.ai, applied: false } : s.ai,
  });
}

/** Fills in the AI's answer again after an undo, or an unsure one the user says is right. */
export async function acceptInsight(): Promise<void> {
  const s = get();
  if (s.ai.kind !== 'done') return;
  const id = ticket;
  await applyInsight(s.ai.result, id);
  if (id === ticket && get().ai.kind === 'done') {
    set({ ai: { ...(get().ai as Extract<AIStatus, { kind: 'done' }>), applied: true } });
  }
}

// --- Search ------------------------------------------------------------------------------------

export async function runSearch(): Promise<void> {
  const s = get();
  if (!s.part) return;
  const id = ++ticket;
  aiAbort?.abort();
  set({ searchStatus: { kind: 'searching', done: 0, total: 0 }, pickMode: null, hovered: null });
  const engine = getEngine();
  const material = usedMaterial(s);
  const angle = overhangDegFor(material);
  try {
    const search = await engine.search(
      angle,
      progress((done: number, total: number) => {
        if (id === ticket) set({ searchStatus: { kind: 'searching', done, total } });
      }),
      { loads: s.loads.map((l) => ({ direction: l.direction })), cosmeticRegions: s.cosmetic },
    );
    if (id !== ticket) return;
    const ranking = await engine.rank(s.goal, material, s.printer.bed);
    if (id !== ticket) return;
    const best = ranking.options[0]?.index ?? search.baselineIndex;
    const pose = await engine.pose(search.evaluations[best].down, angle);
    if (id !== ticket) return;
    set({
      search,
      searchMaterial: material,
      ranking,
      selected: best,
      pose,
      step: 'result',
      searchStatus: { kind: 'idle' },
    });
  } catch (err) {
    if (id === ticket) set({ searchStatus: { kind: 'error', message: (err as Error).message } });
  }
}

export async function changeResultGoal(goal: Goal): Promise<void> {
  const { search, searchMaterial } = get();
  set({ goal, goalFromAI: false });
  if (!search) return;
  const id = ++ticket;
  const engine = getEngine();
  const ranking = await engine.rank(goal, searchMaterial, get().printer.bed);
  if (id !== ticket) return;
  const best = ranking.options[0]?.index ?? search.baselineIndex;
  const pose = await engine.pose(search.evaluations[best].down, overhangDegFor(searchMaterial));
  if (id !== ticket) return;
  set({ ranking, selected: best, pose });
}

export async function selectOption(index: number): Promise<void> {
  const { search, searchMaterial } = get();
  if (!search) return;
  set({ selected: index });
  const id = ++ticket;
  const pose = await getEngine().pose(
    search.evaluations[index].down,
    overhangDegFor(searchMaterial),
  );
  if (id === ticket) set({ pose });
}

export const backToQuestions = () => set({ step: 'ask' });
