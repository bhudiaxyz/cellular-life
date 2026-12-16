/**
 * Automata rules and neighbourhood definitions.
 *
 * Purpose
 *   Own the types and named presets shared by the cellular automata engine and UI.
 *
 * Usage
 *   Imported directly by the simulation, session and setup panel.
 *
 * Highlights
 *   - Presets plus the rule limits (neighbour counts, state counts) and the validation every
 *     input path shares (panel, share link, stored presets); no DOM, so any layer can use it.
 *
 * See also: life.ts, rule-language.ts.
 */
import { clamp } from "../lib/math";

export type Neighbourhood = "moore" | "von-neumann";

/** Most neighbours a cell can count (the 26 of the Moore neighbourhood). */
export const MAX_NEIGHBOURS = 26;

/** Cell states a rule may use: 2 is plain Life; more add refractory decay states. */
export const MIN_STATES = 2,
    MAX_STATES = 16;

/** Whether a value is a valid birth / survival neighbour count (an integer 0..MAX_NEIGHBOURS). */
export function isNeighbourCount(value: unknown): value is number {
    return Number.isInteger(value) && (value as number) >= 0 && (value as number) <= MAX_NEIGHBOURS;
}

/** Neighbour counts as a sorted list without repeats. */
export function sortedCounts(counts: Iterable<number>): number[] {
    return [...new Set(counts)].sort((a, b) => a - b);
}

/** Parse a comma- or space-separated list (user input, a link), keeping only valid neighbour counts. */
export function parseCounts(text: string): number[] {
    return sortedCounts(text.split(/[ ,]+/).filter(Boolean).map(Number).filter(isNeighbourCount));
}

/** A state count from untrusted input: a whole number in MIN_STATES..MAX_STATES (MIN_STATES if not a number). */
export function clampStates(value: unknown): number {
    return clamp(Math.round(Number(value)) || MIN_STATES, MIN_STATES, MAX_STATES);
}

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

/** The box seed of a rule that names none. */
export const DEFAULT_BOX_SEED: PresetSeed = { density: 0.3, radius: 5 };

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
    // Softology-style 3D rules, as listed by williamyang98/3D-Cellular-Automata (survival/birth/states).
    {
        name: "Blob",
        seed: { density: 0.3, radius: 5 },
        birth: counts("5-7,12-13,15"),
        survive: counts("9-26"),
        states: 5,
        description: "Amoeba with a short decay tail: pulsing, rounded blobs.",
    },
    {
        name: "Classic",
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
        name: "Condense",
        seed: { density: 0.5, radius: 1, relative: true },
        birth: counts("13-14,17-19"),
        survive: counts("13-26"),
        states: 2,
        description: "A dense random fill condenses into smooth, billowing masses.",
    },
    {
        name: "Crystal",
        birth: [4, 5, 6],
        survive: [5, 6],
        states: 2,
        description: "Dense faceted growth with crystalline edges.",
    },
    {
        name: "Snowflake",
        seed: { density: 1, radius: 1 },
        birth: counts("1,3"),
        survive: counts("0-6"),
        states: 2,
        neighbourhood: "von-neumann",
        description: "Face-neighbour crystal that grows from a single cell.",
    },
    {
        name: "Strata",
        seed: { density: 1, radius: 1 },
        birth: counts("1-3"),
        survive: counts("1-3"),
        states: 5,
        neighbourhood: "von-neumann",
        description: "Layered face-neighbour crystal with decaying shells.",
    },
    {
        name: "Pyroclastic",
        birth: [7, 8, 9],
        survive: [5, 6, 7, 8],
        states: 4,
        description: "Expanding masses with a multi-generation refractory glow.",
    },
    {
        name: "Pulsar",
        birth: [5],
        survive: [4, 5],
        states: 2,
        description: "The compact Bays-style B5/S45 rule; the splash emblem's oscillator.",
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
        name: "Lichen",
        seed: { density: 0.3, radius: 5 },
        birth: counts("6-8"),
        survive: counts("6-8"),
        states: 3,
        description: "B678/S678: symmetric birth and survival, slow, crusty growth.",
    },
    {
        name: "Coral",
        seed: { density: 0.3, radius: 6 },
        birth: counts("6-7,9,12"),
        survive: counts("5-8"),
        states: 4,
        description: "Slow branching growth into reef-like structures.",
    },
    {
        name: "Pulse Waves",
        seed: { density: 0.3, radius: 1 },
        birth: counts("1-3"),
        survive: counts("3"),
        states: 10,
        description: "A small core sends shells of decaying cells rippling outward.",
    },
    {
        name: "Architecture",
        seed: { density: 0.35, radius: 4 },
        birth: counts("3"),
        survive: counts("4-6"),
        states: 2,
        description: "Builds blocky walls and chambers.",
    },
];

/** The preset of that name (built-in or saved by the user), or undefined. */
export function findPreset(name: string | null | undefined): Rule | undefined {
    return PRESETS.find((preset) => preset.name === name);
}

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

/** Lattice edges: cells beyond them are dead, or the lattice wraps around (a torus). */
export type Boundary = "dead" | "wrap";

/** How several rule sets combine: a cell lives when any rule accepts it, or only when all do. */
export type Combine = "union" | "intersection";

/** Most rule sets that run at once: the main rule plus the additional ones. */
export const MAX_RULE_SETS = 4;

/** The neighbourhoods, boundaries and combinations with their menu labels (the first is the default). */
export const NEIGHBOURHOODS: readonly { value: Neighbourhood; label: string }[] = [
    { value: "moore", label: `Moore · ${MAX_NEIGHBOURS} neighbours` },
    { value: "von-neumann", label: "Von Neumann · 6 neighbours" },
];
export const BOUNDARIES: readonly { value: Boundary; label: string }[] = [
    { value: "dead", label: "Dead outside · finite" },
    { value: "wrap", label: "Wrap around · toroidal" },
];
export const COMBINES: readonly { value: Combine; label: string }[] = [
    { value: "union", label: "Union · any rule matches" },
    { value: "intersection", label: "Intersection · all rules match" },
];

/** The name of a rule typed in by hand (or shared by its counts) rather than a preset. */
export const CUSTOM_RULE = "Custom";

/** The mask names besides NEIGHBOUR_MASKS: the neighbourhood's own offsets, and typed-in offsets. */
export const DEFAULT_MASK = "default",
    CUSTOM_MASK = "custom";

/** Copy a rule and its count lists, so editing it never changes a shared preset. */
export function copyRule(rule: Rule): Rule {
    return { ...rule, birth: [...rule.birth], survive: [...rule.survive] };
}

/** A neighbourhood from untrusted input; `fallback` when it names neither. */
export function toNeighbourhood(value: unknown, fallback: Neighbourhood = "moore"): Neighbourhood {
    return value === "von-neumann" || value === "moore" ? value : fallback;
}

/** Whether a value is a custom-mask offset: three integers in -1..1, not all zero. */
export function isNeighbourOffset(value: unknown): value is NeighbourOffset {
    return (
        Array.isArray(value) &&
        value.length === 3 &&
        value.every((v) => Number.isInteger(v) && v >= -1 && v <= 1) &&
        value.some((v) => v !== 0)
    );
}

export interface EngineConfig {
    size: number;
    rule: Rule;
    neighbourhood: Neighbourhood;
    boundary: Boundary;
    ruleSets?: Rule[];
    combine?: Combine;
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
