/// <reference lib="dom" />
// The card's 3D view: one part on a bed grid, lit from two sides, turned by dragging. Plain
// WebGL 1, so the card carries no 3D library. +Z is up, as in the engine.
import type { Mat3 } from '@layerwise/core';

export interface Colors {
  part: [number, number, number];
  grid: [number, number, number];
  background: [number, number, number];
}

export interface Viewer {
  /** Triangles, 9 numbers each, in the part's own frame. */
  setMesh(positions: Float32Array): void;
  /** Puts the part on the bed this way up; turns to it unless motion is reduced. */
  setRotation(r: Mat3): void;
  setColors(c: Colors): void;
  dispose(): void;
}

const VS = `
attribute vec3 p; attribute vec3 n;
uniform mat4 mvp; uniform mat3 nm;
varying vec3 vn;
void main() { vn = nm * n; gl_Position = mvp * vec4(p, 1.0); }`;

const FS = `
precision mediump float;
varying vec3 vn; uniform vec3 color; uniform float lit;
void main() {
  vec3 N = normalize(vn);
  if (!gl_FrontFacing) N = -N;
  float d = 0.75 * max(dot(N, normalize(vec3(0.45, -0.6, 0.8))), 0.0)
          + 0.3 * max(dot(N, normalize(vec3(-0.6, 0.5, 0.35))), 0.0);
  gl_FragColor = vec4(lit > 0.5 ? color * (0.3 + 0.7 * d) : color, 1.0);
}`;

type Quat = [number, number, number, number];
const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

export function createViewer(
  canvas: HTMLCanvasElement,
  colors: Colors,
  reducedMotion: boolean,
): Viewer | null {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false });
  if (!gl) return null;
  const program = link(gl);
  if (!program) return null;
  const at = {
    p: gl.getAttribLocation(program, 'p'),
    n: gl.getAttribLocation(program, 'n'),
    mvp: gl.getUniformLocation(program, 'mvp'),
    nm: gl.getUniformLocation(program, 'nm'),
    color: gl.getUniformLocation(program, 'color'),
    lit: gl.getUniformLocation(program, 'lit'),
  };
  const partBuf = { p: gl.createBuffer(), n: gl.createBuffer(), count: 0 };
  const gridBuf = { p: gl.createBuffer(), n: gl.createBuffer(), count: 0 };
  let positions: Float32Array = new Float32Array(0);
  let center: [number, number, number] = [0, 0, 0];
  let radius = 50;
  let current = toQuat(IDENTITY);
  let from = current;
  let target = current;
  let turnStart = 0;
  let yaw = -0.9;
  let pitch = 0.45;
  let spinning = !reducedMotion;
  let frame = 0;
  let last = 0;
  // Where the bed is for the current turn, worked out once per turn, not per frame.
  let lowFor: Quat | null = null;
  let low = 0;

  const upload = (buf: WebGLBuffer | null, data: Float32Array) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  };

  const grid = () => {
    const step = radius > 120 ? 50 : radius > 30 ? 10 : 5;
    const half = Math.ceil((radius * 1.6) / step) * step;
    const lines: number[] = [];
    for (let v = -half; v <= half + 1e-6; v += step)
      lines.push(v, -half, 0, v, half, 0, -half, v, 0, half, v, 0);
    const p = new Float32Array(lines);
    upload(gridBuf.p, p);
    upload(gridBuf.n, new Float32Array(p.length));
    gridBuf.count = p.length / 3;
  };

  const draw = (now: number) => {
    frame = 0;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    let moving = false;
    if (current !== target) {
      const t = reducedMotion ? 1 : Math.min(1, (now - turnStart) / 650);
      const e = 1 - Math.pow(1 - t, 3);
      current = t >= 1 ? target : slerp(from, target, e);
      moving = t < 1;
    }
    if (spinning) {
      yaw += dt * 0.35;
      moving = true;
    }
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    const [br, bg, bb] = colors.background;
    gl.clearColor(br, bg, bb, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(program);

    // The part: centred, turned, then lowered onto the bed.
    const r = fromQuat(current);
    if (lowFor !== current) {
      lowFor = current;
      low = Infinity;
      for (let i = 0; i < positions.length; i += 3) {
        const z =
          r[6] * (positions[i] - center[0]) +
          r[7] * (positions[i + 1] - center[1]) +
          r[8] * (positions[i + 2] - center[2]);
        if (z < low) low = z;
      }
      if (!Number.isFinite(low)) low = 0;
    }
    const model = mat4FromParts(r, center, -low);
    const eyeTarget: [number, number, number] = [0, 0, radius * 0.6];
    const dist = radius / Math.sin((40 * Math.PI) / 360) + radius * 0.2;
    const eye: [number, number, number] = [
      eyeTarget[0] + dist * Math.cos(pitch) * Math.cos(yaw),
      eyeTarget[1] + dist * Math.cos(pitch) * Math.sin(yaw),
      eyeTarget[2] + dist * Math.sin(pitch),
    ];
    const viewProj = mul4(
      perspective(
        (40 * Math.PI) / 180,
        canvas.width / Math.max(1, canvas.height),
        dist / 50,
        dist * 4,
      ),
      lookAt(eye, eyeTarget),
    );

    gl.uniform1f(at.lit, 0);
    gl.uniform3fv(at.color, colors.grid);
    gl.uniformMatrix4fv(at.mvp, false, viewProj);
    gl.uniformMatrix3fv(at.nm, false, IDENTITY_COLUMNS);
    bind(gridBuf);
    gl.drawArrays(gl.LINES, 0, gridBuf.count);

    if (partBuf.count > 0) {
      gl.uniform1f(at.lit, 1);
      gl.uniform3fv(at.color, colors.part);
      gl.uniformMatrix4fv(at.mvp, false, mul4(viewProj, model));
      gl.uniformMatrix3fv(at.nm, false, columns(r));
      bind(partBuf);
      gl.drawArrays(gl.TRIANGLES, 0, partBuf.count);
    }
    if (moving) request();
    else last = 0;
  };

  const bind = (b: { p: WebGLBuffer | null; n: WebGLBuffer | null }) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, b.p);
    gl.enableVertexAttribArray(at.p);
    gl.vertexAttribPointer(at.p, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, b.n);
    gl.enableVertexAttribArray(at.n);
    gl.vertexAttribPointer(at.n, 3, gl.FLOAT, false, 0, 0);
  };

  const request = () => {
    if (!frame) frame = requestAnimationFrame(draw);
  };

  // Dragging turns the camera around the bed and stops the slow spin.
  let drag: { x: number; y: number } | null = null;
  const down = (e: PointerEvent) => {
    drag = { x: e.clientX, y: e.clientY };
    spinning = false;
    canvas.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    if (!drag) return;
    yaw -= (e.clientX - drag.x) * 0.01;
    pitch = Math.max(0.05, Math.min(1.45, pitch + (e.clientY - drag.y) * 0.01));
    drag = { x: e.clientX, y: e.clientY };
    request();
  };
  const up = () => (drag = null);
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  const resize = new ResizeObserver(() => request());
  resize.observe(canvas);
  grid();
  request();

  return {
    setMesh(p) {
      positions = p;
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < p.length; i++) {
        min[i % 3] = Math.min(min[i % 3], p[i]);
        max[i % 3] = Math.max(max[i % 3], p[i]);
      }
      center = [0, 1, 2].map((a) => (min[a] + max[a]) / 2 || 0) as [number, number, number];
      radius = Math.max(5, Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2 || 5);
      upload(partBuf.p, p);
      upload(partBuf.n, normals(p));
      partBuf.count = p.length / 3;
      lowFor = null;
      grid();
      request();
    },
    setRotation(r) {
      from = current;
      target = toQuat(r);
      turnStart = performance.now();
      request();
    },
    setColors(c) {
      colors = c;
      request();
    },
    dispose() {
      cancelAnimationFrame(frame);
      resize.disconnect();
    },
  };
}

function link(gl: WebGLRenderingContext): WebGLProgram | null {
  const shader = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const v = shader(gl.VERTEX_SHADER, VS);
  const f = shader(gl.FRAGMENT_SHADER, FS);
  if (!v || !f) return null;
  const p = gl.createProgram()!;
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null;
}

/** One normal per triangle, repeated on its three corners: the part's flat faces stay flat. */
function normals(p: Float32Array): Float32Array {
  const n = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 9) {
    const ux = p[i + 3] - p[i];
    const uy = p[i + 4] - p[i + 1];
    const uz = p[i + 5] - p[i + 2];
    const vx = p[i + 6] - p[i];
    const vy = p[i + 7] - p[i + 1];
    const vz = p[i + 8] - p[i + 2];
    let x = uy * vz - uz * vy;
    let y = uz * vx - ux * vz;
    let z = ux * vy - uy * vx;
    const l = Math.hypot(x, y, z) || 1;
    x /= l;
    y /= l;
    z /= l;
    for (let k = 0; k < 9; k += 3) {
      n[i + k] = x;
      n[i + k + 1] = y;
      n[i + k + 2] = z;
    }
  }
  return n;
}

// Small matrix helpers. Mat3 is row-major (as in core); WebGL wants columns.
const IDENTITY_COLUMNS = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

function columns(r: Mat3): Float32Array {
  return new Float32Array([r[0], r[3], r[6], r[1], r[4], r[7], r[2], r[5], r[8]]);
}

/** Translate by -c, turn by r, then raise by `lift` along Z: a column-major 4×4. */
function mat4FromParts(r: Mat3, c: [number, number, number], lift: number): Float32Array {
  const t = [
    -(r[0] * c[0] + r[1] * c[1] + r[2] * c[2]),
    -(r[3] * c[0] + r[4] * c[1] + r[5] * c[2]),
    -(r[6] * c[0] + r[7] * c[1] + r[8] * c[2]) + lift,
  ];
  return new Float32Array([
    r[0],
    r[3],
    r[6],
    0,
    r[1],
    r[4],
    r[7],
    0,
    r[2],
    r[5],
    r[8],
    0,
    t[0],
    t[1],
    t[2],
    1,
  ]);
}

function mul4(a: Float32Array, b: Float32Array): Float32Array {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
  return o;
}

function perspective(fov: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan(fov / 2);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect,
    0,
    0,
    0,
    0,
    f,
    0,
    0,
    0,
    0,
    (far + near) * nf,
    -1,
    0,
    0,
    2 * far * near * nf,
    0,
  ]);
}

function lookAt(eye: [number, number, number], at: [number, number, number]): Float32Array {
  const z = norm([eye[0] - at[0], eye[1] - at[1], eye[2] - at[2]]);
  const x = norm(cross([0, 0, 1], z));
  const y = cross(z, x);
  const d = (v: number[]) => -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]);
  return new Float32Array([
    x[0],
    y[0],
    z[0],
    0,
    x[1],
    y[1],
    z[1],
    0,
    x[2],
    y[2],
    z[2],
    0,
    d(x),
    d(y),
    d(z),
    1,
  ]);
}

function cross(a: number[], b: number[]): number[] {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function norm(v: number[]): number[] {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function toQuat(m: Mat3): Quat {
  const t = m[0] + m[4] + m[8];
  let q: Quat;
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    q = [(m[7] - m[5]) / s, (m[2] - m[6]) / s, (m[3] - m[1]) / s, s / 4];
  } else if (m[0] > m[4] && m[0] > m[8]) {
    const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2;
    q = [s / 4, (m[1] + m[3]) / s, (m[2] + m[6]) / s, (m[7] - m[5]) / s];
  } else if (m[4] > m[8]) {
    const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2;
    q = [(m[1] + m[3]) / s, s / 4, (m[5] + m[7]) / s, (m[2] - m[6]) / s];
  } else {
    const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2;
    q = [(m[2] + m[6]) / s, (m[5] + m[7]) / s, s / 4, (m[3] - m[1]) / s];
  }
  return q;
}

function fromQuat([x, y, z, w]: Quat): Mat3 {
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y - z * w),
    2 * (x * z + y * w),
    2 * (x * y + z * w),
    1 - 2 * (x * x + z * z),
    2 * (y * z - x * w),
    2 * (x * z - y * w),
    2 * (y * z + x * w),
    1 - 2 * (x * x + y * y),
  ];
}

function slerp(a: Quat, b: Quat, t: number): Quat {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = d < 0 ? -1 : 1;
  d *= s;
  if (d > 0.9995) {
    const q = a.map((v, i) => v + (s * b[i] - v) * t) as Quat;
    const l = Math.hypot(...q) || 1;
    return q.map((v) => v / l) as Quat;
  }
  const th = Math.acos(d);
  const sa = Math.sin((1 - t) * th) / Math.sin(th);
  const sb = (Math.sin(t * th) / Math.sin(th)) * s;
  return a.map((v, i) => v * sa + b[i] * sb) as Quat;
}
