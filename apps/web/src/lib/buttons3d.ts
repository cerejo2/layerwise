/**
 * Buttons and cards on a computer (design-system v2): the slab leans towards the pointer, slides
 * a little after it (buttons only) and catches the light where it is. One listener for the whole
 * page; the button or card under the pointer gets six CSS variables (index.css → .lw-btn,
 * .lw-card) and loses them when the pointer leaves. Nothing runs on a touch screen or with
 * reduced motion.
 */

/** Degrees the slab leans at its edges, and pixels it slides after the pointer; cards less. */
const BUTTON = { tiltX: 10, tiltY: 14, slideX: 6, slideY: 4 };
const CARD = { tiltX: 4, tiltY: 6, slideX: 0, slideY: 0 };

const PROPS = ['--lw-rx', '--lw-ry', '--lw-mx', '--lw-my', '--lw-px', '--lw-py'] as const;

/** A page's main call ([data-magnet]) starts leaning out to the pointer this far away, in px. */
const MAGNET_ZONE = 70;
const MAGNET_PULL = 0.22;
const MAGNET_MAX = 14;

export function installButtons3d(): () => void {
  const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!fine.matches || calm.matches) return () => {};

  let current: HTMLElement | null = null;
  const pulled = new Set<HTMLElement>();
  let last: PointerEvent | null = null;
  let frame = 0;

  const release = (el: HTMLElement) => {
    for (const p of PROPS) el.style.removeProperty(p);
  };

  const update = () => {
    frame = 0;
    const e = last;
    if (!e) return;
    // M84 on the landing page turns the motors off: nothing leans until M17.
    if (document.documentElement.dataset.motors === 'off') {
      if (current) release(current);
      current = null;
      return;
    }
    const hit =
      e.target instanceof Element ? e.target.closest<HTMLElement>('.lw-btn, .lw-card') : null;
    const button = hit && !hit.matches(':disabled, [aria-disabled="true"]') ? hit : null;
    if (button !== current) {
      if (current) release(current);
      current = button;
    }
    // The page's main calls lean out to the pointer before it reaches them.
    for (const el of document.querySelectorAll<HTMLElement>('[data-magnet]')) {
      if (el === button) continue;
      const r = el.getBoundingClientRect();
      const mx = parseFloat(el.style.getPropertyValue('--lw-mx')) || 0;
      const my = parseFloat(el.style.getPropertyValue('--lw-my')) || 0;
      const cx = r.left - mx + r.width / 2;
      const cy = r.top - my + r.height / 2;
      const dx = e.clientX - cx;
      const dy = e.clientY - cy;
      const near =
        Math.abs(dx) < r.width / 2 + MAGNET_ZONE && Math.abs(dy) < r.height / 2 + MAGNET_ZONE;
      if (near) {
        const pull = (d: number) => Math.max(-MAGNET_MAX, Math.min(MAGNET_MAX, d * MAGNET_PULL));
        el.style.setProperty('--lw-mx', `${pull(dx).toFixed(2)}px`);
        el.style.setProperty('--lw-my', `${pull(dy).toFixed(2)}px`);
        pulled.add(el);
      } else if (pulled.has(el)) {
        release(el);
        pulled.delete(el);
      }
    }
    if (!button) return;
    // The box as laid out: the slide moved it, so take that back out before measuring.
    const r = button.getBoundingClientRect();
    const mx = parseFloat(button.style.getPropertyValue('--lw-mx')) || 0;
    const my = parseFloat(button.style.getPropertyValue('--lw-my')) || 0;
    const u = Math.min(0.5, Math.max(-0.5, (e.clientX - (r.left - mx)) / r.width - 0.5));
    const v = Math.min(0.5, Math.max(-0.5, (e.clientY - (r.top - my)) / r.height - 0.5));
    const k = button.classList.contains('lw-card') ? CARD : BUTTON;
    const s = button.style;
    s.setProperty('--lw-ry', `${(u * k.tiltY).toFixed(2)}deg`);
    s.setProperty('--lw-rx', `${(-v * k.tiltX).toFixed(2)}deg`);
    s.setProperty('--lw-mx', `${(u * k.slideX).toFixed(2)}px`);
    s.setProperty('--lw-my', `${(v * k.slideY).toFixed(2)}px`);
    s.setProperty('--lw-px', `${((u + 0.5) * 100).toFixed(1)}%`);
    s.setProperty('--lw-py', `${((v + 0.5) * 100).toFixed(1)}%`);
  };

  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    last = e;
    if (!frame) frame = requestAnimationFrame(update);
  };
  const away = () => {
    last = null;
    if (current) release(current);
    current = null;
    for (const el of pulled) release(el);
    pulled.clear();
  };

  document.addEventListener('pointermove', move, { passive: true });
  document.documentElement.addEventListener('pointerleave', away);
  window.addEventListener('blur', away);
  return () => {
    cancelAnimationFrame(frame);
    document.removeEventListener('pointermove', move);
    document.documentElement.removeEventListener('pointerleave', away);
    window.removeEventListener('blur', away);
    away();
  };
}
