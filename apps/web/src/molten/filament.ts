/**
 * The pointer is the nozzle: on a computer it lays a bead of plastic that comes out white-hot and
 * cools to the plastic's colour as it goes, then fades. A 2D canvas between the 3D scene and the
 * words, so the bead runs under the text, never over it.
 */
import { readToken } from './variant';

interface Bead {
  x: number;
  y: number;
  t: number;
}

const LIFE = 1400; // ms

export function startFilament(canvas: HTMLCanvasElement): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  const beads: Bead[] = [];
  let colours = read();
  let raf = 0;
  let dpr = 1;

  function read() {
    return {
      hot: readToken('--mo-hot'),
      core: readToken('--mo-core'),
      plastic: readToken('--mo-plastic'),
    };
  }

  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(window.innerWidth * dpr);
    canvas.height = Math.round(window.innerHeight * dpr);
  };
  resize();

  const move = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const last = beads[beads.length - 1];
    const now = performance.now();
    if (last) {
      // Fill long jumps so the bead stays continuous.
      const dx = e.clientX - last.x;
      const dy = e.clientY - last.y;
      const n = Math.min(12, Math.floor(Math.hypot(dx, dy) / 10));
      for (let i = 1; i < n; i++)
        beads.push({ x: last.x + (dx * i) / n, y: last.y + (dy * i) / n, t: now });
    }
    beads.push({ x: e.clientX, y: e.clientY, t: now });
    if (beads.length > 400) beads.splice(0, beads.length - 400);
  };

  const mix = (a: string, b: string, k: number) =>
    `color-mix(in oklab, ${a} ${Math.round((1 - k) * 100)}%, ${b})`;

  const frame = () => {
    raf = requestAnimationFrame(frame);
    const now = performance.now();
    while (beads.length && now - beads[0].t > LIFE) beads.shift();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < beads.length; i++) {
      const a = beads[i - 1];
      const b = beads[i];
      const age = (now - b.t) / LIFE;
      const colour =
        age < 0.12
          ? mix(colours.core, colours.hot, age / 0.12)
          : mix(colours.hot, colours.plastic, Math.min(1, (age - 0.12) / 0.4));
      ctx.globalAlpha = Math.max(0, 1 - Math.pow(age, 2.2));
      ctx.strokeStyle = colour;
      ctx.lineWidth = 3.4 - age * 1.4;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  };
  frame();

  const recolour = new MutationObserver(() => {
    colours = read();
  });
  recolour.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-variant'],
  });
  window.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('resize', resize);
  return () => {
    cancelAnimationFrame(raf);
    recolour.disconnect();
    window.removeEventListener('pointermove', move);
    window.removeEventListener('resize', resize);
  };
}
