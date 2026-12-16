/**
 * Seed creation and validation.
 *
 * Purpose
 *   Create deterministic initial lattices and validate imported seed data, and list the seed
 *   patterns and simulation models with their menu labels (SEED_KINDS, SIMULATION_MODES).
 *
 * Usage
 *   Called by SimulationSession and ../store/seed-files.ts; the lists build ../ui/world-controls.ts.
 *
 * Highlights
 *   - Generated seeds warm the sparse index used by the Life stepper.
 *   - Macro-cluster seeds provide complete 3³ cores with scattered microvoxel attachments.
 *
 * See also: life.ts, rules.ts, lattice.ts.
 */
import { clamp, rng } from "../lib/math";
import { index3, prepareSparseIndex } from "./life";
import {
    isNeighbourOffset,
    MAX_STATES,
    type Boundary,
    type Combine,
    type NeighbourOffset,
    type Neighbourhood,
    type Rule,
} from "./rules";
import { MAX_LATTICE, MICRO_PER_MACRO } from "./lattice";

/** The seed generators and their menu labels, in menu order (the first is the default). */
export const SEED_KINDS = [
    { value: "sphere", label: "Organic sphere" },
    { value: "shell", label: "Hollow shell" },
    { value: "cross", label: "3D cross" },
    { value: "random", label: "Random field" },
    { value: "noise", label: "Sparse noise" },
    { value: "sand", label: "Sand pile" },
    { value: "water", label: "Water volume" },
    { value: "box", label: "Centred box · preset seed" },
    { value: "macro-clusters", label: "Macro clusters · 3³ cores" },
] as const;

export type SeedKind = (typeof SEED_KINDS)[number]["value"];

/** The number the starting seed is generated from (New seed draws a random one). */
export const DEFAULT_SEED = 12345;

/** Seed numbers are 32-bit: whole numbers from 0 up to, not including, SEED_LIMIT. */
export const SEED_LIMIT = 2 ** 32;

/** Whether a value is a valid seed number. */
export function isSeedNumber(value: unknown): value is number {
    return Number.isInteger(value) && (value as number) >= 0 && (value as number) < SEED_LIMIT;
}

/** Share of cells a generated seed fills, before its pattern shapes it. */
export const DEFAULT_DENSITY = 0.22;

/** The simulation models with their menu labels (the first is the default). */
export const SIMULATION_MODES = [
    { value: "life", label: "Life · birth / survival" },
    { value: "spatial", label: "Spatial matter · local interactions" },
] as const;

export type SimulationMode = (typeof SIMULATION_MODES)[number]["value"];

export interface SeedData {
    programSource?: string;
    version: 1;
    size: number;
    cells: number[];
    rule: string;
    simulationMode?: SimulationMode;
    /** The number the cells were generated from, when they came from a generated seed. */
    seedNumber?: number;
    maskName?: string;
    ruleConfig?: Rule;
    ruleSets?: Rule[];
    combine?: Combine;
    neighbourMask?: NeighbourOffset[];
    neighbourhood?: Neighbourhood;
    boundary?: Boundary;
}

/**
 * Generate a deterministic lattice for the selected seed pattern and parameters. "box" fills a
 * centred cube of half-edge `boxRadius` cells at `density`; "macro-clusters" adds full 3³ cores
 * with a sparse one-cell fringe.
 */
export function makeSeed(
    size: number,
    kind: SeedKind = "sphere",
    density = DEFAULT_DENSITY,
    seed = DEFAULT_SEED,
    boxRadius = size / 4
): Uint8Array {
    const cells = new Uint8Array(size ** 3);
    const rand = rng(seed);
    const c = (size - 1) / 2,
        radius = size * 0.34;
    if (kind === "macro-clusters") {
        const blockCount = Math.floor(size / MICRO_PER_MACRO),
            coreChance = clamp(density * 2.8, 0, 1),
            attachmentChance = clamp(density * 0.55, 0, 1),
            coreBlocks: [number, number, number][] = [];
        for (let bz = 0; bz < blockCount; bz++)
            for (let by = 0; by < blockCount; by++)
                for (let bx = 0; bx < blockCount; bx++) {
                    const x = bx * MICRO_PER_MACRO + (MICRO_PER_MACRO - 1) / 2,
                        y = by * MICRO_PER_MACRO + (MICRO_PER_MACRO - 1) / 2,
                        z = bz * MICRO_PER_MACRO + (MICRO_PER_MACRO - 1) / 2,
                        d = Math.hypot(x - c, y - c, z - c) / radius;
                    if (d >= 0.72 || rand() >= coreChance) continue;
                    coreBlocks.push([bx, by, bz]);
                    for (let dz = 0; dz < MICRO_PER_MACRO; dz++)
                        for (let dy = 0; dy < MICRO_PER_MACRO; dy++)
                            for (let dx = 0; dx < MICRO_PER_MACRO; dx++)
                                cells[
                                    index3(
                                        bx * MICRO_PER_MACRO + dx,
                                        by * MICRO_PER_MACRO + dy,
                                        bz * MICRO_PER_MACRO + dz,
                                        size
                                    )
                                ] = 1;
                }

        const cores = cells.slice(),
            fringe = new Uint8Array(cells.length);
        for (const [bx, by, bz] of coreBlocks)
            for (let dz = 0; dz < MICRO_PER_MACRO; dz++)
                for (let dy = 0; dy < MICRO_PER_MACRO; dy++)
                    for (let dx = 0; dx < MICRO_PER_MACRO; dx++) {
                        const x = bx * MICRO_PER_MACRO + dx,
                            y = by * MICRO_PER_MACRO + dy,
                            z = bz * MICRO_PER_MACRO + dz;
                        for (let fz = -1; fz <= 1; fz++)
                            for (let fy = -1; fy <= 1; fy++)
                                for (let fx = -1; fx <= 1; fx++) {
                                    if (!fx && !fy && !fz) continue;
                                    const X = x + fx,
                                        Y = y + fy,
                                        Z = z + fz;
                                    if (X < 0 || Y < 0 || Z < 0 || X >= size || Y >= size || Z >= size) continue;
                                    const i = index3(X, Y, Z, size);
                                    if (!cores[i]) fringe[i] = 1;
                                }
                    }
        for (let i = 0; i < cells.length; i++) if (fringe[i] && rand() < attachmentChance) cells[i] = 1;
        prepareSparseIndex(cells);
        return cells;
    }

    for (let z = 0; z < size; z++)
        for (let y = 0; y < size; y++)
            for (let x = 0; x < size; x++) {
                const dx = x - c,
                    dy = y - c,
                    dz = z - c,
                    d = Math.sqrt(dx * dx + dy * dy + dz * dz) / radius;
                let on = false;
                if (kind === "random") on = rand() < density;
                else if (kind === "box")
                    on = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz)) <= boxRadius && rand() < density;
                else if (kind === "sphere") on = d < 0.72 && rand() < density * 2.8;
                else if (kind === "shell") on = Math.abs(d - 0.72) < 0.13 && rand() < 0.92;
                else if (kind === "noise") on = rand() < density && d < 1.0;
                else if (kind === "sand") on = y > size * 0.55 && rand() < density * 2;
                else if (kind === "water") on = y > size * 0.55 && rand() < density * 2;
                else on = (Math.abs(dx) < 1.5 || Math.abs(dy) < 1.5 || Math.abs(dz) < 1.5) && d < 1.0;
                cells[index3(x, y, z, size)] = kind === "sand" ? (on ? 2 : 0) : kind === "water" ? (on ? 3 : 0) : +on;
            }
    prepareSparseIndex(cells);
    return cells;
}

/**
 * Make a seed symmetric in x, y and z: the low corner octant is reflected into the other seven, so
 * a symmetric rule grows a symmetric, crystal-like structure. Returns a new lattice.
 */
export function mirrorSeed(cells: Uint8Array, size: number): Uint8Array {
    const out = new Uint8Array(cells.length);

    /** The coordinate's reflection into the low half of its axis. */
    const low = (c: number) => Math.min(c, size - 1 - c);
    for (let z = 0; z < size; z++)
        for (let y = 0; y < size; y++)
            for (let x = 0; x < size; x++) out[index3(x, y, z, size)] = cells[index3(low(x), low(y), low(z), size)];
    prepareSparseIndex(out);
    return out;
}

/** Serialize the base lattice fields into the versioned seed shape. */
export function exportSeed(cells: Uint8Array, size: number, rule: string): SeedData {
    return { version: 1, size, cells: Array.from(cells), rule };
}

/** Validate untrusted seed data and return it in the typed seed format. */
export function importSeed(data: unknown): SeedData {
    if (!data || typeof data !== "object") throw new Error("Invalid seed file");
    const d = data as Partial<SeedData>;
    if (d.version !== 1 || !Number.isInteger(d.size) || !d.cells || d.cells.length !== (d.size as number) ** 3)
        throw new Error("Seed file has an unsupported format or invalid dimensions");
    if (d.size! < 8 || d.size! > MAX_LATTICE) throw new Error(`Seed dimensions must be between 8³ and ${MAX_LATTICE}³`);
    if (d.neighbourMask && !d.neighbourMask.every(isNeighbourOffset))
        throw new Error("Seed contains an invalid neighbour mask");
    if (!Array.from(d.cells).every((v) => Number.isInteger(v) && v >= 0 && v <= MAX_STATES))
        throw new Error("Seed contains invalid cell states");
    if (d.seedNumber !== undefined && !isSeedNumber(d.seedNumber))
        throw new Error("Seed contains an invalid seed number");
    return d as SeedData;
}
