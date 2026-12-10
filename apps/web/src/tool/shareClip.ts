/**
 * The share card (WORKFLOW §5.2, stretch): the before → after as a short clip with the headline
 * number, for Reddit, Printables or a message. The 3D view on screen replays the turn while a 2D
 * canvas copies each frame and writes the number over it; MediaRecorder turns that into an MP4
 * where the browser can, WebM where it can't. With reduced motion there is no turn to record, so
 * it is a still picture of the chosen pose instead. Nothing leaves the browser: the file is saved.
 */
import { addAfterEffect, invalidate } from '@react-three/fiber';
import { rendererCanvas } from './capture';

export interface ClipText {
  /** The support saved, as the page writes it ("97%"). */
  percent: (value: number) => string;
  /** "less support than as you opened it" */
  line: string;
  /** Where the app lives, at the top corner. */
  site: string;
}

export interface ClipTiming {
  /** The beat before the turn, the turn itself, and the whole clip, ms. */
  beat: number;
  turn: number;
  total: number;
}

export interface Clip {
  blob: Blob;
  ext: 'mp4' | 'webm' | 'png';
}

/** The longest side of the clip, px. */
const SIZE = 1280;

const TYPES = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

/**
 * Records the clip. `replay` restarts the turn on screen, and the recorder starts once the part
 * stands in the pose it was opened in. A zero turn means reduced motion: a still.
 */
export async function recordClip(
  saved: number,
  text: ClipText,
  timing: ClipTiming,
  replay: () => void,
  onTick?: (leftMs: number) => void,
): Promise<Clip> {
  const source = rendererCanvas();
  if (!source) throw new Error('The 3D view is not ready.');
  const scale = SIZE / Math.max(source.width, source.height);
  const w = even(source.width * scale);
  const h = even(source.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D canvas.');
  const css = getComputedStyle(document.documentElement);
  const colour = (name: string) => css.getPropertyValue(name).trim();
  const style = {
    viewport: colour('--lw-viewport'),
    fg: colour('--lw-fg'),
    muted: colour('--lw-fg-muted'),
    accent: colour('--lw-accent'),
    font: getComputedStyle(document.body).fontFamily,
  };

  const draw = (shown: number) => {
    ctx.fillStyle = style.viewport;
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(frame, 0, 0, w, h);
    const unit = Math.min(w, h) / 100;
    const pad = unit * 6;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = style.fg;
    ctx.font = `500 ${unit * 4}px ${style.font}`;
    ctx.fillText('Layerwise', pad, pad + unit * 3);
    ctx.fillStyle = style.muted;
    ctx.font = `400 ${unit * 3}px ${style.font}`;
    ctx.fillText(text.site, pad, pad + unit * 8);
    ctx.fillStyle = style.accent;
    ctx.font = `600 ${unit * 14}px ${style.font}`;
    ctx.fillText(text.percent(shown), pad, h - pad - unit * 6);
    ctx.fillStyle = style.fg;
    ctx.font = `400 ${unit * 4.5}px ${style.font}`;
    ctx.fillText(text.line, pad, h - pad);
  };

  // The 3D canvas keeps no picture once the browser has shown it, so each frame is copied
  // straight after it is drawn, and the clip draws from the copy.
  const frame = document.createElement('canvas');
  frame.width = w;
  frame.height = h;
  const frameCtx = frame.getContext('2d');
  if (!frameCtx) throw new Error('No 2D canvas.');
  let copied = () => {};
  /** Resolves once the 3D view has drawn again (or after a second, if it hasn't). */
  const nextCopy = () =>
    new Promise<void>((resolve) => {
      copied = resolve;
      setTimeout(resolve, 1000);
      invalidate();
    });
  const unsubscribe = addAfterEffect(() => {
    frameCtx.clearRect(0, 0, w, h);
    frameCtx.drawImage(source, 0, 0, w, h);
    copied();
  });
  try {
    return await record();
  } finally {
    unsubscribe();
  }

  async function record(): Promise<Clip> {
    if (timing.turn <= 0) {
      await nextCopy();
      draw(saved);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('No picture.');
      return { blob, ext: 'png' };
    }

    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
    const recorder = new MediaRecorder(canvas.captureStream(30), {
      mimeType: type || undefined,
      videoBitsPerSecond: 6_000_000,
    });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };
    const stopped = new Promise<void>((resolve) => (recorder.onstop = () => resolve()));

    // The part back in the pose it was opened in before the first frame is taken.
    replay();
    await nextCopy();
    draw(0);
    recorder.start();
    const start = performance.now();
    await new Promise<void>((resolve) => {
      const tick = (now: number) => {
        const t = now - start;
        // The count runs with the turn, as on the page (SupportSaved).
        const e = Math.min(1, Math.max(0, (t - timing.beat) / timing.turn));
        draw(saved * (1 - (1 - e) ** 3));
        onTick?.(Math.max(0, timing.total - t));
        if (t < timing.total) requestAnimationFrame(tick);
        else resolve();
      };
      requestAnimationFrame(tick);
    });
    recorder.stop();
    await stopped;
    const mime = recorder.mimeType || type || 'video/webm';
    return {
      blob: new Blob(chunks, { type: mime }),
      ext: mime.startsWith('video/mp4') ? 'mp4' : 'webm',
    };
  }
}

function even(n: number): number {
  return Math.max(2, Math.round(n / 2) * 2);
}
