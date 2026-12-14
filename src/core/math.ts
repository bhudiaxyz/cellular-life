/**
 * Math — the small numeric helpers every layer shares (core, render, fx).
 *
 * Purpose
 *   Keep common numeric behavior consistent across the simulation and view. Pure: no DOM, no
 *   three.js, and no imports, so any module and the headless checks can use it without cycles.
 *
 * Usage
 *   Imported by core/noise.ts and deterministic simulation modules.
 *
 * Highlights
 *   - Dependency-free helpers can be used in both browser code and headless checks.
 *
 * See also: core/noise.ts (hash and value noise).
 */
/** Constrain a number to the inclusive interval from lo to hi. */
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Linearly interpolate from a to b by the unbounded fraction t. */
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Return the signed shortest angular difference from b to a. */
export const angleDiff = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/** Smoothly interpolate from 0 to 1 as x moves between a and b. */
export const smooth = (a: number, b: number, x: number) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
};

/** Create a deterministic pseudo-random number generator for the given seed. */
export function rng(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
