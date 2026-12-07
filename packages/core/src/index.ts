/**
 * @layerwise/core: the orientation engine. Pure TypeScript, no DOM: it runs in a Web Worker,
 * in tests and (later) in a CLI. See docs/WORKFLOW.md §2.
 */

export { GOALS, isGoal, type Goal } from './goals';
export * from './math';
export { analyse, triangleCount, type Analysis, type FlatFace, type Mesh } from './mesh';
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
  scoreAll,
  sameOutcome,
  placeOnBed,
  type Evaluation,
  type OrientOptions,
  type OrientResult,
  type Placement,
  type RankedOption,
  type RankOptions,
  type RankResult,
} from './orient';
