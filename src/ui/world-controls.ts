/**
 * The World controls panel, as data.
 *
 * Purpose
 *   Describe every section, field, option, limit, default and help bullet of the World controls,
 *   all from the shared constants, so no number or label is written twice.
 *
 * Usage
 *   app/setup-panel.ts builds it with buildPanel and binds it; ui/help.ts turns each section's
 *   help bullets into a help page.
 *
 * Highlights
 *   - Data only: no listeners and no DOM. Field ids are what the bindings and SimulationView use.
 *   - sizeText and sliceText are the readouts shared by the spec and the live bindings.
 *
 * See also: ../components/control-panel.ts, help.ts, ../app/setup-panel.ts.
 */
import {
    BOUNDARIES,
    COMBINES,
    CUSTOM_MASK,
    CUSTOM_RULE,
    DEFAULT_MASK,
    MAX_NEIGHBOURS,
    MAX_RULE_SETS,
    MAX_STATES,
    MIN_STATES,
    NEIGHBOUR_MASKS,
    NEIGHBOURHOODS,
    PRESETS,
} from "../sim/rules";
import { EXAMPLE_PROGRAM } from "../sim/rule-language";
import { SEED_KINDS, SIMULATION_MODES } from "../sim/seeds";
import { DEFAULT_LATTICE, LATTICE_STEP, MAX_LATTICE, MICRO_PER_MACRO, MIN_LATTICE } from "../sim/lattice";
import { MATERIAL_ID, type Material } from "../sim/reactions";
import type { SectionSpec } from "../components/control-panel";
import { COLOR_MODES } from "../render/cell-colors";
import { NAME_MAX } from "../store/user-presets";
import { ID } from "./ids";
import { COMPUTE_MODES } from "../state/simulation-session";

/** The slice slider, in percent of the layers shown; at max every layer is. */
export const SLICE = { min: 0, max: 100, step: 1 } as const;

/** Swatches in the palette note under Voxel appearance. */
const SWATCH_COUNT = 5;

/** The size slider label: the micro-lattice edge and the most macro voxels along it. */
export function sizeText(size: number) {
    return `${size}³ micro · up to ${Math.floor(size / MICRO_PER_MACRO)}³ macro`;
}

/** The slice slider label: a share of the layers, or all of them. */
export function sliceText(percent: number) {
    return percent >= SLICE.max ? "All layers" : `${percent}%`;
}

/** The speed slider label. */
export function speedText(interval: number) {
    return `${interval} ms`;
}

/** Upper-case a name's first letter. */
function capitalise(name: string) {
    return name.charAt(0).toUpperCase() + name.slice(1);
}

/** Paint brushes: every material by id (life first), then the eraser. */
const BRUSHES = [
    ...(Object.keys(MATERIAL_ID) as Material[])
        .filter((name) => name !== "air")
        .map((name) => ({ value: MATERIAL_ID[name], label: name === "life" ? "Life cell" : capitalise(name) })),
    { value: MATERIAL_ID.air, label: "Erase", pinned: true },
];

/** The rule presets as select options. */
const PRESET_CHOICES = PRESETS.map(({ name }) => ({ value: name, label: name }));

/** The World controls: sections, fields, options, limits and defaults, all from the shared constants. */
export const WORLD_CONTROLS: readonly SectionSpec[] = [
    {
        title: "Initial conditions",
        help: [
            "**Simulation model**: *Life* counts live neighbours and applies birth / survival rules; *Spatial matter* moves and transforms materials such as sand and water.",
            "**Paint element**: what a click in the view places (or erases).",
            "**Seed pattern**: the shape New seed ([[R]]) creates. *Centred box* is the seed of the last preset that came with its own (selecting such a preset starts from it). " +
                `*Macro clusters* places whole ${MICRO_PER_MACRO}³ blocks with a few loose micro voxels around them.`,
            "**Mirror seed**: reflects every new seed so it is symmetric in x, y and z; most rules then grow symmetric, crystal-like structures.",
            `**Micro-voxel lattice**: micro voxels per edge (up to 1/${MICRO_PER_MACRO} as many macro voxels); larger lattices are denser but slower. ` +
                "The line below counts how many cells are drawn as macro voxels and how many as single micro voxels.",
        ],
        fields: [
            { kind: "select", id: ID.simulationMode, label: "Simulation model", options: SIMULATION_MODES },
            { kind: "select", id: ID.brush, label: "Paint element", options: BRUSHES },
            { kind: "select", id: ID.seedKind, label: "Seed pattern", options: SEED_KINDS },
            { kind: "check", id: ID.mirrorSeed, label: "Mirror seed · symmetric in x, y and z" },
            {
                kind: "range",
                id: ID.size,
                label: "Micro-voxel lattice",
                min: MIN_LATTICE,
                max: MAX_LATTICE,
                step: LATTICE_STEP,
                value: DEFAULT_LATTICE,
                readout: sizeText(DEFAULT_LATTICE),
                ends: [`${MIN_LATTICE}³ micro · Fast`, `${MAX_LATTICE}³ micro · Dense`],
            },
            { kind: "hint", id: ID.voxelCounts, text: "" },
            {
                kind: "hint",
                text: `Each full, uniform ${MICRO_PER_MACRO}³ micro block is drawn as one macro voxel. Its cells still evolve independently.`,
            },
        ],
    },
    {
        title: "Automaton rules",
        help: [
            "**Rule preset**: a named rule; editing the counts switches it to Custom. Snowflake and Strata use the Von Neumann neighbourhood, and several presets start from their own seed.",
            "**Birth / Survival counts**: comma-separated neighbour counts that create a cell or keep one alive.",
            `**Cell states**: ${MIN_STATES} is classic Life; more states add refractory decay, where dying cells fade over several generations before the space is free again.`,
            "**Save / Delete preset**: keep the current rule and neighbourhood under a name in this browser; it joins the preset lists.",
            `**Combine / Additional rule sets**: run up to ${MAX_RULE_SETS} rules at once; *Union* accepts a cell when any rule does, *Intersection* only when all do. Click a rule set to add it; click it again to remove it.`,
        ],
        fields: [
            {
                kind: "select",
                id: ID.rule,
                label: "Rule preset",
                options: [...PRESET_CHOICES, { value: CUSTOM_RULE, label: CUSTOM_RULE, pinned: true }],
            },
            {
                kind: "row",
                className: "rule-fields",
                fields: [
                    { kind: "text", id: ID.birth, label: "Birth counts", value: PRESETS[0].birth.join(", ") },
                    { kind: "text", id: ID.survive, label: "Survival counts", value: PRESETS[0].survive.join(", ") },
                ],
            },
            {
                kind: "number",
                id: ID.states,
                label: "Cell states",
                min: MIN_STATES,
                max: MAX_STATES,
                value: PRESETS[0].states,
            },
            {
                kind: "text",
                id: ID.presetName,
                label: "Save rule as preset",
                placeholder: "Preset name",
                maxLength: NAME_MAX,
            },
            {
                kind: "buttons",
                className: "button-row",
                buttons: [
                    { id: ID.savePreset, label: "Save preset", className: "secondary" },
                    { id: ID.deletePreset, label: "Delete preset", className: "secondary", disabled: true },
                ],
            },
            { kind: "select", id: ID.ruleCombine, label: "Combine multiple rules", options: COMBINES },
            {
                kind: "select",
                id: ID.ruleStack,
                label: "Additional rule sets",
                options: PRESET_CHOICES,
                size: MAX_RULE_SETS,
            },
            {
                kind: "hint",
                text:
                    "Life mode uses neighbour counts and refractory decay. Spatial mode uses local matter " +
                    "interactions: sand falls and avalanches; water falls and flows laterally. Select additional " +
                    `rules to combine up to ${MAX_RULE_SETS} automata.`,
            },
        ],
    },
    {
        title: "Space & boundaries",
        help: [
            `**Neighbourhood**: Moore counts all ${MAX_NEIGHBOURS} surrounding cells, Von Neumann the 6 faces.`,
            "**Neighbour mask / Custom offsets**: count a chosen set of neighbours instead, written as `x,y,z` offsets separated by semicolons.",
            "**World boundary**: dead edges, or wrap-around so the lattice is a torus.",
        ],
        fields: [
            { kind: "select", id: ID.neighbourhood, label: "Neighbourhood", options: NEIGHBOURHOODS },
            {
                kind: "select",
                id: ID.neighbourMask,
                label: "Neighbour mask",
                options: [
                    { value: DEFAULT_MASK, label: "Default for neighbourhood", pinned: true },
                    ...Object.entries(NEIGHBOUR_MASKS).map(([name, offsets]) => ({
                        value: name,
                        label: `${name} · ${offsets.length}`,
                    })),
                    { value: CUSTOM_MASK, label: "Custom offsets", pinned: true },
                ],
            },
            {
                kind: "textarea",
                id: ID.customMask,
                label: "Custom offsets",
                rows: 2,
                placeholder: "1,0,0; -1,0,0; 0,1,0",
            },
            { kind: "select", id: ID.boundary, label: "World boundary", options: BOUNDARIES },
        ],
    },
    {
        title: "Programmable ecology",
        help: [
            "A small declarative language (`birth`, `survive`, `convert`, `decay`) for spatial rules. **Compile rules** applies it; **Example** restores the sample. No JavaScript is run.",
        ],
        fields: [
            { kind: "textarea", id: ID.ruleProgram, label: "Spatial rule program", rows: 7, value: EXAMPLE_PROGRAM },
            {
                kind: "buttons",
                className: "button-row",
                buttons: [
                    { id: ID.loadExample, label: "Example", className: "secondary" },
                    { id: ID.applyProgram, label: "Compile rules", className: "primary" },
                ],
            },
            {
                kind: "hint",
                id: ID.programStatus,
                small: true,
                text: "A safe declarative rule language; no JavaScript execution.",
            },
        ],
    },
    {
        title: "Voxel appearance",
        help: [
            "**Colour palette**: recolours cells and materials. Each colour comes in several shades and every voxel takes one, so large masses don't look flat; decaying cells shift from stone towards ash as they age.",
            "**Colour by**: *Density* shades Life cells from sparse fronts to packed cores; *Age* by how many generations they have survived; *Neighbours* gives each neighbour count its own hue; *Radial* and *Layers* colour by distance from the centre, smoothly or in bands.",
            "**Cell outlines**: darkens the edges of each voxel (a macro voxel's outer edges) so single cells stand out.",
            "**Slice**: hides layers from one side to cut into the lattice and see inside.",
            "**Depth of field**: softly blurs what is out of focus when you zoom in close (high-end GPUs only).",
            "**Compute backend**: *Automatic* steps Life on the GPU with WebGPU when the browser supports it, otherwise on the CPU.",
        ],
        fields: [
            { kind: "select", id: ID.palette, label: "Colour palette", options: [] },
            { kind: "select", id: ID.colorMode, label: "Colour by", options: COLOR_MODES },
            { kind: "check", id: ID.outlines, label: "Cell outlines · dark cell edges" },
            { kind: "range", id: ID.slice, label: "Slice", ...SLICE, value: SLICE.max, readout: sliceText(SLICE.max) },
            { kind: "check", id: ID.dof, label: "Depth of field · blur when zoomed in (high-end GPUs)" },
            { kind: "select", id: ID.computeMode, label: "Compute backend", options: COMPUTE_MODES },
            { kind: "swatches", count: SWATCH_COUNT, text: `Micro growth · ${MICRO_PER_MACRO}³ macro grouping` },
        ],
    },
    {
        title: "Seeds & export",
        help: [
            "**Import seed / Export JSON**: load or save the lattice with every setting and its seed number. **Export standalone seed HTML** saves a page that shows the seed on its own.",
            "**Save PNG**: downloads the current view as an image.",
            "**Copy link**: copies a link that opens the same rule, neighbourhood, boundary and size (the cells themselves aren't in it: use JSON export for those).",
        ],
        className: "file-actions",
        fields: [
            {
                kind: "buttons",
                className: "button-grid",
                buttons: [
                    { id: "import", label: "↑ Import seed" },
                    { id: "export", label: "↓ Export JSON" },
                    { id: "export-html", label: "↗ Export standalone seed HTML", className: "wide" },
                    { id: "snapshot", label: "▣ Save PNG" },
                    { id: "share", label: "⧉ Copy link" },
                ],
            },
            { kind: "file", id: "file", accept: "application/json,.json" },
        ],
    },
];
