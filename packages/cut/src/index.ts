/**
 * @layerwise/cut: cuts a part in pieces along core's planes, with Manifold (WASM, loaded on
 * demand), and drills the dowel holes. No DOM: it runs in the engine worker and in Node.
 */
export {
  CLEARANCE,
  WALL,
  cutPart,
  loadManifold,
  maskFor,
  type CutPiece,
  type CutResult,
  type DowelPrint,
  type Joint,
  type ManifoldWasm,
} from './cut';
