/**
 * Device capability helpers retained from the island-game interface.
 *
 * Purpose
 *   One home for media-query and browser capability checks used by the retained game interface.
 *   The current automata app does not use these helpers.
 *
 * Highlights
 *   - Media queries are guarded so importing this module does not require browser globals.
 *   - Wake lock and full screen are best-effort: unsupported browsers (iPhone Safari has no element
 *     full screen) and refusals are ignored.
 *
 * Usage
 *   Imported by render/tier.ts; not used by the current automata app.
 *
 * See also: render/tier.ts.
 */
/** Safely evaluate a media query when the browser API is available. */
const query = (q: string) => typeof matchMedia === "function" && matchMedia(q).matches;

export const isTouch = query("(pointer: coarse)");
export const REDUCED_MOTION = query("(prefers-reduced-motion: reduce)");

/** Detect phones and tablets, including touch-enabled iPads reported as Macs. */
export function isMobileBrowser() {
    const ua = navigator.userAgent;
    return /Mobi|Android|iPad|iPhone/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

let lock: WakeLockSentinel | null = null;

/** Request or release a screen wake lock when the browser supports it. */
export async function keepAwake(on: boolean) {
    try {
        if (on && !lock && "wakeLock" in navigator) {
            lock = await navigator.wakeLock.request("screen");
            lock.addEventListener("release", () => (lock = null));
        } else if (!on && lock) {
            await lock.release();
            lock = null;
        }
    } catch {
        /* refused (battery saver, permissions) or unsupported: play on */
    }
}

/** Enter browser fullscreen on touch devices when invoked from a user gesture. */
export function enterFullscreen() {
    if (!isTouch || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
    document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
}

/** Request a short vibration unless reduced motion is enabled. */
export function buzz(ms: number) {
    // Chrome ignores (and warns about) vibration before the page's first tap.
    if (isTouch && !REDUCED_MOTION && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(ms);
}
