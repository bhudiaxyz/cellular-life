/**
 * DOM and device helpers shared by the UI.
 *
 * Purpose
 *   Look up required app elements, create elements with text, attach value listeners (listeners),
 *   and toggle full screen.
 *
 * Usage
 *   Imported by the other components, features and the app root.
 *
 * Highlights
 *   - requireElement throws a selector-specific error, so a missing element fails startup visibly.
 *   - No keep-awake: the idle frame loop is what saves battery (app/app.ts).
 *
 * See also: message-dialog.ts, ../app/app.ts.
 */

/** Create an element with a class name and text (set through textContent). */
export function make<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
}

/** Return the matching element or throw a selector-specific initialization error. */
export function requireElement<T extends HTMLElement>(selector: string): T {
    const element = document.querySelector<T>(selector);
    if (!element) throw new Error(`Required app element not found: ${selector}`);
    return element;
}

/** A form control whose value is a string. */
type ValueControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/**
 * Listener helpers that all detach when `signal` aborts. Each takes a selector (or the element),
 * finds it or throws, and returns it; the handler gets the control's value, not the event.
 */
export function listeners(signal: AbortSignal) {
    /** The element itself, or the required element a selector names. */
    const find = <T extends HTMLElement>(target: string | T) =>
        typeof target === "string" ? requireElement<T>(target) : target;
    return {
        /** Call `handler` on each click. */
        click<T extends HTMLElement>(target: string | T, handler: () => void) {
            const element = find(target);
            element.addEventListener("click", handler, { signal });
            return element;
        },
        /** Call `handler` with the control's value on each change (or, for "input", while it moves). */
        value<T extends ValueControl>(
            target: string | T,
            handler: (value: string) => void,
            type: "change" | "input" = "change"
        ) {
            const element = find(target);
            element.addEventListener(type, () => handler(element.value), { signal });
            return element;
        },
        /** Call `handler` with a checkbox's state on each change. */
        checked(target: string | HTMLInputElement, handler: (on: boolean) => void) {
            const element = find(target);
            element.addEventListener("change", () => handler(element.checked), { signal });
            return element;
        },
    };
}

/** Whether the page can enter element full screen. */
export const canFullscreen = () => typeof document !== "undefined" && !!document.documentElement.requestFullscreen;

/** Enter full screen, or leave it when already there; must run from a user gesture. */
export function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    else if (canFullscreen()) void document.documentElement.requestFullscreen({ navigationUI: "hide" }).catch(() => {});
}
