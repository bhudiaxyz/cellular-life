/**
 * Public automata engine API.
 *
 * Purpose
 *   Preserve the stable import surface while implementation lives in focused modules.
 *
 * Usage
 *   Import from this module when consumers need the combined engine API.
 *
 * Highlights
 *   - Implementation is separated by responsibility while existing imports stay stable.
 *
 * See also: rules.ts, seeds.ts, life.ts, spatial.ts.
 */
export * from "./rules";
export * from "./seeds";
export { generationChange, index3, invalidateSparseIndex, population, step } from "./life";
export { stepSpatial } from "./spatial";
