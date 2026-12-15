/**
 * Material reaction rules.
 *
 * Purpose
 *   Define material identifiers and deterministic conversions for sparse voxel worlds.
 *
 * Usage
 *   Called by world-simulation.ts; callers may provide a custom reaction table.
 *
 * Highlights
 *   - Reactions are evaluated from the previous generation to avoid order-dependent cascades.
 *
 * See also: chunked-world.ts, world-simulation.ts, advanced-spatial.ts.
 */
import { ChunkedVoxelWorld } from "./chunked-world";

export type Material = "air" | "life" | "sand" | "water" | "stone" | "algae" | "crystal" | "fire" | "ash";
export const MATERIAL_ID: Record<Material, number> = {
    air: 0,
    life: 1,
    sand: 2,
    water: 3,
    stone: 4,
    algae: 5,
    crystal: 6,
    fire: 7,
    ash: 8,
};
export interface Reaction {
    name: string;
    from: Material;
    to: Material;
    catalyst: Material;
    min: number;
    chance: number;
}
export const DEFAULT_REACTIONS: Reaction[] = [
    { name: "Photosynthesis", from: "water", to: "algae", catalyst: "life", min: 3, chance: 0.16 },
    { name: "Crystallisation", from: "water", to: "crystal", catalyst: "stone", min: 4, chance: 0.08 },
    { name: "Combustion", from: "life", to: "ash", catalyst: "fire", min: 1, chance: 0.45 },
    { name: "Fire propagation", from: "life", to: "fire", catalyst: "fire", min: 1, chance: 0.28 },
];
const around: readonly [number, number, number][] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
];
/** Deterministic local reactions: coordinate+generation hashing avoids nondeterministic replay. */
export function applyReactions(
    world: ChunkedVoxelWorld,
    generation: number,
    reactions = DEFAULT_REACTIONS
): ChunkedVoxelWorld {
    const next = world.clone();
    for (const [x, y, z, material] of world.entries())
        for (const r of reactions) {
            if (material !== MATERIAL_ID[r.from]) continue;
            let catalysts = 0;
            for (const [dx, dy, dz] of around)
                if (world.get(x + dx, y + dy, z + dz) === MATERIAL_ID[r.catalyst]) catalysts++;
            if (catalysts < r.min) continue;
            const hash =
                Math.abs(
                    Math.imul(x + generation * 17, 73856093) ^
                        Math.imul(y + generation * 31, 19349663) ^
                        Math.imul(z + generation * 47, 83492791)
                ) % 10000;
            if (hash < r.chance * 10000) {
                next.set(x, y, z, MATERIAL_ID[r.to]);
                break;
            }
        }
    return next;
}
