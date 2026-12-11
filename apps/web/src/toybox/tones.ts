import { readToken } from './variant';

/** A plastic colour in three tones, made from one token. */
export function tones(tone: number) {
  const base = readToken(`--tb-toy-${tone}`);
  return {
    fill: base,
    light: `color-mix(in oklab, ${base} 62%, white)`,
    shade: `color-mix(in oklab, ${base} 68%, ${readToken('--tb-ink')})`,
    ink: readToken('--tb-ink'),
    danger: readToken('--tb-danger'),
  };
}
