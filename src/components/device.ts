/**
 * Browser full screen, best effort.
 *
 * Purpose
 *   Enter and leave element full screen behind helpers that never throw.
 *
 * Usage
 *   controls.ts toggles full screen from the top bar's button, and hides the button where the
 *   browser can't do it.
 *
 * Highlights
 *   - Unsupported browsers (iPhone Safari has no element full screen) and refused requests are
 *     ignored rather than reported.
 *
 * See also: app/controls.ts.
 */

/** Whether the page can enter element full screen. */
export const canFullscreen = () => typeof document !== "undefined" && !!document.documentElement.requestFullscreen;

/** Enter full screen, or leave it when already there; must run from a user gesture. */
export function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else if (canFullscreen()) void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
}
