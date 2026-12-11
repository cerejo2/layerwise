/**
 * The site's background on a computer (design-system v2): a field of short beads of
 * filament, laid like a toolpath that bends as you scroll. Around the pointer they part into a
 * ring and turn to follow it, and the beads it passes heat up to the nozzle's orange, then cool
 * back to grey behind it. A click on the page sends a ring out across the field.
 *
 * Drawn in 2D, so the page keeps its one WebGL canvas per scene. It only draws while something
 * moves (the pointer, the scroll, a ring, beads still cooling) and stops when the tab is hidden.
 * Started only on a computer with motion allowed (components/Backdrop.tsx); the page is whole
 * without it.
 */

/** Pixels between beads at rest. */
const SPACING = 26;
/** The ring around the pointer: its radius and how wide its pull is. */
const RING = 116;
const BAND = 58;
/** How far inside the ring a bead is pushed out (share of the way to the ring). */
const PUSH = 0.82;
/** The field scrolls slower than the page, so it sits behind it. */
const PARALLAX = 0.28;
/** Heat steps drawn as separate strokes (one per colour). */
const STEPS = 8;
/** Share of its heat a bead keeps per frame: the cooling behind the pointer. */
const COOL = 0.955;
/** A click's ring: speed (px per ms), how long it lasts. */
const WAVE_SPEED = 0.95;
const WAVE_MS = 1100;

interface Bead {
  /** Home, in field pixels: x across the screen, y down the (scrolling) field. */
  hx: number;
  hy: number;
  /** Offset from home now, eased towards where the ring wants it. */
  ox: number;
  oy: number;
  heat: number;
}

interface Wave {
  x: number;
  y: number;
  start: number;
}

type Rgb = [number, number, number];

export function startField(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};

  let width = 0;
  let height = 0;
  let dpr = 1;
  let rows = 0;
  let beads: Bead[] = [];
  let colours: string[] = [];

  // The pointer, the ring's centre easing after it, and whether the pointer is on the page.
  let px = -1e4;
  let py = -1e4;
  let cx = -1e4;
  let cy = -1e4;
  let present = 0;
  let inside = false;
  let movedAt = 0;
  let speed = 0;
  const waves: Wave[] = [];

  let frame = 0;
  let lastScroll = window.scrollY;
  // M84 turns the motors off (firmware.ts): the field clears and waits for M17.
  let stopped = document.documentElement.dataset.motors === 'off';

  const read = (name: string, fallback: string) =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

  // Colours from the tokens: the quiet bead is the subtle foreground, the hottest the accent.
  const paint = () => {
    const probe = document.createElement('canvas').getContext('2d');
    const rgb = (css: string): Rgb => {
      if (!probe) return [128, 128, 128];
      probe.fillStyle = '#000';
      probe.fillStyle = css;
      const hex = probe.fillStyle;
      const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
      return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [128, 128, 128];
    };
    const cool = rgb(read('--lw-fg-subtle', 'grey'));
    const hot = rgb(read('--lw-accent', 'orange'));
    colours = Array.from({ length: STEPS }, (_, i) => {
      const k = i / (STEPS - 1);
      const c = cool.map((v, j) => Math.round(v + (hot[j] - v) * Math.min(1, k * 1.25)));
      const alpha = 0.16 + 0.84 * k;
      return `rgb(${c[0]} ${c[1]} ${c[2]} / ${alpha.toFixed(3)})`;
    });
  };

  const layout = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const cols = Math.ceil(width / SPACING) + 1;
    rows = Math.ceil(height / SPACING) + 2;
    beads = [];
    // A jitter that is the same on every visit: the field is a print, not noise.
    let seed = 7;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        beads.push({
          hx: (c + (r % 2) * 0.5) * SPACING + (rand() - 0.5) * SPACING * 0.5,
          hy: r * SPACING + (rand() - 0.5) * SPACING * 0.5,
          ox: 0,
          oy: 0,
          heat: 0,
        });
      }
    }
  };

  // The toolpath: a slow field of directions, the same at the same place on the page.
  const flow = (x: number, y: number) =>
    0.9 * Math.sin(x * 0.0042 + y * 0.0021) + 0.7 * Math.cos(y * 0.0051 - x * 0.0017) + Math.PI / 4;

  const draw = (now: number) => {
    frame = 0;
    const scroll = window.scrollY;
    const scrolled = scroll !== lastScroll;
    lastScroll = scroll;

    // The ring eases after the pointer, and fades in and out as the pointer comes and goes.
    cx += (px - cx) * 0.2;
    cy += (py - cy) * 0.2;
    present += ((inside ? 1 : 0) - present) * 0.12;
    const fresh = Math.max(0, 1 - (now - movedAt) / 1400);
    const stir = Math.min(1, speed / 26) * fresh;
    speed *= 0.86;

    for (let i = waves.length - 1; i >= 0; i--)
      if (now - waves[i].start > WAVE_MS) waves.splice(i, 1);

    const span = rows * SPACING;
    const shift = (((scroll * PARALLAX) % span) + span) % span;
    const paths = colours.map(() => new Path2D());
    let busy =
      scrolled || waves.length > 0 || fresh > 0 || Math.abs(present - (inside ? 1 : 0)) > 0.01;

    for (const b of beads) {
      // Where the bead sits on screen now: the field moves up slower than the page.
      let y = b.hy - shift;
      if (y < -SPACING) y += span;
      const x = b.hx;
      // The same place on the page keeps the same direction as it scrolls by.
      const worldY = y + scroll * PARALLAX;

      let a = flow(x, worldY);
      let tx = 0;
      let ty = 0;
      let warm = 0;

      const dx = x - cx;
      const dy = y - cy;
      const d = Math.hypot(dx, dy) || 1;
      if (present > 0.01 && d < RING + BAND * 3) {
        const ring = Math.exp(-(((d - RING) / BAND) ** 2)) * present;
        if (d < RING) {
          const off = (RING - d) * PUSH * present;
          tx += (dx / d) * off;
          ty += (dy / d) * off;
        }
        // Near the ring the beads turn to run round it.
        const around = Math.atan2(dy, dx) + Math.PI / 2;
        let delta = around - a;
        delta = Math.atan2(Math.sin(delta), Math.cos(delta));
        a += delta * ring;
        warm = Math.max(warm, ring * (0.45 + 0.55 * stir));
      }
      for (const w of waves) {
        const age = now - w.start;
        const radius = age * WAVE_SPEED;
        const wd = Math.hypot(x - w.x, y - w.y) || 1;
        const k = Math.exp(-(((wd - radius) / 46) ** 2)) * (1 - age / WAVE_MS);
        if (k > 0.01) {
          tx += ((x - w.x) / wd) * 22 * k;
          ty += ((y - w.y) / wd) * 22 * k;
          warm = Math.max(warm, k);
        }
      }

      b.ox += (tx - b.ox) * 0.18;
      b.oy += (ty - b.oy) * 0.18;
      b.heat = Math.max(b.heat * COOL, warm);
      if (b.heat > 0.02 || Math.abs(b.ox - tx) > 0.3 || Math.abs(b.oy - ty) > 0.3) busy = true;

      const step = Math.min(STEPS - 1, Math.floor(b.heat * STEPS));
      const len = 5 + 8 * b.heat;
      const ux = Math.cos(a) * len * 0.5;
      const uy = Math.sin(a) * len * 0.5;
      const bx = x + b.ox;
      const by = y + b.oy;
      paths[step].moveTo(bx - ux, by - uy);
      paths[step].lineTo(bx + ux, by + uy);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.7;
    paths.forEach((p, i) => {
      ctx.strokeStyle = colours[i];
      ctx.stroke(p);
    });

    if (busy && !document.hidden) frame = requestAnimationFrame(draw);
  };

  const wake = () => {
    if (!frame && !document.hidden && !stopped) frame = requestAnimationFrame(draw);
  };
  const onMotors = (e: Event) => {
    stopped = !(e as CustomEvent<boolean>).detail;
    if (stopped) {
      cancelAnimationFrame(frame);
      frame = 0;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    } else wake();
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const moved = Math.hypot(e.clientX - px, e.clientY - py);
    if (!inside) {
      // Coming back in: the ring starts where the pointer is, not where it left.
      cx = e.clientX;
      cy = e.clientY;
    } else speed = Math.max(speed, moved);
    px = e.clientX;
    py = e.clientY;
    inside = true;
    movedAt = performance.now();
    wake();
  };
  const onLeave = () => {
    inside = false;
    wake();
  };
  const onDown = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const t = e.target instanceof Element ? e.target : null;
    if (t?.closest('a, button, input, label, select, textarea, [role="button"], canvas')) return;
    waves.push({ x: e.clientX, y: e.clientY, start: performance.now() });
    if (waves.length > 4) waves.shift();
    wake();
  };
  const onResize = () => {
    layout();
    wake();
  };
  const onVisible = () => {
    if (!document.hidden) wake();
  };

  // The theme can change under the page: repaint with its colours.
  const themes = new MutationObserver(() => {
    paint();
    wake();
  });
  themes.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  paint();
  layout();
  wake();
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  window.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('scroll', wake, { passive: true });
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('lw:motors', onMotors);

  return () => {
    window.removeEventListener('lw:motors', onMotors);
    cancelAnimationFrame(frame);
    themes.disconnect();
    window.removeEventListener('pointermove', onMove);
    document.documentElement.removeEventListener('pointerleave', onLeave);
    window.removeEventListener('pointerdown', onDown);
    window.removeEventListener('scroll', wake);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisible);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };
}
