/**
 * Pointer and wheel controls for an orbiting voxel view.
 *
 * Purpose
 *   Keep pointer gesture state and camera-orbit input outside the renderer.
 *
 * Usage
 *   Owned by AutomataRenderer; its state is read when positioning the camera.
 *
 * Highlights
 *   - One pointer orbits; the right or middle button, or Shift, pans; two touch pointers pan and
 *     pinch-zoom. Pans are reported in screen pixels for the renderer to map onto the camera plane.
 *   - Pointer listeners share one abort signal so cleanup is complete and deterministic.
 *
 * See also: renderer.ts.
 */
import { clamp } from "../lib/math";

export interface OrbitState {
    dragging: boolean;
    x: number;
    y: number;
    theta: number;
    phi: number;
    radius: number;
}

/** The orbit's polar limits: the camera never reaches straight above or below the target. */
export const MIN_PHI = 0.12,
    MAX_PHI = Math.PI - MIN_PHI;
/** Zoom limits: the closest and farthest orbit distances. */
export const MIN_RADIUS = 2,
    MAX_RADIUS = 240;
const DRAG_THRESHOLD = 4,
    ORBIT_SENSITIVITY = 0.006,
    ZOOM_SENSITIVITY = 0.001;

export class OrbitControls {
    readonly state: OrbitState = { dragging: false, x: 0, y: 0, theta: 0.72, phi: 1.0, radius: 44 };
    private readonly listeners = new AbortController();
    /** Pointers on the canvas (two at once: a touch pan and pinch), by pointer id. */
    private readonly pointers = new Map<number, { x: number; y: number }>();

    /**
     * Bind pointer and wheel interaction to the renderer canvas. onPan receives screen-pixel
     * deltas (right and down positive) for the renderer to turn into a camera-plane move.
     */
    constructor(
        private readonly canvas: HTMLCanvasElement,
        private readonly onPick: (event: PointerEvent) => void,
        private readonly onPan: (dx: number, dy: number) => void
    ) {
        this.bind();
    }

    /** Remove all registered pointer and wheel listeners. */
    dispose() {
        this.listeners.abort();
    }

    /** Scale the orbit radius by a factor, within the zoom limits. */
    private zoom(factor: number) {
        this.state.radius = clamp(this.state.radius * factor, MIN_RADIUS, MAX_RADIUS);
    }

    /**
     * Track drags, clicks, pans and zoom gestures using one abortable listener group: one pointer
     * orbits (or pans with the right or middle button or Shift held), two touch pointers pan by
     * their midpoint and zoom by their spread.
     */
    private bind() {
        let startX = 0,
            startY = 0,
            moved = false,
            panning = false,
            spread = 0;
        const signal = this.listeners.signal;

        /** Midpoint and spread of the first two pointers. */
        const pair = () => {
            const [a, b] = [...this.pointers.values()];
            return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) };
        };
        this.canvas.addEventListener(
            "pointerdown",
            (event) => {
                this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
                this.canvas.setPointerCapture(event.pointerId);
                if (this.pointers.size === 2) {
                    // A second finger turns the gesture into pan and pinch; it is never a paint click.
                    const p = pair();
                    this.state.x = p.x;
                    this.state.y = p.y;
                    spread = p.spread;
                    moved = true;
                    return;
                }
                if (this.pointers.size > 2) return;
                this.state.dragging = true;
                this.state.x = startX = event.clientX;
                this.state.y = startY = event.clientY;
                moved = false;
                panning = event.button === 1 || event.button === 2 || event.shiftKey;
            },
            { signal }
        );
        this.canvas.addEventListener(
            "pointermove",
            (event) => {
                const pointer = this.pointers.get(event.pointerId);
                if (!pointer) return;
                pointer.x = event.clientX;
                pointer.y = event.clientY;
                if (this.pointers.size >= 2) {
                    const p = pair();
                    this.onPan(p.x - this.state.x, p.y - this.state.y);
                    if (spread > 0 && p.spread > 0) this.zoom(spread / p.spread);
                    this.state.x = p.x;
                    this.state.y = p.y;
                    spread = p.spread;
                    return;
                }
                if (!this.state.dragging) return;
                const dx = event.clientX - this.state.x,
                    dy = event.clientY - this.state.y;
                if (Math.hypot(event.clientX - startX, event.clientY - startY) > DRAG_THRESHOLD) moved = true;
                this.state.x = event.clientX;
                this.state.y = event.clientY;
                if (panning) this.onPan(dx, dy);
                else {
                    this.state.theta -= dx * ORBIT_SENSITIVITY;
                    this.state.phi = clamp(this.state.phi + dy * ORBIT_SENSITIVITY, MIN_PHI, MAX_PHI);
                }
            },
            { signal }
        );

        /** End one pointer; the last one up decides whether the gesture was a paint click. */
        const release = (event: PointerEvent, cancelled: boolean) => {
            if (!this.pointers.delete(event.pointerId)) return;
            if (this.pointers.size === 1) {
                // Back to one finger: carry on orbiting from where it is, without a jump.
                const [rest] = this.pointers.values();
                this.state.x = rest.x;
                this.state.y = rest.y;
                panning = false;
                return;
            }
            if (this.pointers.size) return;
            this.state.dragging = false;
            if (!moved && !cancelled && !panning) this.onPick(event);
        };
        this.canvas.addEventListener("pointerup", (event) => release(event, false), { signal });
        this.canvas.addEventListener("pointercancel", (event) => release(event, true), { signal });
        // The right button pans, so it doesn't open the context menu over the view.
        this.canvas.addEventListener("contextmenu", (event) => event.preventDefault(), { signal });
        this.canvas.addEventListener("wheel", (event) => this.zoom(Math.exp(event.deltaY * ZOOM_SENSITIVITY)), {
            passive: true,
            signal,
        });
    }
}
