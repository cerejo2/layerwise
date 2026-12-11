/**
 * The page as a print (landing v2): a rail on the right edge counts the layers as you scroll, one
 * 0.2 mm layer per LAYER_PX of page, the way a printer's screen counts them, and marks where each
 * section starts ([data-rail] on the section, its name in data-rail-label). The nozzle on the
 * rail is where you are; a mark takes you to its section. On wide screens only.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

/** Page pixels per printed layer. */
const LAYER_PX = 24;

interface Mark {
  id: string;
  label: string;
  /** Where the section starts, as a share of the page's scroll. */
  at: number;
  top: number;
}

export function ZRail({ scrollTo }: { scrollTo: RefObject<(y: number) => void> }) {
  const { t, i18n } = useTranslation();
  const [marks, setMarks] = useState<Mark[]>([]);
  const [total, setTotal] = useState(1);
  const nozzle = useRef<HTMLDivElement>(null);
  const count = useRef<HTMLSpanElement>(null);
  const rail = useRef<HTMLDivElement>(null);

  // Where the sections are: measured again whenever the page changes size.
  useEffect(() => {
    const measure = () => {
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      setTotal(Math.max(1, Math.round(max / LAYER_PX)));
      setMarks(
        Array.from(document.querySelectorAll<HTMLElement>('[data-rail]')).map((el) => {
          const top = el.getBoundingClientRect().top + window.scrollY;
          return {
            id: el.dataset.rail ?? '',
            label: el.dataset.railLabel ?? '',
            at: Math.min(1, top / max),
            top,
          };
        }),
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    return () => ro.disconnect();
  }, [i18n.resolvedLanguage]);

  // The nozzle follows the scroll, written straight into the page.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, window.scrollY / max));
      const h = rail.current?.clientHeight ?? 0;
      if (nozzle.current) nozzle.current.style.transform = `translateY(${(p * h).toFixed(1)}px)`;
      if (count.current) count.current.textContent = String(Math.round(p * total));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [total]);

  return (
    <nav
      aria-label={t('landing.rail.label')}
      className="fixed top-1/2 right-5 z-30 hidden h-[56vh] -translate-y-1/2 wide:block"
    >
      <div ref={rail} className="relative h-full w-px bg-border">
        {marks.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => scrollTo.current(m.top + 1)}
            className="group absolute right-0 flex h-6 -translate-y-1/2 cursor-pointer items-center"
            style={{ top: `${(m.at * 100).toFixed(2)}%` }}
          >
            <span className="pointer-events-none absolute right-5 rounded-md border border-border bg-surface px-2 py-0.5 text-xs whitespace-nowrap text-fg opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
              {m.label}
            </span>
            <span className="block h-px w-3 translate-x-[5.5px] bg-fg-subtle transition-colors duration-150 group-hover:bg-fg" />
            <span className="sr-only">{m.label}</span>
          </button>
        ))}
        {/* The nozzle, and the layer it is printing. */}
        <div
          ref={nozzle}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 flex translate-x-[3.5px] items-center gap-2"
        >
          <span className="font-mono text-[11px] whitespace-nowrap text-fg-subtle tabular">
            <span ref={count}>0</span>
            {` / ${total}`}
          </span>
          <span className="block h-2.5 w-2 -translate-y-1/2 rounded-[2px] bg-accent" />
        </div>
      </div>
    </nav>
  );
}
