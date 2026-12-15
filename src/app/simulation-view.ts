/**
 * Simulation status and form view.
 *
 * Purpose
 *   Render session data into DOM controls and the 3D renderer.
 *
 * Usage
 *   Owned by app.ts and updated from SimulationSession snapshots.
 *
 * Highlights
 *   - Presentation is a one-way projection; it never mutates simulation data.
 *
 * See also: simulation-session.ts, automata/renderer.ts.
 */
import type { AutomataRenderer } from "../automata/renderer";
import { PRESETS, population, type Rule, type SeedData } from "../automata/engine";
import type { SimulationState } from "./simulation-session";
import { requireElement } from "./dom";

export class SimulationView {
    /** Create the DOM presenter around the shared automata renderer. */
    constructor(private readonly renderer: AutomataRenderer) {}

    /** Project current simulation statistics and cells into the visible interface. */
    update(state: Readonly<SimulationState>) {
        const stats = population(state.cells, state.simulationMode === "spatial");
        requireElement<HTMLElement>("#alive").textContent = stats.occupied.toLocaleString();
        requireElement<HTMLElement>("#generation").textContent = String(state.generation);
        requireElement<HTMLElement>("#status").textContent = state.running
            ? "Running"
            : state.simulationMode === "spatial"
              ? "Spatial matter"
              : stats.decaying
                ? "Decaying"
                : "Paused";
        requireElement<HTMLButtonElement>("#run").textContent = state.running ? "Ⅱ Pause" : "▶ Run";
        const last = state.lastStep;
        requireElement<HTMLElement>("#change").textContent = last
            ? `+${last.born.toLocaleString()} / −${last.died.toLocaleString()}`
            : "—";
        requireElement<HTMLElement>("#step-time").textContent = last ? `${last.ms.toFixed(1)} ms` : "—";
        const rule = state.rule;
        requireElement<HTMLElement>("#rule-summary").textContent =
            state.simulationMode === "spatial"
                ? (state.program?.name ?? "Spatial matter")
                : `B${rule.birth.join(",")}/S${rule.survive.join(",")}${rule.states > 2 ? `/${rule.states}` : ""} · ${rule.name}`;
        this.renderer.update(state.cells, state.size, state.simulationMode === "spatial");
    }

    /** Display the active computation backend and mode. */
    setComputeStatus(status: string) {
        requireElement<HTMLElement>("#compute-status").textContent = status;
    }

    /** Synchronize the rule selector and its editable count fields. */
    setRule(rule: Rule) {
        const selector = requireElement<HTMLSelectElement>("#rule");
        selector.value = PRESETS.some((preset) => preset.name === rule.name) ? rule.name : "Custom";
        requireElement<HTMLInputElement>("#birth").value = rule.birth.join(",");
        requireElement<HTMLInputElement>("#survive").value = rule.survive.join(",");
        requireElement<HTMLInputElement>("#states").value = String(rule.states);
    }

    /** Update the size input and its cubic-lattice label. */
    setSize(size: number) {
        requireElement<HTMLInputElement>("#size").value = String(size);
        requireElement<HTMLElement>("#size-label").textContent = `${size}³`;
    }

    /** Populate the palette selector with renderer-provided names. */
    populatePalettes(names: string[]) {
        const select = requireElement<HTMLSelectElement>("#palette");
        for (const name of names) {
            const option = document.createElement("option");
            option.value = name;
            option.textContent = name;
            select.append(option);
        }
    }

    /** Restore seed-related controls from the loaded simulation state. */
    applySeed(data: SeedData, state: Readonly<SimulationState>) {
        this.setSize(state.size);
        this.setRule(state.rule);
        requireElement<HTMLSelectElement>("#simulation-mode").value = state.simulationMode;
        requireElement<HTMLSelectElement>("#neighbour-mask").value = state.maskName;
        requireElement<HTMLTextAreaElement>("#custom-mask").value = state.customMask
            .map((offset) => offset.join(","))
            .join("; ");
        requireElement<HTMLSelectElement>("#rule-combine").value = state.combine;
        const stack = requireElement<HTMLSelectElement>("#rule-stack");
        Array.from(stack.options).forEach(
            (option) => (option.selected = state.extraRules.some((rule) => rule.name === option.value))
        );
        if (data.programSource) requireElement<HTMLTextAreaElement>("#rule-program").value = data.programSource;
        requireElement<HTMLSelectElement>("#neighbourhood").value = state.neighbourhood;
        requireElement<HTMLSelectElement>("#boundary").value = state.boundary;
    }

    /** Return the current brush state selected in the interface. */
    getBrush() {
        return Number(requireElement<HTMLSelectElement>("#brush").value);
    }

    /** Display parser or compiler feedback for the spatial rule editor. */
    setProgramStatus(status: string) {
        requireElement<HTMLElement>("#program-status").textContent = status;
    }

    /** Synchronize the simulation-mode selector. */
    setSimulationMode(mode: "life" | "spatial") {
        requireElement<HTMLSelectElement>("#simulation-mode").value = mode;
    }
}
