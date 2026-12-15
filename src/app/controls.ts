/**
 * DOM control bindings for the automata app.
 *
 * Purpose
 *   Translate form and keyboard events into app actions without owning simulation state.
 *
 * Usage
 *   Called by app.ts and cleaned up with the app lifecycle.
 *
 * Highlights
 *   - Event handlers validate UI values before forwarding them; simulation state stays elsewhere.
 *
 * See also: app.ts, seed-files.ts.
 */
import { PRESETS, type Neighbourhood, type NeighbourOffset } from "../automata/engine";
import { EXAMPLE_PROGRAM } from "../automata/rule-language";
import type { SeedKind } from "../automata/seeds";
import { canFullscreen, toggleFullscreen } from "../components/device";
import { showMessageDialog } from "../components/message-dialog";
import { requireElement } from "./dom";

export interface ControlActions {
    toggleRun(): void;
    oneStep(): void;
    reset(): void;
    reseed(): void;
    restart(): void;
    panView(direction: "left" | "right" | "up" | "down" | "centre"): void;
    setPreset(name: string): void;
    setCustomRule(birth: string, survive: string, states: string): void;
    setSimulationMode(mode: "life" | "spatial"): void;
    setNeighbourhood(neighbourhood: Neighbourhood): void;
    setBoundary(boundary: "dead" | "wrap"): void;
    setCombine(combine: "union" | "intersection"): void;
    setExtraRules(names: string[]): void;
    setMaskName(name: string): void;
    setCustomMask(mask: NeighbourOffset[]): void;
    setComputeMode(mode: "auto" | "cpu"): void;
    setSize(size: number): void;
    setSpeed(interval: number): void;
    setSeedKind(kind: SeedKind): void;
    applyProgram(source: string): string;
    setPalette(name: string): void;
    onKeydown(event: KeyboardEvent): void;
}

/** Check that a parsed offset is a non-zero three-dimensional neighbor. */
function isNeighbourOffset(values: number[]): values is NeighbourOffset {
    return (
        values.length === 3 &&
        values.every((value) => Number.isInteger(value) && value >= -1 && value <= 1) &&
        values.some((value) => value !== 0)
    );
}

/** Narrow a select value to one of the supported seed generators. */
function isSeedKind(value: string): value is SeedKind {
    return ["random", "sphere", "shell", "noise", "cross", "sand", "water"].includes(value);
}

/** Narrow a pan button's data-pan value to a supported direction. */
function isPanDirection(value: string | undefined): value is "left" | "right" | "up" | "down" | "centre" {
    return value === "left" || value === "right" || value === "up" || value === "down" || value === "centre";
}

/** Bind app controls to actions and return a cleanup function for their listeners. */
export function bindControls(actions: ControlActions): () => void {
    const controller = new AbortController();
    const { signal } = controller;
    requireElement<HTMLButtonElement>("#run").addEventListener("click", () => actions.toggleRun(), { signal });
    requireElement<HTMLButtonElement>("#step").addEventListener("click", () => actions.oneStep(), { signal });
    requireElement<HTMLButtonElement>("#reset").addEventListener("click", () => actions.reset(), { signal });
    requireElement<HTMLButtonElement>("#randomise").addEventListener("click", () => actions.reseed(), { signal });
    requireElement<HTMLButtonElement>("#restart").addEventListener("click", () => actions.restart(), { signal });

    const rule = requireElement<HTMLSelectElement>("#rule");
    rule.addEventListener(
        "change",
        () => {
            if (PRESETS.some((preset) => preset.name === rule.value)) actions.setPreset(rule.value);
        },
        { signal }
    );
    const birth = requireElement<HTMLInputElement>("#birth"),
        survive = requireElement<HTMLInputElement>("#survive"),
        states = requireElement<HTMLInputElement>("#states");
    [birth, survive, states].forEach((input) =>
        input.addEventListener(
            "change",
            () => {
                actions.setCustomRule(birth.value, survive.value, states.value);
                rule.value = "Custom";
            },
            { signal }
        )
    );

    requireElement<HTMLSelectElement>("#simulation-mode").addEventListener(
        "change",
        (event) =>
            actions.setSimulationMode(
                (event.currentTarget as HTMLSelectElement).value === "spatial" ? "spatial" : "life"
            ),
        { signal }
    );
    requireElement<HTMLSelectElement>("#neighbourhood").addEventListener(
        "change",
        (event) =>
            actions.setNeighbourhood(
                (event.currentTarget as HTMLSelectElement).value === "von-neumann" ? "von-neumann" : "moore"
            ),
        { signal }
    );
    requireElement<HTMLSelectElement>("#boundary").addEventListener(
        "change",
        (event) => actions.setBoundary((event.currentTarget as HTMLSelectElement).value === "wrap" ? "wrap" : "dead"),
        { signal }
    );
    requireElement<HTMLSelectElement>("#rule-combine").addEventListener(
        "change",
        (event) =>
            actions.setCombine(
                (event.currentTarget as HTMLSelectElement).value === "intersection" ? "intersection" : "union"
            ),
        { signal }
    );
    requireElement<HTMLSelectElement>("#rule-stack").addEventListener(
        "change",
        (event) =>
            actions.setExtraRules(
                Array.from((event.currentTarget as HTMLSelectElement).selectedOptions)
                    .map((option) => PRESETS.find((preset) => preset.name === option.value)?.name)
                    .filter((name): name is string => !!name)
            ),
        { signal }
    );
    requireElement<HTMLSelectElement>("#neighbour-mask").addEventListener(
        "change",
        (event) => actions.setMaskName((event.currentTarget as HTMLSelectElement).value),
        { signal }
    );
    requireElement<HTMLTextAreaElement>("#custom-mask").addEventListener(
        "change",
        (event) => {
            const raw = (event.currentTarget as HTMLTextAreaElement).value;
            const offsets = raw
                .split(";")
                .map((part) => part.split(",").map(Number))
                .filter(isNeighbourOffset);
            const unique = Array.from(new Map(offsets.map((offset) => [offset.join(","), offset] as const)).values());
            actions.setCustomMask(unique);
            requireElement<HTMLSelectElement>("#neighbour-mask").value = "custom";
            if (!unique.length)
                showMessageDialog(
                    "Invalid neighbourhood mask",
                    "Enter at least one valid offset, such as 1,0,0; -1,0,0."
                );
        },
        { signal }
    );
    requireElement<HTMLSelectElement>("#compute-mode").addEventListener(
        "change",
        (event) => actions.setComputeMode((event.currentTarget as HTMLSelectElement).value === "cpu" ? "cpu" : "auto"),
        { signal }
    );

    const size = requireElement<HTMLInputElement>("#size"),
        sizeLabel = requireElement<HTMLElement>("#size-label");
    size.addEventListener("input", () => (sizeLabel.textContent = `${size.value}³`), { signal });
    size.addEventListener("change", () => actions.setSize(Number(size.value)), { signal });
    const speed = requireElement<HTMLInputElement>("#speed"),
        speedLabel = requireElement<HTMLElement>("#speed-label");
    speed.addEventListener(
        "input",
        () => {
            speedLabel.textContent = `${speed.value} ms`;
            actions.setSpeed(Number(speed.value));
        },
        { signal }
    );
    requireElement<HTMLSelectElement>("#seed-kind").addEventListener(
        "change",
        (event) => {
            const value = (event.currentTarget as HTMLSelectElement).value;
            if (isSeedKind(value)) actions.setSeedKind(value);
        },
        { signal }
    );
    requireElement<HTMLButtonElement>("#load-example").addEventListener(
        "click",
        () => (requireElement<HTMLTextAreaElement>("#rule-program").value = EXAMPLE_PROGRAM),
        { signal }
    );
    requireElement<HTMLButtonElement>("#apply-program").addEventListener(
        "click",
        () => {
            const status = requireElement<HTMLElement>("#program-status");
            try {
                status.textContent = actions.applyProgram(requireElement<HTMLTextAreaElement>("#rule-program").value);
            } catch (error) {
                status.textContent = error instanceof Error ? error.message : "Could not compile program.";
            }
        },
        { signal }
    );
    requireElement<HTMLSelectElement>("#palette").addEventListener(
        "change",
        (event) => actions.setPalette((event.currentTarget as HTMLSelectElement).value),
        { signal }
    );
    const fullscreen = requireElement<HTMLButtonElement>("#fullscreen");
    // No element full screen (iPhone Safari): no button that can't work.
    fullscreen.hidden = !canFullscreen();
    fullscreen.addEventListener("click", toggleFullscreen, { signal });
    requireElement<HTMLButtonElement>("#help").addEventListener(
        "click",
        () => requireElement<HTMLDialogElement>("#help-dialog").showModal(),
        { signal }
    );
    const setup = requireElement<HTMLElement>("#setup"),
        setupToggle = requireElement<HTMLButtonElement>("#setup-toggle");
    setupToggle.addEventListener(
        "click",
        () => {
            const collapsed = setup.classList.toggle("collapsed");
            const label = `${collapsed ? "Expand" : "Collapse"} the experiment setup`;
            setupToggle.setAttribute("aria-expanded", String(!collapsed));
            setupToggle.setAttribute("aria-label", label);
            setupToggle.title = label;
        },
        { signal }
    );
    for (const button of document.querySelectorAll<HTMLButtonElement>(".pan-pad button")) {
        const direction = button.dataset.pan;
        if (!isPanDirection(direction)) throw new Error(`Unknown pan direction: ${direction}`);
        button.addEventListener("click", () => actions.panView(direction), { signal });
    }
    window.addEventListener("keydown", (event) => actions.onKeydown(event), { signal });
    return () => controller.abort();
}
