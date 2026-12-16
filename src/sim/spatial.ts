/**
 * Local matter simulation.
 *
 * Purpose
 *   Move spatial materials through a bounded voxel lattice without multi-cell jumps.
 *
 * Usage
 *   Called by SimulationSession when the app is in spatial mode.
 *
 * Highlights
 *   - A top-to-bottom traversal prevents falling materials from moving more than one cell per tick.
 *
 * See also: life.ts, reactions.ts, advanced-spatial.ts.
 */
import { cellHash } from "../lib/noise";
import { index3, invalidateSparseIndex } from "./life";
import type { Boundary } from "./rules";

/** Advance falling and flowing materials by at most one cell per generation. */
export function stepSpatial(cells: Uint8Array, size: number, boundary: Boundary = "dead"): Uint8Array {
    const out = cells.slice();

    /** Test whether a destination is empty, applying wraparound when enabled. */
    const empty = (x: number, y: number, z: number) => {
        if (boundary === "wrap") {
            x = (x + size) % size;
            y = (y + size) % size;
            z = (z + size) % size;
        }
        return x >= 0 && y >= 0 && z >= 0 && x < size && y < size && z < size && out[index3(x, y, z, size)] === 0;
    };
    for (let y = size - 1; y >= 0; y--)
        for (let z = 0; z < size; z++)
            for (let x = 0; x < size; x++) {
                const i = index3(x, y, z, size),
                    kind = cells[i];
                if (kind !== 2 && kind !== 3) continue;
                const parity = cellHash(x, y, z) & 1;
                const downY = y - 1;
                if (empty(x, downY, z)) {
                    out[index3(x, downY, z, size)] = kind;
                    out[i] = 0;
                    continue;
                }
                if (kind === 2) {
                    const dirs = parity ? [-1, 1] : [1, -1];
                    let moved = false;
                    for (const dx of dirs) {
                        if (empty(x + dx, downY, z)) {
                            out[index3(x + dx, downY, z, size)] = 2;
                            out[i] = 0;
                            moved = true;
                            break;
                        }
                        if (empty(x, downY, z + dx)) {
                            out[index3(x, downY, z + dx, size)] = 2;
                            out[i] = 0;
                            moved = true;
                            break;
                        }
                    }
                    if (moved) continue;
                } else {
                    const dirs = parity ? [-1, 1] : [1, -1];
                    for (const dx of dirs) {
                        if (empty(x + dx, y, z)) {
                            out[index3(x + dx, y, z, size)] = 3;
                            out[i] = 0;
                            break;
                        }
                        if (empty(x, y, z + dx)) {
                            out[index3(x, y, z + dx, size)] = 3;
                            out[i] = 0;
                            break;
                        }
                    }
                }
            }
    invalidateSparseIndex(out);
    return out;
}
