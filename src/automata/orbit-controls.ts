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
 *   - Pointer listeners share one abort signal so cleanup is complete and deterministic.
 *
 * See also: renderer.ts.
 */
export interface OrbitState {
    dragging: boolean;
    x: number;
    y: number;
    theta: number;
    phi: number;
    radius: number;
}

const DRAG_THRESHOLD = 4,
    ORBIT_SENSITIVITY = 0.006,
    MIN_PHI = 0.12,
    MAX_PHI = Math.PI - MIN_PHI,
    MIN_RADIUS = 8,
    MAX_RADIUS = 240,
    ZOOM_SENSITIVITY = 0.001;

export class OrbitControls {
    readonly state: OrbitState = { dragging: false, x: 0, y: 0, theta: 0.72, phi: 1.0, radius: 44 };
    private readonly listeners = new AbortController();

    /** Bind pointer and wheel interaction to the renderer canvas. */
    constructor(
        private readonly canvas: HTMLCanvasElement,
        private readonly onPick: (event: PointerEvent) => void
    ) {
        this.bind();
    }

    /** Remove all registered pointer and wheel listeners. */
    dispose() {
        this.listeners.abort();
    }

    /** Track drags, clicks, and zoom gestures using one abortable listener group. */
    private bind() {
        let startX = 0,
            startY = 0,
            moved = false;
        const signal = this.listeners.signal;
        this.canvas.addEventListener(
            "pointerdown",
            (event) => {
                this.state.dragging = true;
                this.state.x = event.clientX;
                this.state.y = event.clientY;
                startX = event.clientX;
                startY = event.clientY;
                moved = false;
                this.canvas.setPointerCapture(event.pointerId);
            },
            { signal }
        );
        this.canvas.addEventListener(
            "pointermove",
            (event) => {
                if (!this.state.dragging) return;
                const dx = event.clientX - this.state.x,
                    dy = event.clientY - this.state.y;
                if (Math.hypot(event.clientX - startX, event.clientY - startY) > DRAG_THRESHOLD) moved = true;
                this.state.x = event.clientX;
                this.state.y = event.clientY;
                this.state.theta -= dx * ORBIT_SENSITIVITY;
                this.state.phi = Math.max(MIN_PHI, Math.min(MAX_PHI, this.state.phi + dy * ORBIT_SENSITIVITY));
            },
            { signal }
        );
        this.canvas.addEventListener(
            "pointerup",
            (event) => {
                this.state.dragging = false;
                if (!moved) this.onPick(event);
            },
            { signal }
        );
        this.canvas.addEventListener("pointercancel", () => (this.state.dragging = false), { signal });
        this.canvas.addEventListener(
            "wheel",
            (event) => {
                this.state.radius = Math.max(
                    MIN_RADIUS,
                    Math.min(MAX_RADIUS, this.state.radius * Math.exp(event.deltaY * ZOOM_SENSITIVITY))
                );
            },
            { passive: true, signal }
        );
    }
}
