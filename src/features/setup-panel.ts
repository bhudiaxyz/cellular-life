/**
 * Experiment Setup panel and top-bar readout: input bindings and the presentation of session state.
 *
 * Purpose
 *   Build the top bar, World controls and Help from their ui/ specs, bind the controls, transport,
 *   keyboard shortcuts, help, pan pad and full screen (bindControls), and render session state into
 *   the panel and top bar (SimulationView).
 *
 * Usage
 *   app.ts calls bindControls(app, session) at startup and owns one SimulationView once the renderer
 *   exists.
 *
 * Highlights
 *   - Simulation settings go straight to the session; only actions that also touch the panel, the
 *     store or the renderer go through ControlActions (restyle redraws via wake()).
 *   - Select values are narrowed with isChoice against the same lists that built the options.
 *   - Dynamic labels use textContent; listeners are removed by the returned cleanup.
 *
 * See also: ../ui/world-controls.ts, ../state/simulation-session.ts, ../app/app.ts.
 */
import {
    BOUNDARIES,
    COMBINES,
    CUSTOM_RULE,
    findPreset,
    isNeighbourOffset,
    NEIGHBOURHOODS,
    type Rule,
} from "../sim/rules";
import { EXAMPLE_PROGRAM } from "../sim/rule-language";
import { SEED_KINDS, SIMULATION_MODES, type SeedData, type SimulationMode } from "../sim/seeds";
import { MACRO_CELLS } from "../sim/lattice";
import { population } from "../sim/life";
import { buildPanel, isChoice, sortChoices } from "../components/control-panel";
import { buildHelpPages } from "../components/help-pages";
import { buildTopBar } from "../components/top-bar";
import { canFullscreen, listeners, requireElement, toggleFullscreen } from "../components/dom";
import { showMessageDialog } from "../components/message-dialog";
import { COLOR_MODES } from "../render/cell-colors";
import { PAN_DIRECTIONS, type AutomataRenderer } from "../render/renderer";
import { COMPUTE_MODES, SPEED, type SimulationSession, type SimulationState } from "../state/simulation-session";
import { HELP_INTRO, HELP_PAGES } from "../ui/help";
import { TOP_BAR } from "../ui/top-bar";
import { SLICE, sizeText, sliceText, speedText, WORLD_CONTROLS } from "../ui/world-controls";

/** What the panel needs from the app beyond the session: actions that also touch the panel or view. */
export interface ControlActions {
    /** Change how the renderer draws or frames the view, then redraw. */
    restyle(change: (renderer: AutomataRenderer) => void): void;
    setPreset(name: string): void;
    setSize(size: number): void;
    applyProgram(source: string): string;
    savePreset(name: string): void;
    deletePreset(): void;
    onKeydown(event: KeyboardEvent): void;
}

/** Parse custom mask text ("x,y,z; x,y,z") into its valid offsets, without duplicates. */
function parseMask(raw: string) {
    const offsets = raw
        .split(";")
        .map((part): unknown => part.split(",").map(Number))
        .filter(isNeighbourOffset);
    return Array.from(new Map(offsets.map((offset) => [offset.join(","), offset] as const)).values());
}

/** Make each section title fold its section, by click or Enter / Space; all start expanded. */
function bindFolding(signal: AbortSignal) {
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
}

/** Bind app controls to the session and app actions, and return a cleanup function for their listeners. */
export function bindControls(actions: ControlActions, session: SimulationSession): () => void {
    const controller = new AbortController();
    const on = listeners(controller.signal);
    buildTopBar(requireElement(".topbar"), TOP_BAR);
    buildPanel(requireElement("#setup-body"), WORLD_CONTROLS);
    const helpDialog = requireElement<HTMLDialogElement>("#help-dialog"),
        showHelpPage = buildHelpPages(requireElement("#help-body"), HELP_PAGES);

    /** Open Help on page `index`. */
    const openHelp = (index: number) => {
        showHelpPage(index);
        if (!helpDialog.open) helpDialog.showModal();
    };
    for (const button of document.querySelectorAll<HTMLButtonElement>("#setup-body .group-help"))
        on.click(button, () => openHelp(HELP_INTRO.length + Number(button.dataset.help)));
    on.click("#help", () => openHelp(0));

    // Transport.
    on.click("#run", () => session.toggleRun());
    on.click("#step", () => session.oneStep());
    on.click("#reset", () => session.reset());
    on.click("#randomise", () => session.reseed());
    on.click("#restart", () => session.restart());
    const speedLabel = requireElement("#speed-label");
    const speed = on.value<HTMLInputElement>(
        "#speed",
        (value) => {
            speedLabel.textContent = speedText(Number(value));
            session.setSpeed(Number(value));
        },
        "input"
    );
    Object.assign(speed, { min: SPEED.min, max: SPEED.max, step: SPEED.step, value: SPEED.initial });
    speedLabel.textContent = speedText(SPEED.initial);

    // Initial conditions.
    on.value("#simulation-mode", (v) => isChoice(SIMULATION_MODES, v) && session.setSimulationMode(v));
    on.value("#seed-kind", (v) => isChoice(SEED_KINDS, v) && session.setSeedKind(v));
    on.checked("#mirror-seed", (enabled) => session.setMirror(enabled));
    const sizeLabel = requireElement("#size-label");
    on.value("#size", (v) => (sizeLabel.textContent = sizeText(Number(v))), "input");
    on.value("#size", (v) => actions.setSize(Number(v)));

    // Automaton rules.
    const rule = on.value("#rule", (name) => findPreset(name) && actions.setPreset(name));
    const birth = requireElement<HTMLInputElement>("#birth"),
        survive = requireElement<HTMLInputElement>("#survive"),
        states = requireElement<HTMLInputElement>("#states");
    for (const input of [birth, survive, states])
        on.value(input, () => {
            session.setCustomRule(birth.value, survive.value, states.value);
            rule.value = CUSTOM_RULE;
        });
    on.click("#save-preset", () => actions.savePreset(requireElement<HTMLInputElement>("#preset-name").value));
    on.click("#delete-preset", () => actions.deletePreset());
    on.value("#rule-combine", (v) => isChoice(COMBINES, v) && session.setCombine(v));
    const stack = on.value<HTMLSelectElement>("#rule-stack", () =>
        session.setExtraRules(Array.from(stack.selectedOptions, (option) => option.value))
    );
    // A click toggles one rule set without Ctrl / Cmd, so clicking a selected one deselects it.
    stack.addEventListener(
        "mousedown",
        (event) => {
            if (!(event.target instanceof HTMLOptionElement)) return;
            event.preventDefault();
            event.target.selected = !event.target.selected;
            stack.focus();
            stack.dispatchEvent(new Event("change"));
        },
        { signal: controller.signal }
    );

    // Space & boundaries.
    on.value("#neighbourhood", (v) => isChoice(NEIGHBOURHOODS, v) && session.setNeighbourhood(v));
    const mask = on.value("#neighbour-mask", (name) => session.setMaskName(name));
    on.value("#custom-mask", (raw) => {
        const offsets = parseMask(raw);
        session.setCustomMask(offsets);
        mask.value = "custom";
        if (!offsets.length)
            showMessageDialog("Invalid neighbourhood mask", "Enter at least one valid offset, such as 1,0,0; -1,0,0.");
    });
    on.value("#boundary", (v) => isChoice(BOUNDARIES, v) && session.setBoundary(v));

    // Programmable ecology.
    const program = requireElement<HTMLTextAreaElement>("#rule-program"),
        programStatus = requireElement("#program-status");
    on.click("#load-example", () => (program.value = EXAMPLE_PROGRAM));
    on.click("#apply-program", () => {
        try {
            programStatus.textContent = actions.applyProgram(program.value);
        } catch (error) {
            programStatus.textContent = error instanceof Error ? error.message : "Could not compile program.";
        }
    });

    // Voxel appearance.
    on.value("#palette", (name) => actions.restyle((renderer) => renderer.setPalette(name)));
    on.value("#color-mode", (v) => isChoice(COLOR_MODES, v) && actions.restyle((renderer) => renderer.setColorMode(v)));
    on.checked("#outlines", (enabled) => actions.restyle((renderer) => renderer.setOutlines(enabled)));
    const sliceLabel = requireElement("#slice-label");
    on.value(
        "#slice",
        (v) => {
            sliceLabel.textContent = sliceText(Number(v));
            actions.restyle((renderer) => renderer.setSlice(Number(v) / SLICE.max));
        },
        "input"
    );
    on.checked("#dof", (enabled) => actions.restyle((renderer) => renderer.setDepthOfField(enabled)));
    on.value("#compute-mode", (v) => isChoice(COMPUTE_MODES, v) && session.setComputeMode(v));

    // Panel, view and page.
    bindFolding(controller.signal);
    const setup = requireElement("#setup");
    const setupToggle = on.click<HTMLButtonElement>("#setup-toggle", () => {
        const collapsed = setup.classList.toggle("collapsed");
        const label = `${collapsed ? "Expand" : "Collapse"} the experiment setup`;
        setupToggle.setAttribute("aria-expanded", String(!collapsed));
        setupToggle.setAttribute("aria-label", label);
        setupToggle.title = label;
    });
    for (const button of document.querySelectorAll<HTMLButtonElement>(".pan-pad button")) {
        const direction = PAN_DIRECTIONS.find((d) => d === button.dataset.pan);
        if (!direction) throw new Error(`Unknown pan direction: ${button.dataset.pan}`);
        on.click(button, () => actions.restyle((renderer) => renderer.panStep(direction)));
    }
    // No element full screen (iPhone Safari): no button that can't work.
    on.click("#fullscreen", toggleFullscreen).hidden = !canFullscreen();
    window.addEventListener("keydown", (event) => actions.onKeydown(event), { signal: controller.signal });
    return () => controller.abort();
}

/** The status readout: stable or oscillating first, then running, the model, or decaying. */
function statusText(state: Readonly<SimulationState>, decaying: number) {
    if (state.stability === "stable") return "Stable";
    if (state.stability === "period-2") return state.running ? "Oscillating · 2" : "Paused · period 2";
    if (state.running) return "Running";
    if (state.simulationMode === "spatial") return "Spatial matter";
    return decaying ? "Decaying" : "Paused";
}

/** The rule readout: the spatial program, or Bb/Ss(/states) and the rule's name. */
function ruleText(state: Readonly<SimulationState>) {
    if (state.simulationMode === "spatial") return state.program?.name ?? "Spatial matter";
    const { birth, survive, states, name } = state.rule;
    return `B${birth.join(",")}/S${survive.join(",")}${states > 2 ? `/${states}` : ""} · ${name}`;
}

export class SimulationView {
    /** The panel and top-bar elements the view writes, looked up once. */
    private readonly el = {
        alive: requireElement("#alive"),
        voxelCounts: requireElement("#voxel-counts"),
        generation: requireElement("#generation"),
        status: requireElement("#status"),
        run: requireElement("#run"),
        change: requireElement("#change"),
        stepTime: requireElement("#step-time"),
        ruleSummary: requireElement("#rule-summary"),
        seedNumber: requireElement("#seed-number"),
        computeStatus: requireElement("#compute-status"),
        rule: requireElement<HTMLSelectElement>("#rule"),
        ruleStack: requireElement<HTMLSelectElement>("#rule-stack"),
        deletePreset: requireElement<HTMLButtonElement>("#delete-preset"),
        birth: requireElement<HTMLInputElement>("#birth"),
        survive: requireElement<HTMLInputElement>("#survive"),
        states: requireElement<HTMLInputElement>("#states"),
        size: requireElement<HTMLInputElement>("#size"),
        sizeLabel: requireElement("#size-label"),
        palette: requireElement<HTMLSelectElement>("#palette"),
        program: requireElement<HTMLTextAreaElement>("#rule-program"),
        programStatus: requireElement("#program-status"),
        simulationMode: requireElement<HTMLSelectElement>("#simulation-mode"),
        neighbourMask: requireElement<HTMLSelectElement>("#neighbour-mask"),
        customMask: requireElement<HTMLTextAreaElement>("#custom-mask"),
        combine: requireElement<HTMLSelectElement>("#rule-combine"),
        neighbourhood: requireElement<HTMLSelectElement>("#neighbourhood"),
        boundary: requireElement<HTMLSelectElement>("#boundary"),
        seedKind: requireElement<HTMLSelectElement>("#seed-kind"),
        mirror: requireElement<HTMLInputElement>("#mirror-seed"),
        brush: requireElement<HTMLSelectElement>("#brush"),
    };

    /** Create the DOM presenter around the shared automata renderer (after bindControls built the panel). */
    constructor(private readonly renderer: AutomataRenderer) {}

    /** Project current simulation statistics and cells into the visible interface. */
    update(state: Readonly<SimulationState>) {
        const spatial = state.simulationMode === "spatial";
        const stats = population(state.cells, spatial);
        const macroCount = this.renderer.update(state.cells, state.size, spatial, state.generation);
        const macroMicro = macroCount * MACRO_CELLS;
        const el = this.el,
            last = state.lastStep;
        // The macro count only when there are macro voxels (complete 3³ blocks are rare in most Life runs).
        el.alive.textContent =
            stats.occupied.toLocaleString() + (macroCount ? ` (${macroCount.toLocaleString()} m)` : "");
        el.voxelCounts.textContent =
            `Full lattice: ${macroCount.toLocaleString()} macro voxels (${macroMicro.toLocaleString()} microvoxels) · ` +
            `${(stats.occupied - macroMicro).toLocaleString()} individual microvoxels.`;
        el.generation.textContent = String(state.generation);
        el.status.textContent = statusText(state, stats.decaying);
        el.run.textContent = state.running ? "Ⅱ Pause" : "▶ Run";
        el.change.textContent = last ? `+${last.born.toLocaleString()} / −${last.died.toLocaleString()}` : "—";
        el.stepTime.textContent = last ? `${last.ms.toFixed(1)} ms` : "—";
        el.ruleSummary.textContent = ruleText(state);
        el.seedNumber.textContent = state.seedNumber === null ? "—" : String(state.seedNumber);
    }

    /** Display the active computation backend and mode. */
    setComputeStatus(status: string) {
        this.el.computeStatus.textContent = status;
    }

    /** Synchronize the rule selector and its editable count fields; only user presets can be deleted. */
    setRule(rule: Rule) {
        const preset = findPreset(rule.name);
        this.el.rule.value = preset ? rule.name : CUSTOM_RULE;
        this.el.deletePreset.disabled = !preset?.user;
        this.el.birth.value = rule.birth.join(",");
        this.el.survive.value = rule.survive.join(",");
        this.el.states.value = String(rule.states);
    }

    /** Update the micro-lattice input and its visual macro-scale label. */
    setSize(size: number) {
        this.el.size.value = String(size);
        this.el.sizeLabel.textContent = sizeText(size);
    }

    /** List a user preset in the rule and rule-stack selectors (before Custom), once. */
    addPresetOption(name: string) {
        for (const select of [this.el.rule, this.el.ruleStack]) {
            if (Array.from(select.options).some((option) => option.value === name)) continue;
            const option = document.createElement("option");
            option.value = name;
            option.textContent = `★ ${name}`;
            const custom = Array.from(select.options).find((candidate) => candidate.value === CUSTOM_RULE);
            select.insertBefore(option, custom ?? null);
        }
    }

    /** Remove a deleted user preset from the rule and rule-stack selectors. */
    removePresetOption(name: string) {
        for (const select of [this.el.rule, this.el.ruleStack])
            Array.from(select.options)
                .find((option) => option.value === name)
                ?.remove();
    }

    /** Populate the palette selector with renderer-provided names, sorted, keeping the first selected. */
    populatePalettes(names: string[]) {
        for (const { value, label } of sortChoices(names.map((name) => ({ value: name, label: name })))) {
            const option = document.createElement("option");
            option.value = String(value);
            option.textContent = label;
            this.el.palette.append(option);
        }
        if (names.length) this.el.palette.value = names[0];
    }

    /** Restore seed-related controls from the loaded simulation state. */
    applySeed(data: SeedData, state: Readonly<SimulationState>) {
        this.syncSettings(state);
        if (data.programSource) this.el.program.value = data.programSource;
    }

    /** Show the session's size, rule, mode, masks, neighbourhood, boundary and seed pattern in the panel. */
    syncSettings(state: Readonly<SimulationState>) {
        const el = this.el;
        this.setSize(state.size);
        this.setRule(state.rule);
        el.simulationMode.value = state.simulationMode;
        el.neighbourMask.value = state.maskName;
        el.customMask.value = state.customMask.map((offset) => offset.join(",")).join("; ");
        el.combine.value = state.combine;
        for (const option of el.ruleStack.options)
            option.selected = state.extraRules.some((rule) => rule.name === option.value);
        el.neighbourhood.value = state.neighbourhood;
        el.boundary.value = state.boundary;
        el.seedKind.value = state.seedKind;
        el.mirror.checked = state.mirror;
    }

    /** Return the current brush state selected in the interface. */
    getBrush() {
        return Number(this.el.brush.value);
    }

    /** Display parser or compiler feedback for the spatial rule editor. */
    setProgramStatus(status: string) {
        this.el.programStatus.textContent = status;
    }

    /** Synchronize the simulation-mode selector. */
    setSimulationMode(mode: SimulationMode) {
        this.el.simulationMode.value = mode;
    }
}
