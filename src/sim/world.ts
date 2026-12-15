/**
 * Sparse chunked voxel world and its simulation tick.
 *
 * Purpose
 *   Store an unbounded voxel world in fixed-size chunks and advance it one tick: material movement
 *   and local reactions.
 *
 * Usage
 *   Covered by scripts/check.ts; not yet wired into the app, which uses the bounded lattice.
 *
 * Highlights
 *   - Chunks are created on write and keyed by signed chunk coordinates; ticks are deterministic.
 *
 * See also: reactions.ts, spatial.ts.
 */
import { applyReactions, MATERIAL_ID, type Reaction } from "./reactions";

export const CHUNK_SIZE = 16,
    CHUNK_VOLUME = CHUNK_SIZE ** 3;

type Chunk = Uint8Array;

/** Map signed voxel coordinates to their containing chunk coordinate. */
const floorDiv = (v: number) => Math.floor(v / CHUNK_SIZE),
    /** Convert a signed voxel coordinate to its local non-negative chunk offset. */
    mod = (v: number) => ((v % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;

/** Build the stable string key used to index a chunk by its coordinates. */
const key = (x: number, y: number, z: number) => `${x},${y},${z}`;

export class ChunkedVoxelWorld {
    private chunks = new Map<string, Chunk>();

    /** Return the number of allocated chunks. */
    get chunkCount() {
        return this.chunks.size;
    }

    /** Count non-empty voxels across all allocated chunks. */
    get occupiedCount() {
        let n = 0;
        for (const c of this.chunks.values()) for (const v of c) if (v) n++;
        return n;
    }

    /** Read a voxel, returning air for an unallocated chunk or empty cell. */
    get(x: number, y: number, z: number): number {
        const c = this.chunks.get(key(floorDiv(x), floorDiv(y), floorDiv(z)));
        return c?.[mod(x) + CHUNK_SIZE * (mod(y) + CHUNK_SIZE * mod(z))] ?? 0;
    }

    /** Write a material value and reclaim the chunk if it becomes empty. */
    set(x: number, y: number, z: number, value: number): void {
        if (!Number.isInteger(value) || value < 0 || value > 255)
            throw new Error("Voxel material must be an integer from 0 to 255.");
        const cx = floorDiv(x),
            cy = floorDiv(y),
            cz = floorDiv(z),
            k = key(cx, cy, cz),
            i = mod(x) + CHUNK_SIZE * (mod(y) + CHUNK_SIZE * mod(z));
        let c = this.chunks.get(k);
        if (!c && value) {
            c = new Uint8Array(CHUNK_VOLUME);
            this.chunks.set(k, c);
        }
        if (!c) return;
        c[i] = value;
        if (value === 0) {
            let any = false;
            for (const v of c)
                if (v) {
                    any = true;
                    break;
                }
            if (!any) this.chunks.delete(k);
        }
    }
    /** Iterate over occupied voxels as world-space coordinate and material tuples. */
    *entries(): IterableIterator<[number, number, number, number]> {
        for (const [k, c] of this.chunks) {
            const [cx, cy, cz] = k.split(",").map(Number);
            for (let i = 0; i < c.length; i++)
                if (c[i]) {
                    const x = i % CHUNK_SIZE,
                        y = Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE,
                        z = Math.floor(i / (CHUNK_SIZE * CHUNK_SIZE));
                    yield [cx * CHUNK_SIZE + x, cy * CHUNK_SIZE + y, cz * CHUNK_SIZE + z, c[i]];
                }
        }
    }

    /** Release every allocated chunk. */
    clear() {
        this.chunks.clear();
    }

    /** Return an independent copy of the world's allocated chunks. */
    clone() {
        const w = new ChunkedVoxelWorld();
        for (const [k, c] of this.chunks) w.chunks.set(k, c.slice());
        return w;
    }

    /** Serialize the world with its format version and chunk size. */
    toJSON() {
        return { version: 1, chunkSize: CHUNK_SIZE, voxels: Array.from(this.entries()) };
    }

    /** Validate and restore a serialized chunked world. */
    static fromJSON(value: unknown) {
        const d = value as { version?: number; chunkSize?: number; voxels?: number[][] };
        if (d?.version !== 1 || d.chunkSize !== CHUNK_SIZE || !Array.isArray(d.voxels))
            throw new Error("Unsupported chunked-world format.");
        const w = new ChunkedVoxelWorld();
        for (const v of d.voxels) {
            if (!Array.isArray(v) || v.length !== 4 || !v.every(Number.isInteger))
                throw new Error("Invalid voxel entry.");
            w.set(v[0], v[1], v[2], v[3]);
        }
        return w;
    }
}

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
