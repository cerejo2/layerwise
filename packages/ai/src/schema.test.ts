import { describe, expect, it } from 'vitest';
import { WireInsight, parseInsight, wireInsightJsonSchema } from './schema';

/** The §3.3 example, as the model is asked to return it. */
const SHELF_BRACKET = {
  object: 'wall shelf bracket',
  confidence: 0.82,
  loads: [
    {
      direction: { x: 0, y: 0, z: -1 },
      applied_at: { x: 0.5, y: 0.5, z: 1 },
      where: 'top face of the arm',
      type: 'bending',
    },
  ],
  cosmetic_faces: ['front'],
  functional_features: ['2 screw holes, horizontal'],
  environment_guess: 'indoors',
  suggested_goal: 'strength',
  suggested_material: 'PETG',
  questions: ['Will it hold more than 5 kg?'],
};

describe('parseInsight', () => {
  it('reads a well-formed answer and normalises nothing it does not need to', () => {
    expect(WireInsight.safeParse(SHELF_BRACKET).success).toBe(true);
    const { insight, dropped } = parseInsight(SHELF_BRACKET);
    expect(dropped).toEqual([]);
    expect(insight).toEqual({
      object: 'wall shelf bracket',
      confidence: 0.82,
      loads: [
        { direction: [0, 0, -1], at: [0.5, 0.5, 1], where: 'top face of the arm', type: 'bending' },
      ],
      cosmeticSides: ['front'],
      features: ['2 screw holes, horizontal'],
      environment: 'indoors',
      goal: 'strength',
      material: 'PETG',
      questions: ['Will it hold more than 5 kg?'],
    });
  });

  it('keeps the good fields of a half-good answer and lists the rest', () => {
    const { insight, dropped } = parseInsight({
      ...SHELF_BRACKET,
      confidence: 1.4,
      loads: [
        {
          direction: { x: 0, y: 0, z: 0 },
          applied_at: { x: 0, y: 0, z: 0 },
          where: '',
          type: 'bending',
        },
        {
          direction: { x: 0, y: 3, z: -4 },
          applied_at: { x: 7, y: 0.5, z: 0.5 },
          where: 'lip',
          type: 'yanking',
        },
      ],
      cosmetic_faces: ['front', 'FRONT', 'inside'],
      suggested_goal: 'cheap',
      suggested_material: 'nylon',
    });
    expect(insight?.confidence).toBe(1);
    expect(insight?.loads).toHaveLength(1);
    expect(insight?.loads[0].direction[1]).toBeCloseTo(0.6);
    expect(insight?.loads[0].direction[2]).toBeCloseTo(-0.8);
    expect(insight?.loads[0].at).toBeNull();
    expect(insight?.loads[0].type).toBeNull();
    expect(insight?.cosmeticSides).toEqual(['front']);
    expect(insight?.goal).toBeNull();
    expect(insight?.material).toBe('PA');
    expect(dropped).toEqual(
      expect.arrayContaining([
        'loads[0]',
        'loads[1].applied_at',
        'loads[1].type',
        'cosmetic_faces',
        'suggested_goal',
      ]),
    );
  });

  it('knows the carbon-fibre blends by name and by alias', () => {
    const pick = (m: string) =>
      parseInsight({ ...SHELF_BRACKET, suggested_material: m }).insight?.material;
    expect(pick('PA-CF')).toBe('PA-CF');
    expect(pick('petg-cf')).toBe('PETG-CF');
    expect(pick('Nylon-CF')).toBe('PA-CF');
    expect(pick('PLA+')).toBe('PLA');
  });

  it('clamps a point just outside the box and caps the lists', () => {
    const { insight } = parseInsight({
      ...SHELF_BRACKET,
      loads: Array.from({ length: 5 }, () => ({
        direction: { x: 0, y: 0, z: -2 },
        applied_at: { x: -0.1, y: 1.2, z: 0.5 },
        where: '  inside\n the   hook ',
        type: 'tension',
      })),
      questions: ['a?', 'b?', 'c?', 'd?', 'a?'],
    });
    expect(insight?.loads).toHaveLength(3);
    expect(insight?.loads[0].at).toEqual([0, 1, 0.5]);
    expect(insight?.loads[0].where).toBe('inside the hook');
    expect(insight?.questions).toEqual(['a?', 'b?', 'c?']);
  });

  it('turns "unknown" into nothing without calling it an error', () => {
    const { insight, dropped } = parseInsight({
      ...SHELF_BRACKET,
      environment_guess: 'unknown',
      suggested_material: 'unknown',
    });
    expect(insight?.environment).toBeNull();
    expect(insight?.material).toBeNull();
    expect(dropped).toEqual([]);
  });

  it('gives no confidence to an answer with no name', () => {
    const { insight, dropped } = parseInsight({ ...SHELF_BRACKET, object: '   ' });
    expect(insight?.confidence).toBe(0);
    expect(insight?.loads).toHaveLength(1);
    expect(dropped).toContain('object');
  });

  it('reads JSON wrapped in a code fence or in prose', () => {
    const fenced = 'Here you go:\n```json\n' + JSON.stringify(SHELF_BRACKET) + '\n```';
    expect(parseInsight(fenced).insight?.object).toBe('wall shelf bracket');
    const prose = 'Sure. ' + JSON.stringify(SHELF_BRACKET) + ' Hope it helps.';
    expect(parseInsight(prose).insight?.object).toBe('wall shelf bracket');
  });

  it('returns nothing for garbage', () => {
    expect(parseInsight('not json').insight).toBeNull();
    expect(parseInsight(null).insight).toBeNull();
    expect(parseInsight([1, 2]).insight).toBeNull();
    expect(parseInsight({ hello: 'world' }).insight).toBeNull();
  });
});

describe('wireInsightJsonSchema', () => {
  it('describes every field, closed to extra keys', () => {
    const schema = wireInsightJsonSchema() as {
      properties: Record<string, unknown>;
      required: string[];
    };
    const keys = Object.keys(SHELF_BRACKET);
    expect(Object.keys(schema.properties).sort()).toEqual([...keys].sort());
    expect([...schema.required].sort()).toEqual([...keys].sort());
  });
});
