/**
 * Experiment Setup panel and top-bar readout: input bindings and the presentation of session state.
 *
 * Purpose
 *   Bind the panel's controls, transport, keyboard shortcuts, help, pan pad and full screen to app
 *   actions (bindControls), and render session state into the panel and top bar (SimulationView).
 *
 * Usage
 *   app.ts calls bindControls(app) at startup and owns one SimulationView once the renderer exists.
 *
 * Highlights
 *   - Dynamic labels use textContent; listeners are removed by the returned cleanup.
 *   - Simulation data stays in state/simulation-session.ts; this file only reads and forwards it.
 *
 * See also: ../state/simulation-session.ts, ../app/app.ts, ../../index.html.
 */
import { PRESETS, type Neighbourhood, type NeighbourOffset, type Rule } from "../sim/rules";
import { EXAMPLE_PROGRAM } from "../sim/rule-language";
import { MICRO_PER_MACRO, type SeedData, type SeedKind } from "../sim/seeds";
import { canFullscreen, toggleFullscreen, requireElement } from "../components/dom";
import { showMessageDialog } from "../components/message-dialog";
import type { AutomataRenderer, ColorMode } from "../render/renderer";
import { population } from "../sim/life";
import type { SimulationState } from "../state/simulation-session";

export interface ControlActions {
    toggleRun(): void;
    oneStep(): void;
    reset(): void;
    reseed(): void;
    restart(): void;
    panView(direction: "left" | "right" | "up" | "down" | "centre"): void;
    setPreset(name: string): void;
    setCustomRule(birth: string, survive: string, states: string): void;
    setSimulationMode(mode: "life" | "spatial"): void;
    setNeighbourhood(neighbourhood: Neighbourhood): void;
    setBoundary(boundary: "dead" | "wrap"): void;
    setCombine(combine: "union" | "intersection"): void;
    setExtraRules(names: string[]): void;
    setMaskName(name: string): void;
    setCustomMask(mask: NeighbourOffset[]): void;
    setComputeMode(mode: "auto" | "cpu"): void;
    setSize(size: number): void;
    setSpeed(interval: number): void;
    setSeedKind(kind: SeedKind): void;
    applyProgram(source: string): string;
    setPalette(name: string): void;
    setColorMode(mode: ColorMode): void;
    setSlice(fraction: number): void;
    setDepthOfField(on: boolean): void;
    setOutlines(on: boolean): void;
    savePreset(name: string): void;
    deletePreset(): void;
    onKeydown(event: KeyboardEvent): void;
}

/** Check that a parsed offset is a non-zero three-dimensional neighbor. */
function isNeighbourOffset(values: number[]): values is NeighbourOffset {
    return (
        values.length === 3 &&
        values.every((value) => Number.isInteger(value) && value >= -1 && value <= 1) &&
        values.some((value) => value !== 0)
    );
}

/** Narrow a select value to one of the supported seed generators. */
function isSeedKind(value: string): value is SeedKind {
    return ["random", "sphere", "shell", "noise", "cross", "sand", "water", "box", "macro-clusters"].includes(value);
}

/** Narrow a pan button's data-pan value to a supported direction. */
function isPanDirection(value: string | undefined): value is "left" | "right" | "up" | "down" | "centre" {
    return value === "left" || value === "right" || value === "up" || value === "down" || value === "centre";
}

/** Bind app controls to actions and return a cleanup function for their listeners. */
export function bindControls(actions: ControlActions): () => void {
    const controller = new AbortController();
    const { signal } = controller;
    requireElement<HTMLButtonElement>("#run").addEventListener("click", () => actions.toggleRun(), { signal });
    requireElement<HTMLButtonElement>("#step").addEventListener("click", () => actions.oneStep(), { signal });
    requireElement<HTMLButtonElement>("#reset").addEventListener("click", () => actions.reset(), { signal });
    requireElement<HTMLButtonElement>("#randomise").addEventListener("click", () => actions.reseed(), { signal });
    requireElement<HTMLButtonElement>("#restart").addEventListener("click", () => actions.restart(), { signal });

    const rule = requireElement<HTMLSelectElement>("#rule");
    rule.addEventListener(
        "change",
        () => {
            if (PRESETS.some((preset) => preset.name === rule.value)) actions.setPreset(rule.value);
        },
        { signal }
    );
    const birth = requireElement<HTMLInputElement>("#birth"),
        survive = requireElement<HTMLInputElement>("#survive"),
        states = requireElement<HTMLInputElement>("#states");
    [birth, survive, states].forEach((input) =>
        input.addEventListener(
            "change",
            () => {
                actions.setCustomRule(birth.value, survive.value, states.value);
                rule.value = "Custom";
            },
            { signal }
        )
    );

    requireElement<HTMLButtonElement>("#save-preset").addEventListener(
        "click",
        () => actions.savePreset(requireElement<HTMLInputElement>("#preset-name").value),
        { signal }
    );
    requireElement<HTMLButtonElement>("#delete-preset").addEventListener("click", () => actions.deletePreset(), {
        signal,
    });
    requireElement<HTMLSelectElement>("#simulation-mode").addEventListener(
        "change",
        (event) =>
            actions.setSimulationMode(
                (event.currentTarget as HTMLSelectElement).value === "spatial" ? "spatial" : "life"
            ),
        { signal }
    );
    requireElement<HTMLSelectElement>("#neighbourhood").addEventListener(
        "change",
        (event) =>
            actions.setNeighbourhood(
                (event.currentTarget as HTMLSelectElement).value === "von-neumann" ? "von-neumann" : "moore"
            ),
        { signal }
    );
    requireElement<HTMLSelectElement>("#boundary").addEventListener(
        "change",
        (event) => actions.setBoundary((event.currentTarget as HTMLSelectElement).value === "wrap" ? "wrap" : "dead"),
        { signal }
    );
    requireElement<HTMLSelectElement>("#rule-combine").addEventListener(
        "change",
        (event) =>
            actions.setCombine(
                (event.currentTarget as HTMLSelectElement).value === "intersection" ? "intersection" : "union"
            ),
        { signal }
    );
    requireElement<HTMLSelectElement>("#rule-stack").addEventListener(
        "change",
        (event) =>
            actions.setExtraRules(
                Array.from((event.currentTarget as HTMLSelectElement).selectedOptions)
                    .map((option) => PRESETS.find((preset) => preset.name === option.value)?.name)
                    .filter((name): name is string => !!name)
            ),
        { signal }
    );
    requireElement<HTMLSelectElement>("#neighbour-mask").addEventListener(
        "change",
        (event) => actions.setMaskName((event.currentTarget as HTMLSelectElement).value),
        { signal }
    );
    requireElement<HTMLTextAreaElement>("#custom-mask").addEventListener(
        "change",
        (event) => {
            const raw = (event.currentTarget as HTMLTextAreaElement).value;
            const offsets = raw
                .split(";")
                .map((part) => part.split(",").map(Number))
                .filter(isNeighbourOffset);
            const unique = Array.from(new Map(offsets.map((offset) => [offset.join(","), offset] as const)).values());
            actions.setCustomMask(unique);
            requireElement<HTMLSelectElement>("#neighbour-mask").value = "custom";
            if (!unique.length)
                showMessageDialog(
                    "Invalid neighbourhood mask",
                    "Enter at least one valid offset, such as 1,0,0; -1,0,0."
                );
        },
        { signal }
    );
    requireElement<HTMLSelectElement>("#compute-mode").addEventListener(
        "change",
        (event) => actions.setComputeMode((event.currentTarget as HTMLSelectElement).value === "cpu" ? "cpu" : "auto"),
        { signal }
    );

    const size = requireElement<HTMLInputElement>("#size"),
        sizeLabel = requireElement<HTMLElement>("#size-label");
    size.addEventListener(
        "input",
        () =>
            (sizeLabel.textContent = `${size.value}³ micro · up to ${Math.floor(Number(size.value) / MICRO_PER_MACRO)}³ macro`),
        { signal }
    );
    size.addEventListener("change", () => actions.setSize(Number(size.value)), { signal });
    const speed = requireElement<HTMLInputElement>("#speed"),
        speedLabel = requireElement<HTMLElement>("#speed-label");
    speed.addEventListener(
        "input",
        () => {
            speedLabel.textContent = `${speed.value} ms`;
            actions.setSpeed(Number(speed.value));
        },
        { signal }
    );
    requireElement<HTMLSelectElement>("#seed-kind").addEventListener(
        "change",
        (event) => {
            const value = (event.currentTarget as HTMLSelectElement).value;
            if (isSeedKind(value)) actions.setSeedKind(value);
        },
        { signal }
    );
    requireElement<HTMLButtonElement>("#load-example").addEventListener(
        "click",
        () => (requireElement<HTMLTextAreaElement>("#rule-program").value = EXAMPLE_PROGRAM),
        { signal }
    );
    requireElement<HTMLButtonElement>("#apply-program").addEventListener(
        "click",
        () => {
            const status = requireElement<HTMLElement>("#program-status");
            try {
                status.textContent = actions.applyProgram(requireElement<HTMLTextAreaElement>("#rule-program").value);
            } catch (error) {
                status.textContent = error instanceof Error ? error.message : "Could not compile program.";
            }
        },
        { signal }
    );
    requireElement<HTMLSelectElement>("#palette").addEventListener(
        "change",
        (event) => actions.setPalette((event.currentTarget as HTMLSelectElement).value),
        { signal }
    );
    // Foldable setup sections: each title toggles its section, all expanded at start.
    for (const title of document.querySelectorAll<HTMLElement>("#setup-body .control-group > .group-title")) {
        title.setAttribute("role", "button");
        title.tabIndex = 0;
        title.setAttribute("aria-expanded", "true");

        /** Fold or unfold the title's section and report the state to assistive technology. */
        const toggle = () => {
            const folded = title.parentElement?.classList.toggle("folded") ?? false;
            title.setAttribute("aria-expanded", String(!folded));
        };
        title.addEventListener("click", toggle, { signal });
        title.addEventListener(
            "keydown",
            (event) => {
                if (event.key !== "Enter" && event.key !== " ") return;
                event.preventDefault();
                toggle();
            },
            { signal }
        );
    }
    requireElement<HTMLSelectElement>("#color-mode").addEventListener(
        "change",
        (event) => actions.setColorMode((event.currentTarget as HTMLSelectElement).value as ColorMode),
        { signal }
    );
    const slice = requireElement<HTMLInputElement>("#slice"),
        sliceLabel = requireElement<HTMLElement>("#slice-label");
    slice.addEventListener(
        "input",
        () => {
            const value = Number(slice.value);
            sliceLabel.textContent = value >= 100 ? "All layers" : `${value}%`;
            actions.setSlice(value / 100);
        },
        { signal }
    );
    requireElement<HTMLInputElement>("#dof").addEventListener(
        "change",
        (event) => actions.setDepthOfField((event.currentTarget as HTMLInputElement).checked),
        { signal }
    );
    requireElement<HTMLInputElement>("#outlines").addEventListener(
        "change",
        (event) => actions.setOutlines((event.currentTarget as HTMLInputElement).checked),
        { signal }
    );
    const fullscreen = requireElement<HTMLButtonElement>("#fullscreen");
    // No element full screen (iPhone Safari): no button that can't work.
    fullscreen.hidden = !canFullscreen();
    fullscreen.addEventListener("click", toggleFullscreen, { signal });
    requireElement<HTMLButtonElement>("#help").addEventListener(
        "click",
        () => requireElement<HTMLDialogElement>("#help-dialog").showModal(),
        { signal }
    );
    const setup = requireElement<HTMLElement>("#setup"),
        setupToggle = requireElement<HTMLButtonElement>("#setup-toggle");
    setupToggle.addEventListener(
        "click",
        () => {
            const collapsed = setup.classList.toggle("collapsed");
            const label = `${collapsed ? "Expand" : "Collapse"} the experiment setup`;
            setupToggle.setAttribute("aria-expanded", String(!collapsed));
            setupToggle.setAttribute("aria-label", label);
            setupToggle.title = label;
        },
        { signal }
    );
    for (const button of document.querySelectorAll<HTMLButtonElement>(".pan-pad button")) {
        const direction = button.dataset.pan;
        if (!isPanDirection(direction)) throw new Error(`Unknown pan direction: ${direction}`);
        button.addEventListener("click", () => actions.panView(direction), { signal });
    }
    window.addEventListener("keydown", (event) => actions.onKeydown(event), { signal });
    return () => controller.abort();
}

export class SimulationView {
    /** Create the DOM presenter around the shared automata renderer. */
    constructor(private readonly renderer: AutomataRenderer) {}

    /** Project current simulation statistics and cells into the visible interface. */
    update(state: Readonly<SimulationState>) {
        const stats = population(state.cells, state.simulationMode === "spatial");
        const macroCount = this.renderer.update(
            state.cells,
            state.size,
            state.simulationMode === "spatial",
            state.generation
        );
        const individualMicroCount = stats.occupied - macroCount * MICRO_PER_MACRO ** 3;
        requireElement<HTMLElement>("#alive").textContent = stats.occupied.toLocaleString();
        requireElement<HTMLElement>("#voxel-counts").textContent =
            `Full lattice: ${macroCount.toLocaleString()} macro voxels ` +
            `(${(macroCount * MICRO_PER_MACRO ** 3).toLocaleString()} microvoxels) · ` +
            `${individualMicroCount.toLocaleString()} individual microvoxels.`;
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
    }

    /** Display the active computation backend and mode. */
    setComputeStatus(status: string) {
        requireElement<HTMLElement>("#compute-status").textContent = status;
    }

    /** Synchronize the rule selector and its editable count fields; only user presets can be deleted. */
    setRule(rule: Rule) {
        const selector = requireElement<HTMLSelectElement>("#rule");
        const preset = PRESETS.find((candidate) => candidate.name === rule.name);
        selector.value = preset ? rule.name : "Custom";
        requireElement<HTMLButtonElement>("#delete-preset").disabled = !preset?.user;
        requireElement<HTMLInputElement>("#birth").value = rule.birth.join(",");
        requireElement<HTMLInputElement>("#survive").value = rule.survive.join(",");
        requireElement<HTMLInputElement>("#states").value = String(rule.states);
    }

    /** Update the micro-lattice input and its visual macro-scale label. */
    setSize(size: number) {
        requireElement<HTMLInputElement>("#size").value = String(size);
        requireElement<HTMLElement>("#size-label").textContent =
            `${size}³ micro · up to ${Math.floor(size / MICRO_PER_MACRO)}³ macro`;
    }

    /** List a user preset in the rule and rule-stack selectors (before Custom), once. */
    addPresetOption(name: string) {
        for (const select of [
            requireElement<HTMLSelectElement>("#rule"),
            requireElement<HTMLSelectElement>("#rule-stack"),
        ]) {
            if (Array.from(select.options).some((option) => option.value === name)) continue;
            const option = document.createElement("option");
            option.value = name;
            option.textContent = `★ ${name}`;
            const custom = Array.from(select.options).find((candidate) => candidate.value === "Custom");
            select.insertBefore(option, custom ?? null);
        }
    }

    /** Remove a deleted user preset from the rule and rule-stack selectors. */
    removePresetOption(name: string) {
        for (const select of [
            requireElement<HTMLSelectElement>("#rule"),
            requireElement<HTMLSelectElement>("#rule-stack"),
        ])
            Array.from(select.options)
                .find((option) => option.value === name)
                ?.remove();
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
        this.syncSettings(state);
        if (data.programSource) requireElement<HTMLTextAreaElement>("#rule-program").value = data.programSource;
    }

    /** Show the session's size, rule, mode, masks, neighbourhood, boundary and seed pattern in the panel. */
    syncSettings(state: Readonly<SimulationState>) {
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
        requireElement<HTMLSelectElement>("#neighbourhood").value = state.neighbourhood;
        requireElement<HTMLSelectElement>("#boundary").value = state.boundary;
        requireElement<HTMLSelectElement>("#seed-kind").value = state.seedKind;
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
