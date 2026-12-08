import { decodeUtf8, fixture, parseStl, triangleCount } from '@layerwise/core';
import { SETTING_KEYS, SETTING_OPTIONS, type Setting, type SettingKey } from '@layerwise/materials';
import { describe, expect, it } from 'vitest';
import { placeForPrint } from './place';
import {
  CURA_PINNED,
  SHEET_LANGS,
  curaPlace,
  printStl,
  sheetBytes,
  writeSheet,
  type Sheet,
} from './sheet';

const s = (key: SettingKey, value: number | string): Setting => ({
  key,
  value,
  reason: { code: 'layerDefault' },
});

describe('curaPlace', () => {
  // Labels copied from Cura 5.14.0: resources/definitions/fdmprinter.def.json and
  // resources/i18n/pt_PT/fdmprinter.def.json.po.
  const cases: [Setting, string, string][] = [
    [s('layerHeight', 0.3), 'Quality › Layer Height', 'Qualidade › Espessura das Camadas'],
    [s('walls', 5), 'Walls › Wall Line Count', 'Paredes › Número Linhas Paredes'],
    [s('topLayers', 4), 'Top/Bottom › Top Layers', 'Superior / Inferior › Camadas Superiores'],
    [
      s('bottomLayers', 3),
      'Top/Bottom › Bottom Layers',
      'Superior / Inferior › Camadas Inferiores',
    ],
    [s('infill', 30), 'Infill › Infill Density', 'Enchimento › Densidade do Enchimento'],
    [
      s('infillPattern', 'grid'),
      'Infill › Infill Pattern: Grid',
      'Enchimento › Padrão de Enchimento: Grelha',
    ],
    [
      s('infillPattern', 'lightning'),
      'Infill › Infill Pattern: Lightning',
      'Enchimento › Padrão de Enchimento: Relâmpago',
    ],
    [s('supports', 'off'), 'Support › Generate Support', 'Suportes › Criar Suportes'],
    [
      s('supports', 'tree'),
      'Support › Generate Support · Support Structure: Tree',
      'Suportes › Criar Suportes · Estrutura de suporte: Árvore',
    ],
    [
      s('supports', 'normal'),
      'Support › Generate Support · Support Structure: Normal',
      'Suportes › Criar Suportes · Estrutura de suporte: Normal',
    ],
    [
      s('brim', 0),
      'Build Plate Adhesion › Build Plate Adhesion Type: Skirt',
      'Aderência › Modos de Aderência: Contorno',
    ],
    [
      s('brim', 8),
      'Build Plate Adhesion › Build Plate Adhesion Type: Brim · Brim Width',
      'Aderência › Modos de Aderência: Aba · Largura da Aba',
    ],
    [
      s('nozzleTemp', 215),
      'Material › Printing Temperature',
      'Material › Temperatura de Impressão',
    ],
    [
      s('bedTemp', 60),
      'Material › Build Plate Temperature',
      'Material › Temperatura Base de Construção',
    ],
    [s('fan', 100), 'Cooling › Fan Speed', 'Arrefecimento › Velocidade Ventiladores'],
    [s('speed', 'normal'), 'Speed › Print Speed', 'Velocidade › Velocidade de Impressão'],
    [s('speed', 'fast'), 'Speed › Print Speed', 'Velocidade › Velocidade de Impressão'],
    [
      s('speed', 'slowOuter'),
      'Speed › Outer Wall Speed',
      'Velocidade › Velocidade Parede Exterior',
    ],
    [
      s('ironing', 'on'),
      'Top/Bottom › Enable Ironing',
      'Superior / Inferior › Ativar Engomar (Ironing)',
    ],
  ];

  it.each(cases)('%j', (setting, en, pt) => {
    expect(curaPlace(setting, 'en')).toBe(en);
    expect(curaPlace(setting, 'pt')).toBe(pt);
  });

  it('has a place for every setting and every word value, in both languages', () => {
    for (const lang of SHEET_LANGS) {
      for (const key of SETTING_KEYS) {
        const options = (SETTING_OPTIONS as Record<string, readonly string[]>)[key] ?? [1, 0];
        for (const v of options) {
          const place = curaPlace(s(key, v), lang);
          expect(place).toMatch(/^\S.* › \S/);
          expect(place).not.toMatch(/undefined/);
        }
      }
    }
  });

  it('pins the Cura release the names were read from', () => {
    expect(CURA_PINNED).toBe('Cura 5.14');
  });
});

describe('writeSheet', () => {
  const sheet: Sheet = {
    lang: 'pt',
    title: 'Definições para PETG',
    about: ['suporte.stl · Resistência', 'Bico de 0,6 mm, mesa de 220 × 220 × 250 mm'],
    intro: 'Valores de partida para a opção que escolheste',
    inCura: 'No Cura',
    rows: [
      {
        setting: s('layerHeight', 0.3),
        label: 'Altura de camada',
        value: '0,30 mm',
        reason: 'Metade da largura do bico: as camadas colam bem',
      },
      {
        setting: s('supports', 'tree'),
        label: 'Suportes',
        value: 'Em árvore',
        reason: 'Cerca de 2,1 cm³',
      },
    ],
    before: { title: 'Antes de imprimir', lines: ['Seca o PETG se a bobine esteve aberta'] },
    notes: ['O 3MF já leva estas definições para o PrusaSlicer, o OrcaSlicer e o Bambu Studio'],
  };
  const text = writeSheet(sheet);
  const lines = text.split('\n');

  it('lists each setting with its value, reason and place in Cura', () => {
    expect(text).toContain(
      [
        'Altura de camada: 0,30 mm',
        '  Metade da largura do bico: as camadas colam bem',
        '  No Cura: Qualidade › Espessura das Camadas',
      ].join('\n'),
    );
    expect(text).toContain('  No Cura: Suportes › Criar Suportes · Estrutura de suporte: Árvore');
  });

  it('keeps the order: title, about, intro, settings, before you print, notes', () => {
    const at = (needle: string) => text.indexOf(needle);
    expect(lines[0]).toBe('Definições para PETG');
    expect(at('suporte.stl')).toBeLessThan(at('Valores de partida'));
    expect(at('Valores de partida')).toBeLessThan(at('Altura de camada'));
    expect(at('Suportes:')).toBeLessThan(at('Antes de imprimir'));
    expect(text).toContain('Antes de imprimir\n- Seca o PETG se a bobine esteve aberta');
    expect(at('Antes de imprimir')).toBeLessThan(at('O 3MF'));
  });

  it('is plain text: one blank line between blocks, no trailing spaces, a final newline', () => {
    expect(text.endsWith('\n')).toBe(true);
    expect(text).not.toMatch(/\n\n\n/);
    expect(text).not.toMatch(/[ \t]\n/);
  });

  it('leaves out an empty before-you-print block', () => {
    const plain = writeSheet({ ...sheet, before: { title: 'Antes de imprimir', lines: [] } });
    expect(plain).not.toContain('Antes de imprimir');
  });

  it('uses Cura names in the sheet language', () => {
    const en = writeSheet({ ...sheet, lang: 'en', inCura: 'In Cura' });
    expect(en).toContain('  In Cura: Quality › Layer Height');
  });
});

describe('sheetBytes', () => {
  it('is UTF-8 with a byte order mark, so old editors show the accents', () => {
    const bytes = sheetBytes('Definições\n');
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(decodeUtf8(bytes.slice(3))).toBe('Definições\n');
  });
});

describe('printStl', () => {
  const placed = placeForPrint(fixture('bracket').build(), [0, 0, -1]).mesh;

  it('writes the part as it will print', () => {
    const back = parseStl(printStl(placed, 'suporte'));
    expect(triangleCount(back)).toBe(triangleCount(placed));
    for (let i = 0; i < placed.positions.length; i++) {
      expect(back.positions[i]).toBeCloseTo(placed.positions[i], 4);
    }
  });

  it('keeps the header plain ASCII and not starting with "solid"', () => {
    const bytes = new Uint8Array(printStl(placed, 'peça ç'));
    const header = String.fromCharCode(...bytes.slice(0, 80)).replace(/\0+$/, '');
    expect(header).toBe('Layerwise: pe_a _, oriented to print');
    expect(bytes.slice(0, 80).every((b) => b < 0x80)).toBe(true);
  });
});
