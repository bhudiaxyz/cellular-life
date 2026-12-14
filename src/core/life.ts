/**
 * Life — a 3D cellular automaton on a small bounded voxel lattice (Bays' rule B5/S45).
 *
 * Purpose
 *   Conway's Game of Life carried into three dimensions: each cell counts its 26 neighbours, a dead
 *   cell with BIRTH live neighbours is born and a live one with a SURVIVE count lives on.
 *
 * Operations
 *   - lifeStep(cells, n): the next generation of an n³ lattice (cells outside it are dead).
 *   - PULSAR: the seed of a period-2 oscillator in a LIFE_N³ lattice.
 *
 * Highlights
 *   - PULSAR alternates between the cells with exactly one coordinate on the faces of the inner
 *     4³ box (a hollow ball) and those with exactly two (the box's edges): scripts/check.ts asserts it.
 *
 * See also: ui/emblem.ts (the splash draws both generations), scripts/check.ts.
 */

/** Neighbour counts that give birth to a dead cell and keep a live one alive. */
export const BIRTH = [5],
    SURVIVE = [4, 5];
/** The emblem's lattice edge, in cells. */
export const LIFE_N = 6;

/** The next generation of an n³ lattice (index x + n·(y + n·z), 1 = alive). */
export function lifeStep(cells: Uint8Array, n: number) {
    const out = new Uint8Array(n * n * n);
    for (let z = 0; z < n; z++)
        for (let y = 0; y < n; y++)
            for (let x = 0; x < n; x++) {
                let k = 0;
                for (let dz = -1; dz <= 1; dz++)
                    for (let dy = -1; dy <= 1; dy++)
                        for (let dx = -1; dx <= 1; dx++) {
                            const X = x + dx,
                                Y = y + dy,
                                Z = z + dz;
                            if ((dx || dy || dz) && X >= 0 && Y >= 0 && Z >= 0 && X < n && Y < n && Z < n)
                                k += cells[X + n * (Y + n * Z)];
                        }
                const i = x + n * (y + n * z);
                out[i] = +(cells[i] ? SURVIVE : BIRTH).includes(k);
            }
    return out;
}

/** The oscillator's seed: cells of the inner 4³ box with exactly one coordinate on its faces. */
export const PULSAR = new Uint8Array(LIFE_N ** 3).map((_, i) => {
    const c = [i % LIFE_N, Math.floor(i / LIFE_N) % LIFE_N, Math.floor(i / LIFE_N ** 2)];
    if (c.some((v) => v < 1 || v > LIFE_N - 2)) return 0;
    return +(c.filter((v) => v === 1 || v === LIFE_N - 2).length === 1);
});
