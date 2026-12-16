/**
 * UI-independent simulation session.
 *
 * Purpose
 *   Own mutable automata state and operations without reading or writing DOM elements.
 *
 * Usage
 *   Created by app.ts. The panel bindings (app/setup-panel.ts) call its setters directly; UI
 *   modules observe its published state (onChange) instead of mutating it.
 *
 * Highlights
 *   - No DOM or renderer imports; the same session operations remain headless-testable.
 *
 * See also: ../sim/life.ts, ../app/setup-panel.ts, ../app/app.ts.
 */
import {
    findPreset,
    PRESETS,
    NEIGHBOUR_MASKS,
    clampStates,
    copyRule,
    BOUNDARIES,
    COMBINES,
    CUSTOM_MASK,
    CUSTOM_RULE,
    DEFAULT_BOX_SEED,
    DEFAULT_MASK,
    NEIGHBOURHOODS,
    parseCounts,
    MAX_RULE_SETS,
    type Boundary,
    type Combine,
    type EngineConfig,
    type Rule,
    type Neighbourhood,
    type PresetSeed,
} from "../sim/rules";
import {
    DEFAULT_DENSITY,
    DEFAULT_SEED,
    SEED_KINDS,
    SEED_LIMIT,
    SIMULATION_MODES,
    makeSeed,
    mirrorSeed,
    exportSeed,
    type SeedData,
    type SeedKind,
    type SimulationMode,
} from "../sim/seeds";
import { classifyStep, DEFAULT_LATTICE, snapLattice, type Stability } from "../sim/lattice";
import { generationChange, step, population, invalidateSparseIndex } from "../sim/life";
import { stepSpatial } from "../sim/spatial";
import { WebGPUAutomata } from "../compute/gpu";
import { clamp } from "../lib/math";
import { parseRuleProgram, toLifeRule, type Program } from "../sim/rule-language";
import { stepProgram } from "../sim/advanced-spatial";

export interface SimulationState {
    size: number;
    rule: Rule;
    neighbourhood: Neighbourhood;
    boundary: Boundary;
    extraRules: Rule[];
    combine: Combine;
    maskName: string;
    customMask: [number, number, number][];
    computeMode: ComputeMode;
    simulationMode: SimulationMode;
    cells: Uint8Array;
    generation: number;
    running: boolean;
    interval: number;
    program: Program | null;
    density: number;
    seedKind: SeedKind;
    /**
     * The number the current seed was generated from (the backdrop clouds are built from it too);
     * null when the cells didn't come from a generated seed (cleared, or imported without one).
     */
    seedNumber: number | null;
    /** The "box" seed's fill and half-edge, from the last preset that carried its own seed. */
    boxSeed: PresetSeed;
    /** The last generation's change (cells born and died) and its compute time; null at a seed. */
    lastStep: { born: number; died: number; ms: number } | null;
    /** Whether new seeds are reflected to be symmetric in x, y and z (mirrorSeed). */
    mirror: boolean;
    /**
     * How the lattice is behaving: still changing, stable (the last step changed nothing; a run
     * pauses itself), or repeating every two generations.
     */
    stability: Stability;
}

export type ComputeMode = (typeof COMPUTE_MODES)[number]["value"];

/** The compute backends with their menu labels (the first is the default). */
export const COMPUTE_MODES = [
    { value: "auto", label: "Automatic · WebGPU when supported" },
    { value: "cpu", label: "CPU fallback" },
] as const;

/** The step interval in ms: the speed slider's range and step, and the starting interval. */
export const SPEED = { min: 40, max: 1000, step: 20, initial: 120 } as const;

export class SimulationSession {
    private readonly state: SimulationState = {
        size: DEFAULT_LATTICE,
        rule: copyRule(PRESETS[0]),
        neighbourhood: NEIGHBOURHOODS[0].value,
        boundary: BOUNDARIES[0].value,
        extraRules: [],
        combine: COMBINES[0].value,
        maskName: DEFAULT_MASK,
        customMask: [],
        computeMode: COMPUTE_MODES[0].value,
        simulationMode: SIMULATION_MODES[0].value,
        cells: new Uint8Array(DEFAULT_LATTICE ** 3),
        generation: 0,
        running: false,
        interval: SPEED.initial,
        program: null,
        density: DEFAULT_DENSITY,
        seedKind: SEED_KINDS[0].value,
        seedNumber: DEFAULT_SEED,
        boxSeed: DEFAULT_BOX_SEED,
        lastStep: null,
        mirror: false,
        stability: "evolving",
    };
    private gpu: WebGPUAutomata | null = null;
    /** The lattice at generation 0, kept apart from the live cells so restart() can return to it. */
    private seed: Uint8Array = this.state.cells.slice();
    /** The generation before the last, to spot a period-2 oscillation; null after any edit. */
    private beforeLast: Uint8Array | null = null;
    private timer = 0;
    private stepping = false;
    onChange: ((state: Readonly<SimulationState>) => void) | null = null;
    onComputeStatus: ((status: string) => void) | null = null;

    /** Return the current state as a read-only view for presentation consumers. */
    get snapshot(): Readonly<SimulationState> {
        return this.state;
    }

    /** Create the initial lattice from the selected size, seed type, and density. */
    initializeSeed() {
        this.startFrom(this.newSeed());
    }

    /** Replace the optional GPU backend and refresh the compute-status message. */
    setGpu(gpu: WebGPUAutomata | null) {
        this.gpu = gpu;
        this.updateComputeStatus();
    }

    /** Paint or erase one cell, pausing automatic stepping first. */
    toggleCell(index: number, brush: number) {
        this.pause();
        this.state.cells[index] = this.state.cells[index] === brush ? 0 : brush;
        invalidateSparseIndex(this.state.cells);
        // Cells painted before the first step belong to the seed.
        if (this.state.generation === 0) this.seed = this.state.cells.slice();
        this.clearStability();
        this.publish();
    }

    /** Start or pause automatic generation updates. */
    toggleRun() {
        if (this.state.running) this.pause();
        else this.play();
    }

    /** Pause the timer and advance one generation asynchronously. */
    oneStep() {
        this.pause();
        void this.advance();
    }

    /** Clear the lattice and reset its generation counter. */
    reset() {
        this.pause();
        this.state.seedNumber = null;
        this.startFrom(new Uint8Array(this.state.size ** 3));
    }

    /** Return to the current seed at generation 0, keeping the rules and settings. */
    restart() {
        this.pause();
        this.state.cells = this.seed.slice();
        this.state.generation = 0;
        this.state.lastStep = null;
        this.clearStability();
        this.publish();
    }

    /** Generate a randomized seed and reset the generation counter. */
    reseed() {
        this.pause();
        this.startFrom(this.newSeed(Math.floor(Math.random() * SEED_LIMIT)));
    }

    /** Apply a named preset, returning null when no preset matches. */
    setPreset(name: string): Rule | null {
        const preset = findPreset(name);
        if (!preset) return null;
        this.state.rule = copyRule(preset);
        this.state.neighbourhood = preset.neighbourhood ?? "moore";
        if (preset.seed) {
            // Presets with their own seed start from it, as they were designed to.
            this.state.boxSeed = preset.seed;
            this.state.seedKind = "box";
            this.reseed();
        } else this.publish();
        return this.state.rule;
    }

    /** Parse and apply custom birth, survival, and state-count settings. */
    setCustomRule(birthText: string, surviveText: string, statesText: string) {
        this.state.rule = {
            ...this.state.rule,
            name: CUSTOM_RULE,
            birth: parseCounts(birthText),
            survive: parseCounts(surviveText),
            states: clampStates(statesText),
        };
        this.publish();
    }

    /** Select classic Life or programmable spatial-state stepping. */
    setSimulationMode(mode: SimulationMode) {
        this.state.simulationMode = mode;
        this.updateComputeStatus();
        this.publish();
    }

    /** Set the neighborhood used by rule evaluation. */
    setNeighbourhood(neighbourhood: Neighbourhood) {
        this.state.neighbourhood = neighbourhood;
    }

    /** Set the lattice boundary behavior. */
    setBoundary(boundary: Boundary) {
        this.state.boundary = boundary;
    }

    /** Set how selected rules combine their outputs. */
    setCombine(combine: Combine) {
        this.state.combine = combine;
    }

    /** Resolve and store the additional named rules (up to MAX_RULE_SETS - 1). */
    setExtraRules(names: string[]) {
        this.state.extraRules = names
            .map(findPreset)
            .filter((preset): preset is Rule => !!preset)
            .slice(0, MAX_RULE_SETS - 1);
    }

    /** Select a built-in or custom neighborhood mask by name. */
    setMaskName(name: string) {
        this.state.maskName = name;
    }

    /** Store a custom offset mask and mark it as active. */
    setCustomMask(mask: [number, number, number][]) {
        this.state.customMask = mask;
        this.state.maskName = CUSTOM_MASK;
    }

    /** Choose automatic GPU acceleration or CPU-only stepping. */
    setComputeMode(mode: ComputeMode) {
        this.state.computeMode = mode;
        this.updateComputeStatus();
    }

    /** Resize the lattice (snapped to the slider's range and step), regenerate its seed, and reset the generation. */
    setSize(size: number) {
        this.state.size = snapLattice(size);
        this.startFrom(this.newSeed());
    }

    /** Set the automatic-step interval, restarting the timer when running. */
    setSpeed(interval: number) {
        this.state.interval = interval;
        if (this.state.running) {
            this.pause();
            this.play();
        }
    }

    /** Change the seed generator and immediately reseed the lattice. */
    setSeedKind(kind: SeedKind) {
        this.state.seedKind = kind;
        this.reseed();
    }

    /** Compile a spatial rule program, activate spatial mode, and report its result. */
    applyProgram(source: string): string {
        const program = parseRuleProgram(source);
        this.state.program = program;
        this.state.rule = copyRule(toLifeRule(program));
        this.state.simulationMode = "spatial";
        this.onComputeStatus?.("CPU · programmable rules");
        this.pause();
        this.publish();
        return `Compiled ${program.name}: ${program.statements.length} statements. Spatial mode enabled.`;
    }

    /** Serialize the lattice and its rule, boundary, mask, and mode settings. */
    exportData(): SeedData {
        const state = this.state;
        return {
            ...exportSeed(state.cells, state.size, state.rule.name),
            ruleConfig: state.rule,
            ruleSets: state.extraRules,
            combine: state.combine,
            neighbourhood: state.neighbourhood,
            boundary: state.boundary,
            simulationMode: state.simulationMode,
            maskName: state.maskName,
            neighbourMask: state.maskName === CUSTOM_MASK ? state.customMask : undefined,
            programSource: state.program?.source,
            seedNumber: state.seedNumber ?? undefined,
        };
    }

    /** Load a validated seed and restore its available simulation configuration. */
    loadData(data: SeedData) {
        this.pause();
        this.state.size = data.size;
        this.state.cells = Uint8Array.from(data.cells);
        invalidateSparseIndex(this.state.cells);
        this.state.generation = 0;
        this.state.lastStep = null;
        this.clearStability();
        this.seed = this.state.cells.slice();
        this.state.seedNumber = data.seedNumber ?? null;
        if (data.ruleConfig) this.state.rule = copyRule(data.ruleConfig);
        // An unknown (renamed or removed) preset name loads the default preset.
        else this.state.rule = copyRule(findPreset(data.rule) ?? PRESETS[0]);
        this.state.extraRules = (data.ruleSets ?? []).slice(0, MAX_RULE_SETS - 1);
        this.state.simulationMode = data.simulationMode ?? "life";
        this.state.program = data.programSource ? parseRuleProgram(data.programSource) : null;
        this.state.maskName = data.maskName ?? DEFAULT_MASK;
        this.state.customMask = data.neighbourMask ?? [];
        if (this.state.customMask.length) this.state.maskName = CUSTOM_MASK;
        this.state.combine = data.combine ?? "union";
        if (data.neighbourhood) this.state.neighbourhood = data.neighbourhood;
        if (data.boundary) this.state.boundary = data.boundary;
        this.updateComputeStatus();
        this.publish();
    }

    /** Stop automatic updates and release the GPU backend. */
    dispose() {
        this.pauseTimer();
        this.gpu?.dispose();
        this.gpu = null;
    }

    /**
     * A seed of the selected kind at the current size, generated from `seed` (recorded as the
     * state's seedNumber); "box" uses the preset's fill and half-edge.
     */
    private newSeed(seed = DEFAULT_SEED) {
        this.state.seedNumber = seed;
        const { size, seedKind, density, boxSeed } = this.state;
        const radius = boxSeed.relative ? (boxSeed.radius * size) / 2 : boxSeed.radius;
        const cells =
            seedKind === "box"
                ? makeSeed(size, "box", boxSeed.density, seed, radius)
                : makeSeed(size, seedKind, density, seed);
        return this.state.mirror ? mirrorSeed(cells, size) : cells;
    }

    /** Make cells the new seed: the live lattice at generation 0, with a kept copy for restart(). */
    private startFrom(cells: Uint8Array) {
        this.state.cells = cells;
        this.state.generation = 0;
        this.state.lastStep = null;
        this.clearStability();
        this.seed = cells.slice();
        this.publish();
    }

    /** Build the engine configuration from the currently selected rule options. */
    private currentConfig(): EngineConfig {
        const state = this.state;
        const mask =
            state.maskName === DEFAULT_MASK
                ? undefined
                : state.maskName === CUSTOM_MASK
                  ? state.customMask
                  : NEIGHBOUR_MASKS[state.maskName];
        return {
            size: state.size,
            rule: state.rule,
            ruleSets: [state.rule, ...state.extraRules].slice(0, MAX_RULE_SETS),
            combine: state.combine,
            neighbourhood: state.neighbourhood,
            boundary: state.boundary,
            neighbourMask: mask,
        };
    }

    /** Compute and publish one generation, falling back to CPU if GPU stepping fails. */
    private async advance() {
        if (this.stepping) return;
        this.stepping = true;
        const state = this.state;
        const prev = state.cells,
            started = performance.now();
        try {
            if (state.simulationMode === "spatial") {
                state.cells = state.program
                    ? stepProgram(state.cells, state.size, state.program)
                    : stepSpatial(state.cells, state.size, state.boundary);
            } else {
                const simple = !state.extraRules.length && state.maskName === DEFAULT_MASK;
                if (state.computeMode === "auto" && this.gpu && simple)
                    state.cells = await this.gpu.step(state.cells, {
                        size: state.size,
                        rule: state.rule,
                        neighbourhood: state.neighbourhood,
                        boundary: state.boundary,
                    });
                else state.cells = step(state.cells, this.currentConfig());
            }
            this.finishStep(prev, started);
        } catch (error) {
            console.warn("GPU step failed; using CPU", error);
            this.gpu?.dispose();
            this.gpu = null;
            this.updateComputeStatus();
            state.cells = step(state.cells, this.currentConfig());
            this.finishStep(prev, started);
        } finally {
            this.stepping = false;
        }
    }

    /**
     * Count the new generation, record its change and stability, and publish it. A stable lattice
     * can never change again, so a run pauses itself.
     */
    private finishStep(prev: Uint8Array, started: number) {
        const state = this.state;
        state.generation++;
        state.lastStep = { ...generationChange(prev, state.cells), ms: performance.now() - started };
        state.stability = classifyStep(this.beforeLast, prev, state.cells);
        this.beforeLast = prev;
        if (state.stability === "stable" && state.running) this.pause();
        else this.publish();
    }

    /** Forget the stability history: the lattice was edited, so earlier generations don't count. */
    private clearStability() {
        this.state.stability = "evolving";
        this.beforeLast = null;
    }

    /** Make new seeds symmetric in x, y and z, or not, and reseed. */
    setMirror(on: boolean) {
        this.state.mirror = on;
        this.reseed();
    }

    /** Stop automatic stepping and publish the paused state. */
    pause() {
        this.state.running = false;
        this.pauseTimer();
        this.publish();
    }

    /** Clear the interval responsible for automatic stepping. */
    private pauseTimer() {
        clearInterval(this.timer);
        this.timer = 0;
    }

    /** Start automatic stepping at the configured interval. */
    private play() {
        if (this.state.running) return;
        this.state.running = true;
        this.publish();
        this.timer = window.setInterval(() => void this.advance(), this.state.interval);
    }

    /** Publish the effective CPU, spatial, or WebGPU computation mode. */
    private updateComputeStatus() {
        const state = this.state;
        const status =
            state.simulationMode === "spatial"
                ? "CPU · spatial"
                : state.computeMode === "cpu"
                  ? "CPU"
                  : this.gpu
                    ? "WebGPU"
                    : "CPU fallback";
        this.onComputeStatus?.(status);
    }

    /** Notify the presentation layer that session state has changed. */
    private publish() {
        this.onChange?.(this.state);
    }
}
