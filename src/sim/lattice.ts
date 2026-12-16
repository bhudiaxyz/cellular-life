/**
 * Lattice scale constants.
 *
 * Purpose
 *   One home for the micro / macro voxel scale and the micro-lattice size limits.
 *
 * Usage
 *   Imported by seeds, the session, the share link, the renderer, the GPU tiers and the UI; the
 *   size slider in index.html repeats the size limits as attributes.
 *
 * Highlights
 *   - Every lattice cell is a micro voxel; a complete uniform MICRO_PER_MACRO³ block is drawn as
 *     one macro voxel (render/voxel.ts findMacroVoxelGroups) without changing simulation data.
 *
 * See also: seeds.ts, ../render/voxel.ts, ../store/rule-link.ts.
 */

import { clamp } from "../lib/math";

/** Micro voxels along each edge of a macro voxel. */
export const MICRO_PER_MACRO = 3;

/** Micro voxels in one macro voxel. */
export const MACRO_CELLS = MICRO_PER_MACRO ** 3;

/** Micro-lattice edge: the size slider's range and step, and the starting size. */
export const MIN_LATTICE = 12,
    MAX_LATTICE = 64,
    LATTICE_STEP = 4,
    DEFAULT_LATTICE = 36;

/** Snap a requested lattice edge to the slider's range and step (the default if not a size). */
export function snapLattice(size: number): number {
    return Number.isFinite(size) && size > 0
        ? clamp(Math.round(size / LATTICE_STEP) * LATTICE_STEP, MIN_LATTICE, MAX_LATTICE)
        : DEFAULT_LATTICE;
}

/** Whether two lattices hold the same cells (a generation that changed nothing). */
export function sameLattice(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
}

/** How a step behaved: still changing, stable (nothing changed), or back to the generation before last. */
export type Stability = "evolving" | "stable" | "period-2";

/** Classify a step from its input and output, and the generation before the input (null if unknown). */
export function classifyStep(beforeLast: Uint8Array | null, prev: Uint8Array, next: Uint8Array): Stability {
    if (sameLattice(prev, next)) return "stable";
    return beforeLast && sameLattice(beforeLast, next) ? "period-2" : "evolving";
}
