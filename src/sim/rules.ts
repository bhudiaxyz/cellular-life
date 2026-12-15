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
 *   Imported directly by the simulation, session and setup panel.
 *
 * See also: life.ts, rule-language.ts.
 */

export type Neighbourhood = "moore" | "von-neumann";

export interface Rule {
    name: string;
    birth: number[];
    survive: number[];
    states: number;
    description: string;
    /** Neighbourhood the preset was designed for; Moore when absent. */
    neighbourhood?: Neighbourhood;
    /** Seed the preset starts from: a centred box filled at `density`, of half-edge `radius` cells (or that share of half the lattice when `relative`). */
    seed?: PresetSeed;
    /** Saved in this browser by the user (store/user-presets.ts), not built in. */
    user?: boolean;
}

export interface PresetSeed {
    density: number;
    radius: number;
    relative?: boolean;
}

/** Expand a range list such as "5-7,12-13,15" into sorted neighbour counts. */
function counts(spec: string): number[] {
    return spec.split(",").flatMap((part) => {
        const [lo, hi = lo] = part.split("-").map(Number);
        return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
    });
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
    // Softology-style 3D rules, as listed by williamyang98/3D-Cellular-Automata (survival/birth/states).
    {
        name: "Amoeba 2",
        seed: { density: 0.3, radius: 5 },
        birth: counts("5-7,12-13,15"),
        survive: counts("9-26"),
        states: 5,
        description: "Amoeba with a short decay tail: pulsing, rounded blobs.",
    },
    {
        name: "Builder",
        seed: { density: 0.35, radius: 7 },
        birth: counts("4,6,8-9"),
        survive: counts("6,9"),
        states: 10,
        description: "Grows scaffold-like lattices with long decay trails.",
    },
    {
        name: "Crystal Growth 1",
        seed: { density: 1, radius: 1 },
        birth: counts("1,3"),
        survive: counts("0-6"),
        states: 2,
        neighbourhood: "von-neumann",
        description: "Face-neighbour crystal that grows from a single cell.",
    },
    {
        name: "Crystal Growth 2",
        seed: { density: 1, radius: 1 },
        birth: counts("1-3"),
        survive: counts("1-3"),
        states: 5,
        neighbourhood: "von-neumann",
        description: "Layered face-neighbour crystal with decaying shells.",
    },
    {
        name: "Slow Decay",
        seed: { density: 0.45, radius: 1, relative: true },
        birth: counts("13-26"),
        survive: counts("8,11,13-26"),
        states: 5,
        description: "A dense mass that erodes slowly from its surface.",
    },
    {
        name: "Spiky Growth",
        seed: { density: 0.32, radius: 7 },
        birth: counts("4,12-13,15"),
        survive: counts("7-26"),
        states: 10,
        description: "Spiky outgrowths with long refractory trails.",
    },
    {
        name: "Ripple Cube",
        seed: { density: 0.35, radius: 10 },
        birth: counts("4,12-13,15"),
        survive: counts("8-26"),
        states: 10,
        description: "Expanding cube with rippling decay shells.",
    },
    {
        name: "678 678",
        seed: { density: 0.3, radius: 5 },
        birth: counts("6-8"),
        survive: counts("6-8"),
        states: 3,
        description: "Symmetric birth and survival: slow, coral-like growth.",
    },
];

/** Add a user preset, replacing a user preset of the same name; built-in names are refused. */
export function addPreset(rule: Rule): boolean {
    const at = PRESETS.findIndex((preset) => preset.name === rule.name);
    if (at >= 0 && !PRESETS[at].user) return false;
    if (at >= 0) PRESETS[at] = rule;
    else PRESETS.push(rule);
    return true;
}

/** Remove a user preset by name; built-in presets stay. */
export function removePreset(name: string): boolean {
    const at = PRESETS.findIndex((preset) => preset.name === name && preset.user);
    if (at >= 0) PRESETS.splice(at, 1);
    return at >= 0;
}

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
