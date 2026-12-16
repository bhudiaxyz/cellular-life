/**
 * The top bar, as data.
 *
 * Purpose
 *   Describe the brand, the readouts SimulationView writes, and the help and full-screen buttons.
 *
 * Usage
 *   features/setup-panel.ts builds it into .topbar with components/top-bar.ts.
 *
 * Highlights
 *   - Data only; readout ids are the elements SimulationView fills.
 *
 * See also: ../components/top-bar.ts, ../features/setup-panel.ts.
 */
import type { TopBarSpec } from "../components/top-bar";

/** The top bar: brand, the readouts SimulationView writes, and the help and full-screen buttons. */
export const TOP_BAR: TopBarSpec = {
    icon: `${import.meta.env.BASE_URL}icons/icon.svg`,
    name: ["Cellular", "Life"],
    readouts: [
        { id: "generation", label: "Generation", initial: "0" },
        { id: "alive", label: "Occupied microvoxels", initial: "0" },
        {
            id: "change",
            label: "Change",
            initial: "—",
            className: "stat-change",
            title: "Cells born / died in the last generation",
        },
        {
            id: "step-time",
            label: "Step",
            initial: "—",
            className: "stat-step",
            title: "Time to compute the last generation",
        },
        {
            id: "rule-summary",
            label: "Rule",
            initial: "—",
            className: "stat-rule",
            title: "Birth / survival counts (and states) of the active rule",
        },
        { id: "status", label: "Status", initial: "Ready", className: "stat-status" },
        { id: "compute-status", label: "Compute", initial: "CPU" },
    ],
    buttons: [
        { id: "help", icon: "?", label: "Help: experiment setup", title: "Help", popup: true },
        { id: "fullscreen", icon: "⛶", label: "Fullscreen", title: "Fullscreen" },
    ],
};
