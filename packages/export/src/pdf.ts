/**
 * A small PDF 1.4 writer, enough for the report: text in the two Helvetica faces every reader
 * carries, JPEG images, lines and filled rectangles. No dependencies and no DOM, so it runs in
 * the worker, in tests and in Node.
 *
 * Text goes out in WinAnsiEncoding, which covers Portuguese and the symbols the app uses
 * (° ² ³ × · – …). Widths are Adobe's core-14 metrics (the Helvetica and Helvetica-Bold AFM
 * files, free to use and redistribute), indexed by WinAnsi code, so the layout can wrap lines
 * without embedding a font.
 */

/** Points (1/72 in). */
export const A4: readonly [number, number] = [595.28, 841.89];

export type PdfFont = 'regular' | 'bold';
/** 0–1 per channel. */
export type Rgb = readonly [number, number, number];

/** WinAnsi codes 32–255, 1/1000 em. */
const WIDTHS: Record<PdfFont, readonly number[]> = {
  regular: [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
    556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667,
    611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
    667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500,
    222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
    350, 556, 350, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350, 350,
    222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 350, 500, 667, 278, 333, 556, 556,
    556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537,
    278, 333, 333, 365, 556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667,
    667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722,
    667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278,
    556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500,
  ],
  bold: [
    278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556,
    556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667,
    611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667,
    667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556,
    278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
    350, 556, 350, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 350, 611, 350, 350,
    278, 278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 350, 500, 667, 278, 333, 556, 556,
    556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556,
    278, 333, 333, 365, 556, 834, 834, 834, 611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667,
    667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722,
    667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278,
    611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556,
  ],
};

/** The WinAnsi codes 0x80–0x9f that aren't Latin-1. */
const EXTRA: Record<number, number> = {
  0x20ac: 0x80,
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85,
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95,
  0x2013: 0x96,
  0x2014: 0x97,
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
};

/** Characters Helvetica lacks, written as their nearest WinAnsi stand-in. */
const STAND_IN: Record<string, string> = {
  '→': '->',
  '←': '<-',
  '↑': '^',
  '≈': '~',
  '≤': '<=',
  '≥': '>=',
  '−': '-',
  '‑': '-',
  ' ': ' ',
  ' ': ' ',
};

function code(ch: string): number {
  const u = ch.codePointAt(0) ?? 0x3f;
  if (u < 0x20) return 0x20;
  if (u < 0x7f || (u >= 0xa0 && u <= 0xff)) return u;
  return EXTRA[u] ?? 0x3f;
}

/** The text in WinAnsi bytes. */
export function winAnsi(text: string): Uint8Array {
  const out: number[] = [];
  for (const ch of text.normalize('NFC')) {
    const sub = STAND_IN[ch];
    if (sub === undefined) out.push(code(ch));
    else for (const c of sub) out.push(code(c));
  }
  return Uint8Array.from(out);
}

/** Width in points of the text set in Helvetica at this size. */
export function textWidth(text: string, font: PdfFont, size: number): number {
  const widths = WIDTHS[font];
  let units = 0;
  for (const b of winAnsi(text)) units += widths[b - 32] ?? 0;
  return (units * size) / 1000;
}

/** A PDF literal string, ASCII only: parentheses and backslashes escaped, the rest in octal. */
export function pdfLiteral(bytes: Uint8Array): string {
  let s = '(';
  for (const b of bytes) {
    if (b === 0x28 || b === 0x29 || b === 0x5c) s += '\\' + String.fromCharCode(b);
    else if (b < 0x20 || b > 0x7e) s += '\\' + b.toString(8).padStart(3, '0');
    else s += String.fromCharCode(b);
  }
  return s + ')';
}

/** A text string for the document info, in UTF-16 so any character survives. */
function utf16(text: string): string {
  let hex = '<FEFF';
  for (let i = 0; i < text.length; i++)
    hex += text.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  return hex + '>';
}

/** Plain decimals with at most two places: PDF has no exponent notation. */
const n = (x: number): string => String(Math.round(x * 100) / 100 || 0);
const rgb = (c: Rgb): string => c.map((v) => n(v)).join(' ');

export interface PdfImage {
  jpeg: Uint8Array;
  width: number;
  height: number;
  /** 1: grey, 3: RGB. */
  components: 1 | 3;
}

/** Reads a JPEG's size from its frame header; the bytes go into the PDF as they are. */
export function jpegImage(jpeg: Uint8Array): PdfImage {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('Not a JPEG.');
  let i = 2;
  while (i + 4 <= jpeg.length) {
    if (jpeg[i] !== 0xff) throw new Error('Broken JPEG.');
    const marker = jpeg[i + 1];
    if (marker === 0xff) {
      i += 1;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) break;
    const length = (jpeg[i + 2] << 8) | jpeg[i + 3];
    const sof =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (sof) {
      const height = (jpeg[i + 5] << 8) | jpeg[i + 6];
      const width = (jpeg[i + 7] << 8) | jpeg[i + 8];
      const components = jpeg[i + 9];
      if (components !== 1 && components !== 3) throw new Error('Only grey or RGB JPEGs.');
      if (!width || !height) throw new Error('JPEG without a size.');
      return { jpeg, width, height, components };
    }
    i += 2 + length;
  }
  throw new Error('JPEG without a frame header.');
}

export interface TextStyle {
  font?: PdfFont;
  size?: number;
  color?: Rgb;
}

const INK: Rgb = [0, 0, 0];

export class PdfPage {
  readonly ops: string[] = [];
  readonly images = new Set<PdfImage>();

  constructor(
    readonly width: number,
    readonly height: number,
    private readonly name: (image: PdfImage) => string,
  ) {}

  /** One line of text with its baseline at y (from the bottom of the page). */
  text(x: number, y: number, text: string, style: TextStyle = {}): void {
    const font = style.font === 'bold' ? 'F2' : 'F1';
    const lit = pdfLiteral(winAnsi(text));
    this.ops.push(
      `BT /${font} ${n(style.size ?? 10)} Tf ${rgb(style.color ?? INK)} rg ${n(x)} ${n(y)} Td ${lit} Tj ET`,
    );
  }

  rect(x: number, y: number, w: number, h: number, style: { fill: Rgb }): void {
    this.ops.push(`q ${rgb(style.fill)} rg ${n(x)} ${n(y)} ${n(w)} ${n(h)} re f Q`);
  }

  line(x1: number, y1: number, x2: number, y2: number, style: { color: Rgb; width: number }): void {
    this.ops.push(
      `q ${rgb(style.color)} RG ${n(style.width)} w ${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S Q`,
    );
  }

  /** The image stretched to the box whose lower-left corner is (x, y). */
  image(image: PdfImage, x: number, y: number, w: number, h: number): void {
    this.images.add(image);
    this.ops.push(`q ${n(w)} 0 0 ${n(h)} ${n(x)} ${n(y)} cm /${this.name(image)} Do Q`);
  }
}

export interface PdfInfo {
  title: string;
  /** Written as the creation date; left out when missing, so tests stay byte-stable. */
  created?: Date;
  size?: readonly [number, number];
}

const ascii = (s: string): Uint8Array => {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
};

const pdfDate = (d: Date): string =>
  'D:' + d.toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z';

export class PdfDocument {
  private readonly pages: PdfPage[] = [];
  private readonly imageNames = new Map<PdfImage, string>();

  constructor(private readonly info: PdfInfo) {}

  addPage(): PdfPage {
    const [w, h] = this.info.size ?? A4;
    const page = new PdfPage(w, h, (image) => {
      let name = this.imageNames.get(image);
      if (!name) {
        name = `Im${this.imageNames.size + 1}`;
        this.imageNames.set(image, name);
      }
      return name;
    });
    this.pages.push(page);
    return page;
  }

  bytes(): Uint8Array {
    if (this.pages.length === 0) throw new Error('A PDF needs at least one page.');
    // 1 catalog, 2 page tree, 3–4 fonts, 5 info, then the images, then each page and its content.
    const images = [...this.imageNames.keys()];
    const imageId = new Map(images.map((im, i) => [im, 6 + i]));
    const firstPage = 6 + images.length;
    const pageId = (i: number) => firstPage + i * 2;

    const objects: (string | [string, Uint8Array])[] = [];
    objects.push('<< /Type /Catalog /Pages 2 0 R >>');
    const kids = this.pages.map((_, i) => `${pageId(i)} 0 R`).join(' ');
    objects.push(`<< /Type /Pages /Count ${this.pages.length} /Kids [${kids}] >>`);
    for (const face of ['Helvetica', 'Helvetica-Bold'])
      objects.push(
        `<< /Type /Font /Subtype /Type1 /BaseFont /${face} /Encoding /WinAnsiEncoding >>`,
      );
    const created = this.info.created ? ` /CreationDate (${pdfDate(this.info.created)})` : '';
    objects.push(
      `<< /Title ${utf16(this.info.title)} /Creator (Layerwise) /Producer (Layerwise)${created} >>`,
    );
    for (const im of images) {
      const space = im.components === 1 ? '/DeviceGray' : '/DeviceRGB';
      objects.push([
        `<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace ${space} /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.jpeg.length} >>`,
        im.jpeg,
      ]);
    }
    for (const [i, page] of this.pages.entries()) {
      const xobjects = [...page.images]
        .map((im) => `/${this.imageNames.get(im)} ${imageId.get(im)} 0 R`)
        .join(' ');
      const resources =
        '<< /Font << /F1 3 0 R /F2 4 0 R >>' +
        (xobjects ? ` /XObject << ${xobjects} >>` : '') +
        ' >>';
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(page.width)} ${n(page.height)}] /Resources ${resources} /Contents ${pageId(i) + 1} 0 R >>`,
      );
      const content = ascii(page.ops.join('\n'));
      objects.push([`<< /Length ${content.length} >>`, content]);
    }

    const chunks: Uint8Array[] = [];
    let size = 0;
    const put = (b: Uint8Array) => {
      chunks.push(b);
      size += b.length;
    };
    put(ascii('%PDF-1.4\n'));
    put(Uint8Array.from([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a])); // binary marker comment
    const offsets: number[] = [];
    for (const [i, obj] of objects.entries()) {
      offsets.push(size);
      if (typeof obj === 'string') put(ascii(`${i + 1} 0 obj\n${obj}\nendobj\n`));
      else {
        put(ascii(`${i + 1} 0 obj\n${obj[0]}\nstream\n`));
        put(obj[1]);
        put(ascii('\nendstream\nendobj\n'));
      }
    }
    const xref = size;
    let table = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (const at of offsets) table += `${String(at).padStart(10, '0')} 00000 n \n`;
    table += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\n`;
    table += `startxref\n${xref}\n%%EOF\n`;
    put(ascii(table));

    const out = new Uint8Array(size);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  }
}
