/**
 * The page's scroll, loaded after first paint: Lenis smooths it and ScrollTrigger tells the
 * director how far the first screen and the story have come. Never started with reduced motion.
 */
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';

gsap.registerPlugin(ScrollTrigger, SplitText);

export interface ScrollHooks {
  onHero: (p: number) => void;
  onStory: (p: number) => void;
  /** Your turn's section, from its top entering the screen to its bottom leaving it. */
  onPlay: (p: number) => void;
  onAfter: (p: number) => void;
  onScrollTo: (fn: (y: number) => void) => void;
}

export function startSnapMotion(root: HTMLElement, hooks: ScrollHooks): () => void {
  const lenis = new Lenis({ lerp: 0.1, wheelMultiplier: 0.85 });
  lenis.on('scroll', ScrollTrigger.update);
  const tick = (time: number) => lenis.raf(time * 1000);
  gsap.ticker.add(tick);
  gsap.ticker.lagSmoothing(0);
  hooks.onScrollTo((y) => lenis.scrollTo(y, { duration: 1.4 }));

  const ctx = gsap.context(() => {
    const at = (sel: string) => root.querySelector(sel);
    const hero = at('[data-sn="hero"]');
    const story = at('[data-sn="story"]');
    const play = at('[data-sn="play"]');
    const after = at('[data-sn="after"]');
    if (hero)
      ScrollTrigger.create({
        trigger: hero,
        start: 'top top',
        end: 'bottom top',
        onUpdate: (s) => hooks.onHero(s.progress),
      });
    if (story)
      ScrollTrigger.create({
        trigger: story,
        start: 'top top',
        end: 'bottom bottom',
        onUpdate: (s) => hooks.onStory(s.progress),
      });
    if (play)
      ScrollTrigger.create({
        trigger: play,
        start: 'top bottom',
        end: 'bottom top',
        onUpdate: (s) => hooks.onPlay(s.progress),
      });
    if (after)
      ScrollTrigger.create({
        trigger: after,
        start: 'top bottom',
        end: 'top 30%',
        onUpdate: (s) => hooks.onAfter(s.progress),
      });

    // Headlines lay down in layers, from the bottom up, the way they'd print.
    root.querySelectorAll<HTMLElement>('[data-sn-rise]').forEach((el) => {
      const split = SplitText.create(el, { type: 'lines', mask: 'lines', aria: 'auto' });
      gsap.from(split.lines, {
        yPercent: 100,
        duration: 0.9,
        ease: 'steps(7)',
        stagger: { each: 0.1, from: 'end' },
        scrollTrigger: { trigger: el, start: 'top 85%' },
      });
    });
  }, root);

  return () => {
    ctx.revert();
    gsap.ticker.remove(tick);
    lenis.destroy();
  };
}
