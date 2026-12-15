/**
 * DOM and device helpers shared by the UI.
 *
 * Purpose
 *   Look up required app elements and toggle full screen.
 *
 * Usage
 *   Imported by features and the app root.
 *
 * Highlights
 *   - requireElement throws a selector-specific error, so a missing element fails startup visibly.
 *   - No keep-awake: the idle frame loop is what saves battery (app/app.ts).
 *
 * See also: message-dialog.ts, ../app/app.ts.
 */

/** Return the matching element or throw a selector-specific initialization error. */
export function requireElement<T extends HTMLElement>(selector: string): T {
    const element = document.querySelector<T>(selector);
    if (!element) throw new Error(`Required app element not found: ${selector}`);
    return element;
}

/** Whether the page can enter element full screen. */
export const canFullscreen = () => typeof document !== "undefined" && !!document.documentElement.requestFullscreen;

/** Enter full screen, or leave it when already there; must run from a user gesture. */
export function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else if (canFullscreen()) void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
}
