/**
 * The Help pages, as data.
 *
 * Purpose
 *   Hold the introductory help pages and append one page per World controls section, numbered
 *   like the panel, so section help is written once, next to its controls.
 *
 * Usage
 *   features/setup-panel.ts builds HELP_PAGES into #help-body; a section's ? button opens page
 *   HELP_INTRO.length + its index.
 *
 * Highlights
 *   - Text uses the help-pages.ts marks (**bold**, *italic*, `code`, [[key]]).
 *
 * See also: world-controls.ts, ../components/help-pages.ts, ../features/setup-panel.ts.
 */
import { MACRO_CELLS, MICRO_PER_MACRO } from "../sim/lattice";
import { sectionNumber } from "../components/control-panel";
import type { HelpPage } from "../components/help-pages";
import { WORLD_CONTROLS } from "./world-controls";

/** Help pages before the per-section ones: getting started, keys and the view, micro and macro voxels. */
export const HELP_INTRO: readonly HelpPage[] = [
    {
        title: "Getting started",
        paragraphs: [
            "The **World controls** panel configures the experiment. Changes apply at once, whether the simulation is running or paused. Collapse it with **›** to give the view more room; each section's **?** opens its own help page.",
            "**Run** steps the automaton; **Step** advances one generation. **Reset** restarts from the current seed at generation 0 (cells painted before the first step are part of it); **Clear** empties the lattice; **New seed** makes a fresh pattern.",
            "The top bar's **Status** shows *Stable* once a generation changes nothing (a run then pauses itself, since nothing can change again) and *Oscillating · 2* when the lattice returns to the generation before last. **Seed** is the number the pattern (and the faint backdrop clouds) came from; New seed draws a new one, and Export JSON saves it.",
        ],
    },
    {
        title: "Keys & view",
        items: [
            "[[Space]] run / pause · [[→]] or [[.]] step · [[R]] new seed · [[Esc]] pause · [[W]] / [[S]] fly forward / back.",
            "Drag to orbit, scroll to zoom, click to paint. Fly in and zoom right up close to look around inside the lattice.",
            "**Move the view** by dragging with the right or middle button (or Shift + drag); on a touch screen, drag with two fingers and pinch to zoom.",
            "The arrow pad in the view's corner moves it one step at a time on any device; **●** centres it again.",
        ],
    },
    {
        title: "Micro & macro voxels",
        paragraphs: [
            `Every lattice cell is a **micro voxel**, and the rules run on each one independently. Where a whole, aligned ${MICRO_PER_MACRO} × ${MICRO_PER_MACRO} × ${MICRO_PER_MACRO} block is filled with one state, it is drawn as a single **macro voxel** showing its ${MACRO_CELLS} micro voxels as tiles.`,
            "This only changes the drawing: the moment one of its cells changes, the block splits back into micro voxels.",
            "The top bar's **µVoxels** counts the occupied micro voxels, and, when there are any, the macro voxels drawn from them in brackets, marked *m* (for example 1,728 (56 m)). Complete blocks are rare in most Life runs, so the bracket often comes and goes.",
        ],
    },
];

/** Every help page: the introduction, then one page per World controls section, numbered alike. */
export const HELP_PAGES: readonly HelpPage[] = [
    ...HELP_INTRO,
    ...WORLD_CONTROLS.map((section, i) => ({ title: section.title, number: sectionNumber(i), items: section.help })),
];
