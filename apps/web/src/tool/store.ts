/**
 * The tool's state: the part, the answers to "what is it for?", the AI's suggestion and the
 * search. Zustand, because the 3D scene (inside the canvas) and the panels (outside it) both
 * read and change the same answers (WORKFLOW §4).
 */
import {
  CONFIDENCE_ASK,
  createProvider,
  isAIError,
  readFreeStatus,
  type AIErrorCode,
  type FreeQuota,
  type Environment,
  type Locale,
  type MaterialId,
  type RecogniseResult,
} from '@layerwise/ai';
import { isGoal, type FixtureId, type Goal, type Vec3 } from '@layerwise/core';
import { readRecipeLink, type Recipe } from '@layerwise/cut/recipe';
import {
  DEFAULT_PRINTER,
  ENVIRONMENTS,
  MATERIAL_IDS,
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
  type SplitSummary,
} from '../engine/client';
import { accessToken, freeAIEndpoint } from '../account/index';
import type { Shop } from '../farm/api';
import { captureViews, composeSheet } from './capture';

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
export type Source =
  | { kind: 'fixture'; id: FixtureId }
  | { kind: 'file'; name: string }
  /** Made by Claude in the chat and opened from its link. */
  | { kind: 'recipe'; name: string };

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
  /** views: what the AI was sent, as data URLs, to show while it looks. since: Date.now(). */
  | { kind: 'asking'; views: string[]; since: number }
  /** sure: confident enough to pre-fill. applied: its answers are filled in right now. */
  | { kind: 'done'; result: RecogniseResult; sure: boolean; applied: boolean }
  | { kind: 'error'; code: AIErrorCode; detail: string };

export type PartStatus =
  { kind: 'empty' } | { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string };

export type SearchStatus =
  | { kind: 'idle' }
  | { kind: 'searching'; done: number; total: number }
  | { kind: 'error'; message: string };

export type SplitReason = 'bed' | 'support';

export type SplitStatus =
  | { kind: 'idle' }
  | { kind: 'working'; reason: SplitReason; done: number; total: number }
  | { kind: 'done'; split: SplitSummary }
  /** No split does it: three pieces don't fit, or none halves the support. */
  | { kind: 'none'; reason: SplitReason }
  | { kind: 'error'; reason: SplitReason; message: string };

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
  /** The last link from the chat didn't hold a part I could read. */
  linkBroken: boolean;
  step: Step;
  pickMode: PickMode;
  hovered: number | null;
  ai: AIStatus;
  settings: AISettings;
  /**
   * The free AI today: null until asked. available is false until the owner has set a
   * provider's key.
   */
  free: { quota: FreeQuota; available: boolean } | null;
  /** Kept across parts and visits (localStorage). */
  printer: Printer;
  /** Through a shop's link (#s=): its printer and filaments, not the visitor's own. */
  shop: Shop | null;
  /** € per kg of each filament, for the cost estimate. Kept like the printer. */
  prices: Record<MaterialId, number>;
  search: SearchSummary | null;
  /** The material the last search ran with (its overhang limit and weights). */
  searchMaterial: MaterialId;
  ranking: RankSummary | null;
  selected: number;
  pose: PoseView | null;
  /** The part as it was opened, with its support: the "before" of the before → after. */
  opened: PoseView | null;
  searchStatus: SearchStatus;
  /** The poses tried so far while searching, 4 numbers each (down x, y, z, support mm³). */
  searchPoses: number[];
  split: SplitStatus;
  /** The 3D view shows the pieces apart instead of the whole part on the bed. */
  splitView: boolean;
  /** Frames came slow: the 3D leaves out what it can (AdaptiveQuality, WORKFLOW §5.6). */
  lowQuality: boolean;
  /** Counts the times the before → after was asked to play again (the share clip records it). */
  replay: number;
  /** Frames a second while the 3D moves, measured only with ?fps in the address. */
  fps: number | null;
}

const initial: ToolState = {
  ...NO_ANSWERS,
  source: null,
  part: null,
  regions: null,
  partStatus: { kind: 'empty' },
  linkBroken: false,
  step: 'ask',
  pickMode: null,
  hovered: null,
  ai: { kind: 'idle' },
  settings: loadAISettings(),
  free: null,
  printer: loadPrinter(),
  shop: null,
  prices: loadPrices(),
  search: null,
  searchMaterial: 'PLA',
  ranking: null,
  selected: 0,
  pose: null,
  opened: null,
  searchStatus: { kind: 'idle' },
  searchPoses: [],
  split: { kind: 'idle' },
  splitView: false,
  lowQuality: false,
  replay: 0,
  fps: null,
};

export const useTool = create<ToolState>()(() => initial);
const set = useTool.setState;
const get = useTool.getState;

/** Each async flow takes a ticket; an answer for an old ticket is dropped. */
let ticket = 0;
/** The split has its own: picking another option while it runs must not drop it. */
let splitTicket = 0;
let aiAbort: AbortController | null = null;

const neg = (v: Vec3): Vec3 => [-v[0], -v[1], -v[2]];

/** Drops any split, finished or running. */
function noSplit(): Pick<ToolState, 'split' | 'splitView'> {
  splitTicket++;
  return { split: { kind: 'idle' }, splitView: false };
}

// --- The part --------------------------------------------------------------------------------

async function loadPart(source: Source, load: () => Promise<PartSummary>): Promise<void> {
  const id = ++ticket;
  aiAbort?.abort();
  set({
    ...NO_ANSWERS,
    source,
    partStatus: { kind: 'loading' },
    linkBroken: false,
    step: 'ask',
    pickMode: null,
    hovered: null,
    ai: { kind: 'idle' },
    search: null,
    ranking: null,
    pose: null,
    opened: null,
    searchStatus: { kind: 'idle' },
    searchPoses: [],
    ...noSplit(),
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

/**
 * A sample from the Showroom's shelf (WORKFLOW §5.3): opened with the forces it was made for
 * already marked (placed from their direction, as an AI suggestion is), then searched once it
 * has printed in (`waitMs`), as the shelf promised. Opening another part, searching or asking
 * the AI before then cancels the search.
 */
export async function trySample(id: FixtureId, waitMs: number): Promise<void> {
  await loadFixture(id);
  const opened = ticket;
  const { partStatus, source, part } = get();
  if (partStatus.kind !== 'ready' || source?.kind !== 'fixture' || source.id !== id) return;
  const designed = part?.loads ?? [];
  if (designed.length > 0) {
    const placed = await getEngine().placeHints(
      designed.map((l) => ({ direction: l.direction, at: null })),
    );
    if (opened !== ticket) return;
    const loads: AnswerLoad[] = placed.flatMap((p) =>
      p ? [{ region: p.region, point: p.point, direction: p.direction, fromAI: false }] : [],
    );
    set({ loads, selectedLoad: null });
  }
  if (waitMs > 0) await new Promise((resolve) => setTimeout(resolve, waitMs));
  if (opened === ticket) await runSearch();
}

export const setLowQuality = (lowQuality: boolean) => set({ lowQuality });
export const replayTurn = () => set({ replay: get().replay + 1 });
export const setFps = (fps: number) => set({ fps });

export const loadRecipe = (recipe: Recipe) =>
  loadPart({ kind: 'recipe', name: recipe.name }, () => getEngine().loadRecipe(recipe));

/**
 * Opens the part in a link from the chat ("#make=…"). A broken link says so and leaves the part
 * on screen; `orElse` runs first, so there is still a part when there was none.
 */
export function openRecipeLink(hash: string, orElse?: () => void): void {
  const recipe = readRecipeLink(hash);
  if (recipe) {
    void loadRecipe(recipe);
    return;
  }
  orElse?.();
  set({ linkBroken: true });
}

/** The file opened from disk, as it was: what a shop's client sends (the engine has a copy). */
let openedFile: File | null = null;
export const currentFile = (): File | null => (get().source?.kind === 'file' ? openedFile : null);

export async function loadFile(file: File): Promise<void> {
  const bytes = await file.arrayBuffer();
  openedFile = file;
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

/** Forces you can mark by hand. The AI suggests at most MAX_LOADS; you can add more. */
export const MAX_MARKED_LOADS = 8;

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
  const next = loads.length < MAX_MARKED_LOADS ? [...loads, load] : [...loads.slice(0, -1), load];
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

type ChoiceAnswers = Pick<ToolState, 'goal' | 'environment' | 'printer' | 'shop'>;

/** The filaments to choose from: a shop's, or all of them. */
export const offeredMaterials = (shop: Shop | null): readonly MaterialId[] | undefined =>
  shop ? MATERIAL_IDS.filter((m) => shop.prices.perKg[m] !== undefined) : undefined;

/** "Choose for me" with the answers so far. */
export const materialChoice = (s: ChoiceAnswers): MaterialChoice =>
  chooseMaterial({
    goal: s.goal,
    environment: s.environment,
    printer: s.printer,
    offered: offeredMaterials(s.shop),
  });

/** The material the search and the settings use: the user's, or mine. */
export const usedMaterial = (s: ChoiceAnswers & Pick<ToolState, 'material'>): MaterialId =>
  s.material === 'auto' ? materialChoice(s).pick : s.material;

/**
 * Through a shop's link: the search runs on the shop's printer, the estimates use its prices,
 * and only its filaments can be picked. Nothing of it is saved in this browser.
 */
export function enterShop(shop: Shop): void {
  const { material } = get();
  const offered = offeredMaterials(shop) ?? [];
  set({
    shop,
    printer: shop.printer,
    prices: { ...loadPrices(), ...shop.prices.perKg },
    ...(material !== 'auto' && !offered.includes(material)
      ? { material: 'auto' as const, materialFromAI: false }
      : {}),
  });
}

/** Back to the visitor's own printer and prices. */
export function leaveShop(): void {
  set({ shop: null, printer: loadPrinter(), prices: loadPrices() });
}

export function setPrinter(patch: Partial<Printer>): void {
  if (get().shop) return;
  const printer = { ...get().printer, ...patch };
  try {
    localStorage.setItem(PRINTER_KEY, JSON.stringify(printer));
  } catch {
    // Private mode or storage full: it still works for this visit.
  }
  set({ printer });
}

export function setPrice(material: MaterialId, perKg: number): void {
  if (get().shop) return;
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

/** Asks the free AI how many of today's analyses are left, for the usage bar. */
export async function refreshFreeStatus(): Promise<void> {
  const token = await accessToken();
  if (!token) return;
  const status = await readFreeStatus({ endpoint: freeAIEndpoint, token });
  if (status) set({ free: status });
}

const noteQuota = (quota: FreeQuota) =>
  set((s) => ({ free: { available: s.free?.available ?? true, quota } }));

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
    // The free AI's fallbacks take fewer images: the same views on one sheet go too.
    const sheet = cfg.id === 'free' ? await composeSheet(views) : undefined;
    const geometry = await getEngine().geometry();
    const provider = await createProvider(cfg.id === 'free' ? { ...cfg, onQuota: noteQuota } : cfg);
    if (!provider || id !== ticket || abort.signal.aborted) return;
    set({
      ai: {
        kind: 'asking',
        views: views.map((v) => `data:${v.mediaType};base64,${v.base64}`),
        since: Date.now(),
      },
    });
    const result = await provider.recognise(
      { views, geometry, locale, ...(sheet ? { sheet } : {}) },
      abort.signal,
    );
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
    ...(insight.material &&
    s.material === 'auto' &&
    (offeredMaterials(s.shop)?.includes(insight.material) ?? true)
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

/** A search shown for less than this replays its poses, so it can be watched. */
const SWARM_MIN_MS = 1400;

/**
 * A small part is searched in a blink, too fast to see the swarm (WORKFLOW §5.2). Then the poses
 * it really tried are shown at a pace that can be followed, until SWARM_MIN_MS after the start.
 * Same data, slower: with reduced motion, nothing is held back.
 */
function replaySearch(
  evaluations: readonly { down: Vec3; metrics: { supportVolume: number } }[],
  started: number,
  id: number,
): Promise<void> {
  const n = evaluations.length;
  if (
    n === 0 ||
    performance.now() - started >= SWARM_MIN_MS ||
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
    return Promise.resolve();
  const all = evaluations.flatMap((e) => [...e.down, e.metrics.supportVolume]);
  return new Promise((resolve) => {
    const tick = () => {
      if (id !== ticket) return resolve();
      const k = Math.min(1, (performance.now() - started) / SWARM_MIN_MS);
      const shown = Math.max(1, Math.ceil(k * n));
      set({
        searchStatus: { kind: 'searching', done: shown, total: n },
        searchPoses: all.slice(0, shown * 4),
      });
      if (k < 1) requestAnimationFrame(tick);
      else resolve();
    };
    tick();
  });
}

export async function runSearch(): Promise<void> {
  const s = get();
  if (!s.part) return;
  const id = ++ticket;
  aiAbort?.abort();
  set({
    searchStatus: { kind: 'searching', done: 0, total: 0 },
    searchPoses: [],
    pickMode: null,
    hovered: null,
    ...noSplit(),
  });
  const engine = getEngine();
  const material = usedMaterial(s);
  const angle = overhangDegFor(material);
  const started = performance.now();
  try {
    const search = await engine.search(
      angle,
      progress((done: number, total: number, poses?: number[]) => {
        // Progress comes on its own port and can land after the answer: never after it.
        if (id === ticket && get().searchStatus.kind === 'searching')
          set({
            searchStatus: { kind: 'searching', done, total },
            searchPoses: poses?.length ? [...get().searchPoses, ...poses] : get().searchPoses,
          });
      }),
      { loads: s.loads.map((l) => ({ direction: l.direction })), cosmeticRegions: s.cosmetic },
    );
    if (id !== ticket) return;
    const ranking = await engine.rank(s.goal, material, s.printer.bed);
    if (id !== ticket) return;
    const best = ranking.options[0]?.index ?? search.baselineIndex;
    const pose = await engine.pose(search.evaluations[best].down, angle);
    const opened = await engine.pose([0, 0, -1], angle);
    if (id !== ticket) return;
    await replaySearch(search.evaluations, started, id);
    if (id !== ticket) return;
    set({
      search,
      searchMaterial: material,
      ranking,
      selected: best,
      pose,
      opened,
      step: 'result',
      searchStatus: { kind: 'idle' },
      searchPoses: [],
    });
    // Too big for the bed in every pose: the split is the answer, so it starts on its own.
    if (!ranking.fits) void runSplit('bed');
  } catch (err) {
    if (id === ticket) set({ searchStatus: { kind: 'error', message: (err as Error).message } });
  }
}

export async function changeResultGoal(goal: Goal): Promise<void> {
  const { search, searchMaterial, splitView } = get();
  // The pieces' poses were picked for the old goal.
  set({ goal, goalFromAI: false, ...noSplit() });
  if (!search) return;
  const id = ++ticket;
  const engine = getEngine();
  const ranking = await engine.rank(goal, searchMaterial, get().printer.bed);
  if (id !== ticket) return;
  const best = ranking.options[0]?.index ?? search.baselineIndex;
  const pose = await engine.pose(search.evaluations[best].down, overhangDegFor(searchMaterial));
  if (id !== ticket) return;
  set({ ranking, selected: best, pose });
  if (!ranking.fits) void runSplit('bed', splitView);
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

/** What a shop's client sent with their file (the job's answers and pose columns). */
export interface SentAnswers {
  goal?: unknown;
  environment?: unknown;
  material?: unknown;
  loads?: unknown;
  cosmetic?: unknown;
}

const isVec3 = (v: unknown): v is Vec3 =>
  Array.isArray(v) && v.length === 3 && v.every((x) => typeof x === 'number' && Number.isFinite(x));

/**
 * A job opened by its shop: the client's file, on the shop's printer (for this visit only),
 * with the client's answers and the material they were quoted, searched, and the pose they
 * chose picked again. The shop then exports it as usual.
 */
export async function openJob(
  file: File,
  job: { answers: SentAnswers; pose: { down?: unknown }; material: string; printer: Printer },
): Promise<void> {
  set({ printer: job.printer });
  await loadFile(file);
  const opened = ticket;
  if (get().partStatus.kind !== 'ready') return;
  const a = job.answers;
  const regions = get().regions?.regions.length ?? 0;
  const loads: AnswerLoad[] = Array.isArray(a.loads)
    ? a.loads.flatMap((l: { region?: unknown; point?: unknown; direction?: unknown }) =>
        typeof l?.region === 'number' &&
        l.region < regions &&
        isVec3(l.point) &&
        isVec3(l.direction)
          ? [{ region: l.region, point: l.point, direction: l.direction, fromAI: false }]
          : [],
      )
    : [];
  set({
    ...(typeof a.goal === 'string' && isGoal(a.goal) ? { goal: a.goal } : {}),
    environment: (ENVIRONMENTS as readonly unknown[]).includes(a.environment)
      ? (a.environment as Environment)
      : null,
    ...(MATERIAL_IDS.includes(job.material as MaterialId)
      ? { material: job.material as MaterialId }
      : {}),
    loads,
    cosmetic: Array.isArray(a.cosmetic)
      ? a.cosmetic.filter((r): r is number => typeof r === 'number' && r < regions)
      : [],
  });
  await runSearch();
  if (opened !== ticket - 1) return;
  const down = job.pose.down;
  const search = get().search;
  if (!search || !isVec3(down)) return;
  const index = search.evaluations.findIndex(
    (e) => e.down[0] * down[0] + e.down[1] * down[1] + e.down[2] * down[2] > 0.9999,
  );
  if (index >= 0 && index !== get().selected) await selectOption(index);
}

// --- Split -------------------------------------------------------------------------------------

/**
 * Cuts the part and searches each piece with the same answers (WORKFLOW §2.9): on its own when
 * the part doesn't fit the bed, on request when it takes a lot of support.
 */
export async function runSplit(reason: SplitReason, show = true): Promise<void> {
  const s = get();
  if (!s.search) return;
  const id = ++splitTicket;
  set({ split: { kind: 'working', reason, done: 0, total: 0 } });
  try {
    const split = await getEngine().split(
      {
        reason,
        goal: s.goal,
        material: s.searchMaterial,
        bed: s.printer.bed,
        overhangAngleDeg: overhangDegFor(s.searchMaterial),
        loads: s.loads.map((l) => ({ point: l.point, direction: l.direction })),
        cosmeticRegions: s.cosmetic,
        wholeSupport: s.search.evaluations[s.selected].metrics.supportVolume,
      },
      progress((done: number, total: number) => {
        if (id === splitTicket && get().split.kind === 'working')
          set({ split: { kind: 'working', reason, done, total } });
      }),
    );
    if (id !== splitTicket) return;
    set(
      split
        ? { split: { kind: 'done', split }, splitView: show }
        : { split: { kind: 'none', reason } },
    );
  } catch (err) {
    if (id === splitTicket)
      set({ split: { kind: 'error', reason, message: (err as Error).message } });
  }
}

export const setSplitView = (splitView: boolean) => set({ splitView });
