/**
 * What the app may send the free AI, checked before anything reaches a provider: the views,
 * the sheet, the numbers and the language. Never a mesh. Sizes are capped, so one request
 * can't be made heavy on purpose.
 */
import { VIEW_NAMES } from '@layerwise/core';
import { z } from 'zod';
import type { FreeInput } from './router';

/** The whole body: seven PNG views at 512 px and the sheet fit well under it. */
export const MAX_BODY_BYTES = 6_000_000;

const finite = z.number().refine(Number.isFinite);
const vec3 = z.tuple([finite, finite, finite]);
const media = z.enum(['image/png', 'image/jpeg', 'image/webp']);
const side = z.number().int().min(16).max(2048);
const base64 = (max: number) =>
  z
    .string()
    .min(4)
    .max(max)
    .regex(/^[A-Za-z0-9+/]+={0,2}$/);

const image = (max: number) =>
  z.object({ mediaType: media, base64: base64(max), width: side, height: side });

export const FreeRequest = z.object({
  locale: z.enum(['en', 'pt']),
  geometry: z.object({
    sizeMm: vec3,
    volumeCm3: finite,
    surfaceAreaCm2: finite,
    triangles: z.number().int().nonnegative(),
    shells: z.number().int().nonnegative(),
    closed: z.boolean(),
    centerOfMass: vec3,
    flatFaces: z.array(z.object({ normal: vec3, areaMm2: finite })).max(12),
  }),
  views: z
    .array(image(1_200_000).extend({ name: z.enum(VIEW_NAMES) }))
    .max(VIEW_NAMES.length)
    .refine((v) => new Set(v.map((x) => x.name)).size === v.length, 'a view came twice'),
  sheet: image(2_000_000).optional(),
});

/** The body as the router takes it, or null when it isn't one. */
export function readFreeRequest(body: unknown): FreeInput | null {
  const r = FreeRequest.safeParse(body);
  if (!r.success) return null;
  const { sheet, ...rest } = r.data;
  return sheet ? { ...rest, sheet } : rest;
}
