/**
 * The printer's display (landing v2, an easter egg on a computer): type G-code anywhere on the
 * page (firmware.ts) and this little screen in the corner answers, the way a printer's does.
 * G28 takes you home, M84 stops what moves by itself and M17 starts it again, M300 beeps,
 * M117 shows your message, M115 says what it knows, and the Konami code reprints the page.
 */
import { useEffect, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { createConsole, MOTORS_EVENT } from './firmware';

function setMotors(on: boolean) {
  document.documentElement.dataset.motors = on ? 'on' : 'off';
  window.dispatchEvent(new CustomEvent(MOTORS_EVENT, { detail: on }));
}

/** M300: the three rising beeps a printer makes when a print is done. */
function beep() {
  const Ctx = window.AudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  const now = ctx.currentTime;
  [880, 1175, 1568].forEach((f, i) => {
    const at = now + i * 0.14;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = f;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.045, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
    osc.connect(gain).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + 0.13);
  });
  window.setTimeout(() => void ctx.close(), 900);
}

export function PrinterDisplay({ scrollTo }: { scrollTo: RefObject<(y: number) => void> }) {
  const { t } = useTranslation();
  const [line, setLine] = useState<string | null>(null);
  const [typing, setTyping] = useState<string | null>(null);
  const [reprints, setReprints] = useState(0);

  useEffect(() => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const console_ = createConsole();
    let timer = 0;
    const show = (text: string, ms = 3400) => {
      setLine(text);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLine(null), ms);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const cmd = console_.key(e.key);
      setTyping(console_.typing());
      if (!cmd) return;
      switch (cmd.kind) {
        case 'home':
          scrollTo.current(0);
          show(t('landing.gcode.home'));
          break;
        case 'motors':
          setMotors(cmd.on);
          show(t(cmd.on ? 'landing.gcode.on' : 'landing.gcode.off'));
          break;
        case 'beep':
          beep();
          show(t('landing.gcode.beep'));
          break;
        case 'message':
          show(cmd.text, 5200);
          break;
        case 'firmware':
          show(t('landing.gcode.firmware'), 7600);
          break;
        case 'reprint':
          setReprints((n) => n + 1);
          show(t('landing.gcode.reprint'));
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(timer);
    };
  }, [scrollTo, t]);

  // The page's motors start on, and are on again when you leave it.
  useEffect(() => () => setMotors(true), []);

  const text = typing !== null ? `M117 ${typing}` : line;
  return (
    <>
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-none fixed bottom-5 left-5 z-40 transition-opacity duration-200 ${text ? 'opacity-100' : 'opacity-0'}`}
      >
        {text && (
          <p className="flex max-w-[26rem] items-center gap-2.5 rounded-md border border-border-strong bg-surface px-3 py-2 font-mono text-xs text-fg">
            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-accent" />
            <span className="text-pretty">
              {text}
              {typing !== null && <span className="lw-caret">▌</span>}
            </span>
          </p>
        )}
      </div>
      {reprints > 0 && <Reprint key={reprints} />}
    </>
  );
}

/** The Konami code: the page prints again, from the bed up, the nozzle's line at the edge. */
function Reprint() {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setGone(true), 2200);
    return () => window.clearTimeout(id);
  }, []);
  if (gone) return null;
  return (
    <>
      <div aria-hidden="true" className="lw-reprint-page pointer-events-none fixed inset-0 z-50" />
      <div
        aria-hidden="true"
        className="lw-reprint-nozzle pointer-events-none fixed inset-x-0 z-50"
      />
    </>
  );
}
