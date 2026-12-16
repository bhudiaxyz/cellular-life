/**
 * The ids of the page elements the panel bindings and SimulationView look up, in one place.
 *
 * Purpose
 *   Name each element id once: the ui/ specs give elements these ids (ID), and
 *   app/setup-panel.ts finds them by selector (SEL), so a rename can't leave the two out of step.
 *
 * Usage
 *   `id: ID.rule` in a spec; `requireElement(SEL.rule)` or `on.click(SEL.run, …)` in the bindings.
 *
 * Highlights
 *   - Range readouts are `${id}-label` (control-panel.ts, stage-controls.ts); the shell's ids
 *     (help-dialog, setup, …) are in index.html.
 *   - store/seed-files.ts sits below ui/ and keeps its own literals for the export / import buttons.
 *
 * See also: world-controls.ts, top-bar.ts, stage-controls.ts, ../app/setup-panel.ts, ../../index.html.
 */

/** Element ids by name. */
export const ID = {
    alive: "alive",
    applyProgram: "apply-program",
    birth: "birth",
    boundary: "boundary",
    brush: "brush",
    change: "change",
    colorMode: "color-mode",
    computeMode: "compute-mode",
    computeStatus: "compute-status",
    customMask: "custom-mask",
    deletePreset: "delete-preset",
    dof: "dof",
    fullscreen: "fullscreen",
    generation: "generation",
    help: "help",
    helpBody: "help-body",
    helpDialog: "help-dialog",
    loadExample: "load-example",
    mirrorSeed: "mirror-seed",
    neighbourMask: "neighbour-mask",
    neighbourhood: "neighbourhood",
    outlines: "outlines",
    palette: "palette",
    presetName: "preset-name",
    programStatus: "program-status",
    randomise: "randomise",
    reset: "reset",
    restart: "restart",
    rule: "rule",
    ruleCombine: "rule-combine",
    ruleProgram: "rule-program",
    ruleStack: "rule-stack",
    ruleSummary: "rule-summary",
    run: "run",
    savePreset: "save-preset",
    seedKind: "seed-kind",
    seedNumber: "seed-number",
    setup: "setup",
    setupBody: "setup-body",
    setupToggle: "setup-toggle",
    simulationMode: "simulation-mode",
    size: "size",
    sizeLabel: "size-label",
    slice: "slice",
    sliceLabel: "slice-label",
    speed: "speed",
    speedLabel: "speed-label",
    states: "states",
    status: "status",
    step: "step",
    stepTime: "step-time",
    survive: "survive",
    voxelCounts: "voxel-counts",
} as const;

type Ids = typeof ID;

/** The same ids as `#id` selectors. */
export const SEL = Object.fromEntries(Object.entries(ID).map(([name, id]) => [name, `#${id}`])) as {
    readonly [K in keyof Ids]: `#${Ids[K]}`;
};
