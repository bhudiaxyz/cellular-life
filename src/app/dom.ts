/**
 * Required DOM lookup shared by app UI components.
 *
 * Purpose
 *   Fail explicitly when the static app shell and its controller selectors drift apart.
 *
 * Usage
 *   Used by app UI components to bind the static index.html shell.
 *
 * Highlights
 *   - Missing selectors fail at initialization rather than producing null-based errors later.
 *
 * See also: controls.ts, boot-screen.ts.
 */
/** Return the matching element or throw a selector-specific initialization error. */
export function requireElement<T extends HTMLElement>(selector: string): T {
    const element = document.querySelector<T>(selector);
    if (!element) throw new Error(`Required app element not found: ${selector}`);
    return element;
}
