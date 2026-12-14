/**
 * Startup splash and progress component.
 *
 * Purpose
 *   Keep the app inert behind the historical voxel emblem until renderer setup and first draw finish.
 *
 * Usage
 *   Owned by app.ts; startup completes only after the renderer's first frame.
 *
 * Highlights
 *   - Hidden-tab startup yields without waiting on animation frames.
 *
 * See also: main.ts, emblem.ts.
 */
import { requireElement } from "./dom";

const STEPS = [
    "Preparing the voxel renderer",
    "Seeding the automaton",
    "Checking compute support",
    "Rendering the first frame",
    "Ready",
];

export class BootScreen {
    private readonly root = requireElement<HTMLElement>("#boot");
    private readonly appShell = requireElement<HTMLElement>("#app-shell");
    private readonly stepLabel = requireElement<HTMLElement>("#boot-step");
    private readonly progress = requireElement<HTMLElement>("#boot-progress");
    private readonly gauge = requireElement<HTMLElement>("#boot-gauge");
    private readonly subtitle = requireElement<HTMLElement>("#boot-sub");

    /** Display one startup stage and wait briefly for it to paint. */
    async showStep(index: number) {
        const label = STEPS[index];
        if (!label) throw new Error(`Unknown startup phase: ${index}`);
        this.stepLabel.textContent = label;
        const value = Math.round(((index + 1) / STEPS.length) * 100);
        this.progress.style.width = `${value}%`;
        this.gauge.setAttribute("aria-valuenow", String(value));
        await new Promise<void>((resolve) => {
            if (document.hidden) window.setTimeout(resolve, 0);
            else requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        });
    }

    /** Reveal the app shell and remove the completed splash. */
    complete() {
        this.root.classList.add("ready");
        this.root.setAttribute("aria-hidden", "true");
        this.appShell.inert = false;
        window.setTimeout(() => this.root.remove(), 700);
    }

    /** Keep the splash visible with a readable error when startup cannot finish. */
    fail(error: unknown) {
        console.error("Cellular Life failed to initialize.", error);
        this.root.classList.add("error");
        this.subtitle.textContent = "The 3D lab could not start.";
        this.stepLabel.textContent =
            error instanceof Error ? error.message : "Check the browser console for initialization details.";
    }
}
