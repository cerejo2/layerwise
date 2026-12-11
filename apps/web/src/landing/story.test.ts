import { describe, expect, it } from 'vitest';
import { computeStory, type Story } from './story';
import saved from './story.json';

describe("the landing page's story", () => {
  it('tells what the engine does today (run `pnpm showroom` when this fails)', () => {
    expect(saved as unknown as Story).toEqual(computeStory());
  });

  it('has its lesson: support as drawn, gone in the pick, and the layers along the load', () => {
    const story = saved as unknown as Story;
    const [asDrawn, upsideDown, onBack, pick] = story.poses;
    expect(asDrawn.support).toBeGreaterThan(0);
    expect(asDrawn.alongLoad).toBe(false);
    // Upside down needs no support either, but the weight still pries the layers apart.
    expect(upsideDown.support).toBe(0);
    expect(upsideDown.alongLoad).toBe(false);
    // On its back the layers run along the load, but it stands as tall as drawn.
    expect(onBack.alongLoad).toBe(true);
    expect(onBack.height).toBe(asDrawn.height);
    expect(pick.support).toBe(0);
    expect(pick.alongLoad).toBe(true);
    expect(pick.height).toBeLessThan(onBack.height);
    expect(story.reasons.map((r) => r.code)).toContain('layersAlongLoad');
  });
});
