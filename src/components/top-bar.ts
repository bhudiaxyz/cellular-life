/**
 * The top bar built from a declarative spec: brand, labelled readouts and icon buttons.
 *
 * Purpose
 *   Turn a brand, a list of readouts and a list of buttons into the header's markup, so the
 *   bar's content comes from code rather than hand-written HTML.
 *
 * Usage
 *   ui/top-bar.ts describes the bar; features/setup-panel.ts calls buildTopBar into header.topbar
 *   before binding its buttons and writing the readouts (each readout's value is the element `#${id}`).
 *
 * Highlights
 *   - Generic: knows nothing of automata. Text goes in through textContent only.
 *
 * See also: control-panel.ts, ../ui/top-bar.ts, ../features/setup-panel.ts, ../styles/topbar.css.
 */

import { make } from "./dom";

/** A labelled readout; its value element has the given id and starts at `initial`. */
export interface ReadoutSpec {
    id: string;
    label: string;
    initial: string;
    className?: string;
    title?: string;
}

/** An icon button; `label` is its accessible name, `title` its tooltip. */
export interface IconButtonSpec {
    id: string;
    icon: string;
    label: string;
    title: string;
    popup?: boolean;
}

/** The whole bar: brand icon and name (the second word highlighted), readouts and buttons. */
export interface TopBarSpec {
    icon: string;
    name: [string, string];
    readouts: readonly ReadoutSpec[];
    buttons: readonly IconButtonSpec[];
}

/** Upper-case a label but keep the micro sign µ (toUpperCase would turn it into a Greek capital Μ). */
export function upper(label: string) {
    return label.replace(/[^µ]+/g, (part) => part.toUpperCase());
}

/** Replace the host's content with the brand, readouts and buttons. */
export function buildTopBar(host: HTMLElement, spec: TopBarSpec) {
    const brand = make("a", "brand");
    brand.href = "#";
    const mark = make("img", "brand-mark");
    Object.assign(mark, { src: spec.icon, alt: "", width: 28, height: 28 });
    const name = make("span", "", ` ${spec.name[0]} `);
    name.append(make("b", "", spec.name[1]));
    brand.append(mark, name);

    const stats = make("div", "top-stats");
    for (const readout of spec.readouts) {
        const stat = make("div", readout.className);
        if (readout.title) stat.title = readout.title;
        const value = make("strong", "", readout.initial);
        value.id = readout.id;
        stat.append(make("small", "", upper(readout.label)), value);
        stats.append(stat);
    }

    const actions = make("div", "top-actions");
    for (const button of spec.buttons) {
        const element = make("button", "icon-btn", button.icon);
        Object.assign(element, { id: button.id, type: "button", title: button.title });
        element.setAttribute("aria-label", button.label);
        if (button.popup) element.setAttribute("aria-haspopup", "dialog");
        actions.append(element);
    }
    host.replaceChildren(brand, stats, actions);
}
