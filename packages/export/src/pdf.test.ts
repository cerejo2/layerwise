import { describe, expect, it } from 'vitest';
import { A4, PdfDocument, jpegImage, pdfLiteral, textWidth, winAnsi } from './pdf';
import { checkPdf, fakeJpeg } from './testkit';

describe('winAnsi', () => {
  it('keeps ASCII and writes Portuguese accents as their Latin-1 codes', () => {
    expect([...winAnsi('Az 09')]).toEqual([0x41, 0x7a, 0x20, 0x30, 0x39]);
    expect([...winAnsi('çãéêáíóõúàâô')]).toEqual([
      0xe7, 0xe3, 0xe9, 0xea, 0xe1, 0xed, 0xf3, 0xf5, 0xfa, 0xe0, 0xe2, 0xf4,
    ]);
    expect([...winAnsi('°²³×·')]).toEqual([0xb0, 0xb2, 0xb3, 0xd7, 0xb7]);
  });

  it('maps the WinAnsi extras between 0x80 and 0x9f', () => {
    expect([...winAnsi('€…•–—‘’“”›™')]).toEqual([
      0x80, 0x85, 0x95, 0x96, 0x97, 0x91, 0x92, 0x93, 0x94, 0x9b, 0x99,
    ]);
  });

  it('writes what Helvetica lacks as a stand-in, never as a broken glyph', () => {
    expect(String.fromCharCode(...winAnsi('a → b ≈ c − d'))).toBe('a -> b ~ c - d');
    // Intl puts narrow and thin spaces in numbers; they print as plain spaces.
    expect([...winAnsi('1 000 mm')]).toEqual([0x31, 0xa0, 0x30, 0x30, 0x30, 0x20, 0x6d, 0x6d]);
    expect(String.fromCharCode(...winAnsi('a\tb\nc'))).toBe('a b c');
    expect(String.fromCharCode(...winAnsi('🙂'))).toBe('?');
  });

  it('composes decomposed accents first', () => {
    expect([...winAnsi('ç')]).toEqual([0xe7]);
  });
});

describe('textWidth', () => {
  it('sums the Helvetica metrics', () => {
    // H 722, e 556, l 222, l 222, o 556 (Adobe AFM).
    expect(textWidth('Hello', 'regular', 10)).toBeCloseTo(22.78, 6);
    // Bold: H 722, e 556, l 278, l 278, o 611.
    expect(textWidth('Hello', 'bold', 10)).toBeCloseTo(24.45, 6);
    expect(textWidth('ção', 'regular', 1000)).toBe(500 + 556 + 556);
    expect(textWidth('', 'regular', 12)).toBe(0);
  });
});

describe('pdfLiteral', () => {
  it('escapes parentheses and backslashes and writes high bytes in octal', () => {
    expect(pdfLiteral(winAnsi('a(b)c\\d'))).toBe('(a\\(b\\)c\\\\d)');
    expect(pdfLiteral(winAnsi('Peça'))).toBe('(Pe\\347a)');
  });
});

describe('jpegImage', () => {
  it('reads the size and colour components from the frame header', () => {
    expect(jpegImage(fakeJpeg(640, 480))).toMatchObject({ width: 640, height: 480, components: 3 });
    expect(jpegImage(fakeJpeg(16, 9, 1))).toMatchObject({ width: 16, height: 9, components: 1 });
  });

  it('rejects anything else', () => {
    expect(() => jpegImage(Uint8Array.from([0x89, 0x50, 0x4e, 0x47]))).toThrow();
    expect(() => jpegImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]))).toThrow();
    expect(() => jpegImage(fakeJpeg(10, 10, 4))).toThrow();
  });
});

describe('PdfDocument', () => {
  const doc = new PdfDocument({
    title: 'Relatório: peça',
    created: new Date(Date.UTC(2026, 11, 8, 9, 5, 0)),
  });
  const photo = jpegImage(fakeJpeg(800, 600));
  const one = doc.addPage();
  one.text(48, 780, 'Definições (PETG)', { font: 'bold', size: 20 });
  one.rect(48, 700, 100, 20, { fill: [0.9, 0.9, 0.9] });
  one.line(48, 690, 547, 690, { color: [0.5, 0.5, 0.5], width: 0.5 });
  one.image(photo, 48, 400, 240, 180);
  const two = doc.addPage();
  two.text(48, 780, 'Segunda página');
  two.image(photo, 48, 400, 120, 90);
  const bytes = doc.bytes();
  const pdf = checkPdf(bytes);

  it('writes a file whose cross-reference table finds every object', () => {
    // Catalog, page tree, two fonts, info, one image, two pages with a content stream each.
    expect(pdf.objects).toBe(10);
    expect(pdf.pages).toBe(2);
  });

  it('uses A4 and the two built-in Helvetica faces in WinAnsi', () => {
    expect(pdf.text).toContain(`/MediaBox [0 0 ${A4[0]} ${A4[1]}]`);
    expect(pdf.text).toContain('/BaseFont /Helvetica /Encoding /WinAnsiEncoding');
    expect(pdf.text).toContain('/BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding');
  });

  it('draws text, shapes and images in each page', () => {
    expect(pdf.contents[0]).toContain('/F2 20 Tf');
    expect(pdf.contents[0]).toContain('48 780 Td (Defini\\347\\365es \\(PETG\\)) Tj');
    expect(pdf.contents[0]).toContain('48 700 100 20 re f');
    expect(pdf.contents[0]).toContain('48 690 m 547 690 l S');
    expect(pdf.contents[0]).toMatch(/q 240 0 0 180 48 400 cm \/Im1 Do Q/);
    expect(pdf.contents[1]).toMatch(/\/F1 10 Tf .* \(Segunda p\\341gina\) Tj/);
  });

  it('stores an image once however many pages use it', () => {
    expect(pdf.text.match(/\/Subtype \/Image/g)).toHaveLength(1);
    expect(pdf.text).toContain(
      '/Width 800 /Height 600 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',
    );
  });

  it('writes the title in UTF-16 so the accents survive in the reader’s title bar', () => {
    const hex = [...'Relatório: peça']
      .map((c) => c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'))
      .join('');
    expect(pdf.text).toContain(`/Title <FEFF${hex}>`);
    expect(pdf.text).toContain('/CreationDate (D:20261208090500Z)');
  });

  it('refuses an empty document', () => {
    expect(() => new PdfDocument({ title: 'x' }).bytes()).toThrow();
  });
});
