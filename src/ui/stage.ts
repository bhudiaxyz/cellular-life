/**
 * The stage's controls, as data: the transport row and the pan pad.
 *
 * Purpose
 *   Describe the transport buttons, the speed slider and the pan pad's moves.
 *
 * Usage
 *   app/setup-panel.ts builds them with components/stage-controls.ts and binds them.
 *
 * Highlights
 *   - Data only. The pan pad has exactly one button per PAN_DIRECTIONS entry (checked by its type).
 *
 * See also: ../components/stage-controls.ts, labels.ts, ../app/setup-panel.ts.
 */
import type { PanPadSpec, TransportSpec } from "../components/stage-controls";
import type { PanDirection } from "../render/renderer";
import { ID } from "./ids";
import { RUN } from "./labels";

/** Run / Step / Clear / New seed / Reset, then the speed slider. */
export const TRANSPORT: TransportSpec = {
    buttons: [
        { id: ID.run, label: RUN, className: "primary" },
        { id: ID.step, label: "▸ Step" },
        { id: ID.reset, label: "↺ Clear" },
        { id: ID.randomise, label: "✦ New seed" },
        { id: ID.restart, label: "⟲ Reset", title: "Restart from the current seed at generation 0" },
    ],
    slider: { id: ID.speed, label: "SPEED" },
};

/** The pan pad's buttons, one per direction. */
const PAN_BUTTONS: Record<PanDirection, PanPadSpec["buttons"][string]> = {
    up: { icon: "▲", label: "Move the view up", title: "Move up" },
    left: { icon: "◀", label: "Move the view left", title: "Move left" },
    centre: { icon: "●", label: "Centre the view", title: "Centre" },
    right: { icon: "▶", label: "Move the view right", title: "Move right" },
    down: { icon: "▼", label: "Move the view down", title: "Move down" },
};

/** The pan pad in the view's corner. */
export const PAN_PAD: PanPadSpec = { label: "Move the view", buttons: PAN_BUTTONS };
