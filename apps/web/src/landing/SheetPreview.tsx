/**
 * What a setting looks like in the print (landing v2): the settings sheet's preview, the way a
 * slicer's preview would show it. Point at a row and its drawing prints in: the layers at their
 * height, the walls, the gyroid at the infill I chose, the arm with no support under it, the
 * nozzle at its temperature, the bed at its own. Decoration beside the numbers, which stay in the
 * rows: hidden from screen readers.
 */
import type { SheetKind } from './sheet';

export function SheetPreview({
  kind,
  walls,
  infill,
}: {
  kind: SheetKind;
  walls: number;
  /** Infill, % */
  infill: number;
}) {
  return (
    <svg
      viewBox="0 0 320 120"
      aria-hidden="true"
      className="block h-auto w-full rounded-lg bg-viewport text-fg-subtle"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g key={kind} className="lw-print-once">
        {kind === 'layerHeight' && <Layers />}
        {kind === 'walls' && <Walls count={walls} />}
        {kind === 'infill' && <Gyroid infill={infill} />}
        {kind === 'supports' && <NoSupport />}
        {kind === 'nozzleTemp' && <Nozzle />}
        {kind === 'bedTemp' && <BedHeat />}
      </g>
    </svg>
  );
}

/** The part's outline in the preview: a cross-section, as a slicer cuts it. */
const OUTLINE = { x: 70, y: 18, w: 180, h: 84, r: 10 };

function Outline({ strong = false }: { strong?: boolean }) {
  const o = OUTLINE;
  return (
    <rect
      x={o.x}
      y={o.y}
      width={o.w}
      height={o.h}
      rx={o.r}
      stroke={strong ? 'var(--lw-fg)' : 'currentColor'}
      strokeWidth="1.5"
    />
  );
}

function Layers() {
  const o = OUTLINE;
  const lines = Array.from({ length: 13 }, (_, i) => o.y + 6 + i * 6);
  return (
    <>
      <Outline />
      {lines.map((y, i) => (
        <path
          key={y}
          d={`M${o.x + 4} ${y}H${o.x + o.w - 4}`}
          stroke={i === lines.length - 1 ? 'var(--lw-accent)' : 'var(--lw-fg)'}
          strokeWidth="1.4"
          opacity={i === lines.length - 1 ? 1 : 0.55}
        />
      ))}
    </>
  );
}

function Walls({ count }: { count: number }) {
  const o = OUTLINE;
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <rect
          key={i}
          x={o.x + i * 5}
          y={o.y + i * 5}
          width={o.w - i * 10}
          height={o.h - i * 10}
          rx={Math.max(2, o.r - i * 2)}
          stroke={i === count - 1 ? 'var(--lw-accent)' : 'var(--lw-fg)'}
          strokeWidth="1.4"
          opacity={i === count - 1 ? 1 : 0.7}
        />
      ))}
    </>
  );
}

/** A gyroid as a slicer lays it, two layers seen from above: waves one way, then the other. */
function Gyroid({ infill }: { infill: number }) {
  const o = OUTLINE;
  const pitch = Math.max(7, 300 / Math.max(5, infill));
  const waves: string[] = [];
  for (let y = o.y + pitch; y < o.y + o.h - 2; y += pitch) {
    let d = `M${o.x + 4} ${y}`;
    for (let x = o.x + 4; x <= o.x + o.w - 4; x += 4) {
      d += `L${x} ${(y + Math.sin((x - o.x) / 9) * pitch * 0.32).toFixed(1)}`;
    }
    waves.push(d);
  }
  const cross: string[] = [];
  for (let x = o.x + pitch; x < o.x + o.w - 2; x += pitch) {
    let d = `M${x} ${o.y + 4}`;
    for (let y = o.y + 4; y <= o.y + o.h - 4; y += 4) {
      d += `L${(x + Math.sin((y - o.y) / 9) * pitch * 0.32).toFixed(1)} ${y}`;
    }
    cross.push(d);
  }
  return (
    <>
      <Outline strong />
      {cross.map((d) => (
        <path key={d} d={d} stroke="currentColor" strokeWidth="1" opacity="0.5" />
      ))}
      {waves.map((d) => (
        <path key={d} d={d} stroke="var(--lw-accent)" strokeWidth="1.3" />
      ))}
    </>
  );
}

/** The bracket as I lay it: on its side, the arm resting on the bed, nothing under it. */
function NoSupport() {
  return (
    <>
      <path d="M40 102H280" stroke="currentColor" strokeWidth="1.5" />
      <path d="M70 102V58h20v28h150v16Z" stroke="var(--lw-fg)" strokeWidth="1.5" fill="none" />
      <path d="M150 32v16M144 42l6 6 6-6" stroke="var(--lw-info)" strokeWidth="1.6" />
    </>
  );
}

function Nozzle() {
  return (
    <>
      <path d="M140 14h40v22l-10 14h-20l-10-14Z" stroke="var(--lw-fg)" strokeWidth="1.5" />
      <path d="M156 50h8v8h-8Z" stroke="var(--lw-fg)" strokeWidth="1.5" />
      <path d="M60 96H260" stroke="var(--lw-accent)" strokeWidth="5" />
      <path d="M160 58v34" stroke="var(--lw-accent)" strokeWidth="3" />
      {[118, 124, 196, 202].map((x) => (
        <path
          key={x}
          d={`M${x} 46c-4-5 4-9 0-14`}
          stroke="var(--lw-accent)"
          strokeWidth="1.3"
          opacity="0.8"
        />
      ))}
    </>
  );
}

function BedHeat() {
  return (
    <>
      <rect x="40" y="88" width="240" height="14" rx="3" stroke="var(--lw-fg)" strokeWidth="1.5" />
      {[70, 110, 150, 190, 230].map((x) => (
        <path
          key={x}
          d={`M${x} 80c-6-7 6-12 0-19s6-12 0-19`}
          stroke="var(--lw-accent)"
          strokeWidth="1.4"
          opacity="0.85"
        />
      ))}
    </>
  );
}
