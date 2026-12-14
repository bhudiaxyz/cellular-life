/**
 * Automata rules and neighbourhood definitions.
 *
 * Purpose
 *   Own the types and named presets shared by the cellular automata engine and UI.
 *
 * Highlights
 *   - Contains data only; simulation and rendering modules depend on it without cycles.
 *
 * Usage
 *   Imported directly by engine logic and exposed through engine.ts.
 *
 * See also: engine.ts, rule-language.ts.
 */
export type Neighbourhood = "moore" | "von-neumann";
export interface Rule {
    name: string;
    birth: number[];
    survive: number[];
    states: number;
    description: string;
}
export const PRESETS: Rule[] = [
    {
        name: "Amoeba",
        birth: [5, 7, 8],
        survive: [4, 5, 6, 7],
        states: 2,
        description: "Branching, irregular growth with organic cavities.",
    },
    {
        name: "445",
        birth: [4],
        survive: [4, 5],
        states: 2,
        description: "A compact classic 3D Life rule; balanced growth and survival.",
    },
    {
        name: "Clouds",
        birth: [6, 7, 8],
        survive: [5, 6, 7],
        states: 2,
        description: "Soft, billowing structures and porous volumes.",
    },
    {
        name: "Crystal",
        birth: [4, 5, 6],
        survive: [5, 6],
        states: 2,
        description: "Dense faceted growth with crystalline edges.",
    },
    {
        name: "Pyroclastic",
        birth: [7, 8, 9],
        survive: [5, 6, 7, 8],
        states: 4,
        description: "Expanding masses with a multi-generation refractory glow.",
    },
    {
        name: "B5/S45",
        birth: [5],
        survive: [4, 5],
        states: 2,
        description: "The compact Bays-style rule used by the original project.",
    },
];
export type NeighbourOffset = [number, number, number];
export interface EngineConfig {
    size: number;
    rule: Rule;
    neighbourhood: Neighbourhood;
    boundary: "dead" | "wrap";
    ruleSets?: Rule[];
    combine?: "union" | "intersection";
    neighbourMask?: NeighbourOffset[];
}
export const NEIGHBOUR_MASKS: Record<string, NeighbourOffset[]> = {
    Moore: Array.from(
        { length: 27 },
        (_, i) => [(i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1] as NeighbourOffset
    ).filter(([x, y, z]) => x || y || z),
    "Von Neumann": [
        [1, 0, 0],
        [-1, 0, 0],
        [0, 1, 0],
        [0, -1, 0],
        [0, 0, 1],
        [0, 0, -1],
    ],
    "Diagonal shell": Array.from(
        { length: 27 },
        (_, i) => [(i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1] as NeighbourOffset
    ).filter(([x, y, z]) => (x || y || z) && Math.abs(x) + Math.abs(y) + Math.abs(z) >= 2),
    "Face + edge": Array.from(
        { length: 27 },
        (_, i) => [(i % 3) - 1, (Math.floor(i / 3) % 3) - 1, Math.floor(i / 9) - 1] as NeighbourOffset
    ).filter(([x, y, z]) => (x || y || z) && Math.abs(x) + Math.abs(y) + Math.abs(z) <= 2),
};
