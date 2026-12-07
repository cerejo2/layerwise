/**
 * @layerwise/core: the orientation engine. Pure TypeScript, no DOM: it runs in a Web Worker,
 * in tests and (later) in a CLI. See docs/WORKFLOW.md §2.
 */

export { GOALS, isGoal, type Goal } from './goals';
export { BED_MARGIN, fitsBed, rectFits, type Bed } from './bed';
export {
  LOAD_CLEARANCE,
  SUPPORT_SPLIT_SHARE,
  halvesSupport,
  neckCuts,
  pieceFits,
  pieceRegions,
  planBedSplit,
  wantsSupportSplit,
  type BedSplitOptions,
  type Cut,
  type HalfSpace,
  type SplitOptions,
  type SplitPlan,
} from './split';
export * from './math';
export { analyse, triangleCount, type Analysis, type FlatFace, type Mesh } from './mesh';
export {
  SIDES,
  SIDE_DIRECTIONS,
  VIEW_NAMES,
  isSide,
  viewBasis,
  type Side,
  type ViewBasis,
  type ViewName,
} from './sides';
export { parseStl, writeStlBinary } from './stl';
export {
  box,
  extrudeProfile,
  triangulate,
  SAMPLE_PARTS,
  T_PROFILE,
  HOOK_PROFILE,
  BRACKET_PROFILE,
  BRIDGE_PROFILE,
  type P2,
  type SamplePart,
  type SamplePartId,
} from './samples';
export {
  createScratch,
  evaluate,
  overhangMask,
  supportPillars,
  DEFAULT_OVERHANG_DEG,
  MAX_TIPPING,
  type EvaluateOptions,
  type Load,
  type Metrics,
  type Scratch,
  type SupportPillars,
} from './metrics';
export {
  CANDIDATE_SOURCES,
  generateCandidates,
  addCandidate,
  perturb,
  DEFAULT_SPHERE_SAMPLES,
  DEDUPE_DEG,
  type Candidate,
  type CandidateSource,
} from './candidates';
export {
  METRIC_KEYS,
  HIGHER_IS_BETTER,
  GOAL_WEIGHTS,
  scoreMetrics,
  type MetricKey,
  type Weights,
} from './objectives';
export {
  describePose,
  explain,
  MAX_REASONS,
  POSE_KINDS,
  REASON_CODES,
  type ExplainInput,
  type PoseDescription,
  type PoseKind,
  type Reason,
  type ReasonCode,
} from './explain';
export {
  orient,
  rank,
  ratePoses,
  scoreAll,
  sameOutcome,
  placeOnBed,
  DEFAULT_PROXY_TRIANGLES,
  type Evaluation,
  type OrientOptions,
  type OrientResult,
  type Placement,
  type RankedOption,
  type RankOptions,
  type RankResult,
} from './orient';
export {
  arc,
  circle,
  extrudeZ,
  flipVertical,
  mergeMeshes,
  openBox,
  rect,
  regularPolygon,
  revolve,
  rotationX,
  rotationY,
  rotationZ,
  roundedRect,
  signedArea2,
  slot,
  transformMesh,
  triangulatePolygon,
  type Pt,
} from './geometry';
export {
  FIXTURES,
  FIXTURE_IDS,
  LARGE_PARTS,
  LARGE_PART_IDS,
  fixture,
  largePart,
  type Fixture,
  type FixtureId,
  type LargePart,
  type LargePartId,
} from './fixtures';
export { repairMesh, type RepairOptions, type RepairReport, type RepairResult } from './repair';
export {
  CREASE_DEG,
  DRIFT_DEG,
  faceRegions,
  maskFromRegions,
  regionsFacing,
  triangleNeighbours,
  type FaceRegions,
  type Region,
} from './regions';
export {
  SNAP_DEG,
  closestPointOnTriangle,
  loadFromPick,
  loadTargets,
  placeLoad,
  snapDirection,
  type LoadHint,
  type PlacedLoad,
} from './snap';
export { parseObj, writeObj } from './obj';
export {
  crc32,
  isZip,
  listZip,
  readZipEntry,
  writeZipStored,
  type InflateRaw,
  type ZipEntry,
} from './zip';
export { parse3mf, write3mf, type ThreeMfResult } from './threemf';
export {
  loadMeshFile,
  MESH_FILE_ACCEPT,
  MESH_FORMATS,
  type LoadedMesh,
  type MeshFormat,
} from './formats';
export { decodeUtf8, encodeUtf8 } from './text';
export { simplifyByClustering, type SimplifyResult } from './simplify';
export { estimateSupportBySlicing, type SliceEstimate, type SliceOptions } from './slicer';
export {
  referenceTerms,
  slicerAutoOrient,
  unprintability,
  type ReferenceOptions,
  type ReferenceResult,
  type ReferenceTerms,
} from './autoorient';
export {
  PLA,
  SCATTER,
  SPECIMENS,
  STRENGTH_CASES,
  runStrengthCase,
  runStrengthCheck,
  tsaiHill,
  type Material,
  type PoseTrial,
  type StrengthResult,
} from './strength';
export {
  BENCHMARK_TARGET,
  benchmarkPart,
  runBenchmark,
  type BenchmarkOptions,
  type BenchmarkPick,
  type BenchmarkResult,
  type BenchmarkRow,
  type Verdict,
} from './benchmark';
