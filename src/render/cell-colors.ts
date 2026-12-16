/**
 * How each voxel is coloured.
 *
 * Purpose
 *   Turn one voxel's state, position, neighbours and age into its colour: the palette shade it
 *   takes, the colour mode, a small per-voxel jitter, and its tone (height, burial and decay).
 *
 * Usage
 *   renderer.ts calls cellColor for every drawn voxel and uses shadeIndex / heightTone for dying
 *   cells; COLOR_MODES lists the modes for the Colour by menu (ui/world-controls.ts).
 *
 * Highlights
 *   - Deterministic: shade and jitter come from voxelHash, so a voxel keeps its look between frames.
 *   - Palette mode jitters hue; the measure modes jitter lightness, so a band of one colour isn't flat.
 *
 * See also: renderer.ts, palettes.ts, voxel.ts.
 */
import * as THREE from "three";
import { clamp } from "../lib/math";
import { CELL_NEXT, SCENE } from "../lib/colors";
import { MICRO_PER_MACRO } from "../sim/lattice";
import { MAX_NEIGHBOURS } from "../sim/rules";
import { SHADES, type Palette } from "./palettes";
import { voxelHash } from "./voxel";

/** Darkening of a cell by how many of its 26 neighbours are occupied (creases read deeper). */
const BURIED_SHADE = 0.32;
/** Age colouring: generations over which the newest cells fade from the newborn tint. */
const AGE_SPAN = 12;
/** Height shading: brightness at the floor, and the extra at the top of the lattice. */
const HEIGHT_BASE = 0.82,
    HEIGHT_SHADE = 0.14;
/** Palette colouring: the per-voxel hue spread, so neighbouring voxels of one material vary. */
const HUE_JITTER = 0.04;
/** The other colour modes: the per-voxel lightness spread, so a band of one colour isn't flat. */
const LIGHT_JITTER = 0.08;
/** Layer colouring: the band width in cells, and the hue step between bands. */
const LAYER_CELLS = 4,
    LAYER_HUE = 0.13;
/** Density colouring: neighbours at which a cell no longer takes the front tint. */
const DENSE_AT = 18;

/** The colour modes with their menu labels (the first is the default). */
export const COLOR_MODES = [
    { value: "palette", label: "Palette · material colours" },
    { value: "density", label: "Density · occupied neighbours" },
    { value: "age", label: "Age · generations survived" },
    { value: "neighbours", label: "Neighbours · hue per count" },
    { value: "radial", label: "Radial · hue by distance from centre" },
    { value: "layer", label: "Layers · bands from the centre" },
] as const;

/**
 * How Life cells are coloured: material palette, neighbour density (a warm tint on sparse fronts),
 * generations survived, a hue per neighbour count, a hue by distance from the centre, or bands.
 */
export type ColorMode = (typeof COLOR_MODES)[number]["value"];

/** One voxel, as colouring needs it (the renderer reuses one object for every voxel). */
export interface CellLook {
    /** Lattice coordinates of the voxel's corner cell, and its state. */
    x: number;
    y: number;
    z: number;
    state: number;
    spatial: boolean;
    /** Occupied neighbours, 0..MAX_NEIGHBOURS (a macro voxel's are scaled to that range). */
    around: number;
    /** Decay age: 1 just after dying, 0 at the last decay state (1 for live cells). */
    decayAge: number;
    /** Generations the cell has survived. */
    survived: number;
    /** Height share: 0 at the floor, 1 at the top. */
    height: number;
    /** The lattice centre, in cells, on every axis. */
    centre: number;
}

const tmp = new THREE.Color();

/** Which of a palette colour's SHADES shades a voxel takes (fixed by its position). */
export function shadeIndex(x: number, y: number, z: number) {
    return Math.floor(voxelHash(y * 3 + 1, z * 5 + 2, x * 7 + 3) * SHADES);
}

/** Brightness by height (0 at the floor, 1 at the top), so the lattice reads lighter upward. */
export function heightTone(height: number) {
    return HEIGHT_BASE + HEIGHT_SHADE * height;
}

/** Set `out` to a voxel's colour under a palette and mode (spatial matter always uses the palette). */
export function cellColor(out: THREE.Color, palette: Palette, colorMode: ColorMode, c: CellLook) {
    const { x, y, z, state: s, around } = c;
    const mode = c.spatial ? "palette" : colorMode,
        decaying = s > 1 && !c.spatial,
        shade = shadeIndex(x, y, z);
    if (c.spatial) out.setHex(palette.materials[Math.min(s - 1, palette.materials.length - 1)][shade]);
    else if (decaying)
        // Decay ramp: from the fresh shade just after dying to the old one at the last state.
        out.setHex(palette.decayFresh[shade]).lerp(tmp.setHex(palette.decayOld[shade]), 1 - c.decayAge);
    else out.setHex(palette.live[shade]);
    if (mode === "palette") out.offsetHSL((voxelHash(y, z, x) - 0.5) * HUE_JITTER, 0, 0);
    else if (s === 1 && mode === "density") out.lerp(tmp.setHex(SCENE.frontTint), clamp(1 - around / DENSE_AT, 0, 1));
    else if (s === 1 && mode === "age") out.lerp(tmp.setHex(CELL_NEXT), 1 - Math.min(c.survived / AGE_SPAN, 1));
    else if (s === 1 && mode === "neighbours")
        // Blue (isolated) through green to red (packed).
        out.setHSL(0.66 * (1 - around / MAX_NEIGHBOURS), 0.7, 0.55);
    else if (s === 1 && (mode === "radial" || mode === "layer")) {
        const r = Math.hypot(x - c.centre, y - c.centre, z - c.centre) / MICRO_PER_MACRO;
        out.setHSL(
            mode === "radial"
                ? 0.75 * (1 - Math.min(r / Math.max(1, c.centre / MICRO_PER_MACRO), 1))
                : (Math.floor(r / LAYER_CELLS) * LAYER_HUE) % 1,
            0.65,
            0.55
        );
    }
    // The other modes colour by a measure, so vary lightness rather than hue.
    if (mode !== "palette") out.offsetHSL(0, 0, (voxelHash(y, z, x) - 0.5) * LIGHT_JITTER);
    const tone =
        (heightTone(c.height) + 0.28 * voxelHash(x, y, z)) *
        (1 - (BURIED_SHADE * around) / MAX_NEIGHBOURS) *
        (decaying ? 0.45 + 0.55 * c.decayAge : 1);
    return out.multiplyScalar(tone);
}
