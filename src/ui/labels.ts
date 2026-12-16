/**
 * The texts the app shows for live state, as data.
 *
 * Purpose
 *   Hold every changing label (Run / Pause, status, rule and count readouts, panel messages) in one
 *   place, so the bindings and SimulationView only decide when to show them.
 *
 * Usage
 *   ui/stage-controls.ts uses RUN for the button's first label; app/setup-panel.ts writes the rest.
 *
 * Highlights
 *   - Pure functions of state: no DOM.
 *
 * See also: stage-controls.ts, top-bar.ts, ../app/setup-panel.ts.
 */
import type { SimulationState } from "../state/simulation-session";

/** The Run button's label while paused, and while running. */
export const RUN = "▶ Run",
    PAUSE = "Ⅱ Pause";

/** Shown when the custom neighbour offsets hold no valid offset. */
export const INVALID_MASK = {
    title: "Invalid neighbourhood mask",
    message: "Enter at least one valid offset, such as 1,0,0; -1,0,0.",
};

/** The status readout: stable or oscillating first, then running, the model, or decaying. */
export function statusText(state: Readonly<SimulationState>, decaying: number) {
    if (state.stability === "stable") return "Stable";
    if (state.stability === "period-2") return state.running ? "Oscillating · 2" : "Paused · period 2";
    if (state.running) return "Running";
    if (state.simulationMode === "spatial") return "Spatial matter";
    return decaying ? "Decaying" : "Paused";
}

/** The rule readout: the spatial program, or Bb/Ss(/states) and the rule's name. */
export function ruleText(state: Readonly<SimulationState>) {
    if (state.simulationMode === "spatial") return state.program?.name ?? "Spatial matter";
    const { birth, survive, states, name } = state.rule;
    return `B${birth.join(",")}/S${survive.join(",")}${states > 2 ? `/${states}` : ""} · ${name}`;
}

/** The µVoxels readout: occupied micro voxels, and the macro voxels in brackets when there are any. */
export function voxelsText(occupied: number, macro: number) {
    return occupied.toLocaleString() + (macro ? ` (${macro.toLocaleString()} m)` : "");
}

/** The lattice counts under the size slider: macro voxels (their micro voxels) and loose micro voxels. */
export function latticeText(macro: number, macroMicro: number, loose: number) {
    return (
        `Full lattice: ${macro.toLocaleString()} macro voxels (${macroMicro.toLocaleString()} microvoxels) · ` +
        `${loose.toLocaleString()} individual microvoxels.`
    );
}

/** The seed readout: its number, or a dash when the cells didn't come from a generated seed. */
export function seedText(seed: number | null) {
    return seed === null ? "—" : String(seed);
}
