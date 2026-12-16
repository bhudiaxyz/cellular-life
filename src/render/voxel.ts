/**
 * Voxel mesher — macro / micro voxel geometry and the shared material.
 *
 * Purpose
 *   Create detailed voxel geometry from macro boxes. Each macro voxel is meshed as SUB × SUB ×
 *   SUB micro voxels; macro colour and micro-level shading retain a chunky but finely textured look.
 *
 * Usage
 *   AutomataRenderer builds its cell geometry and macro grouping here; features/splash.ts uses
 *   voxelHash.
 *
 * Highlights
 *   - Micro-voxel edges are notched and bumped deterministically, with corner ambient occlusion.
 *   - findMacroVoxelGroups marks complete uniform 3³ lattice blocks to draw as one macro voxel
 *     (Life: 27 live cells; spatial: one material); the simulation data is untouched.
 *
 * See also: renderer.ts, ../features/splash.ts, ../sim/seeds.ts.
 */
import * as THREE from "three";
import { MICRO_PER_MACRO } from "../sim/lattice";

/** Micro voxels per macro voxel along each axis (1 = macro voxels only). */
export let SUB = MICRO_PER_MACRO;

/** Set the micro-voxel subdivision used by the next voxelFaces and faceGeometry calls. */
export function setVoxelDetail(sub: number) {
    SUB = Math.max(1, Math.round(sub));
}

/** [x, y, z, w, h, d, colour] in voxels. */
export type Box = [number, number, number, number, number, number, number];

export interface FaceSet {
    pos: number[];
    nrm: number[];
    col: number[];
}

/**
 * The six faces: normal, corners, and per corner the three cells in front of the face that
 * shade it (the two edge neighbours and the diagonal), for the corner occlusion (AO).
 */
const FACES = [0, 1, 2].flatMap((ax) =>
    [1, -1].map((s) => {
        const u = (ax + 1) % 3,
            v = (ax + 2) % 3;
        const n = [0, 0, 0];
        n[ax] = s;

        /** Build one face corner and its three ambient-occlusion probe offsets. */
        const corner = (a: number, b: number) => {
            const p = [0, 0, 0];
            p[ax] = s > 0 ? 1 : 0;
            p[u] = a;
            p[v] = b;

            /** Offset a neighbor probe along the two face-plane axes. */
            const side = (du: number, dv: number) => {
                const o = [...n];
                o[u] += du;
                o[v] += dv;
                return o;
            };
            const du = a ? 1 : -1,
                dv = b ? 1 : -1;
            return { p, probe: [side(du, 0), side(0, dv), side(du, dv)] };
        };
        const quad = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
        return { n, quad: s > 0 ? quad : quad.reverse() };
    })
);

/**
 * Corner shading (ambient occlusion) by how many of a corner's three neighbours in front of the
 * face are solid: inside corners and creases darken, so shapes read without extra geometry.
 */
const AO = [1, 0.82, 0.68, 0.56];
const TRI_A = [0, 1, 2, 0, 2, 3],
    TRI_B = [1, 2, 3, 1, 3, 0];

/**
 * A quad's two triangles (corner indices 0..3, same winding either way), split along the brighter
 * diagonal of its corner shades, so the shading doesn't streak across the quad.
 */
const quadTriangles = (ao: number[]) => (ao[0] + ao[2] >= ao[1] + ao[3] ? TRI_A : TRI_B);

/** Grid key: a number, not a string, because meshing is dominated by these lookups. */
const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512);

/**
 * Surface relief, so a macro voxel's faces read as hewn rather than flat. NOTCH: share of micro
 * voxels on an outside edge knocked off (from SUB 3: at SUB 2 a micro voxel is a quarter of the
 * face, too big a bite). BUMP: share of upward faces with one micro voxel standing proud (from
 * SUB 2).
 */
const NOTCH = 0.22,
    BUMP = 0.05;

/** Return a stable normalized hash for a voxel coordinate. */
export function voxelHash(x: number, y: number, z: number) {
    const h = Math.imul(x + 101, 73856093) ^ Math.imul(y + 211, 19349663) ^ Math.imul(z + 307, 83492791);
    return ((h >>> 0) % 997) / 997;
}

/**
 * Faces of the boxes at SUB × resolution, in sub-voxel units (faceGeometry scales them back).
 * `tileShade` is how much each micro voxel's shade varies, so its tile reads on a face.
 */
export function voxelFaces(boxes: Box[], tileShade = 0.12): { solid: FaceSet } {
    type Cell = { x: number; y: number; z: number; c: number };
    const grid = new Map<number, Cell>();
    for (const [bx, by, bz, bw, bh, bd, c] of boxes) {
        const x0 = Math.round(bx * SUB),
            y0 = Math.round(by * SUB),
            z0 = Math.round(bz * SUB);
        for (let x = x0; x < x0 + bw * SUB; x++)
            for (let y = y0; y < y0 + bh * SUB; y++)
                for (let z = z0; z < z0 + bd * SUB; z++) grid.set(key(x, y, z), { x, y, z, c });
    }

    /** Check whether the micro-voxel grid contains a coordinate. */
    const has = (x: number, y: number, z: number) => grid.has(key(x, y, z));
    if (SUB >= 2) {
        const notch: number[] = [];
        const bumps: Cell[] = [];
        for (const v of grid.values()) {
            const { x, y, z } = v;
            const ex = !has(x + 1, y, z) || !has(x - 1, y, z),
                ey = !has(x, y + 1, z) || !has(x, y - 1, z),
                ez = !has(x, y, z + 1) || !has(x, y, z - 1);
            // An edge (open on two axes) of something at least a block thick: three or more solid
            // neighbours, so one-micro-voxel lines never break up.
            const solid =
                +has(x + 1, y, z) +
                +has(x - 1, y, z) +
                +has(x, y + 1, z) +
                +has(x, y - 1, z) +
                +has(x, y, z + 1) +
                +has(x, y, z - 1);
            if (SUB >= 3 && +ex + +ey + +ez >= 2 && solid >= 3 && voxelHash(x * 3 + 1, y * 5 + 2, z * 7 + 3) < NOTCH)
                notch.push(key(x, y, z));
            else if (!has(x, y + 1, z) && voxelHash(x * 5 + 4, y * 3 + 1, z * 11 + 2) < BUMP)
                bumps.push({ ...v, y: y + 1 });
        }
        for (const k of notch) grid.delete(k);
        for (const b of bumps) if (has(b.x, b.y - 1, b.z)) grid.set(key(b.x, b.y, b.z), b);
    }
    const solid: FaceSet = { pos: [], nrm: [], col: [] };
    const rgb = new THREE.Color();
    const ao = [1, 1, 1, 1];
    for (const { x, y, z, c } of grid.values()) {
        const macro = voxelHash(Math.floor(x / SUB), Math.floor(y / SUB), Math.floor(z / SUB));
        rgb.setHex(c).multiplyScalar((0.88 + 0.16 * macro) * (0.99 - tileShade / 2 + tileShade * voxelHash(x, y, z)));
        for (const { n, quad } of FACES) {
            if (has(x + n[0], y + n[1], z + n[2])) continue;
            // Corners darken into the creases they sit in.
            for (let k = 0; k < 4; k++) {
                const [a, b, d] = quad[k].probe;
                const sa = has(x + a[0], y + a[1], z + a[2]),
                    sb = has(x + b[0], y + b[1], z + b[2]);
                ao[k] = AO[sa && sb ? 3 : +sa + +sb + +has(x + d[0], y + d[1], z + d[2])];
            }
            for (const i of quadTriangles(ao)) {
                const q = quad[i].p;
                solid.pos.push(x + q[0], y + q[1], z + q[2]);
                solid.nrm.push(n[0], n[1], n[2]);
                solid.col.push(rgb.r * ao[i], rgb.g * ao[i], rgb.b * ao[i]);
            }
        }
    }
    return { solid };
}

/** Create BufferGeometry from a face set, scaled from sub-voxel units to `scale` per voxel. */
export function faceGeometry(f: FaceSet, scale: number) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(f.pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(f.nrm, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(f.col, 3));
    return g.scale(scale / SUB, scale / SUB, scale / SUB);
}

/** Shared lit voxel material: semi-gloss, so the key and rim lights leave specular highlights. */
export const SOLID = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });

/** Cell outline band width in cell units (0 = off); a uniform, so toggling needs no recompile. */
export const OUTLINE = { value: 0 };

// Outlines: darken fragments within OUTLINE of two of the cell's faces, i.e. along its edges. The
// cell geometry spans 0–1 on each axis before the instance transform.
SOLID.onBeforeCompile = (shader) => {
    shader.uniforms.uOutline = OUTLINE;
    shader.vertexShader =
        "varying vec3 vCell;\n" +
        shader.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\nvCell = position;");
    shader.fragmentShader =
        "uniform float uOutline;\nvarying vec3 vCell;\n" +
        shader.fragmentShader.replace(
            "#include <color_fragment>",
            `#include <color_fragment>
            if (uOutline > 0.0) {
                vec3 edge = min(vCell, 1.0 - vCell);
                float near = step(edge.x, uOutline) + step(edge.y, uOutline) + step(edge.z, uOutline);
                if (near >= 2.0) diffuseColor.rgb *= 0.3;
            }`
        );
};

export interface MacroVoxelGroups {
    /** Marks each micro cell that belongs to a complete macro voxel. */
    members: Uint8Array;
    /** Number of complete macro voxels within the requested x-slice. */
    count: number;
}

/** Mark complete uniform micro blocks for visual aggregation, respecting an optional x-slice. */
export function findMacroVoxelGroups(
    cells: Uint8Array,
    size: number,
    xLimit = size,
    spatialMaterials = false
): MacroVoxelGroups {
    if (!Number.isInteger(size) || size < 1 || cells.length !== size ** 3)
        throw new Error("Cannot group micro voxels: lattice dimensions do not match its cell buffer.");
    if (!Number.isInteger(xLimit) || xLimit < 0 || xLimit > size)
        throw new Error("Cannot group micro voxels: x-slice is outside the lattice.");

    const members = new Uint8Array(cells.length);
    let count = 0;
    for (let z = 0; z + MICRO_PER_MACRO <= size; z += MICRO_PER_MACRO)
        for (let y = 0; y + MICRO_PER_MACRO <= size; y += MICRO_PER_MACRO)
            for (let x = 0; x + MICRO_PER_MACRO <= xLimit; x += MICRO_PER_MACRO) {
                const state = cells[x + size * (y + size * z)];
                if (!state || (!spatialMaterials && state !== 1)) continue;

                let uniform = true;
                for (let dz = 0; dz < MICRO_PER_MACRO && uniform; dz++)
                    for (let dy = 0; dy < MICRO_PER_MACRO && uniform; dy++)
                        for (let dx = 0; dx < MICRO_PER_MACRO; dx++)
                            if (cells[x + dx + size * (y + dy + size * (z + dz))] !== state) {
                                uniform = false;
                                break;
                            }
                if (!uniform) continue;

                for (let dz = 0; dz < MICRO_PER_MACRO; dz++)
                    for (let dy = 0; dy < MICRO_PER_MACRO; dy++)
                        for (let dx = 0; dx < MICRO_PER_MACRO; dx++)
                            members[x + dx + size * (y + dy + size * (z + dz))] = 1;
                count++;
            }
    return { members, count };
}
