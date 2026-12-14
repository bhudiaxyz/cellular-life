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
export const index3 = (x: number, y: number, z: number, n: number) => x + n * (y + n * z);
const activeCache = new WeakMap<Uint8Array, number[]>();
export function invalidateSparseIndex(cells: Uint8Array) {
    activeCache.delete(cells);
}
function getActive(cells: Uint8Array) {
    let active = activeCache.get(cells);
    if (!active) {
        active = [];
        for (let i = 0; i < cells.length; i++) if (cells[i]) active.push(i);
        activeCache.set(cells, active);
    }
    return active;
}
export function makeSeed(
    size: number,
    kind: "random" | "sphere" | "shell" | "noise" | "cross" | "sand" | "water" = "sphere",
    density = 0.22,
    seed = 12345
): Uint8Array {
    const cells = new Uint8Array(size ** 3);
    let s = seed >>> 0;
    const rand = () => {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        return s / 4294967296;
    };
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
                else if (kind === "sphere") on = d < 0.72 && rand() < density * 2.8;
                else if (kind === "shell") on = Math.abs(d - 0.72) < 0.13 && rand() < 0.92;
                else if (kind === "noise") on = rand() < density && d < 1.0;
                else if (kind === "sand") on = y > size * 0.55 && rand() < density * 2;
                else if (kind === "water") on = y > size * 0.55 && rand() < density * 2;
                else on = (Math.abs(dx) < 1.5 || Math.abs(dy) < 1.5 || Math.abs(dz) < 1.5) && d < 1.0;
                cells[index3(x, y, z, size)] = kind === "sand" ? (on ? 2 : 0) : kind === "water" ? (on ? 3 : 0) : +on;
            }
    getActive(cells);
    return cells;
}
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
    // The active index is cached per generation buffer. Only active cells and their one-cell
    // neighbourhood frontier can change; empty space outside this frontier remains empty.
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
/** SandPond-inspired local matter automaton. States: 0 air, 1 organism, 2 sand,
 * 3 water, 4 immobile stone. Matter moves only into locally empty neighbouring cells. */
export function stepSpatial(cells: Uint8Array, size: number, boundary: "dead" | "wrap" = "dead"): Uint8Array {
    const out = cells.slice();
    const at = (x: number, y: number, z: number) => x + size * (y + size * z);
    const empty = (x: number, y: number, z: number) => {
        if (boundary === "wrap") {
            x = (x + size) % size;
            y = (y + size) % size;
            z = (z + size) % size;
        }
        return x >= 0 && y >= 0 && z >= 0 && x < size && y < size && z < size && out[at(x, y, z)] === 0;
    };
    // Top-to-bottom traversal prevents a falling element from moving more than one cell per tick.
    for (let y = size - 1; y >= 0; y--)
        for (let z = 0; z < size; z++)
            for (let x = 0; x < size; x++) {
                const i = at(x, y, z),
                    kind = cells[i];
                if (kind !== 2 && kind !== 3) continue;
                const parity = ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 1;
                const downY = y - 1;
                if (empty(x, downY, z)) {
                    out[at(x, downY, z)] = kind;
                    out[i] = 0;
                    continue;
                }
                if (kind === 2) {
                    const dirs = parity ? [-1, 1] : [1, -1];
                    let moved = false;
                    for (const dx of dirs) {
                        if (empty(x + dx, downY, z)) {
                            out[at(x + dx, downY, z)] = 2;
                            out[i] = 0;
                            moved = true;
                            break;
                        }
                        if (empty(x, downY, z + dx)) {
                            out[at(x, downY, z + dx)] = 2;
                            out[i] = 0;
                            moved = true;
                            break;
                        }
                    }
                    if (moved) continue;
                } else {
                    const dirs = parity ? [-1, 1] : [1, -1];
                    for (const dx of dirs) {
                        if (empty(x + dx, y, z)) {
                            out[at(x + dx, y, z)] = 3;
                            out[i] = 0;
                            break;
                        }
                        if (empty(x, y, z + dx)) {
                            out[at(x, y, z + dx)] = 3;
                            out[i] = 0;
                            break;
                        }
                    }
                }
            }
    invalidateSparseIndex(out);
    return out;
}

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
export function exportSeed(cells: Uint8Array, size: number, rule: string): SeedData {
    return { version: 1, size, cells: Array.from(cells), rule };
}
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
    if (!Array.from(d.cells).every((v) => Number.isInteger(v) && v >= 0 && v <= 8))
        throw new Error("Seed contains invalid cell states");
    return d as SeedData;
}
