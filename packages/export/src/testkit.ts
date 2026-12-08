/** Helpers for the PDF tests: a stand-in JPEG and a structural check of the written file. */

/** The markers a PDF reader needs from a JPEG (SOI, SOF0 with the size, EOI), no pixels. */
export function fakeJpeg(width: number, height: number, components = 3): Uint8Array {
  const sof = [0xff, 0xc0, 0x00, 8 + components * 3, 8, height >> 8, height & 0xff];
  sof.push(width >> 8, width & 0xff, components);
  for (let c = 0; c < components; c++) sof.push(c + 1, 0x11, 0);
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  return Uint8Array.from([0xff, 0xd8, ...app0, ...sof, 0xff, 0xd9]);
}

export const latin1 = (bytes: Uint8Array): string => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return s;
};

export interface PdfCheck {
  text: string;
  objects: number;
  pages: number;
  /** Each page's content stream, in page order. */
  contents: string[];
}

/**
 * Reads back what a reader relies on: the header, every xref offset landing on its object,
 * startxref on the table, the page tree count, and stream lengths that end at "endstream".
 */
export function checkPdf(bytes: Uint8Array): PdfCheck {
  const text = latin1(bytes);
  if (!text.startsWith('%PDF-1.4\n')) throw new Error('header');
  if (!text.endsWith('%%EOF\n')) throw new Error('trailer');
  const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)?.[1]);
  if (!text.startsWith('xref\n', startxref)) throw new Error('startxref');
  const head = /^xref\n0 (\d+)\n/.exec(text.slice(startxref));
  if (!head) throw new Error('xref head');
  const size = Number(head[1]);
  const table = text.slice(startxref + head[0].length);
  for (let i = 1; i < size; i++) {
    const entry = table.slice(i * 20, i * 20 + 20);
    if (!/^\d{10} 00000 n \n$/.test(entry)) throw new Error(`xref entry ${i}: ${entry}`);
    const at = Number(entry.slice(0, 10));
    if (!text.startsWith(`${i} 0 obj\n`, at)) throw new Error(`object ${i} not at ${at}`);
  }
  if (!new RegExp(`/Size ${size} `).test(text)) throw new Error('trailer size');

  for (const m of text.matchAll(/\/Length (\d+) >>\nstream\n/g)) {
    const end = (m.index ?? 0) + m[0].length + Number(m[1]);
    if (!text.startsWith('\nendstream', end)) throw new Error('stream length');
  }

  const pageIds = [...text.matchAll(/\/Kids \[([^\]]*)\]/g)][0][1]
    .trim()
    .split(/\s+0 R\s*/)
    .filter(Boolean)
    .map(Number);
  const count = Number(/\/Type \/Pages \/Count (\d+)/.exec(text)?.[1]);
  if (count !== pageIds.length) throw new Error('page count');
  const contents = pageIds.map((id) => {
    const page = new RegExp(`\\n${id} 0 obj\\n<< /Type /Page [^\\n]*/Contents (\\d+) 0 R`).exec(
      text,
    );
    if (!page) throw new Error(`page ${id}`);
    const s = new RegExp(`\\n${page[1]} 0 obj\\n<< /Length (\\d+) >>\\nstream\\n`).exec(text);
    if (!s) throw new Error(`content ${page[1]}`);
    const from = (s.index ?? 0) + s[0].length;
    return text.slice(from, from + Number(s[1]));
  });
  return { text, objects: size - 1, pages: count, contents };
}
