/**
 * The page's motion, loaded after first paint: Lenis smooths the scroll, ScrollTrigger tells the
 * scene how far each part of the story has come, and the pointer drives the lamp, the heavy type
 * and the turn of the bed. Gone on unmount; never started with reduced motion.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import { director } from './director';
import { finePointer } from './variant';

gsap.registerPlugin(ScrollTrigger, SplitText);

export function startMolten(
  root: HTMLElement,
  onScrollTo: (fn: (y: number) => void) => void,
): () => void {
  const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.9 });
  lenis.on('scroll', ScrollTrigger.update);
  const tick = (time: number) => lenis.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);
  onScrollTo((y) => lenis.scrollTo(y, { duration: 1.6 }));

  const ctx = gsap.context(() => {
    const track = (
      selector: string,
      key: 'hero' | 'study' | 'final',
      start = 'top top',
      end = 'bottom bottom',
    ) => {
      const el = root.querySelector(selector);
      if (!el) return;
      ScrollTrigger.create({
        trigger: el,
        start,
        end,
        scrub: true,
        onUpdate: (self) => {
          director[key] = self.progress;
        },
      });
    };
    track('[data-mo="hero"]', 'hero', 'top top', 'bottom top');
    track('[data-mo="study"]', 'study');
    track('[data-mo="final"]', 'final', 'top 70%', 'bottom bottom');
    const ring = root.querySelector('[data-mo="ring"]');
    if (ring) {
      ScrollTrigger.create({
        trigger: ring,
        start: 'top 55%',
        end: 'bottom top',
        scrub: true,
        onUpdate: (self) => {
          director.ring = self.progress * 2;
        },
      });
    }

    // Headlines rise layer by layer, in steps, the way a print grows.
    root.querySelectorAll<HTMLElement>('[data-mo-rise]').forEach((el) => {
      const split = SplitText.create(el, { type: 'lines', mask: 'lines', aria: 'auto' });
      gsap.from(split.lines, {
        yPercent: 105,
        duration: 1.1,
        ease: 'steps(9)',
        stagger: 0.12,
        scrollTrigger: { trigger: el, start: 'top 85%' },
      });
    });

    // The privacy sentence: each word comes out hot and cools as you read on.
    root.querySelectorAll<HTMLElement>('[data-mo-cool] [data-word]').forEach((w, i, all) => {
      gsap.fromTo(
        w,
        { color: 'var(--mo-hot)', opacity: 0.25 },
        {
          color: 'var(--mo-fg)',
          opacity: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: w.closest('[data-mo-cool]'),
            start: () => `top+=${(i / all.length) * 60}% 80%`,
            end: () => `top+=${(i / all.length) * 60 + 20}% 40%`,
            scrub: true,
          },
        },
      );
    });
  }, root);

  // Heavy type that leans towards the pointer: letters near it widen and thicken.
  const letters = Array.from(root.querySelectorAll<HTMLElement>('[data-mo-press] .mo-ch'));
  let boxes: { el: HTMLElement; x: number; y: number }[] = [];
  const measure = () => {
    boxes = letters.map((el) => {
      const r = el.getBoundingClientRect();
      return { el, x: r.left + r.width / 2, y: r.top + r.height / 2 + window.scrollY };
    });
  };
  measure();
  window.addEventListener('resize', measure);

  let dragging = false;
  let lastX = 0;
  let lastT = 0;
  const interactive = (t: EventTarget | null) =>
    t instanceof Element &&
    !!t.closest('a, button, input, select, textarea, label, [role="button"]');

  const move = (e: PointerEvent) => {
    director.px = (e.clientX / window.innerWidth) * 2 - 1;
    director.py = -((e.clientY / window.innerHeight) * 2 - 1);
    if (dragging) {
      const now = performance.now();
      const dx = e.clientX - lastX;
      director.spin += dx * 0.008;
      director.spinVelocity = (dx * 0.008) / Math.max(0.008, (now - lastT) / 1000);
      lastX = e.clientX;
      lastT = now;
    }
    if (finePointer() && boxes.length) {
      const y = e.clientY + window.scrollY;
      for (const b of boxes) {
        const d = Math.hypot(b.x - e.clientX, b.y - y);
        const k = Math.max(0, 1 - d / 260);
        // The nozzle presses the type: letters under it squeeze and thin out.
        b.el.style.setProperty('--wdth', String(Math.round(125 - 58 * k)));
        b.el.style.setProperty('--wght', String(Math.round(800 - 560 * k)));
      }
    }
  };
  const down = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || interactive(e.target)) return;
    dragging = true;
    lastX = e.clientX;
    lastT = performance.now();
    document.documentElement.classList.add('mo-dragging');
  };
  const up = () => {
    dragging = false;
    document.documentElement.classList.remove('mo-dragging');
  };
  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('pointerdown', down);
  window.addEventListener('pointerup', up);
  window.addEventListener('blur', up);
  const fonts = document.fonts?.ready.then(() => {
    measure();
    ScrollTrigger.refresh();
  });
  void fonts;

  return () => {
    ctx.revert();
    gsap.ticker.remove(tick);
    lenis.destroy();
    window.removeEventListener('resize', measure);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerdown', down);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('blur', up);
    document.documentElement.classList.remove('mo-dragging');
  };
}
