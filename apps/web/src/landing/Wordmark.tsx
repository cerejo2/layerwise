/**
 * The name, printed (landing v2): "Layerwise" across the foot of the page, every letter made of
 * layers. Point at a letter and its top layers shift sideways, the way a print's do when the belt
 * slips, then settle back. The last letter is still printing when you get here: as the foot of
 * the page comes into view the nozzle lays its last layers and moves off, and the print is done.
 * Decoration: the name is read once, from the label.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

/** Where the last letter's print stands when you arrive: a share of its height still to print. */
const LEFT_TO_PRINT = 0.42;

export function Wordmark() {
  const { t } = useTranslation();
  const word = t('app.name');
  const box = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [done, setDone] = useState(false);

  // The word spans the page's width, whatever the font's metrics.
  useEffect(() => {
    const outer = box.current;
    const inner = text.current;
    if (!outer || !inner) return;
    let last = 0;
    const fit = () => {
      const w = outer.clientWidth;
      if (!w || w === last) return;
      last = w;
      inner.style.fontSize = '100px';
      const natural = inner.scrollWidth;
      inner.style.fontSize = `${((100 * w) / natural).toFixed(2)}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(outer);
    void document.fonts?.ready.then(() => {
      last = 0;
      fit();
    });
    return () => ro.disconnect();
  }, [word]);

  // The last letter finishes printing once the foot of the page is in view.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setDone(true);
          io.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const letters = Array.from(word);
  return (
    <div ref={box} className="relative overflow-x-clip pt-6" aria-label={word} role="img">
      <div
        ref={text}
        aria-hidden="true"
        className="lw-wordmark flex w-max pb-[0.18em] leading-[0.8] font-medium tracking-[-0.06em] whitespace-nowrap select-none"
      >
        {letters.map((c, i) => {
          const last = i === letters.length - 1;
          return (
            <span
              key={i}
              className={`lw-glyph${last ? ' lw-glyph-last' : ''}`}
              data-done={last ? String(done) : undefined}
              style={
                {
                  '--lw-shift': `${i % 2 ? -1 : 1}`,
                  '--lw-left': last ? (done ? '0%' : `${LEFT_TO_PRINT * 100}%`) : '0%',
                } as CSSProperties
              }
            >
              <span className="lw-glyph-base">{c}</span>
              <span className="lw-glyph-top">{c}</span>
              {last && <span className="lw-glyph-nozzle" />}
            </span>
          );
        })}
      </div>
      <p
        className={`mt-3 text-right font-mono text-xs text-fg-subtle transition-opacity duration-500 ${done ? 'opacity-100' : 'opacity-0'}`}
      >
        {t('landing.wordmark.done')}
      </p>
    </div>
  );
}
