/**
 * The PDF report: the app hands over blocks of text it has already translated and the JPEG
 * views; this module sets them on A4 pages and writes the file. Layout and writing are apart so
 * the tests can check where each line lands without reading PDF back.
 *
 * Coordinates in the layout run from the top-left corner of the page, in points, as people read
 * a page; the writer turns them over for PDF, whose origin is the bottom-left corner.
 */
import {
  A4,
  PdfDocument,
  jpegImage,
  textWidth,
  type PdfFont,
  type PdfImage,
  type Rgb,
} from './pdf';

export interface ReportImage {
  jpeg: Uint8Array;
  caption?: string;
}

export type ReportBlock =
  | { kind: 'heading'; text: string }
  | { kind: 'paragraph'; text: string; muted?: boolean }
  /** Label and value pairs, two to a row. */
  | { kind: 'facts'; items: readonly (readonly [string, string])[] }
  /** Large readouts, up to four to a row. */
  | { kind: 'numbers'; items: readonly { label: string; value: string; note?: string }[] }
  /** widths: each column's share of the line, summing to 1. */
  | {
      kind: 'table';
      head: readonly string[];
      rows: readonly (readonly string[])[];
      widths: readonly number[];
    }
  | { kind: 'list'; items: readonly string[] }
  /** Side by side, up to three to a row. */
  | { kind: 'images'; items: readonly ReportImage[] };

export interface Report {
  title: string;
  subtitle: string;
  blocks: readonly ReportBlock[];
  /** Bottom left of every page; the page number goes bottom right. */
  footer: string;
  created?: Date;
}

export type Draw =
  | { kind: 'text'; x: number; y: number; text: string; font: PdfFont; size: number; color: Rgb }
  | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; color: Rgb; width: number }
  /** y is the image's top edge. */
  | { kind: 'image'; image: PdfImage; x: number; y: number; w: number; h: number };

export interface LaidOutPage {
  draws: Draw[];
}

export const REPORT_PAGE = {
  width: A4[0],
  height: A4[1],
  margin: { top: 56, right: 56, bottom: 72, left: 56 },
} as const;

/** The light theme's ink, muted text, hairline and accent (apps/web/src/styles/tokens.css). */
const INK: Rgb = [27 / 255, 26 / 255, 23 / 255];
const MUTED: Rgb = [87 / 255, 83 / 255, 76 / 255];
const HAIRLINE: Rgb = [0.87, 0.86, 0.85];
const ACCENT: Rgb = [185 / 255, 61 / 255, 11 / 255];

const BODY = 9.5;
const LEADING = 13.5;
const SMALL = 8;
const GAP = 16;
/** Room a heading wants below it; a block that needs more takes the heading to its page. */
const KEEP_WITH_NEXT = 2 * LEADING;
const IMAGE_MAX_H = 280;
const FOOTER_BASELINE = REPORT_PAGE.height - 40;

/** Greedy line breaking at spaces (a no-break space holds); a word longer than the line is cut. */
export function wrap(text: string, font: PdfFont, size: number, width: number): string[] {
  const fits = (s: string) => textWidth(s, font, size) <= width;
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/[ \t\r\n]+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (fits(joined)) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const ch of word) {
      if (line && !fits(line + ch)) {
        lines.push(line);
        line = '';
      }
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function layoutReport(report: Report): LaidOutPage[] {
  const { width: PW, height: PH, margin: M } = REPORT_PAGE;
  const left = M.left;
  const W = PW - M.left - M.right;
  const bottom = PH - M.bottom;
  const pages: LaidOutPage[] = [];
  let draws: Draw[] = [];
  let y = M.top;

  const newPage = () => {
    draws = [];
    pages.push({ draws });
    y = M.top;
  };
  /** The heading just drawn: if its block's first line needs a new page, it moves along. */
  let held: Extract<Draw, { kind: 'text' }> | null = null;
  /** Starts a new page unless the next h points fit, or the page is still empty. */
  const ensure = (h: number) => {
    if (y + h > bottom && y > M.top) {
      const heading = held;
      if (heading) draws.splice(draws.indexOf(heading), 1);
      newPage();
      if (heading) {
        heading.y = y + 12;
        draws.push(heading);
        y += 22;
      }
    }
    held = null;
  };
  const text = (x: number, baseline: number, s: string, font: PdfFont, size: number, color: Rgb) =>
    draws.push({ kind: 'text', x, y: baseline, text: s, font, size, color });
  const rule = (at: number) =>
    draws.push({
      kind: 'line',
      x1: left,
      y1: at,
      x2: left + W,
      y2: at,
      color: HAIRLINE,
      width: 0.5,
    });
  /** Wrapped lines, each `lead` apart, the first baseline `size` below y. */
  const lines = (s: string[], x: number, font: PdfFont, size: number, lead: number, color: Rgb) => {
    for (const l of s) {
      ensure(lead);
      text(x, y + size, l, font, size, color);
      y += lead;
    }
  };

  // The header, first page only: the name, the title, what it is about, a hairline.
  newPage();
  text(left, y + 9, 'Layerwise', 'bold', 9, ACCENT);
  let baseline = y + 9 + 30;
  for (const l of wrap(report.title, 'bold', 20, W)) {
    text(left, baseline, l, 'bold', 20, INK);
    baseline += 24;
  }
  baseline -= 6;
  for (const l of wrap(report.subtitle, 'regular', 10, W)) {
    text(left, baseline, l, 'regular', 10, MUTED);
    baseline += 14;
  }
  y = baseline + 6;
  rule(y);
  y += 18;

  for (const block of report.blocks) {
    const first = y === M.top;
    switch (block.kind) {
      case 'heading': {
        if (!first) y += 12;
        ensure(22 + KEEP_WITH_NEXT);
        held = {
          kind: 'text',
          x: left,
          y: y + 12,
          text: block.text,
          font: 'bold',
          size: 12,
          color: INK,
        };
        draws.push(held);
        y += 22;
        break;
      }
      case 'paragraph': {
        const color = block.muted ? MUTED : INK;
        lines(wrap(block.text, 'regular', BODY, W), left, 'regular', BODY, LEADING, color);
        y += 6;
        break;
      }
      case 'list': {
        for (const item of block.items) {
          const wrapped = wrap(item, 'regular', BODY, W - 12);
          ensure(LEADING);
          text(left, y + BODY, '•', 'regular', BODY, MUTED);
          lines(wrapped, left + 12, 'regular', BODY, LEADING, INK);
          y += 2;
        }
        y += 4;
        break;
      }
      case 'facts': {
        const colW = (W - GAP) / 2;
        for (let k = 0; k < block.items.length; k += 2) {
          const row = block.items.slice(k, k + 2).map(([label, value]) => ({
            label: wrap(label, 'regular', SMALL, colW),
            value: wrap(value, 'regular', 10, colW),
          }));
          const h = Math.max(...row.map((c) => c.label.length * 11 + c.value.length * 13)) + 10;
          ensure(h);
          row.forEach((c, j) => {
            const x = left + j * (colW + GAP);
            let at = y;
            for (const l of c.label) {
              text(x, at + SMALL, l, 'regular', SMALL, MUTED);
              at += 11;
            }
            for (const l of c.value) {
              text(x, at + 11, l, 'regular', 10, INK);
              at += 13;
            }
          });
          y += h;
        }
        y += 4;
        break;
      }
      case 'numbers': {
        for (let k = 0; k < block.items.length; k += 4) {
          const row = block.items.slice(k, k + 4);
          const colW = (W - GAP * 3) / 4;
          const cells = row.map((c) => ({
            value: wrap(c.value, 'bold', 18, colW),
            label: wrap(c.label, 'regular', SMALL, colW),
            note: c.note ? wrap(c.note, 'regular', SMALL, colW) : [],
          }));
          const h =
            Math.max(
              ...cells.map((c) => c.value.length * 22 + (c.label.length + c.note.length) * 11),
            ) + 12;
          ensure(h);
          cells.forEach((c, j) => {
            const x = left + j * (colW + GAP);
            let at = y;
            for (const l of c.value) {
              text(x, at + 18, l, 'bold', 18, INK);
              at += 22;
            }
            for (const l of [...c.label, ...c.note]) {
              text(x, at + SMALL, l, 'regular', SMALL, MUTED);
              at += 11;
            }
          });
          y += h;
        }
        y += 4;
        break;
      }
      case 'table': {
        const PAD = 4;
        const xs: number[] = [];
        let acc = left;
        for (const w of block.widths) {
          xs.push(acc);
          acc += w * W;
        }
        const cellW = (c: number) => block.widths[c] * W - (c < block.widths.length - 1 ? 10 : 0);
        const size = 9;
        const lead = 12.5;
        const head = block.head.map((h, c) => wrap(h, 'bold', SMALL, cellW(c)));
        const headH = Math.max(...head.map((l) => l.length)) * 11 + PAD * 2;
        const drawHead = () => {
          head.forEach((ls, c) =>
            ls.forEach((l, k) => text(xs[c], y + PAD + SMALL + k * 11, l, 'bold', SMALL, MUTED)),
          );
          y += headH;
          rule(y);
        };
        const rows = block.rows.map((r) =>
          r.map((cell, c) => wrap(cell, 'regular', size, cellW(c))),
        );
        const rowH = (r: string[][]) => Math.max(1, ...r.map((l) => l.length)) * lead + PAD * 2;
        ensure(headH + (rows[0] ? rowH(rows[0]) : 0));
        drawHead();
        for (const r of rows) {
          const h = rowH(r);
          if (y + h > bottom) {
            newPage();
            drawHead();
          }
          r.forEach((ls, c) =>
            ls.forEach((l, k) => text(xs[c], y + PAD + size + k * lead, l, 'regular', size, INK)),
          );
          y += h;
          rule(y);
        }
        y += 10;
        break;
      }
      case 'images': {
        // Every row keeps the first row's grid, so a last picture on its own isn't blown up.
        const perRow = Math.min(3, block.items.length);
        for (let k = 0; k < block.items.length; k += 3) {
          const row = block.items
            .slice(k, k + 3)
            .map((it) => ({ ...it, image: jpegImage(it.jpeg) }));
          const slot = (W - 12 * (perRow - 1)) / perRow;
          const sized = row.map((it) => {
            const ratio = it.image.height / it.image.width;
            const h = Math.min(slot * ratio, IMAGE_MAX_H);
            return {
              ...it,
              w: h / ratio,
              h,
              caption: it.caption ? wrap(it.caption, 'regular', SMALL, slot) : [],
            };
          });
          const h =
            Math.max(
              ...sized.map((s) => s.h + (s.caption.length ? 6 + s.caption.length * 11 : 0)),
            ) + 10;
          ensure(h);
          sized.forEach((s, j) => {
            const x = left + j * (slot + 12);
            draws.push({ kind: 'image', image: s.image, x, y, w: s.w, h: s.h });
            s.caption.forEach((l, c) =>
              text(x, y + s.h + 6 + SMALL + c * 11, l, 'regular', SMALL, MUTED),
            );
          });
          y += h;
        }
        break;
      }
    }
  }

  pages.forEach((p, i) => {
    const label = `${i + 1} / ${pages.length}`;
    const room = W - textWidth(label, 'regular', SMALL) - GAP;
    const foot = wrap(report.footer, 'regular', SMALL, room)[0] ?? '';
    p.draws.push(
      {
        kind: 'text',
        x: left,
        y: FOOTER_BASELINE,
        text: foot,
        font: 'regular',
        size: SMALL,
        color: MUTED,
      },
      {
        kind: 'text',
        x: left + W - textWidth(label, 'regular', SMALL),
        y: FOOTER_BASELINE,
        text: label,
        font: 'regular',
        size: SMALL,
        color: MUTED,
      },
    );
  });
  return pages;
}

/** The report as PDF bytes. */
export function writeReport(report: Report): Uint8Array {
  const doc = new PdfDocument({ title: report.title, created: report.created });
  const H = REPORT_PAGE.height;
  /** The same JPEG on several pages is stored once. */
  const images = new Map<Uint8Array, PdfImage>();
  for (const laid of layoutReport(report)) {
    const page = doc.addPage();
    for (const d of laid.draws) {
      if (d.kind === 'text')
        page.text(d.x, H - d.y, d.text, { font: d.font, size: d.size, color: d.color });
      else if (d.kind === 'line')
        page.line(d.x1, H - d.y1, d.x2, H - d.y2, { color: d.color, width: d.width });
      else {
        let image = images.get(d.image.jpeg);
        if (!image) images.set(d.image.jpeg, (image = d.image));
        page.image(image, d.x, H - d.y - d.h, d.w, d.h);
      }
    }
  }
  return doc.bytes();
}
