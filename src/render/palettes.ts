/**
 * Material palettes for the automata renderer.
 *
 * Purpose
 *   Map automaton states to their material colours (lib/colors.ts), each in several shades.
 *
 * Usage
 *   Called by AutomataRenderer when it initializes or changes the active palette.
 *
 * Highlights
 *   - A palette (lib/colors.ts MATERIAL_PALETTES) is one colour per spatial material; Life mode takes
 *     its roles from them: live cells from life, the decay ramp from stone to ash, the decay halo
 *     from fire.
 *   - Every colour is expanded into SHADES distinct shades (darker / warmer to lighter / cooler);
 *     each voxel picks one by its position, so a mass of one state never reads as flat.
 *
 * See also: renderer.ts, ../lib/colors.ts (the palette colours), ../sim/reactions.ts.
 */
import * as THREE from "three";
import { MATERIAL_PALETTES, type MaterialColours } from "../lib/colors";
import { MATERIAL_ID, type Material } from "../sim/reactions";

/** The materials in MATERIAL_ID order from life (id 1), so materials[id - 1] is that material. */
const MATERIALS = (Object.keys(MATERIAL_ID) as Material[])
    .filter((name): name is keyof MaterialColours => name !== "air")
    .sort((a, b) => MATERIAL_ID[a] - MATERIAL_ID[b]);

/** Shades each palette colour is expanded into. */
export const SHADES = 4;

/**
 * Shade offsets (hue, saturation, lightness), darkest first: a slight hue turn with each step
 * keeps the shades of one material distinct rather than only lighter or darker.
 */
const SHADE_STEPS: [number, number, number][] = [
    [-0.018, 0.06, -0.1],
    [0.006, 0.02, -0.035],
    [-0.008, -0.01, 0.035],
    [0.02, -0.05, 0.1],
];

/** Saturation and lightness added to every palette colour, so materials read vividly. */
const VIVID_SATURATION = 0.1,
    VIVID_LIGHTNESS = 0.02;

/** A palette resolved for rendering: each role is SHADES shades. */
export interface Palette {
    /** Spatial matter, indexed by MATERIAL_ID - 1 (life … ash). */
    materials: number[][];
    /** Life mode: live cells. */
    live: number[];
    /** Life mode decay ramp: the first (just died) and the last decay state. */
    decayFresh: number[];
    decayOld: number[];
    /** The additive halo over decaying cells. */
    glow: number;
}

/** A colour made vivid, then expanded into its SHADES shades. */
function shades(hex: number): number[] {
    const base = new THREE.Color(hex).offsetHSL(0, VIVID_SATURATION, VIVID_LIGHTNESS);
    return SHADE_STEPS.map(([h, s, l]) => base.clone().offsetHSL(h, s, l).getHex());
}

/** Return a named palette resolved into shades, falling back to Automata for unknown names. */
export function getPalette(name: string): Palette {
    const colours = MATERIAL_PALETTES[name] ?? MATERIAL_PALETTES.Automata;
    const materials = MATERIALS.map((material) => shades(colours[material]));
    return {
        materials,
        live: materials[MATERIAL_ID.life - 1],
        decayFresh: materials[MATERIAL_ID.stone - 1],
        decayOld: materials[MATERIAL_ID.ash - 1],
        glow: shades(colours.fire)[1],
    };
}

/** List the palette names available to the renderer. */
export function getPaletteNames(): string[] {
    return Object.keys(MATERIAL_PALETTES);
}
