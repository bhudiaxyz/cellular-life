/**
 * Seed creation and validation.
 *
 * Purpose
 *   Create deterministic initial lattices and validate imported seed data.
 *
 * Highlights
 *   - Generated seeds warm the sparse index used by the Life stepper.
 *
 * Usage
 *   Called by SimulationSession and ../store/seed-files.ts.
 *
 * See also: life.ts, rules.ts.
 */
import { rng } from "../lib/math";
import { index3, prepareSparseIndex } from "./life";
import type { NeighbourOffset, Neighbourhood, Rule } from "./rules";

export type SeedKind = "random" | "sphere" | "shell" | "noise" | "cross" | "sand" | "water" | "box";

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
    boundary?: "dead" | "wrap";
}

/**
 * Generate a deterministic lattice for the selected seed pattern and parameters. "box" fills a
 * centred cube of half-edge `boxRadius` cells at `density` (the presets' own seeds).
 */
export function makeSeed(
    size: number,
    kind: SeedKind = "sphere",
    density = 0.22,
    seed = 12345,
    boxRadius = size / 4
): Uint8Array {
    const cells = new Uint8Array(size ** 3);
    const rand = rng(seed);
    const c = (size - 1) / 2,
        radius = size * 0.34;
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
    if (d.size! < 8 || d.size! > 64) throw new Error("Seed dimensions must be between 8³ and 64³");
    if (
        d.neighbourMask &&
        !d.neighbourMask.every(
            (v) =>
                Array.isArray(v) &&
                v.length === 3 &&
                v.every((x) => Number.isInteger(x) && x >= -1 && x <= 1) &&
                v.some((x) => x !== 0)
        )
    )
        throw new Error("Seed contains an invalid neighbour mask");
    if (!Array.from(d.cells).every((v) => Number.isInteger(v) && v >= 0 && v <= 16))
        throw new Error("Seed contains invalid cell states");
    return d as SeedData;
}
