/**
 * UI-independent simulation session.
 *
 * Purpose
 *   Own mutable automata state and operations without reading or writing DOM elements.
 *
 * Usage
 *   Created by app.ts; UI modules observe its published state instead of mutating it.
 *
 * Highlights
 *   - No DOM or renderer imports; the same session operations remain headless-testable.
 *
 * See also: ../sim/life.ts, ../features/setup-panel.ts, ../app/app.ts.
 */
import {
    PRESETS,
    NEIGHBOUR_MASKS,
    type EngineConfig,
    type Rule,
    type Neighbourhood,
    type PresetSeed,
} from "../sim/rules";
import { makeSeed, exportSeed, type SeedData, type SeedKind } from "../sim/seeds";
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
    boundary: "dead" | "wrap";
    extraRules: Rule[];
    combine: "union" | "intersection";
    maskName: string;
    customMask: [number, number, number][];
    computeMode: "auto" | "cpu";
    simulationMode: "life" | "spatial";
    cells: Uint8Array;
    generation: number;
    running: boolean;
    interval: number;
    program: Program | null;
    density: number;
    seedKind: SeedKind;
    /** The "box" seed's fill and half-edge, from the last preset that carried its own seed. */
    boxSeed: PresetSeed;
    /** The last generation's change (cells born and died) and its compute time; null at a seed. */
    lastStep: { born: number; died: number; ms: number } | null;
}

export class SimulationSession {
    private readonly state: SimulationState = {
        size: 36,
        rule: { ...PRESETS[0], birth: [...PRESETS[0].birth], survive: [...PRESETS[0].survive] },
        neighbourhood: "moore",
        boundary: "dead",
        extraRules: [],
        combine: "union",
        maskName: "default",
        customMask: [],
        computeMode: "auto",
        simulationMode: "life",
        cells: new Uint8Array(36 ** 3),
        generation: 0,
        running: false,
        interval: 120,
        program: null,
        density: 0.22,
        seedKind: "sphere",
        boxSeed: { density: 0.3, radius: 5 },
        lastStep: null,
    };
    private gpu: WebGPUAutomata | null = null;
    /** The lattice at generation 0, kept apart from the live cells so restart() can return to it. */
    private seed: Uint8Array = this.state.cells.slice();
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
        this.startFrom(new Uint8Array(this.state.size ** 3));
    }

    /** Return to the current seed at generation 0, keeping the rules and settings. */
    restart() {
        this.pause();
        this.state.cells = this.seed.slice();
        this.state.generation = 0;
        this.state.lastStep = null;
        this.publish();
    }

    /** Generate a randomized seed and reset the generation counter. */
    reseed() {
        this.pause();
        this.startFrom(this.newSeed(Math.floor(Math.random() * 0xffffffff)));
    }

    /** Apply a named preset, returning null when no preset matches. */
    setPreset(name: string): Rule | null {
        const preset = PRESETS.find((candidate) => candidate.name === name);
        if (!preset) return null;
        this.state.rule = this.copyRule(preset);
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
        /** Parse a comma- or space-separated list of valid neighbor counts. */
        const parse = (value: string) =>
            [
                ...new Set(
                    value
                        .split(/[ ,]+/)
                        .filter(Boolean)
                        .map(Number)
                        .filter((count) => Number.isInteger(count) && count >= 0 && count <= 26)
                ),
            ].sort((a, b) => a - b);
        this.state.rule = {
            ...this.state.rule,
            name: "Custom",
            birth: parse(birthText),
            survive: parse(surviveText),
            states: clamp(Number(statesText) || 2, 2, 16),
        };
        this.publish();
    }

    /** Select classic Life or programmable spatial-state stepping. */
    setSimulationMode(mode: "life" | "spatial") {
        this.state.simulationMode = mode;
        this.updateComputeStatus();
        this.publish();
    }

    /** Set the neighborhood used by rule evaluation. */
    setNeighbourhood(neighbourhood: Neighbourhood) {
        this.state.neighbourhood = neighbourhood;
    }

    /** Set the lattice boundary behavior. */
    setBoundary(boundary: "dead" | "wrap") {
        this.state.boundary = boundary;
    }

    /** Set how selected rules combine their outputs. */
    setCombine(combine: "union" | "intersection") {
        this.state.combine = combine;
    }

    /** Resolve and store up to three additional named rules. */
    setExtraRules(names: string[]) {
        this.state.extraRules = names
            .map((name) => PRESETS.find((preset) => preset.name === name))
            .filter((preset): preset is Rule => !!preset)
            .slice(0, 3);
    }

    /** Select a built-in or custom neighborhood mask by name. */
    setMaskName(name: string) {
        this.state.maskName = name;
    }

    /** Store a custom offset mask and mark it as active. */
    setCustomMask(mask: [number, number, number][]) {
        this.state.customMask = mask;
        this.state.maskName = "custom";
    }

    /** Choose automatic GPU acceleration or CPU-only stepping. */
    setComputeMode(mode: "auto" | "cpu") {
        this.state.computeMode = mode;
        this.updateComputeStatus();
    }

    /** Resize the lattice, regenerate its seed, and reset the generation. */
    setSize(size: number) {
        this.state.size = size;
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
        this.state.rule = this.copyRule(toLifeRule(program));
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
            neighbourMask: state.maskName === "custom" ? state.customMask : undefined,
            programSource: state.program?.source,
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
        this.seed = this.state.cells.slice();
        if (data.ruleConfig) this.state.rule = this.copyRule(data.ruleConfig);
        else {
            const preset = PRESETS.find((candidate) => candidate.name === data.rule);
            if (preset) this.state.rule = this.copyRule(preset);
        }
        this.state.extraRules = (data.ruleSets ?? []).slice(0, 3);
        this.state.simulationMode = data.simulationMode ?? "life";
        this.state.program = data.programSource ? parseRuleProgram(data.programSource) : null;
        this.state.maskName = data.maskName ?? "default";
        this.state.customMask = data.neighbourMask ?? [];
        if (this.state.customMask.length) this.state.maskName = "custom";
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

    /** A seed of the selected kind at the current size; "box" uses the preset's fill and half-edge. */
    private newSeed(seed?: number) {
        const { size, seedKind, density, boxSeed } = this.state;
        if (seedKind !== "box") return makeSeed(size, seedKind, density, seed);
        const radius = boxSeed.relative ? (boxSeed.radius * size) / 2 : boxSeed.radius;
        return makeSeed(size, "box", boxSeed.density, seed, radius);
    }

    /** Make cells the new seed: the live lattice at generation 0, with a kept copy for restart(). */
    private startFrom(cells: Uint8Array) {
        this.state.cells = cells;
        this.state.generation = 0;
        this.state.lastStep = null;
        this.seed = cells.slice();
        this.publish();
    }

    /** Build the engine configuration from the currently selected rule options. */
    private currentConfig(): EngineConfig {
        const state = this.state;
        const mask =
            state.maskName === "default"
                ? undefined
                : state.maskName === "custom"
                  ? state.customMask
                  : NEIGHBOUR_MASKS[state.maskName];
        return {
            size: state.size,
            rule: state.rule,
            ruleSets: [state.rule, ...state.extraRules].slice(0, 4),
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
                const simple = !state.extraRules.length && state.maskName === "default";
                if (state.computeMode === "auto" && this.gpu && simple)
                    state.cells = await this.gpu.step(state.cells, {
                        size: state.size,
                        rule: state.rule,
                        neighbourhood: state.neighbourhood,
                        boundary: state.boundary,
                    });
                else state.cells = step(state.cells, this.currentConfig());
            }
            state.generation++;
            state.lastStep = { ...generationChange(prev, state.cells), ms: performance.now() - started };
            this.publish();
        } catch (error) {
            console.warn("GPU step failed; using CPU", error);
            this.gpu?.dispose();
            this.gpu = null;
            this.updateComputeStatus();
            state.cells = step(state.cells, this.currentConfig());
            state.generation++;
            state.lastStep = { ...generationChange(prev, state.cells), ms: performance.now() - started };
            this.publish();
        } finally {
            this.stepping = false;
        }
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

    /** Clone a rule and its count arrays to avoid sharing mutable preset state. */
    private copyRule(rule: Rule): Rule {
        return { ...rule, birth: [...rule.birth], survive: [...rule.survive] };
    }

    /** Notify the presentation layer that session state has changed. */
    private publish() {
        this.onChange?.(this.state);
    }
}
