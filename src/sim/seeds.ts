/**
 * Seed creation and validation.
 *
 * Purpose
 *   Create deterministic initial lattices and validate imported seed data.
 *
 * Usage
 *   Called by SimulationSession and ../store/seed-files.ts.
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
    type NeighbourOffset,
    type Neighbourhood,
    type Rule,
} from "./rules";
import { MAX_LATTICE, MICRO_PER_MACRO } from "./lattice";

/** The seed generators, in the order the seed-pattern menu lists them. */
export const SEED_KINDS = [
    "random",
    "sphere",
    "shell",
    "noise",
    "cross",
    "sand",
    "water",
    "box",
    "macro-clusters",
] as const;

export type SeedKind = (typeof SEED_KINDS)[number];

/** Share of cells a generated seed fills, before its pattern shapes it. */
export const DEFAULT_DENSITY = 0.22;

/** Whether a value names a seed generator. */
export function isSeedKind(value: unknown): value is SeedKind {
    return SEED_KINDS.includes(value as SeedKind);
}

export interface SeedData {
    programSource?: string;
    version: 1;
    size: number;
    cells: number[];
    rule: string;
    simulationMode?: "life" | "spatial";
    maskName?: string;
    ruleConfig?: Rule;
    ruleSets?: Rule[];
    combine?: "union" | "intersection";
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
    seed = 12345,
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
    return d as SeedData;
}
