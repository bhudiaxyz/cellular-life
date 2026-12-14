/**
 * Cellular Life application composition root.
 *
 * Purpose
 *   Connect the simulation session, presentation, input bindings, and startup lifecycle.
 *
 * Usage
 *   Created once by main.ts; browser DOM and GPU resources are released on pagehide.
 *
 * Highlights
 *   - Simulation data lives in SimulationSession; form rendering and input wiring are separate.
 *
 * See also: simulation-session.ts, simulation-view.ts, controls.ts, boot-screen.ts.
 */
import { AutomataRenderer } from "../automata/renderer";
import { WebGPUAutomata } from "../automata/gpu";
import { drawEmblem } from "./emblem";
import { BootScreen } from "./boot-screen";
import { bindControls, type ControlActions } from "./controls";
import { requireElement } from "./dom";
import { SimulationSession } from "./simulation-session";
import { SimulationView } from "./simulation-view";
import { bindSeedFiles, type SeedFileActions } from "./seed-files";
import type { Neighbourhood, NeighbourOffset, SeedData, SeedKind } from "../automata/engine";

export class CellularLifeApp implements ControlActions, SeedFileActions {
    private readonly boot = new BootScreen();
    private readonly session = new SimulationSession();
    private readonly host = requireElement<HTMLElement>("#viewport");
    private renderer: AutomataRenderer | null = null;
    private view: SimulationView | null = null;
    private ready = false;
    private destroyed = false;
    private lastFrame = 0;
    private firstFrameReady: (() => void) | null = null;
    private readonly firstFrame = new Promise<void>((resolve) => {
        this.firstFrameReady = resolve;
    });
    private readonly cleanups: (() => void)[] = [];

    /** Wire startup controls and register cleanup for the browser page lifecycle. */
    constructor() {
        drawEmblem(requireElement<HTMLElement>(".ls-emblem"));
        this.cleanups.push(bindControls(this), bindSeedFiles(this));
        window.addEventListener("pagehide", this.dispose, { once: true });
    }

    /** Initialize the renderer and simulation in visible boot-screen stages. */
    async start() {
        try {
            await this.boot.showStep(0);
            this.renderer = new AutomataRenderer(this.host);
            this.view = new SimulationView(this.renderer);
            this.session.onChange = (state) => this.view?.update(state);
            this.session.onComputeStatus = (status) => this.view?.setComputeStatus(status);
            this.renderer.onCellClick = (index) => {
                if (!this.view) throw new Error("The simulation view is not initialized.");
                this.session.toggleCell(index, this.view.getBrush());
            };
            this.view.populatePalettes(this.renderer.getPaletteNames());
            await this.boot.showStep(1);
            this.session.initializeSeed();
            this.view.setRule(this.session.snapshot.rule);
            this.session.setGpu(null);
            await this.boot.showStep(2);
            void WebGPUAutomata.create()
                .then((backend) => {
                    if (this.destroyed) {
                        backend?.dispose();
                        return;
                    }
                    this.session.setGpu(backend);
                })
                .catch((error: unknown) => {
                    console.warn("WebGPU initialization failed; using CPU.", error);
                    if (!this.destroyed) this.session.setGpu(null);
                });
            await this.boot.showStep(3);
            requestAnimationFrame(this.frame);
            await this.firstFrame;
            await this.boot.showStep(4);
            this.ready = true;
            this.boot.complete();
        } catch (error) {
            this.boot.fail(error);
        }
    }

    /** Toggle automatic simulation stepping. */
    toggleRun() {
        this.session.toggleRun();
    }

    /** Advance the simulation by one generation. */
    oneStep() {
        this.session.oneStep();
    }

    /** Clear the current lattice. */
    reset() {
        this.session.reset();
    }

    /** Generate a fresh seed using the selected seed type. */
    reseed() {
        this.session.reseed();
    }

    /** Select a named rule preset and refresh its visible controls. */
    setPreset(name: string) {
        const rule = this.session.setPreset(name);
        if (rule) this.view?.setRule(rule);
    }

    /** Apply custom birth, survival, and state-count settings. */
    setCustomRule(birth: string, survive: string, states: string) {
        this.session.setCustomRule(birth, survive, states);
    }

    /** Select classic Life or spatial-state simulation. */
    setSimulationMode(mode: "life" | "spatial") {
        this.session.setSimulationMode(mode);
    }

    /** Set the neighborhood used to count adjacent cells. */
    setNeighbourhood(neighbourhood: Neighbourhood) {
        this.session.setNeighbourhood(neighbourhood);
    }

    /** Set whether lattice edges are dead or wrap around. */
    setBoundary(boundary: "dead" | "wrap") {
        this.session.setBoundary(boundary);
    }

    /** Choose how multiple active rules are combined. */
    setCombine(combine: "union" | "intersection") {
        this.session.setCombine(combine);
    }

    /** Select additional rules for combined-rule simulation. */
    setExtraRules(names: string[]) {
        this.session.setExtraRules(names);
    }

    /** Select a named neighborhood mask. */
    setMaskName(name: string) {
        this.session.setMaskName(name);
    }

    /** Apply a custom neighborhood mask. */
    setCustomMask(mask: NeighbourOffset[]) {
        this.session.setCustomMask(mask);
    }

    /** Select automatic GPU use or force CPU computation. */
    setComputeMode(mode: "auto" | "cpu") {
        this.session.setComputeMode(mode);
    }

    /** Resize the lattice and update its displayed size. */
    setSize(size: number) {
        this.session.setSize(size);
        this.view?.setSize(size);
    }

    /** Set the interval between automatic generations. */
    setSpeed(interval: number) {
        this.session.setSpeed(interval);
    }

    /** Select the seed shape used by reseed actions. */
    setSeedKind(kind: SeedKind) {
        this.session.setSeedKind(kind);
    }

    /** Compile and apply a programmable spatial rule. */
    applyProgram(source: string) {
        const status = this.session.applyProgram(source);
        this.view?.setSimulationMode("spatial");
        return status;
    }

    /** Apply a named renderer palette. */
    setPalette(name: string) {
        this.getRenderer().setPalette(name);
    }

    /** Handle global simulation shortcuts when a form control is not focused. */
    onKeydown(event: KeyboardEvent) {
        if (!this.ready || (event.target instanceof HTMLElement && event.target.matches("input,select,textarea")))
            return;
        if (event.code === "Space") {
            event.preventDefault();
            this.session.toggleRun();
        }
        if (event.key === "." || event.key === "ArrowRight") this.session.oneStep();
        if (event.key === "r") this.session.reseed();
        if (event.key === "Escape") this.session.pause();
    }

    /** Export the current seed and simulation configuration. */
    exportData(): SeedData {
        return this.session.exportData();
    }

    /** Return the current generation number. */
    getGeneration() {
        return this.session.snapshot.generation;
    }

    /** Load imported seed data and synchronize the presentation. */
    importData(data: SeedData) {
        this.session.loadData(data);
        this.view?.applySeed(data, this.session.snapshot);
    }

    /** Return the initialized renderer or throw if startup has not created it. */
    private getRenderer() {
        if (!this.renderer) throw new Error("The voxel renderer is not initialized.");
        return this.renderer;
    }

    /** Render frames and release the boot sequence after the first visible frame. */
    private readonly frame = (time: number) => {
        if (this.destroyed) return;
        requestAnimationFrame(this.frame);
        if (time - this.lastFrame < 16) return;
        this.lastFrame = time;
        this.getRenderer().render();
        const resolve = this.firstFrameReady;
        this.firstFrameReady = null;
        resolve?.();
    };

    /** Stop timers, release GPU resources, and detach registered controls. */
    private readonly dispose = () => {
        this.destroyed = true;
        this.session.dispose();
        this.renderer?.dispose();
        for (const cleanup of this.cleanups) cleanup();
    };
}
