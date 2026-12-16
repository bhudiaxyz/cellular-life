/**
 * Splash screen: boot-stage progress and the animated voxel emblem.
 *
 * Purpose
 *   Report startup stages on the splash (BootScreen) and draw the emblem: a period-2 3D Life
 *   oscillator (PULSAR under B5/S45) rendered as isometric macro and micro voxels.
 *
 * Usage
 *   app.ts creates the BootScreen and calls drawEmblem() once; scripts/check.ts covers lifeStep.
 *
 * Highlights
 *   - The oscillator returns to its seed after two generations, so the emblem loops seamlessly.
 *
 * See also: ../app/app.ts, ../lib/colors.ts, ../render/voxel.ts.
 */
import { requireElement } from "../components/dom";
import { CELL, CELL_NEXT, cssHex, shadeHex } from "../lib/colors";
import { voxelHash } from "../render/voxel";
import { MICRO_PER_MACRO } from "../sim/lattice";

const STEPS = [
    "Preparing the voxel renderer",
    "Forming the backdrop clouds",
    "Seeding the automaton",
    "Checking compute support",
    "Rendering the first frame",
    "Ready",
];

export class BootScreen {
    private readonly root = requireElement<HTMLElement>("#boot");
    private readonly appShell = requireElement<HTMLElement>("#app-shell");
    private readonly stepLabel = requireElement<HTMLElement>("#boot-step");
    private readonly progress = requireElement<HTMLElement>("#boot-progress");
    private readonly gauge = requireElement<HTMLElement>("#boot-gauge");
    private readonly subtitle = requireElement<HTMLElement>("#boot-sub");

    /** Display one startup stage and wait briefly for it to paint. */
    async showStep(index: number) {
        const label = STEPS[index];
        if (!label) throw new Error(`Unknown startup phase: ${index}`);
        this.stepLabel.textContent = label;
        const value = Math.round(((index + 1) / STEPS.length) * 100);
        this.progress.style.width = `${value}%`;
        this.gauge.setAttribute("aria-valuenow", String(value));
        await new Promise<void>((resolve) => {
            if (document.hidden) window.setTimeout(resolve, 0);
            else requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        });
    }

    /** Reveal the app shell and remove the completed splash. */
    complete() {
        this.root.classList.add("ready");
        this.root.setAttribute("aria-hidden", "true");
        this.appShell.inert = false;
        window.setTimeout(() => this.root.remove(), 700);
    }

    /** Keep the splash visible with a readable error when startup cannot finish. */
    fail(error: unknown) {
        console.error("Cellular Life failed to initialize.", error);
        this.root.classList.add("error");
        this.subtitle.textContent = "The 3D lab could not start.";
        this.stepLabel.textContent =
            error instanceof Error ? error.message : "Check the browser console for initialization details.";
    }
}

/** The cubes' side faces as shares of the top's colour: the lit left, the shaded right. */
const SIDE_LIT = 0.76,
    SIDE_SHADE = 0.56;
/** The floor tiles' checker, as shares of the cell colour. */
const FLOOR_HI = 0.3,
    FLOOR_LO = 0.22;
/** A live cell's cube edge as a share of the lattice pitch: the gaps show it's a lattice of cells. */
const FILL = 0.8;
/** Micro voxels per cube edge: each face is TILES × TILES micro tiles, each its own shade. */
const TILES = MICRO_PER_MACRO;
/** Cube half-width, half-height of a top face, and side depth (SVG units); the lattice's origin. */
const W = 14,
    S = W / 2,
    D = 13,
    OX = 90,
    OY = 70;

type P = [number, number];

/** Round SVG coordinates to avoid noisy fractional path data. */
const pt = (v: number) => +v.toFixed(2);

/** Build the path for one isometric parallelogram face. */
const quad = (o: P, a: P, b: P) =>
    `M${pt(o[0])} ${pt(o[1])}l${pt(a[0])} ${pt(a[1])}l${pt(b[0])} ${pt(b[1])}l${pt(-a[0])} ${pt(-a[1])}z`;

/** Draw a large face plus its individually shaded micro-voxel tiles. */
function face(c: number, o: P, e1: P, e2: P, seed: number) {
    const a: P = [e1[0] / TILES, e1[1] / TILES],
        b: P = [e2[0] / TILES, e2[1] / TILES];
    let f = `<path fill="${cssHex(c)}" d="${quad(o, e1, e2)}"/>`;
    for (let i = 0; i < TILES; i++)
        for (let j = 0; j < TILES; j++) {
            const k = 0.88 + 0.22 * voxelHash(seed, i, j);
            f += `<path fill="${cssHex(shadeHex(c, k))}" d="${quad([o[0] + i * a[0] + j * b[0], o[1] + i * a[1] + j * b[1]], a, b)}"/>`;
        }
    return f;
}

/** Fills host with the emblem: the lattice floor, then both generations of the oscillator. */
export function drawEmblem(host: HTMLElement) {
    const gens = [PULSAR, lifeStep(PULSAR, LIFE_N)];

    /** Project lattice coordinates into the emblem's isometric SVG plane. */
    const at = (x: number, y: number, z: number): P => [OX + (x - y) * W, OY + (x + y) * S - z * D];
    let floor = "";
    for (let gy = 0; gy < LIFE_N; gy++)
        for (let gx = 0; gx < LIFE_N; gx++) {
            const [x, y] = at(gx, gy, 0);
            floor += face(
                shadeHex(CELL, (gx + gy) % 2 ? FLOOR_LO : FLOOR_HI),
                [x, y - S],
                [W, S],
                [-W, S],
                gx * 13 + gy * 71
            );
        }
    const cubes: [number, number, number, number][] = [];
    gens.forEach((g, n) =>
        g.forEach((v, i) => {
            if (v) cubes.push([i % LIFE_N, Math.floor(i / LIFE_N) % LIFE_N, Math.floor(i / LIFE_N ** 2), n]);
        })
    );
    cubes.sort((a, b) => a[0] + a[1] - (b[0] + b[1]) || a[2] - b[2]);
    let cells = "";
    for (const [gx, gy, gz, n] of cubes) {
        const [x, y] = at(gx, gy, gz - 0.5 + FILL / 2),
            [w, s, d] = [W * FILL, S * FILL, D * FILL],
            top = n ? CELL_NEXT : CELL,
            seed = gx * 97 + gy * 31 + gz * 7 + n * 5;
        const delay = (gx + gy) * 0.05 + gz * 0.18;
        cells +=
            `<g class="${n ? "b" : "a"}"><g class="c" style="animation-delay:${delay.toFixed(2)}s">` +
            face(top, [x, y - s], [w, s], [-w, s], seed) +
            face(shadeHex(top, SIDE_LIT), [x - w, y], [w, s], [0, d], seed + 1) +
            face(shadeHex(top, SIDE_SHADE), [x + w, y], [-w, s], [0, d], seed + 2) +
            "</g></g>";
    }
    host.innerHTML = `<svg viewBox="0 0 180 190" shape-rendering="crispEdges"><g class="floor">${floor}</g><g class="cells">${cells}</g></svg>`;
}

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
