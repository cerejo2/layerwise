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
  useManifoldBinary,
  type CutPiece,
  type CutResult,
  type DowelPrint,
  type Joint,
  type ManifoldWasm,
} from './cut';
export {
  MAX_SOLIDS,
  MAX_STEPS,
  RECIPE_MAX_MM,
  RECIPE_MIN_MM,
  RECIPE_VERSION,
  buildRecipe,
  checkRecipe,
  decodeRecipe,
  encodeRecipe,
  readRecipeLink,
  recipeLink,
  type BuiltRecipe,
  type Point2,
  type Recipe,
  type RecipeCheck,
  type RecipeIssue,
  type RecipeOp,
  type RecipeStep,
  type Vec3Tuple,
} from './recipe';
