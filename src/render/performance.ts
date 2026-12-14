/**
 * Frame timing and adaptive quality control.
 *
 * Purpose
 *   Provide reusable frame-step clamping and a one-way performance governor.
 *
 * Usage
 *   Re-exported by tier.ts for compatibility with the earlier renderer.
 *
 * Highlights
 *   - The governor requests one quality step at a time and resets its timing window afterward.
 *
 * See also: tier.ts.
 */
import { clamp } from "../core/math";

/** The longest step a frame loop takes, in seconds. */
export const MAX_FRAME_S = 0.05;
/** Convert milliseconds to a non-negative frame delta capped at MAX_FRAME_S. */
export const frameStep = (ms: number) => clamp(ms / 1000, 0, MAX_FRAME_S);

/**
 * A safety net under the tier guess: request one step down when frame time stays slow.
 * A fresh timing window begins after each step to avoid quality oscillation.
 */
export class Governor {
    static SLOW_MS = 38;
    static SLOW_MS_30 = 48;
    static WINDOW_S = 3;
    private sum = 0;
    private n = 0;
    private elapsed = 0;
    private slowMs: number;
    private onStep: () => boolean;

    /** Configure the slow-frame threshold and the callback that lowers quality. */
    constructor(onStep: () => boolean, maxFps = 60) {
        this.onStep = onStep;
        this.slowMs = maxFps && maxFps <= 30 ? Governor.SLOW_MS_30 : Governor.SLOW_MS;
    }

    /** Accumulate frame timings and request a quality reduction after a slow window. */
    frame(ms: number) {
        if (ms <= 0) return;
        ms = Math.min(ms, 250);
        this.sum += ms;
        this.n++;
        this.elapsed += ms / 1000;
        if (this.elapsed < Governor.WINDOW_S) return;
        const slow = this.sum / this.n > this.slowMs;
        this.reset();
        if (slow && !this.onStep()) this.frame = () => {};
    }

    /** Clear accumulated timings before starting another measurement window. */
    reset() {
        this.sum = this.n = this.elapsed = 0;
    }
}
