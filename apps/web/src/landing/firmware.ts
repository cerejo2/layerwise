/**
 * The landing page speaks a little G-code (landing v2, an easter egg on a computer): type a
 * command anywhere on the page, the way you would at a printer's console, and the page answers
 * as a printer would. Pure: keys in, commands out; PrinterDisplay.tsx does what they say.
 *
 *   G28        home: back to the top of the page
 *   M84 / M18  motors off: the page stops moving
 *   M17        motors on again
 *   M300       the beep a printer makes when it's done
 *   M117 text  a message on the display, Enter to send
 *   M115       what this firmware knows
 *   ↑↑↓↓←→←→BA reprint the page
 */

export type Command =
  | { kind: 'home' }
  | { kind: 'motors'; on: boolean }
  | { kind: 'beep' }
  | { kind: 'message'; text: string }
  | { kind: 'firmware' }
  | { kind: 'reprint' };

const KONAMI = [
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

/** The longest message M117 takes, as a printer's display line. */
export const MESSAGE_MAX = 40;

export interface Console {
  /** One key (a KeyboardEvent's `key`); the command it completes, if any. */
  key(key: string): Command | null;
  /** What M117 has collected so far, while a message is being typed. */
  typing(): string | null;
}

export function createConsole(): Console {
  let line = '';
  let message: string | null = null;
  let konami = 0;

  return {
    typing: () => message,
    key(key) {
      // The Konami code, alongside whatever else is being typed. A third ↑ after ↑↑ still leaves
      // ↑↑ typed, so the code can start over from there.
      if (key.toLowerCase() === KONAMI[konami].toLowerCase()) konami += 1;
      else if (key === KONAMI[0]) konami = konami === 2 ? 2 : 1;
      else konami = 0;
      if (konami === KONAMI.length) {
        konami = 0;
        line = '';
        message = null;
        return { kind: 'reprint' };
      }

      if (message !== null) {
        if (key === 'Enter') {
          const text = message.trim();
          message = null;
          line = '';
          return text ? { kind: 'message', text } : null;
        }
        if (key === 'Escape') {
          message = null;
          line = '';
          return null;
        }
        if (key === 'Backspace') message = message.slice(0, -1);
        else if (key.length === 1 && message.length < MESSAGE_MAX) message += key;
        return null;
      }

      if (key.length !== 1) {
        if (key === 'Enter' || key === 'Escape') line = '';
        return null;
      }
      line = (line + key.toUpperCase()).slice(-8);
      if (line.endsWith('M117 ')) {
        message = '';
        line = '';
        return null;
      }
      const done = (cmd: Command) => {
        line = '';
        return cmd;
      };
      if (line.endsWith('G28')) return done({ kind: 'home' });
      if (line.endsWith('M84') || line.endsWith('M18')) return done({ kind: 'motors', on: false });
      if (line.endsWith('M17')) return done({ kind: 'motors', on: true });
      if (line.endsWith('M300')) return done({ kind: 'beep' });
      if (line.endsWith('M115')) return done({ kind: 'firmware' });
      return null;
    },
  };
}

/** The page's motors, for the parts that move by themselves (the field, the buttons). */
export const MOTORS_EVENT = 'lw:motors';
export const motorsOn = (): boolean => document.documentElement.dataset.motors !== 'off';
