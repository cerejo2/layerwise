import { analyse, fixture, VIEW_NAMES } from '@layerwise/core';
import { describe, expect, it } from 'vitest';
import { summariseGeometry } from './geometry';
import { SYSTEM_PROMPT, buildPrompt, describeView } from './prompt';
import type { RenderedView } from './types';

const view = (name: RenderedView['name']): RenderedView => ({
  name,
  mediaType: 'image/png',
  base64: 'AAAA',
  width: 512,
  height: 512,
});

const hook = summariseGeometry(analyse(fixture('hook').build()), { shells: 1, closed: true });

describe('summariseGeometry', () => {
  it('sends rounded sizes and fractions, nothing else', () => {
    expect(hook.sizeMm).toEqual([30, 12, 60]);
    expect(hook.closed).toBe(true);
    expect(hook.flatFaces.length).toBeLessThanOrEqual(6);
    for (const c of hook.centerOfMass) {
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(1);
    }
  });
});

describe('buildPrompt', () => {
  it('labels every view before its image, in a fixed order', () => {
    const shuffled = ['iso', 'top', 'front', 'bottom', 'right', 'left', 'back'] as const;
    const p = buildPrompt({ views: shuffled.map(view), geometry: hook, locale: 'pt' });
    const images = p.parts.filter((x) => x.type === 'image').map((x) => x.view.name);
    expect(images).toEqual([...VIEW_NAMES]);
    p.parts.forEach((part, i) => {
      if (part.type === 'image') {
        const label = p.parts[i - 1];
        expect(label.type === 'text' && label.text.startsWith(`${part.view.name}:`)).toBe(true);
      }
    });
  });

  it('asks for the user language and gives the size', () => {
    const p = buildPrompt({ views: [], geometry: hook, locale: 'pt' });
    const first = p.parts[0];
    expect(first.type === 'text' && first.text).toContain('European Portuguese');
    expect(first.type === 'text' && first.text).toContain('30 x 12 x 60 mm');
  });

  it('keeps the system text identical for every part, so it can be cached', () => {
    const a = buildPrompt({ views: [view('front')], geometry: hook, locale: 'en' });
    const b = buildPrompt({ views: [], geometry: hook, locale: 'pt' });
    expect(a.system).toBe(SYSTEM_PROMPT);
    expect(b.system).toBe(SYSTEM_PROMPT);
  });

  it('names the screen axes of the side views', () => {
    expect(describeView('front')).toBe('front: seen from -Y; screen right is +X, screen up is +Z');
    expect(describeView('top')).toBe('top: seen from +Z; screen right is +X, screen up is +Y');
    expect(describeView('bottom')).toBe(
      'bottom: seen from -Z; screen right is -X, screen up is +Y',
    );
  });
});
