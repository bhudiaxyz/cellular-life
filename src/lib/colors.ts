/**
 * Shared colours and colour helpers.
 *
 * Purpose
 *   Hold the named material colours, the biome palettes the automata palettes are built from, and
 *   packed-RGB helpers.
 *
 * Usage
 *   Imported by render/palettes.ts and features/splash.ts.
 *
 * Highlights
 *   - Pure data and functions: no DOM or three.js.
 *
 * See also: ../render/palettes.ts, ../features/splash.ts.
 */

/** Materials of the automata palettes: life, sand, stone, crystal and fire. */
export const LEAF = 0x4a9a34,
    SANDSTONE = 0xc8a878,
    GREYSTONE = 0x6a625c,
    ICE = 0xcfe6f2,
    EMBER = 0xff7a2a;

/** Living cells (splash emblem, app icon): the cells of one generation and the next. */
export const CELL = 0x5ee0b0,
    CELL_NEXT = 0x6ec6ff;

type Biome = "meadow" | "dunes" | "frost" | "ember";

/** One biome's materials: water, shore, low land and rock. */
export interface BiomePalette {
    sea: number;
    sand: number;
    low: number;
    rock: number;
}

export const BIOME_PALETTES: Record<Biome, BiomePalette> = {
    meadow: { sea: 0x2c7fd4, sand: 0xe8d590, low: 0x62b440, rock: 0x8c8478 },
    dunes: { sea: 0x22a6b8, sand: 0xf4e0a0, low: 0xe8c070, rock: 0xa86a42 },
    frost: { sea: 0x3a6c9c, sand: 0xaebcc6, low: 0xe4ecf4, rock: 0x6c7684 },
    ember: { sea: 0xff6a1c, sand: 0x4a3632, low: 0x5e4a40, rock: 0x342c2c },
};

/** Format a packed RGB color as a CSS hexadecimal string. */
export const cssHex = (c: number) => `#${c.toString(16).padStart(6, "0")}`;

/** Scale the brightness of a packed RGB color while clamping each channel. */
export function shadeHex(c: number, k: number) {
    /** Scale and clamp one eight-bit color channel. */
    const ch = (s: number) => Math.min(255, Math.round(((c >> s) & 255) * k)) << s;
    return ch(16) | ch(8) | ch(0);
}
