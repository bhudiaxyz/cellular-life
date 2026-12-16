/**
 * The top bar, as data.
 *
 * Purpose
 *   Describe the brand, the readouts SimulationView writes, and the help and full-screen buttons.
 *
 * Usage
 *   app/setup-panel.ts builds it into .topbar with components/top-bar.ts.
 *
 * Highlights
 *   - Data only; readout ids are the elements SimulationView fills.
 *   - The main readouts come first; secondary ones (stat-minor: occupied voxels, seed) sit next to
 *     the buttons in a smaller type.
 *
 * See also: ../components/top-bar.ts, ../app/setup-panel.ts.
 */
import { DEFAULT_SEED } from "../sim/seeds";
import { ID } from "./ids";
import type { TopBarSpec } from "../components/top-bar";

/** The top bar: brand, the readouts SimulationView writes, and the help and full-screen buttons. */
export const TOP_BAR: TopBarSpec = {
    icon: `${import.meta.env.BASE_URL}icons/icon.svg`,
    name: ["Cellular", "Life"],
    readouts: [
        { id: ID.generation, label: "Generation", initial: "0" },
        {
            id: ID.change,
            label: "Change",
            initial: "—",
            className: "stat-change",
            title: "Cells born / died in the last generation",
        },
        {
            id: ID.stepTime,
            label: "Step",
            initial: "—",
            className: "stat-step",
            title: "Time to compute the last generation",
        },
        {
            id: ID.ruleSummary,
            label: "Rule",
            initial: "—",
            className: "stat-rule",
            title: "Birth / survival counts (and states) of the active rule",
        },
        { id: ID.status, label: "Status", initial: "Ready", className: "stat-status" },
        { id: ID.computeStatus, label: "Compute", initial: "CPU", className: "stat-compute" },
        // Secondary details, next to the buttons in a smaller type.
        {
            id: ID.alive,
            label: "µVoxels",
            initial: "0",
            className: "stat-minor",
            title: "Occupied micro voxels (µ), and in brackets the macro voxels (m) drawn from complete blocks of them, when there are any",
        },
        {
            id: ID.seedNumber,
            label: "Seed",
            initial: String(DEFAULT_SEED),
            className: "stat-seed stat-minor",
            title: "The number the seed pattern and the backdrop clouds were generated from (saved with Export JSON)",
        },
    ],
    buttons: [
        { id: ID.help, icon: "?", label: "Help: experiment setup", title: "Help", popup: true },
        { id: ID.fullscreen, icon: "⛶", label: "Fullscreen", title: "Fullscreen" },
    ],
};
