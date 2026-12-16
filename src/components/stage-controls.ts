/**
 * The stage's controls built from declarative specs: the transport row and the pan pad.
 *
 * Purpose
 *   Turn a list of transport buttons plus a speed slider, and a set of pan buttons, into their
 *   markup, so the labels and order come from code rather than hand-written HTML.
 *
 * Usage
 *   ui/stage-controls.ts describes them; app/setup-panel.ts calls buildTransport into .transport and
 *   buildPanPad into .pan-pad, then binds them (pan buttons carry data-pan).
 *
 * Highlights
 *   - Generic: knows nothing of automata. Text goes in through textContent only.
 *
 * See also: top-bar.ts, control-panel.ts, ../ui/stage-controls.ts, ../styles/app.css.
 */
import { buildButton, type ButtonSpec } from "./control-panel";
import { make } from "./dom";

/** The transport row: its buttons, then a spacer and a labelled range slider with a readout. */
export interface TransportSpec {
    buttons: readonly ButtonSpec[];
    slider: { id: string; label: string };
}

/** The pan pad: an accessible group label and one icon button per move (data-pan = its key). */
export interface PanPadSpec {
    label: string;
    buttons: Readonly<Record<string, { icon: string; label: string; title: string }>>;
}

/** Replace the host's content with the transport buttons and the slider (readout id `${id}-label`). */
export function buildTransport(host: HTMLElement, spec: TransportSpec) {
    const buttons = spec.buttons.map(buildButton);
    const slider = make("label", "speed-control", `${spec.slider.label} `);
    const input = make("input");
    Object.assign(input, { id: spec.slider.id, type: "range" });
    const readout = make("span");
    readout.id = `${spec.slider.id}-label`;
    slider.append(input, readout);
    host.replaceChildren(...buttons, make("div", "transport-spacer"), slider);
}

/** Replace the host's content with the pan buttons, as a labelled group. */
export function buildPanPad(host: HTMLElement, spec: PanPadSpec) {
    host.setAttribute("role", "group");
    host.setAttribute("aria-label", spec.label);
    host.replaceChildren(
        ...Object.entries(spec.buttons).map(([pan, { icon, label, title }]) => {
            const button = make("button", "", icon);
            Object.assign(button, { type: "button", title });
            button.dataset.pan = pan;
            button.setAttribute("aria-label", label);
            return button;
        })
    );
}
