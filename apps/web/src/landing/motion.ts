/**
 * The landing page's motion (WORKFLOW §5.5: GSAP, Lenis), loaded on its own after the page has
 * painted and never by the tool. Lenis smooths the scroll and runs on GSAP's ticker; one
 * ScrollTrigger turns the story's scroll into `progress` (the 3D and the readouts follow it) and
 * scrubs the crossfades between its steps; the sections below rise in once; the privacy note's
 * words come out of the blur as it scrolls past (adapted from React Bits' ScrollReveal); section
 * titles print in, layer by layer (SplitText).
 * Everything sits in gsap.matchMedia: with reduced motion none of it runs and the page is still.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';
import type { StoryProgress } from './progress';
import { HERO_OUT, STEPS, TURNS } from './timeline';

gsap.registerPlugin(ScrollTrigger, SplitText);

const FADE = 0.035;

export function startLanding(
  root: HTMLElement,
  progress: StoryProgress,
  setScrollTo: (fn: (y: number) => void) => void,
): () => void {
  const mm = gsap.matchMedia();
  mm.add('(prefers-reduced-motion: no-preference)', () => {
    const lenis = new Lenis({ autoRaf: false });
    lenis.on('scroll', ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    setScrollTo((y) => lenis.scrollTo(y, { duration: 1.6 }));

    const q = gsap.utils.selector(root);
    const storyEl = q('[data-story]')[0];
    if (storyEl) {
      const tl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: {
          trigger: storyEl,
          start: 'top top',
          end: 'bottom bottom',
          scrub: true,
          onUpdate: (self) => progress.set(self.progress),
        },
      });
      tl.set({}, {}, 1);
      // The headline only fades, so it stays the page's heading for a screen reader; the
      // buttons are hidden too, so the keyboard can't land on them while they're gone.
      const heroOut = { y: -28, duration: HERO_OUT.to - HERO_OUT.from };
      tl.to(q('h1[data-hero]'), { opacity: 0, ...heroOut }, HERO_OUT.from);
      tl.to(q('div[data-hero]'), { autoAlpha: 0, ...heroOut }, HERO_OUT.from);
      tl.fromTo(
        q('[data-meta].opacity-0'),
        { autoAlpha: 0 },
        { autoAlpha: 1, duration: FADE },
        STEPS[0].from,
      );
      tl.fromTo(
        q('[data-readouts]'),
        { opacity: 0, y: 16 },
        { opacity: 1, y: 0, duration: FADE },
        STEPS[0].from,
      );
      STEPS.forEach((s, i) => {
        const step = q(`[data-step="${i}"]`);
        tl.fromTo(step, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: FADE }, s.from);
        if (i < STEPS.length - 1) tl.to(step, { opacity: 0, y: -24, duration: FADE }, s.to - FADE);
      });
      const [now0, now1] = [q('[data-now="0"]'), q('[data-now="1"]')];
      tl.fromTo(now0, { opacity: 0 }, { opacity: 1, duration: FADE }, TURNS[0].from + 0.02);
      tl.to(now0, { opacity: 0, duration: FADE }, TURNS[1].from);
      tl.fromTo(now1, { opacity: 0 }, { opacity: 1, duration: FADE }, TURNS[1].from + FADE);
      tl.fromTo(q('[data-bar]'), { scaleX: 0 }, { scaleX: 1, duration: 1 }, 0);
      progress.set(tl.scrollTrigger?.progress ?? 0);
    }

    // The sections below: each group rises in once, as it comes into view. Opacity only, not
    // visibility, so a link in a group still waiting is in the keyboard's order: tabbing to it
    // scrolls it into view, and that plays the rise.
    for (const group of q('[data-rise]')) {
      gsap.from(group.querySelectorAll('[data-rise-item]'), {
        y: 28,
        opacity: 0,
        duration: 0.9,
        ease: 'expo.out',
        stagger: 0.09,
        scrollTrigger: { trigger: group, start: 'top 85%', once: true },
      });
    }

    // Section titles print in as they come into view: line by line, each from the bottom in ten
    // layers, the newest layer hot (index.css → .lw-line), then cooling.
    for (const el of q('[data-print]')) {
      SplitText.create(el, {
        type: 'lines',
        linesClass: 'lw-line',
        autoSplit: true,
        aria: 'auto',
        onSplit(self) {
          return gsap
            .timeline({ scrollTrigger: { trigger: el, start: 'top 88%', once: true } })
            .fromTo(
              self.lines,
              { '--lw-print': '130%', '--lw-hot': 1 },
              { '--lw-print': '0%', ease: 'steps(10)', duration: 0.8, stagger: 0.22 },
            )
            .to(self.lines, { '--lw-hot': 0, duration: 0.35, stagger: 0.22 }, '>-0.25');
        },
      });
    }

    // Lines that print round a part (the walls round the privacy note, the skirt round the drop
    // zone) are drawn as they come into view, the outer ones first.
    for (const el of q('[data-walls], [data-skirt]')) {
      gsap.fromTo(
        el.querySelectorAll('rect'),
        { strokeDasharray: 1, strokeDashoffset: 1 },
        {
          strokeDashoffset: 0,
          duration: 1.1,
          ease: 'power2.inOut',
          stagger: 0.14,
          scrollTrigger: { trigger: el, start: 'top 82%', once: true },
          onComplete() {
            for (const r of el.querySelectorAll('rect')) {
              r.style.removeProperty('stroke-dasharray');
              r.style.removeProperty('stroke-dashoffset');
            }
          },
        },
      );
    }

    // The privacy note, word by word out of a blur, at the pace of the scroll.
    for (const el of q('[data-reveal]')) {
      const pieces = Array.from(el.querySelectorAll<HTMLElement>('[data-piece]'));
      const state = { p: 0 };
      const span = 0.5;
      const gap = 0.05;
      const total = span + (pieces.length - 1) * gap;
      // The words dim only as the sentence reaches the screen, so until then (and for a page
      // checker reading the whole page) they're at full contrast.
      let armed = false;
      const render = () => {
        if (!armed) return;
        const at = state.p * total;
        pieces.forEach((piece, i) => {
          const t = Math.min(1, Math.max(0, (at - i * gap) / span));
          piece.style.opacity = t >= 1 ? '' : (0.12 + 0.88 * t).toFixed(3);
          piece.style.filter = t >= 1 ? '' : `blur(${(4 * (1 - t)).toFixed(2)}px)`;
        });
      };
      ScrollTrigger.create({
        trigger: el,
        start: 'top bottom',
        onEnter: () => {
          armed = true;
          render();
        },
        onLeaveBack: () => {
          armed = false;
          for (const piece of pieces) {
            piece.style.opacity = '';
            piece.style.filter = '';
          }
        },
      });
      gsap.to(state, {
        p: 1,
        ease: 'none',
        onUpdate: render,
        scrollTrigger: { trigger: el, start: 'top 85%', end: 'bottom 45%', scrub: true },
      });
    }

    return () => {
      gsap.ticker.remove(tick);
      gsap.ticker.lagSmoothing(500, 33);
      lenis.destroy();
      setScrollTo((y) => window.scrollTo({ top: y }));
      for (const el of q('[data-piece]')) {
        el.style.opacity = '';
        el.style.filter = '';
      }
    };
  });
  return () => mm.revert();
}
