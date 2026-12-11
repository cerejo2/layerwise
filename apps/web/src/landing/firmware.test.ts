import { describe, expect, it } from 'vitest';
import { createConsole, type Command } from './firmware';

const type = (keys: string[]): (Command | null)[] => {
  const c = createConsole();
  return keys.map((k) => c.key(k));
};
const last = (keys: string[]) => type(keys).filter(Boolean).at(-1) ?? null;
const chars = (s: string) => Array.from(s);

describe('the landing page’s G-code', () => {
  it('homes, turns the motors off and on, beeps and tells what it knows', () => {
    expect(last(chars('g28'))).toEqual({ kind: 'home' });
    expect(last(chars('M84'))).toEqual({ kind: 'motors', on: false });
    expect(last(chars('m18'))).toEqual({ kind: 'motors', on: false });
    expect(last(chars('M17'))).toEqual({ kind: 'motors', on: true });
    expect(last(chars('M300'))).toEqual({ kind: 'beep' });
    expect(last(chars('M115'))).toEqual({ kind: 'firmware' });
  });

  it('takes a message after M117 until Enter, and Escape drops it', () => {
    expect(last([...chars('M117 Ola mundo'), 'Enter'])).toEqual({
      kind: 'message',
      text: 'Ola mundo',
    });
    expect(last([...chars('M117 Ola'), 'Escape', 'Enter'])).toBeNull();
    expect(last([...chars('M117 Olaa'), 'Backspace', 'Enter'])).toEqual({
      kind: 'message',
      text: 'Ola',
    });
  });

  it('does not mistake one command for another', () => {
    expect(type(chars('M117')).some(Boolean)).toBe(false);
    expect(last(chars('xyzG2'))).toBeNull();
  });

  it('reprints the page on the Konami code', () => {
    const konami = [
      'ArrowUp',
      'ArrowUp',
      'ArrowDown',
      'ArrowDown',
      'ArrowLeft',
      'ArrowRight',
      'ArrowLeft',
      'ArrowRight',
      'b',
      'a',
    ];
    expect(last(konami)).toEqual({ kind: 'reprint' });
    expect(last(['ArrowUp', ...konami])).toEqual({ kind: 'reprint' });
  });
});
