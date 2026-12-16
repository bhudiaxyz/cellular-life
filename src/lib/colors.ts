/**
 * Shared colours and colour helpers.
 *
 * Purpose
 *   Hold the material palettes, the living-cell colours, the scene and export-page themes, and
 *   packed-RGB helpers: one place to retheme the app's colours (the UI's own colours are CSS
 *   variables in styles/theme.css).
 *
 * Usage
 *   Imported by render/palettes.ts, render/renderer.ts, store/seed-files.ts and features/splash.ts.
 *
 * Highlights
 *   - Pure data and functions: no DOM or three.js.
 *
 * See also: ../render/palettes.ts, ../styles/theme.css, ../features/splash.ts.
 */

/** Living cells (splash emblem, app icon): the cells of one generation and the next. */
export const CELL = 0x5ee0b0,
    CELL_NEXT = 0x6ec6ff;

/** The 3D view's theme: backdrop, lights, floor and the Life colouring tints. */
export const SCENE = {
    /** Clear colour and fog: the night behind the lattice (and the exported page's background). */
    background: 0x0b1725,
    /** Radial backdrop, from behind the lattice out to the corners. */
    backdropInner: 0x17304a,
    backdropMid: 0x0d1c2c,
    backdropOuter: 0x060d16,
    /** Hemisphere fill (sky, ground bounce), the warm key light and the cool rim light. */
    sky: 0xcceaff,
    ground: 0xa2b4c6,
    keyLight: 0xffe4bd,
    rimLight: 0x56a9ff,
    /** Floor: the dim mirror, the grid's centre and cell lines, and the cast shadows. */
    mirror: 0x3a4a5c,
    gridCentre: 0x2e4960,
    gridLines: 0x1c3144,
    shadow: 0x000000,
    /** Density colouring's tint on sparse fronts. */
    frontTint: 0xffc46b,
    /** The faint voxel clouds in the backdrop (lit tops; sides and undersides are shaded from it). */
    cloud: 0xcfe4f5,
} as const;

/** The standalone HTML export's theme (store/seed-files.ts). */
export const EXPORT_PAGE = {
    text: 0xe6f0f7,
    muted: 0x88bbaa,
    canvas: 0x101f2d,
    border: 0x334455,
    button: 0x173346,
    buttonText: 0xddffff,
    buttonBorder: 0x445566,
    /** Decaying cells; live cells take a hue band of their own. */
    decay: 0xd7a85b,
} as const;

/**
 * One colour per automaton material (the spatial-matter materials of sim/reactions.ts; Life mode
 * takes its roles from them in render/palettes.ts).
 */
export interface MaterialColours {
    life: number;
    sand: number;
    water: number;
    stone: number;
    algae: number;
    crystal: number;
    fire: number;
    ash: number;
}

/**
 * The colour palettes, by name (the first is the default). Every pair of materials within a palette
 * is at least ΔE 20 apart (Monochrome, near-grey by design, 16), so each stays recognisable once
 * render/palettes.ts expands it into shades; keep that when editing.
 */
export const MATERIAL_PALETTES: Record<string, MaterialColours> = {
    Automata: {
        life: 0x4a9a34,
        sand: 0xc8a878,
        water: 0x38bde8,
        stone: 0x6a625c,
        algae: 0x2f7f62,
        crystal: 0xcfe6f2,
        fire: 0xff7a2a,
        ash: 0x2e2a27,
    },
    Meadow: {
        life: 0x62b440,
        sand: 0xe8d590,
        water: 0x2c7fd4,
        stone: 0x8c8478,
        algae: 0x3f8f74,
        crystal: 0xcfe6f2,
        fire: 0xff7a2a,
        ash: 0x45483d,
    },
    Ocean: {
        life: 0x69c6a5,
        sand: 0xe6d6b0,
        water: 0x2476c5,
        stone: 0x5a7590,
        algae: 0x237f58,
        crystal: 0xa3f4ff,
        fire: 0xff8b54,
        ash: 0x26303c,
    },
    Dunes: {
        life: 0x8fb84a,
        sand: 0xf4e0a0,
        water: 0x22a6b8,
        stone: 0xa86a42,
        algae: 0x5f7a3a,
        crystal: 0xc4e6f0,
        fire: 0xe66d35,
        ash: 0x4a3a30,
    },
    Ember: {
        life: 0x8eaf70,
        sand: 0x9a6a44,
        water: 0xb8340f,
        stone: 0x5e5454,
        algae: 0x5a5a2a,
        crystal: 0xffe08a,
        fire: 0xffa01e,
        ash: 0x241c1c,
    },
    Frost: {
        life: 0x8fd0b4,
        sand: 0xaebcc6,
        water: 0x3a6c9c,
        stone: 0x6c7684,
        algae: 0x4a8a60,
        crystal: 0xeaf6ff,
        fire: 0xff8c72,
        ash: 0x35404c,
    },
    Spectrum: {
        life: 0x7ce7d3,
        sand: 0xffb86b,
        water: 0x79a9ff,
        stone: 0x6b7488,
        algae: 0x4fbf6f,
        crystal: 0xf7e77d,
        fire: 0xff695e,
        ash: 0x2c2e3a,
    },
    Monochrome: {
        life: 0xf6f6f6,
        sand: 0xb8b4aa,
        water: 0x7f8fa8,
        stone: 0x5c6270,
        algae: 0x8fa88f,
        crystal: 0xc8d6ee,
        fire: 0xa08470,
        ash: 0x2e3136,
    },
};

/** Format a packed RGB color as a CSS hexadecimal string. */
export const cssHex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

/** Scale the brightness of a packed RGB color while clamping each channel. */
export function shadeHex(c: number, k: number) {
    /** Scale and clamp one eight-bit color channel. */
    const ch = (s: number) => Math.min(255, Math.round(((c >> s) & 255) * k)) << s;
    return ch(16) | ch(8) | ch(0);
}
