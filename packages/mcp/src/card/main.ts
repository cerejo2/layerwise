/// <reference lib="dom" />
// The card in the chat (docs/WORKFLOW.md §3.5). make_part shows the part turning on the bed;
// orient adds the best three poses, and picking one turns the part onto it. "Open in Layerwise"
// opens the part in the app. The triangles come from part_mesh, which the model never sees.
import {
  App,
  applyHostFonts,
  applyHostStyleVariables,
  PostMessageTransport,
  type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps';
import { decodeMesh, type CardData, type CardLang, type CardMesh, type CardOption } from './data';
import { createViewer, type Colors, type Viewer } from './gl';

interface Strings {
  making: string;
  loading: string;
  open: string;
  drag: string;
  option: (n: number) => string;
  best: string;
  next: string;
  noFit: string;
  split: string;
  no3d: string;
  noMesh: string;
  failed: string;
}

const STRINGS: Record<CardLang, Strings> = {
  en: {
    making: 'Making the part',
    loading: 'Loading the part',
    open: 'Open in Layerwise',
    drag: 'Drag to turn it',
    option: (n) => `Option ${n}`,
    best: 'best',
    next: "Tell me what the part is for and I'll find the best way to print it",
    noFit: "doesn't fit the bed",
    split: 'No pose fits the bed: the part needs cutting',
    no3d: "I can't draw 3D in this window",
    noMesh: "I couldn't load the part to show it",
    failed: "The tool didn't finish: the reason is in the chat",
  },
  pt: {
    making: 'A fazer a peça',
    loading: 'A carregar a peça',
    open: 'Abrir no Layerwise',
    drag: 'Arrasta para a rodar',
    option: (n) => `Opção ${n}`,
    best: 'a melhor',
    next: 'Diz-me para que serve a peça e procuro a melhor forma de a imprimir',
    noFit: 'não cabe na base',
    split: 'Nenhuma posição cabe na base: a peça tem de ser cortada',
    no3d: 'Não consigo desenhar 3D nesta janela',
    noMesh: 'Não consegui carregar a peça para a mostrar',
    failed: 'A ferramenta não terminou: o motivo está na conversa',
  },
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const el = {
  name: $('name'),
  size: $('size'),
  canvas: $<HTMLCanvasElement>('view'),
  status: $('status'),
  hint: $('hint'),
  options: $('options'),
  detail: $('detail'),
  note: $('note'),
  open: $<HTMLButtonElement>('open'),
};

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
let lang: CardLang = 'en';
let data: CardData | null = null;
let link: string | null = null;
let partId: string | null = null;
let selected = 1;
const viewer: Viewer | null = createViewer(el.canvas, readColors(), reducedMotion);

const app = new App({ name: 'Layerwise', version: '1.0.0' });

app.ontoolinput = (p) => {
  const name = (p.arguments as { name?: unknown } | undefined)?.name;
  if (typeof name === 'string' && !data) {
    el.name.textContent = name;
    status(STRINGS[lang].making);
  }
};

app.ontoolresult = async (r) => {
  const S = STRINGS[lang];
  if (r.isError) {
    status(S.failed);
    return;
  }
  const sc = (r.structuredContent ?? {}) as { part_id?: string; link?: string; card?: CardData };
  if (!sc.card) return;
  // orient doesn't repeat the size: keep make_part's while it is the same part.
  const size = sc.card.size ?? (sc.part_id === partId ? data?.size : undefined);
  data = { ...sc.card, size };
  lang = data.lang === 'pt' ? 'pt' : 'en';
  link = sc.link ?? null;
  selected = 1;
  render();
  if (sc.part_id && sc.part_id !== partId) {
    partId = sc.part_id;
    await loadMesh(sc.part_id);
  }
};

app.onhostcontextchanged = (ctx) => applyContext(ctx);

el.open.addEventListener('click', () => {
  if (link) void app.openLink({ url: link });
});

function render() {
  if (!data) return;
  const S = STRINGS[lang];
  document.documentElement.lang = lang;
  el.name.textContent = data.name;
  el.canvas.setAttribute('aria-label', data.name);
  el.size.textContent = data.size
    ? `${data.size.map((v) => v.toLocaleString(lang, { maximumFractionDigits: 1 })).join(' × ')} mm`
    : '';
  el.open.textContent = S.open;
  el.open.hidden = !link;
  el.hint.textContent = S.drag;

  const options = data.options ?? [];
  el.options.hidden = options.length === 0;
  el.options.replaceChildren(
    ...options.map((o) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', String(o.option === selected));
      const n = document.createElement('span');
      n.className = 'n';
      n.textContent = o.option === 1 ? `${S.option(1)} · ${S.best}` : S.option(o.option);
      const t = document.createElement('span');
      t.className = 't';
      t.textContent = o.title;
      b.append(n, t);
      b.addEventListener('click', () => select(o.option));
      return b;
    }),
  );
  const pick = options.find((o) => o.option === selected);
  el.detail.hidden = !pick;
  el.detail.replaceChildren(...(pick ? detail(pick, S) : []));
  if (pick && viewer) viewer.setRotation(pick.rotation);
  el.note.textContent = options.length === 0 ? S.next : data.fits === false ? S.split : '';
}

function detail(o: CardOption, S: Strings): HTMLElement[] {
  const figures = document.createElement('p');
  figures.className = 'figures';
  figures.textContent = o.fits ? o.figures : `${o.figures} · ${S.noFit}`;
  const reasons = document.createElement('ul');
  for (const r of o.reasons) {
    const li = document.createElement('li');
    li.textContent = r;
    reasons.append(li);
  }
  const estimate = document.createElement('p');
  estimate.className = 'estimate';
  estimate.textContent = o.estimate;
  return [figures, reasons, estimate];
}

function select(n: number) {
  selected = n;
  render();
}

async function loadMesh(id: string) {
  const S = STRINGS[lang];
  if (!viewer) {
    status(S.no3d);
    return;
  }
  status(S.loading);
  try {
    const r = await app.callServerTool({ name: 'part_mesh', arguments: { part_id: id } });
    const mesh = (r.structuredContent as { mesh?: CardMesh } | undefined)?.mesh;
    if (r.isError || !mesh) throw new Error('no mesh');
    viewer.setMesh(decodeMesh(mesh));
    status(null);
    el.hint.hidden = false;
  } catch {
    status(S.noMesh);
  }
}

function status(text: string | null) {
  el.status.hidden = text === null;
  el.status.textContent = text ?? '';
}

/** The tokens as the 3D view needs them: any CSS colour, read back through a 1-pixel canvas. */
function readColors(): Colors {
  const css = getComputedStyle(document.documentElement);
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (name: string): [number, number, number] => {
    if (!ctx) return [0.5, 0.5, 0.5];
    ctx.fillStyle = '#808080';
    ctx.fillStyle = css.getPropertyValue(name).trim() || '#808080';
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0] / 255, d[1] / 255, d[2] / 255];
  };
  return { part: rgb('--lw-part'), grid: rgb('--lw-bed-cell'), background: rgb('--lw-viewport') };
}

function applyContext(ctx: McpUiHostContext | undefined) {
  if (!ctx) return;
  if (ctx.theme) document.documentElement.dataset.theme = ctx.theme;
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
  if (!data && ctx.locale) lang = ctx.locale.toLowerCase().startsWith('pt') ? 'pt' : 'en';
  viewer?.setColors(readColors());
}

await app.connect(new PostMessageTransport(window.parent, window.parent));
applyContext(app.getHostContext());
