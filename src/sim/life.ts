/**
 * Cellular Life stepping and population utilities.
 *
 * Purpose
 *   Advance bounded voxel lattices under configurable birth and survival rules.
 *
 * Highlights
 *   - A weakly-held active-cell index limits Life updates to occupied cells and their frontier.
 *
 * Usage
 *   Used by the session, the GPU backend, seed generation and spatial evaluators.
 *
 * See also: rules.ts, spatial.ts, seeds.ts.
 */
import { NEIGHBOUR_MASKS, type EngineConfig } from "./rules";

/** Convert integer lattice coordinates to the flat x-major buffer index. */
export const index3 = (x: number, y: number, z: number, n: number) => x + n * (y + n * z);

const activeCache = new WeakMap<Uint8Array, number[]>();

/** Return the cached non-zero indexes, building the cache on first access. */
function getActive(cells: Uint8Array) {
    let active = activeCache.get(cells);
    if (!active) {
        active = [];
        for (let i = 0; i < cells.length; i++) if (cells[i]) active.push(i);
        activeCache.set(cells, active);
    }
    return active;
}

/** Build the sparse active-cell index before the next simulation step. */
export function prepareSparseIndex(cells: Uint8Array) {
    getActive(cells);
}

/** Invalidate cached active indexes after direct mutation of a lattice buffer. */
export function invalidateSparseIndex(cells: Uint8Array) {
    activeCache.delete(cells);
}

/** Compute one bounded Life generation using the selected rules and neighborhood. */
export function step(cells: Uint8Array, cfg: EngineConfig): Uint8Array {
    const n = cfg.size,
        out = new Uint8Array(cells.length),
        rules = cfg.ruleSets?.length ? cfg.ruleSets : [cfg.rule];
    const offsets =
        cfg.neighbourMask ?? (cfg.neighbourhood === "moore" ? NEIGHBOUR_MASKS.Moore : NEIGHBOUR_MASKS["Von Neumann"]);
    const birth = rules.map((r) => new Set(r.birth)),
        survive = rules.map((r) => new Set(r.survive));
    const wrap = cfg.boundary === "wrap",
        candidates = new Set<number>();
    for (const i of getActive(cells)) {
        const x = i % n,
            y = Math.floor(i / n) % n,
            z = Math.floor(i / (n * n));
        candidates.add(i);
        for (const [dx, dy, dz] of offsets) {
            let X = x + dx,
                Y = y + dy,
                Z = z + dz;
            if (wrap) {
                X = (X + n) % n;
                Y = (Y + n) % n;
                Z = (Z + n) % n;
            }
            if (X >= 0 && Y >= 0 && Z >= 0 && X < n && Y < n && Z < n) candidates.add(index3(X, Y, Z, n));
        }
    }
    for (const i of candidates) {
        const x = i % n,
            y = Math.floor(i / n) % n,
            z = Math.floor(i / (n * n)),
            state = cells[i];
        if (state > 2) {
            out[i] = state - 1;
            continue;
        }
        if (state === 2) continue;
        let count = 0;
        for (const [dx, dy, dz] of offsets) {
            let X = x + dx,
                Y = y + dy,
                Z = z + dz;
            if (wrap) {
                X = (X + n) % n;
                Y = (Y + n) % n;
                Z = (Z + n) % n;
            }
            if (X >= 0 && Y >= 0 && Z >= 0 && X < n && Y < n && Z < n && cells[index3(X, Y, Z, n)] === 1) count++;
        }
        const sets = state === 1 ? survive : birth,
            flags = sets.map((set) => set.has(count));
        const accepted = (cfg.combine ?? "union") === "intersection" ? flags.every(Boolean) : flags.some(Boolean);
        const decay = Math.max(...rules.map((r) => r.states));
        out[i] = state === 1 ? (accepted ? 1 : decay > 2 ? decay - 1 : 0) : accepted ? 1 : 0;
    }
    const active: number[] = [];
    for (const i of candidates) if (out[i]) active.push(i);
    activeCache.set(out, active);
    return out;
}

/** Count live, decaying, and occupied cells for the selected simulation mode. */
export function population(cells: Uint8Array, spatial = false) {
    let alive = 0,
        decaying = 0,
        elements = 0;
    for (const c of cells)
        if (c === 1) alive++;
        else if (c > 1) {
            if (spatial) elements++;
            else decaying++;
        }
    return { alive, decaying, elements, occupied: alive + elements + decaying };
}

/** Count cells that came alive (state 1) and that stopped being alive between two generations. */
export function generationChange(prev: Uint8Array, next: Uint8Array) {
    let born = 0,
        died = 0;
    for (let i = 0; i < next.length; i++) {
        const was = prev[i] === 1,
            is = next[i] === 1;
        if (is && !was) born++;
        else if (was && !is) died++;
    }
    return { born, died };
}
