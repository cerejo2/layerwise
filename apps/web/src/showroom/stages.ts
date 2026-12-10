/**
 * What the Showroom's scenes share (the shelf, the sign-in page): where each stage is on the
 * page, the tokens they read, the turn from the pose a part came in to the engine's.
 */
import { rotationToBed, type Vec3 } from '@layerwise/core';
import { useEffect, useState, type RefObject } from 'react';
import * as THREE from 'three';

export const SCENE_TOKENS = ['--lw-part', '--lw-bed-section', '--lw-dur-hero'] as const;
export type SceneTokens = Record<(typeof SCENE_TOKENS)[number], string>;

/** A stage on the page, from the centre of the canvas, y up, in CSS pixels. */
export interface Stage {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Where each stage element sits over the canvas that covers `container`, measured again
 * whenever the layout changes. The canvas's camera is orthographic, one unit to a CSS pixel.
 */
export function useStagePlaces(
  container: RefObject<HTMLElement | null>,
  stages: RefObject<(HTMLElement | null)[]>,
): (Stage | null)[] {
  const [places, setPlaces] = useState<(Stage | null)[]>([]);
  useEffect(() => {
    const box = container.current;
    if (!box) return;
    const measure = () => {
      const c = box.getBoundingClientRect();
      setPlaces(
        (stages.current ?? []).map((el) => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return {
            x: r.left - c.left + r.width / 2 - c.width / 2,
            y: c.height / 2 - (r.top - c.top + r.height / 2),
            w: r.width,
            h: r.height,
          };
        }),
      );
    };
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    for (const el of stages.current ?? []) if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [container, stages]);
  return places;
}

export function quaternionFor(down: Vec3): THREE.Quaternion {
  const r = rotationToBed(down);
  return new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().set(
      r[0],
      r[1],
      r[2],
      0,
      r[3],
      r[4],
      r[5],
      0,
      r[6],
      r[7],
      r[8],
      0,
      0,
      0,
      0,
      1,
    ),
  );
}

export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
