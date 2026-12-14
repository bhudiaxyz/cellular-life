/**
 * Public voxel geometry API.
 *
 * Purpose
 *   Keep the shared voxel mesher and model-shape helpers available from one import path.
 *
 * Usage
 *   Import from this module when a consumer needs both voxel meshing and shape helpers.
 *
 * Highlights
 *   - Implementations remain one-way: shape builders depend on the mesher, not this facade.
 *
 * See also: voxel-mesher.ts, voxel-shapes.ts.
 */
export * from "./voxel-mesher";
export * from "./voxel-shapes";
