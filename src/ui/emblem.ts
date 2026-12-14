/**
 * Emblem — the splash screen's 3D cellular automaton, drawn as isometric voxel SVG.
 *
 * Purpose
 *   The title art: Life in three dimensions. A LIFE_N³ lattice runs the oscillator from
 *   core/life.ts, and both of its generations are drawn as cubes, each face split into micro tiles
 *   with their own shade; styles.css drops the seed in, then alternates the generations.
 *
 * Operations
 *   - drawEmblem(host): fills host (main.ts: .ls-emblem) with the SVG.
 *
 * Highlights
 *   - The generations come from lifeStep, not a drawing: change the rule or the seed and the
 *     emblem follows. Every cell of both is painted in one back-to-front order (class a or b), so
 *     the cubes overlap correctly whichever generation is alive.
 *
 * See also: core/life.ts, main.ts (boot), styles.css (.ls-emblem animations).
 */
import { CELL, CELL_NEXT } from "../core/colors";
import { LIFE_N, lifeStep, PULSAR } from "../core/life";
import { cssHex, shadeHex } from "../core/palette";
import { voxelHash } from "../render/voxel";

/** The cubes' side faces as shares of the top's colour: the lit left, the shaded right. */
const SIDE_LIT = 0.76,
    SIDE_SHADE = 0.56;
/** The floor tiles' checker, as shares of the cell colour. */
const FLOOR_HI = 0.3,
    FLOOR_LO = 0.22;
/** A live cell's cube edge as a share of the lattice pitch: the gaps show it's a lattice of cells. */
const FILL = 0.8;
/** Micro voxels per cube edge: each face is TILES × TILES micro tiles, each its own shade, as in the game. */
const TILES = 3;
/** Cube half-width, half-height of a top face, and side depth (SVG units); the lattice's origin. */
const W = 14,
    S = W / 2,
    D = 13,
    OX = 90,
    OY = 70;

type P = [number, number];
const pt = (v: number) => +v.toFixed(2);
const quad = (o: P, a: P, b: P) =>
    `M${pt(o[0])} ${pt(o[1])}l${pt(a[0])} ${pt(a[1])}l${pt(b[0])} ${pt(b[1])}l${pt(-a[0])} ${pt(-a[1])}z`;

// One face: its base colour, then the micro tiles over it, spanned by edges e1, e2 from corner o.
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
    // Screen position of lattice point (x, y) at height z (z = 0 is the floor).
    const at = (x: number, y: number, z: number): P => [OX + (x - y) * W, OY + (x + y) * S - z * D];
    // The floor: the lattice's LIFE_N × LIFE_N cells as dim micro-tiled tiles in a checker.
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
    // Back to front, bottom to top, so nearer cubes paint over farther ones.
    cubes.sort((a, b) => a[0] + a[1] - (b[0] + b[1]) || a[2] - b[2]);
    let cells = "";
    for (const [gx, gy, gz, n] of cubes) {
        // Cell (gx, gy, gz) is centred at height gz - ½ above the floor (the seed's lowest layer is 1).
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
    host.innerHTML =
        `<svg viewBox="0 0 180 190" shape-rendering="crispEdges">` +
        `<g class="floor">${floor}</g>` +
        `<g class="cells">${cells}</g></svg>`;
}
