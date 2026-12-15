/**
 * Chunked-world simulation step.
 *
 * Purpose
 *   Advance an unbounded sparse voxel world with movement and material reactions.
 *
 * Usage
 *   Use with ChunkedVoxelWorld for sparse worlds that exceed the bounded automata lattice.
 *
 * Highlights
 *   - Reactions evaluate against the prior generation and commit together after movement.
 *
 * See also: chunked-world.ts, reactions.ts.
 */
import { ChunkedVoxelWorld } from "./chunked-world";
import { applyReactions, MATERIAL_ID, type Reaction } from "./reactions";

/** One deterministic tick for an unbounded sparse world. Sand falls; water falls then flows;
 * material reactions are evaluated against the previous generation and committed together. */
export function tickChunkedWorld(
    world: ChunkedVoxelWorld,
    generation: number,
    reactions?: Reaction[]
): ChunkedVoxelWorld {
    const moved = world.clone();
    const snapshot = Array.from(world.entries()).sort((a, b) => b[1] - a[1] || a[2] - b[2] || a[0] - b[0]);
    for (const [x, y, z, kind] of snapshot) {
        if (world.get(x, y, z) !== kind) continue;
        if (kind !== MATERIAL_ID.sand && kind !== MATERIAL_ID.water) continue;
        const below = world.get(x, y - 1, z);
        if (below === 0) {
            moved.set(x, y, z, 0);
            moved.set(x, y - 1, z, kind);
            continue;
        }
        if (kind === MATERIAL_ID.water) {
            const parity = (x + y + z + generation) & 1,
                dirs = parity ? [-1, 1] : [1, -1];
            // Read the updated world so two water cells cannot claim the same destination.
            for (const dx of dirs) {
                if (moved.get(x + dx, y, z) === 0) {
                    moved.set(x, y, z, 0);
                    moved.set(x + dx, y, z, kind);
                    break;
                }
                if (moved.get(x, y, z + dx) === 0) {
                    moved.set(x, y, z, 0);
                    moved.set(x, y, z + dx, kind);
                    break;
                }
            }
        }
    }
    return applyReactions(moved, generation, reactions);
}
