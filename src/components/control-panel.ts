/**
 * A settings panel built from a declarative spec.
 *
 * Purpose
 *   Turn a list of sections and fields into the setup panel's markup, so the controls, their
 *   options and limits come from code rather than hand-written HTML.
 *
 * Usage
 *   ui/world-controls.ts describes the World controls; app/setup-panel.ts calls buildPanel
 *   into #setup-body, then binds them, narrowing select values with isChoice.
 *
 * Highlights
 *   - Generic: knows nothing of automata. Sections number themselves (01, 02, …).
 *   - Every text goes in through textContent or element properties, never markup.
 *   - A range field's readout is the element with id `${id}-label`.
 *   - Select options are listed alphabetically; pinned ones (Custom, Erase, …) keep their place, and
 *     the first option in the spec stays the selected default.
 *   - A section with help gets a ? button (.group-help, data-help = its index) after its title.
 *
 * See also: dom.ts, ../ui/world-controls.ts, ../app/setup-panel.ts, ../styles/setup-panel.css.
 */

import { make } from "./dom";

/** One option of a select; a pinned option keeps its place instead of being sorted. */
export interface Choice {
    value: string | number;
    label: string;
    pinned?: boolean;
}

/** Whether a value is one of a labelled list's values (narrowing a select's string to its type). */
export function isChoice<T extends string | number>(choices: readonly { value: T }[], value: unknown): value is T {
    return choices.some((choice) => choice.value === value);
}

/** The choices in menu order: alphabetical by label, with pinned choices left where they are. */
export function sortChoices(choices: readonly Choice[]): Choice[] {
    const sorted = choices
        .filter((choice) => !choice.pinned)
        .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    return choices.map((choice) => (choice.pinned ? choice : sorted.shift()!));
}

/** A button of a button row or grid. */
export interface ButtonSpec {
    id: string;
    label: string;
    className?: string;
    title?: string;
    disabled?: boolean;
}

/** One control (or group of controls) in a section. */
export type FieldSpec =
    | { kind: "select"; id: string; label: string; options: readonly Choice[]; size?: number }
    | { kind: "check"; id: string; label: string }
    | {
          kind: "range";
          id: string;
          label: string;
          min: number;
          max: number;
          step: number;
          value: number;
          readout: string;
          ends?: [string, string];
      }
    | { kind: "number"; id: string; label: string; min: number; max: number; value: number }
    | { kind: "text"; id: string; label: string; value?: string; placeholder?: string; maxLength?: number }
    | { kind: "textarea"; id: string; label: string; rows: number; value?: string; placeholder?: string }
    | { kind: "row"; className: string; fields: readonly FieldSpec[] }
    | { kind: "buttons"; className: string; buttons: readonly ButtonSpec[] }
    | { kind: "hint"; text: string; id?: string; small?: boolean }
    | { kind: "file"; id: string; accept: string }
    | { kind: "swatches"; text: string; count: number };

/** A numbered, titled group of fields, with optional help bullets (help-pages.ts marks). */
export interface SectionSpec {
    title: string;
    className?: string;
    fields: readonly FieldSpec[];
    help?: readonly string[];
}

/** A section's number as shown: 01, 02, … */
export function sectionNumber(index: number) {
    return String(index + 1).padStart(2, "0");
}

/** One button from its spec. */
export function buildButton(spec: ButtonSpec) {
    const button = make("button", spec.className, spec.label);
    button.id = spec.id;
    if (spec.title) button.title = spec.title;
    button.disabled = !!spec.disabled;
    return button;
}

/** Add an option per choice to a select, in the given order, before `before` (or at the end). */
export function appendOptions(select: HTMLSelectElement, choices: readonly Choice[], before: Element | null = null) {
    for (const choice of choices) {
        const option = make("option", "", choice.label);
        option.value = String(choice.value);
        select.insertBefore(option, before);
    }
}

/** A label holding its text and then its control (or the control first, for a checkbox). */
function labelled(text: string, control: HTMLElement, controlFirst = false) {
    const label = make("label");
    if (controlFirst) label.append(control, ` ${text}`);
    else label.append(text, control);
    return label;
}

/** Build one field's elements. */
function buildField(field: FieldSpec): HTMLElement[] {
    switch (field.kind) {
        case "select": {
            const select = make("select");
            select.id = field.id;
            if (field.size) {
                select.multiple = true;
                select.size = field.size;
            }
            appendOptions(select, sortChoices(field.options));
            if (!field.size && field.options.length) select.value = String(field.options[0].value);
            return [labelled(field.label, select)];
        }
        case "check": {
            const input = make("input");
            input.id = field.id;
            input.type = "checkbox";
            return [labelled(field.label, input, true)];
        }
        case "range": {
            const readout = make("b", "", field.readout);
            readout.id = `${field.id}-label`;
            const label = make("label", "range-label");
            label.append(`${field.label} `, readout);
            const input = make("input");
            Object.assign(input, { id: field.id, type: "range", min: field.min, max: field.max, step: field.step });
            input.value = String(field.value);
            const parts: HTMLElement[] = [label, input];
            if (field.ends) {
                const ends = make("div", "range-ends");
                ends.append(make("span", "", field.ends[0]), make("span", "", field.ends[1]));
                parts.push(ends);
            }
            return parts;
        }
        case "number": {
            const input = make("input");
            Object.assign(input, { id: field.id, type: "number", min: field.min, max: field.max });
            input.value = String(field.value);
            return [labelled(`${field.label} `, input)];
        }
        case "text": {
            const input = make("input");
            input.id = field.id;
            input.spellcheck = false;
            if (field.value !== undefined) input.value = field.value;
            if (field.placeholder) input.placeholder = field.placeholder;
            if (field.maxLength) input.maxLength = field.maxLength;
            return [labelled(field.label, input)];
        }
        case "textarea": {
            const area = make("textarea");
            area.id = field.id;
            area.rows = field.rows;
            area.spellcheck = false;
            if (field.value !== undefined) area.value = field.value;
            if (field.placeholder) area.placeholder = field.placeholder;
            return [labelled(`${field.label} `, area)];
        }
        case "row": {
            const row = make("div", field.className);
            row.append(...field.fields.flatMap(buildField));
            return [row];
        }
        case "buttons": {
            const row = make("div", field.className);
            row.append(...field.buttons.map(buildButton));
            return [row];
        }
        case "hint": {
            const hint = make(field.small ? "small" : "p", "hint", field.text);
            if (field.id) hint.id = field.id;
            return [hint];
        }
        case "file": {
            const input = make("input");
            Object.assign(input, { id: field.id, type: "file", accept: field.accept, hidden: true });
            return [input];
        }
        case "swatches": {
            const note = make("div", "palette-note");
            for (let i = 0; i < field.count; i++) note.append(make("i"));
            note.append(make("span", "", field.text));
            return [note];
        }
    }
}

/** Replace the host's content with the numbered sections and their fields. */
export function buildPanel(host: HTMLElement, sections: readonly SectionSpec[]) {
    host.replaceChildren(
        ...sections.map((spec, i) => {
            const section = make("section", ["control-group", spec.className].filter(Boolean).join(" "));
            const title = make("div", "group-title");
            title.append(make("span", "", sectionNumber(i)), ` ${spec.title.toUpperCase()}`);
            section.append(title);
            if (spec.help) {
                const help = make("button", "group-help", "?");
                help.type = "button";
                help.dataset.help = String(i);
                help.title = `Help: ${spec.title}`;
                help.setAttribute("aria-label", help.title);
                section.append(help);
            }
            section.append(...spec.fields.flatMap(buildField));
            return section;
        })
    );
}
