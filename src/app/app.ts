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
 *   - Idle (battery and heat on phones and tablets): the scene only changes with input, a resize or
 *     a new generation, so the frame loop stops SETTLE_MS after the last of them and wake()
 *     restarts it. A hidden tab pauses stepping and resumes it on return.
 *
 * See also: ../state/simulation-session.ts, ../features/setup-panel.ts, ../features/splash.ts.
 */
import { AutomataRenderer } from "../render/renderer";
import { WebGPUAutomata } from "../compute/gpu";
import { detectTier, TIER_SETTINGS } from "../render/tier";
import { drawEmblem, BootScreen } from "../features/splash";
import { bindControls, type ControlActions, SimulationView } from "../features/setup-panel";
import { requireElement } from "../components/dom";
import { SimulationSession } from "../state/simulation-session";
import { bindSeedFiles, type SeedFileActions } from "../store/seed-files";
import { decodeRuleLink, type RuleLink } from "../store/rule-link";
import { deleteUserPreset, loadUserPresets, saveUserPreset } from "../store/user-presets";
import { showMessageDialog } from "../components/message-dialog";
import { DEFAULT_SEED, type SeedData } from "../sim/seeds";

/** Idle: ms the loop keeps drawing after the last input or generation, before it stops. */
const SETTLE_MS = 1500;
/** Events that may change what the view shows, so they restart a stopped frame loop. */
const WAKE_EVENTS = ["pointerdown", "pointermove", "wheel", "keydown", "touchstart", "resize"] as const;

export class CellularLifeApp implements ControlActions, SeedFileActions {
    private readonly boot = new BootScreen();
    private readonly session = new SimulationSession();
    private readonly host = requireElement<HTMLElement>("#viewport");
    private renderer: AutomataRenderer | null = null;
    private view: SimulationView | null = null;
    private ready = false;
    private destroyed = false;
    private lastFrame = 0;
    /** Shortest gap between drawn frames, from the device tier's frame-rate cap (less 1 ms of rAF jitter). */
    private frameGapMs = 0;
    /** Idle loop state: whether a frame is scheduled, and when anything last changed. */
    private looping = false;
    private changedAt = 0;
    /** The simulation was running when the tab was hidden; resume it on return. */
    private resumeOnShow = false;
    /** The seed number the backdrop clouds follow (see reshapeClouds). */
    private cloudSeed = NaN;
    private firstFrameReady: (() => void) | null = null;
    private readonly firstFrame = new Promise<void>((resolve) => {
        this.firstFrameReady = resolve;
    });
    private readonly cleanups: (() => void)[] = [];

    /** Wire startup controls and register cleanup for the browser page lifecycle. */
    constructor() {
        drawEmblem(requireElement<HTMLElement>(".ls-emblem"));
        this.cleanups.push(bindControls(this, this.session), bindSeedFiles(this), this.bindIdle());
        window.addEventListener("pagehide", this.dispose, { once: true });
    }

    /** Initialize the renderer and simulation in visible boot-screen stages. */
    async start() {
        try {
            await this.boot.showStep(0);
            const tier = detectTier();
            if (tier === "none") throw new Error("This browser or device does not support WebGL 2.");
            const settings = TIER_SETTINGS[tier];
            this.frameGapMs = 1000 / settings.maxFps - 1;
            this.renderer = new AutomataRenderer(this.host, settings);
            this.view = new SimulationView(this.renderer);
            this.session.onChange = (state) => {
                this.view?.update(state);
                // A new seed brings its own clouds; cells not from a seed (cleared, imported) keep the current ones.
                if (state.seedNumber !== null && state.seedNumber !== this.cloudSeed)
                    this.reshapeClouds(state.seedNumber);
                this.wake();
            };
            this.session.onComputeStatus = (status) => this.view?.setComputeStatus(status);
            this.renderer.onCellClick = (index) => {
                if (!this.view) throw new Error("The simulation view is not initialized.");
                this.session.toggleCell(index, this.view.getBrush());
            };
            this.view.populatePalettes(this.renderer.getPaletteNames());
            for (const preset of loadUserPresets()) this.view.addPresetOption(preset.name);
            await this.boot.showStep(1);
            this.renderer.setClouds(this.session.snapshot.seedNumber ?? DEFAULT_SEED);
            await this.boot.showStep(2);
            this.session.initializeSeed();
            // A shared link (Copy link) opens with its rule, neighbourhood, boundary and size.
            const link = decodeRuleLink(location.hash);
            if (link) this.applyLink(link);
            this.view.setRule(this.session.snapshot.rule);
            this.session.setGpu(null);
            await this.boot.showStep(3);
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
            await this.boot.showStep(4);
            this.wake();
            await this.firstFrame;
            await this.boot.showStep(5);
            this.ready = true;
            this.boot.complete();
        } catch (error) {
            this.boot.fail(error);
        }
    }

    /** Select a named rule preset (its neighbourhood, and seed if it has one) and refresh the panel. */
    setPreset(name: string) {
        if (this.session.setPreset(name)) this.view?.syncSettings(this.session.snapshot);
    }

    /** Save the current rule and neighbourhood as a browser preset under a name, and select it. */
    savePreset(name: string) {
        const state = this.session.snapshot;
        const { saved, message } = saveUserPreset({ ...state.rule, neighbourhood: state.neighbourhood }, name);
        if (saved) {
            this.view?.addPresetOption(saved.name);
            this.setPreset(saved.name);
        }
        showMessageDialog(saved ? "Preset saved" : "Could not save preset", message);
    }

    /** Delete the selected browser preset; its rule stays active as Custom. */
    deletePreset() {
        const rule = this.session.snapshot.rule;
        if (!deleteUserPreset(rule.name)) return;
        this.view?.removePresetOption(rule.name);
        this.session.setCustomRule(rule.birth.join(","), rule.survive.join(","), String(rule.states));
        this.view?.setRule(this.session.snapshot.rule);
    }

    /** Resize the lattice and update its displayed size. */
    setSize(size: number) {
        this.session.setSize(size);
        this.view?.setSize(size);
    }

    /** Compile and apply a programmable spatial rule. */
    applyProgram(source: string) {
        const status = this.session.applyProgram(source);
        this.view?.setSimulationMode("spatial");
        return status;
    }

    /** Change how the renderer draws or frames the view, then redraw. */
    restyle(change: (renderer: AutomataRenderer) => void) {
        change(this.getRenderer());
        this.wake();
    }

    /** Handle global simulation shortcuts when a form control is not focused. */
    onKeydown(event: KeyboardEvent) {
        // Keys a control already handled, or typed into a field or pressed on a button, aren't shortcuts.
        const target = event.target instanceof HTMLElement ? event.target : null;
        if (!this.ready || event.defaultPrevented || target?.matches("input,select,textarea,button,[role='button']"))
            return;
        if (event.code === "Space") {
            event.preventDefault();
            this.session.toggleRun();
        }
        if (event.key === "." || event.key === "ArrowRight") this.session.oneStep();
        if (event.key === "r") this.session.reseed();
        if (event.key === "Escape") this.session.pause();
        if (event.key === "w" || event.key === "s")
            this.restyle((renderer) => renderer.fly(event.key === "w" ? 1 : -1));
    }

    /** Export the current seed and simulation configuration. */
    exportData(): SeedData {
        return this.session.exportData();
    }

    /** Return the current generation number. */
    getGeneration() {
        return this.session.snapshot.generation;
    }

    /** Draw a frame and return it as a PNG. */
    capture() {
        return this.getRenderer().capture();
    }

    /** The settings a share link carries. */
    ruleLink(): RuleLink {
        const { rule, neighbourhood, boundary, size } = this.session.snapshot;
        return { rule, neighbourhood, boundary, size };
    }

    /** Apply a decoded share link: size first (it reseeds), then the rule, neighbourhood and boundary. */
    private applyLink(link: RuleLink) {
        if (link.size !== this.session.snapshot.size) this.session.setSize(link.size);
        const { rule } = link;
        if (!this.session.setPreset(rule.name))
            this.session.setCustomRule(rule.birth.join(","), rule.survive.join(","), String(rule.states));
        this.session.setNeighbourhood(link.neighbourhood);
        this.session.setBoundary(link.boundary);
        this.view?.syncSettings(this.session.snapshot);
    }

    /** Load imported seed data and synchronize the presentation. */
    importData(data: SeedData) {
        this.session.loadData(data);
        this.view?.applySeed(data, this.session.snapshot);
    }

    /**
     * Rebuild the backdrop clouds from a new seed's number, after the frame showing the new lattice
     * (the build takes a few hundred ms), and only for the latest seed when several come quickly.
     */
    private reshapeClouds(seed: number) {
        this.cloudSeed = seed;
        requestAnimationFrame(() =>
            setTimeout(() => {
                if (this.destroyed || seed !== this.cloudSeed) return;
                this.renderer?.setClouds(seed);
                this.wake();
            })
        );
    }

    /** Return the initialized renderer or throw if startup has not created it. */
    private getRenderer() {
        if (!this.renderer) throw new Error("The voxel renderer is not initialized.");
        return this.renderer;
    }

    /** Restart a stopped frame loop (input, resize, a new generation, tab return); cheap when running. */
    private readonly wake = () => {
        this.changedAt = performance.now();
        if (this.looping || this.destroyed || !this.renderer) return;
        this.looping = true;
        requestAnimationFrame(this.frame);
    };

    /** Wake the loop on input and lifecycle events, and pause stepping while the tab is hidden. */
    private bindIdle() {
        const controller = new AbortController(),
            signal = controller.signal;
        for (const type of WAKE_EVENTS) addEventListener(type, this.wake, { passive: true, signal });
        // The event doesn't bubble: listen in the capture phase.
        addEventListener("webglcontextrestored", this.wake, { capture: true, signal });
        document.addEventListener(
            "visibilitychange",
            () => {
                if (document.hidden) {
                    this.resumeOnShow = this.session.snapshot.running;
                    if (this.resumeOnShow) this.session.pause();
                } else {
                    if (this.resumeOnShow) this.session.toggleRun();
                    this.resumeOnShow = false;
                    this.wake();
                }
            },
            { signal }
        );
        return () => controller.abort();
    }

    /** Render frames, stopping once idle, and release the boot sequence after the first frame. */
    private readonly frame = (time: number) => {
        if (this.destroyed) return;
        // Idle: nothing running and nothing changed for SETTLE_MS (and the boot frame drawn), so stop
        // scheduling frames until wake().
        if (!this.session.snapshot.running && !this.firstFrameReady && time - this.changedAt > SETTLE_MS) {
            this.looping = false;
            return;
        }
        requestAnimationFrame(this.frame);
        if (time - this.lastFrame < this.frameGapMs) return;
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
