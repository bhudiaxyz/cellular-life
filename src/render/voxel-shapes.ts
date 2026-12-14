/**
 * Macro-voxel shape and prop geometry helpers.
 *
 * Purpose
 *   Build common box arrangements and turn macro boxes into shared lit/glowing geometry.
 *
 * Usage
 *   Feature renderers use these helpers to construct original voxel silhouettes.
 *
 * Highlights
 *   - Shape composition stays separate from the generic voxel mesher.
 *
 * See also: voxel.ts, voxel-mesher.ts.
 */
import * as THREE from "three";
import { faceGeometry, voxelFaces, type Box, type FaceSet } from "./voxel-mesher";

/** Building, prop and cursor macro-voxel size in world units: twelve macro voxels per cell. */
export const BV = 1 / 12;

/** A prop's geometry: lit voxels and (optionally) glowing ones, sharing SOLID / GLOW. */
export interface Geo {
    solid: THREE.BufferGeometry;
    glow?: THREE.BufferGeometry;
}

/** Mesh macro boxes (BV scale) into a Geo centred on (cx, cz) voxels, standing on y = 0. */
export function geo(boxes: Box[], cx = 6, cz = 6): Geo {
    const { solid, glow } = voxelFaces(boxes);
    /** Convert a face set to geometry centered on the requested voxel origin. */
    const make = (f: FaceSet) => faceGeometry(f, BV).translate(-cx * BV, 0, -cz * BV);
    return { solid: make(solid), glow: glow.pos.length ? make(glow) : undefined };
}

/** Square layers shrinking by one voxel each side: a hipped roof, a cone, a canopy. */
export function pyramid(
    x: number,
    y: number,
    z: number,
    w: number,
    layers: number,
    c: number,
    alt = c,
    step = 1
): Box[] {
    const out: Box[] = [];
    for (let i = 0; i < layers && w - 2 * i > 0; i++)
        out.push([x + i, y + i * step, z + i, w - 2 * i, step, w - 2 * i, i % 2 ? alt : c]);
    return out;
}

/** A gabled roof running along x: layers shrinking in z. */
export function gable(x: number, y: number, z: number, w: number, d: number, c: number, alt = c): Box[] {
    const out: Box[] = [];
    for (let i = 0; 2 * i < d; i++) out.push([x, y + i, z + i, w, 1, d - 2 * i, i % 2 ? alt : c]);
    return out;
}

/** Four walls of a hollow square, w across. */
export function ring(x: number, y: number, z: number, w: number, h: number, c: number): Box[] {
    return [
        [x, y, z, w, h, 1, c],
        [x, y, z + w - 1, w, h, 1, c],
        [x, y, z, 1, h, w, c],
        [x + w - 1, y, z, 1, h, w, c],
    ];
}
