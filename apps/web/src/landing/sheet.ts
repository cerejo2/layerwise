/** The settings sheet's preview (SheetPreview.tsx): which drawing a settings row shows. */
export type SheetKind = 'layerHeight' | 'walls' | 'infill' | 'supports' | 'nozzleTemp' | 'bedTemp';

const KINDS = ['layerHeight', 'walls', 'infill', 'supports', 'nozzleTemp', 'bedTemp'] as const;

export const sheetKindOf = (key: string): SheetKind =>
  key === 'infillPattern' ? 'infill' : (KINDS.find((k) => k === key) ?? 'infill');
