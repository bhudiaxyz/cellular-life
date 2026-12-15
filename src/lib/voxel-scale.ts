/**
 * Voxel scale helpers.
 *
 * Purpose
 *   Describe how fine simulation cells group into coarser visual voxels.
 *
 * Usage
 *   The renderer groups complete micro blocks without changing the simulation lattice.
 *
 * Highlights
 *   - A macro voxel is visual-only: Life needs 27 live cells, while spatial matter needs one
 *     uniform material filling the 3³ micro block.
 *
 * See also: ../render/renderer.ts, math.ts.
 */
/** Micro cells along each edge of one macro voxel. */
export const MICRO_PER_MACRO = 3;

export interface MacroVoxelGroups {
    /** Marks each micro cell that belongs to a complete macro voxel. */
    members: Uint8Array;
    /** Number of complete macro voxels in the visible lattice. */
    count: number;
}

/** Mark complete uniform micro blocks for visual aggregation, respecting an optional x-slice. */
export function findMacroVoxelGroups(
    cells: Uint8Array,
    size: number,
    xLimit = size,
    spatialMaterials = false
): MacroVoxelGroups {
    if (!Number.isInteger(size) || size < 1 || cells.length !== size ** 3)
        throw new Error("Cannot group micro voxels: lattice dimensions do not match its cell buffer.");
    if (!Number.isInteger(xLimit) || xLimit < 0 || xLimit > size)
        throw new Error("Cannot group micro voxels: x-slice is outside the lattice.");

    const members = new Uint8Array(cells.length);
    let count = 0;
    for (let z = 0; z + MICRO_PER_MACRO <= size; z += MICRO_PER_MACRO)
        for (let y = 0; y + MICRO_PER_MACRO <= size; y += MICRO_PER_MACRO)
            for (let x = 0; x + MICRO_PER_MACRO <= xLimit; x += MICRO_PER_MACRO) {
                const state = cells[x + size * (y + size * z)];
                if (!state || (!spatialMaterials && state !== 1)) continue;

                let uniform = true;
                for (let dz = 0; dz < MICRO_PER_MACRO && uniform; dz++)
                    for (let dy = 0; dy < MICRO_PER_MACRO && uniform; dy++)
                        for (let dx = 0; dx < MICRO_PER_MACRO; dx++)
                            if (cells[x + dx + size * (y + dy + size * (z + dz))] !== state) {
                                uniform = false;
                                break;
                            }
                if (!uniform) continue;

                for (let dz = 0; dz < MICRO_PER_MACRO; dz++)
                    for (let dy = 0; dy < MICRO_PER_MACRO; dy++)
                        for (let dx = 0; dx < MICRO_PER_MACRO; dx++)
                            members[x + dx + size * (y + dy + size * (z + dz))] = 1;
                count++;
            }
    return { members, count };
}
