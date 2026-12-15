/**
 * Colors — the named colours more than one module shares.
 *
 * Purpose
 *   One value per shared colour, in one pure module with no imports, so the automata palettes, the
 *   biome palettes (core/palette.ts) and the splash emblem reference the same constant.
 *
 * Usage
 *   Imported by automata/palettes.ts, core/palette.ts and app/emblem.ts.
 *
 * Highlights
 *   - A colour only one file uses stays private to it, named; move it here when a second needs it.
 *   - Plain 0x constants only: no imports, no logic.
 *
 * See also: core/palette.ts, automata/palettes.ts; the UI colours are CSS tokens in styles/theme.css.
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
