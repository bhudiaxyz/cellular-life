/**
 * Material palettes for the automata renderer.
 *
 * Purpose
 *   Map automaton states to the project's biome and material colours.
 *
 * Usage
 *   Called by AutomataRenderer when it initializes or changes the active palette.
 *
 * Highlights
 *   - Material order matches the state indices used by the spatial renderer.
 *
 * See also: renderer.ts, core/palette.ts.
 */
import * as THREE from "three";
import { EMBER, GREYSTONE, ICE, LEAF, SANDSTONE } from "../core/colors";
import { BIOME_PALETTES } from "../core/palette";

const meadow = BIOME_PALETTES.meadow,
    dunes = BIOME_PALETTES.dunes,
    frost = BIOME_PALETTES.frost,
    ember = BIOME_PALETTES.ember;

export type Palette = [
    life: number,
    sand: number,
    water: number,
    stone: number,
    algae: number,
    crystal: number,
    fire: number,
    ash: number,
];

const PALETTES: Record<string, Palette> = {
    Automata: [LEAF, SANDSTONE, 0x38bde8, GREYSTONE, 0x3a7f45, ICE, EMBER, 0x3b3732],
    Meadow: [meadow.low, meadow.sand, meadow.sea, meadow.rock, 0x75b86c, ICE, EMBER, 0x4b5143],
    Ocean: [0x69c6a5, 0xb5e8ff, 0x2476c5, 0x435b71, 0x73e0e8, 0xa3f4ff, 0xff8b54, 0x344657],
    Dunes: [dunes.low, dunes.sand, dunes.sea, dunes.rock, 0x9aa75d, 0xe8d39b, 0xe66d35, 0x514339],
    Ember: [0x8eaf70, ember.sand, ember.sea, ember.rock, 0x5a5a2a, 0xffe08a, 0xff552e, 0x221a1a],
    Frost: [0x7fb8a2, frost.sand, frost.sea, frost.rock, 0x6b9f82, ICE, 0xff8c72, 0x35404c],
    Spectrum: [0x7ce7d3, 0xffb86b, 0x79a9ff, 0x586273, 0x70d6a3, 0xf7e77d, 0xff695e, 0x3f4355],
    Monochrome: [0xf4f4f4, 0xbfc7d5, 0x8993a5, 0x586273, 0xa8b4aa, 0xe0e7ef, 0x777777, 0x3d424b],
};

/** Increase saturation and brightness consistently across a palette's materials. */
function vividPalette(palette: Palette): Palette {
    /** Return a vivid copy of one material color. */
    const vivid = (hex: number) => new THREE.Color(hex).offsetHSL(0, 0.1, 0.02).getHex();
    return [
        vivid(palette[0]),
        vivid(palette[1]),
        vivid(palette[2]),
        vivid(palette[3]),
        vivid(palette[4]),
        vivid(palette[5]),
        vivid(palette[6]),
        vivid(palette[7]),
    ];
}

/** Return a vivid named palette, falling back to Automata for unknown names. */
export function getPalette(name: string): Palette {
    return vividPalette(PALETTES[name] ?? PALETTES["Automata"]);
}

/** List the palette names available to the renderer. */
export function getPaletteNames(): string[] {
    return Object.keys(PALETTES);
}
