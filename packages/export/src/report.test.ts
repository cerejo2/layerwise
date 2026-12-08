import { describe, expect, it } from 'vitest';
import { textWidth } from './pdf';
import {
  REPORT_PAGE,
  layoutReport,
  wrap,
  writeReport,
  type Draw,
  type Report,
  type ReportBlock,
} from './report';
import { checkPdf, fakeJpeg } from './testkit';

type TextDraw = Extract<Draw, { kind: 'text' }>;
const texts = (draws: Draw[]) => draws.filter((d): d is TextDraw => d.kind === 'text');
const { width: PW, height: PH, margin: M } = REPORT_PAGE;

const lorem =
  'Testei 211 orientações e esta é a mais forte para a carga que marcaste: as camadas ficam ao ' +
  'longo da força, os suportes tocam só na face de baixo e a peça assenta numa base larga. ';

const report = (blocks: ReportBlock[]): Report => ({
  title: 'Relatório de impressão',
  subtitle: 'suporte.stl · 8 de dezembro de 2026',
  footer: 'Layerwise 0.5.0 · valores de partida, confirma no teu fatiador',
  blocks,
});

describe('wrap', () => {
  it('breaks at spaces and keeps every word, each line within the width', () => {
    const lines = wrap(lorem.repeat(3), 'regular', 9.5, 200);
    expect(lines.length).toBeGreaterThan(5);
    for (const l of lines) expect(textWidth(l, 'regular', 9.5)).toBeLessThanOrEqual(200);
    expect(lines.join(' ')).toBe(lorem.repeat(3).trim().replace(/\s+/g, ' '));
  });

  it('cuts a word longer than the line', () => {
    const url = 'https://example.com/' + 'a'.repeat(200);
    const lines = wrap(url, 'regular', 9, 120);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(textWidth(l, 'regular', 9)).toBeLessThanOrEqual(120);
    expect(lines.join('')).toBe(url);
  });

  it('keeps a no-break space together', () => {
    const lines = wrap('Peso 1 000 g', 'regular', 10, 1000);
    expect(lines).toEqual(['Peso 1 000 g']);
  });

  it('has no lines for empty text', () => {
    expect(wrap('  ', 'regular', 10, 100)).toEqual([]);
  });
});

describe('layoutReport', () => {
  it('fits a short report on one page with the header and the footer', () => {
    const pages = layoutReport(
      report([
        { kind: 'heading', text: 'Porquê esta posição' },
        { kind: 'paragraph', text: lorem },
      ]),
    );
    expect(pages).toHaveLength(1);
    const shown = texts(pages[0].draws).map((d) => d.text);
    expect(shown).toContain('Relatório de impressão');
    expect(shown).toContain('suporte.stl · 8 de dezembro de 2026');
    expect(shown).toContain('Porquê esta posição');
    expect(shown).toContain('1 / 1');
    expect(shown.some((t) => t.startsWith('Layerwise 0.5.0'))).toBe(true);
  });

  const long = report([
    {
      kind: 'numbers',
      items: [
        { label: 'Filamento', value: '42–51 g' },
        { label: 'Tempo', value: '3 h 10 min', note: 'A minha estimativa, não a do fatiador' },
        { label: 'Custo', value: '1,05–1,30 €' },
      ],
    },
    {
      kind: 'facts',
      items: [
        ['Objetivo', 'Resistência'],
        ['Material', 'PETG'],
        ['Onde vai viver', 'Ao ar livre, ao sol'],
        ['Impressora', 'Bico de 0,6 mm, mesa de 220 × 220 × 250 mm'],
      ],
    },
    { kind: 'heading', text: 'Definições' },
    {
      kind: 'table',
      head: ['Definição', 'Valor', 'Porquê'],
      widths: [0.25, 0.2, 0.55],
      rows: Array.from({ length: 70 }, (_, i) => [
        `Linha ${i + 1}`,
        `${i} mm`,
        lorem.slice(0, 40 + (i % 5) * 30),
      ]),
    },
    { kind: 'heading', text: 'Antes de imprimir' },
    { kind: 'list', items: [lorem, 'Seca o PETG se a bobine esteve aberta'] },
    {
      kind: 'images',
      items: [
        { jpeg: fakeJpeg(800, 600), caption: 'Na mesa, como vai imprimir' },
        { jpeg: fakeJpeg(600, 600), caption: 'Antes' },
        { jpeg: fakeJpeg(600, 900) },
        { jpeg: fakeJpeg(1000, 500), caption: 'Peça 2' },
      ],
    },
  ]);
  const pages = layoutReport(long);

  it('keeps every line inside the margins', () => {
    for (const page of pages) {
      for (const d of texts(page.draws)) {
        expect(d.x).toBeGreaterThanOrEqual(M.left - 0.01);
        expect(d.x + textWidth(d.text, d.font, d.size)).toBeLessThanOrEqual(PW - M.right + 0.01);
        const footer = d.y > PH - M.bottom;
        if (!footer) expect(d.y).toBeGreaterThanOrEqual(M.top);
      }
      for (const d of page.draws) {
        if (d.kind !== 'image') continue;
        expect(d.x).toBeGreaterThanOrEqual(M.left - 0.01);
        expect(d.x + d.w).toBeLessThanOrEqual(PW - M.right + 0.01);
        expect(d.y + d.h).toBeLessThanOrEqual(PH - M.bottom + 0.01);
      }
    }
  });

  it('numbers every page out of the total', () => {
    expect(pages.length).toBeGreaterThan(2);
    pages.forEach((p, i) => {
      expect(texts(p.draws).map((d) => d.text)).toContain(`${i + 1} / ${pages.length}`);
    });
  });

  it('carries a long table over pages, repeating its head and never splitting a row', () => {
    let next = 1;
    for (const page of pages) {
      const shown = texts(page.draws);
      const rows = shown.filter((d) => /^Linha \d+$/.test(d.text));
      if (rows.length === 0) continue;
      const head = shown.find((d) => d.text === 'Definição');
      expect(head).toBeDefined();
      expect(head!.y).toBeLessThan(rows[0].y);
      for (const r of rows) {
        expect(r.text).toBe(`Linha ${next}`);
        // The value cell sits on the same line of the same page.
        expect(shown.some((d) => d.text === `${next - 1} mm` && d.y === r.y)).toBe(true);
        next++;
      }
    }
    expect(next).toBe(71);
  });

  it('keeps a heading on the page of what follows it', () => {
    for (const page of pages) {
      const shown = texts(page.draws);
      const last = shown
        .filter((d) => d.y <= PH - M.bottom)
        .sort((a, b) => a.y - b.y)
        .at(-1);
      expect(['Definições', 'Antes de imprimir']).not.toContain(last?.text);
    }
  });

  it('keeps the images in proportion, at most three to a row, captions underneath', () => {
    const images = pages.flatMap((p) => p.draws.filter((d) => d.kind === 'image'));
    expect(images).toHaveLength(4);
    const ratio = images.map((d) => d.h / d.w);
    expect(ratio[0]).toBeCloseTo(600 / 800, 3);
    expect(ratio[2]).toBeCloseTo(900 / 600, 3);
    expect(images[3].y).toBeGreaterThan(images[0].y);
    expect(images[0].y).toBe(images[1].y);
    const page = pages.find((p) => p.draws.includes(images[0]))!;
    const caption = texts(page.draws).find((d) => d.text === 'Na mesa, como vai imprimir')!;
    expect(caption.y).toBeGreaterThan(images[0].y + images[0].h);
  });

  it('draws the numbers large and bold', () => {
    const value = texts(pages[0].draws).find((d) => d.text === '42–51 g')!;
    expect(value).toMatchObject({ font: 'bold' });
    expect(value.size).toBeGreaterThanOrEqual(16);
  });
});

describe('writeReport', () => {
  it('writes a readable PDF with one page per laid-out page and each image once', () => {
    const photo = fakeJpeg(800, 600);
    const r = report([
      { kind: 'images', items: [{ jpeg: photo }, { jpeg: photo }] },
      { kind: 'paragraph', text: lorem.repeat(40) },
    ]);
    const pdf = checkPdf(writeReport(r));
    expect(pdf.pages).toBe(layoutReport(r).length);
    expect(pdf.pages).toBeGreaterThan(1);
    expect(pdf.text.match(/\/Subtype \/Image/g)).toHaveLength(1);
    expect(pdf.contents[0]).toContain('(Relat\\363rio de impress\\343o) Tj');
    expect(pdf.text).toContain('/Title <FEFF');
  });
});

describe('image rows', () => {
  it('keeps the grid of the first row for a picture left on its own', () => {
    const jpeg = fakeJpeg(800, 600);
    const pages = layoutReport(
      report([{ kind: 'images', items: [jpeg, jpeg, jpeg, jpeg].map((j) => ({ jpeg: j })) }]),
    );
    const images = pages[0].draws.filter((d) => d.kind === 'image');
    expect(images).toHaveLength(4);
    expect(images[3].w).toBeCloseTo(images[0].w, 6);
  });
});
