/**
 * Faint voxel clouds in the backdrop.
 *
 * Purpose
 *   Give the empty space around the lattice some depth: a few dozen very faint, billowy voxel
 *   clouds of varying sizes on a distant shell around the camera, built of macro voxels meshed as
 *   micro voxels by the lattice's own mesher.
 *
 * Usage
 *   The renderer's setClouds(seed) calls makeClouds(detail, seed), first in its own boot step (app.ts, "Forming
 *   the backdrop clouds"), adds it to the scene, moves it to the camera each frame (so the clouds
 *   stay in the backdrop at any zoom and turn with the orbit) and calls disposeClouds on teardown.
 *
 * Highlights
 *   - Shapes: each cloud is carved from 3D fractal noise (lib/noise.ts) inside a flat-bottomed
 *     dome, so the puffs are rounded and no two match; the same noise shades it in soft billows,
 *     lighter towards the top.
 *   - voxelFaces meshes every macro voxel as `detail`³ micro voxels (notches, corner shading and
 *     tile shades, as on the lattice); the tier's detail keeps low-end devices on macro voxels.
 *   - One backdrop per simulation seed: app.ts rebuilds them from each new seed's number.
 *   - Static: one merged geometry drawn twice (a depth pre-pass, then colour); nothing animates,
 *     so the idle frame loop still stops. The pre-pass keeps only each cloud's front surface, so
 *     overlapping voxels don't stack their opacity: every cloud is evenly faint.
 *   - Background only: always very faint (OPACITY), and depth shaded, so farther clouds recede;
 *     they must never compete with the simulation's cells.
 *   - Lit by the scene's lights (tops bright, undersides shaded); no fog and no shadows, and drawn
 *     beyond the floor, so they never hide or darken the lattice.
 *
 * See also: renderer.ts, voxel.ts, ../lib/noise.ts, ../lib/colors.ts.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { rng } from "../lib/math";
import { fbm, noise3, type Fractal } from "../lib/noise";
import { SCENE } from "../lib/colors";
import { faceGeometry, setVoxelDetail, SUB, voxelFaces, type Box } from "./voxel";

/** How many clouds, and their opacity over the backdrop (very faint). */
const COUNT = 80,
    OPACITY = 0.1;
/** The shell they sit on: distance from the camera (inside its far plane of 1000). */
const NEAR = 340,
    FAR = 620;
/** Depth shading: the farthest clouds keep this share of their colour, so they recede into the night. */
const FAR_SHADE = 0.45;
/** A cloud's macro voxel edge in world units: the smallest, and the extra the largest few reach. */
const MIN_VOXEL = 3,
    EXTRA_VOXEL = 9;
/** A cloud's extent in macro voxels: width and depth (least and extra), and height. */
const MIN_WIDE = 7,
    EXTRA_WIDE = 7,
    MIN_TALL = 3,
    EXTRA_TALL = 3;
/** Carving: noise frequency per macro voxel, its weight against the dome, and the keep threshold. */
const SHAPE_FREQ = 0.32,
    SHAPE_NOISE = 0.55,
    KEEP = 0.3;
/**
 * Fractal noise: the shape takes three octaves with a rough gain, so the rims fray into small puffs;
 * the billows two smoother ones. Lacunarity is off 2, so value noise's grid never shows.
 */
const SHAPE_FRACTAL: Fractal = { octaves: 3, lacunarity: 2.17, gain: 0.55 },
    BILLOW_FRACTAL: Fractal = { octaves: 2, lacunarity: 2.31, gain: 0.45 };
/** Billows: noise frequency, shade spread, and the extra lightness at the top of a cloud. */
const BILLOW_FREQ = 0.45,
    BILLOW_SHADE = 0.22,
    TOP_LIFT = 0.25;
/** How much each micro voxel's shade varies on a face (voxelFaces' tile shade). */
const TILE_SHADE = 0.18;
/**
 * Soft rims: macro voxels within RIM_FADE of the keep threshold darken towards RIM_SHADE (darker
 * reads fainter over the night), so a cloud's body fades out at its edges.
 */
const RIM_FADE = 0.25,
    RIM_SHADE = 0.35;
/**
 * Wisps: in the WISP_BAND just outside the body, loose micro voxels are dithered in, up to
 * WISP_DENSITY of them next to the body and thinning to none at the band's outer edge.
 */
const WISP_BAND = 0.22,
    WISP_DENSITY = 0.35;

/**
 * One cloud's voxels: macro voxels carved from noise inside a flat-bottomed dome, shaded in billows
 * and faded at the rims, then a dithered fringe of loose micro voxels around them.
 */
function cloudBoxes(rnd: () => number, noise: (x: number, y: number, z: number) => number) {
    const w = MIN_WIDE + Math.floor(rnd() * EXTRA_WIDE),
        d = MIN_WIDE + Math.floor(rnd() * EXTRA_WIDE),
        h = MIN_TALL + Math.floor(rnd() * EXTRA_TALL);
    const ox = rnd() * 1000,
        oz = rnd() * 1000,
        brightness = 0.6 + 0.4 * rnd(),
        color = new THREE.Color(),
        micro = 1 / SUB;
    const boxes: Box[] = [];
    // One macro voxel beyond the dome on every open side, so wisps can trail past it.
    for (let x = -1; x <= w; x++)
        for (let y = 0; y <= h; y++)
            for (let z = -1; z <= d; z++) {
                // Dome: 1 at the bottom centre, falling to 0 at the rim and the top.
                const dx = (x + 0.5) / (w / 2) - 1,
                    dz = (z + 0.5) / (d / 2) - 1,
                    dy = (y + 0.5) / h;
                const dome = 1 - (dx * dx + dz * dz + dy * dy * 1.3);
                const shape = fbm(noise, [(x + ox) * SHAPE_FREQ, y * SHAPE_FREQ, (z + oz) * SHAPE_FREQ], SHAPE_FRACTAL);
                const density = dome + SHAPE_NOISE * shape;
                if (density < KEEP - WISP_BAND) continue;
                const billow = fbm(
                    noise,
                    [(x + ox) * BILLOW_FREQ, y * BILLOW_FREQ + 50, (z + oz) * BILLOW_FREQ],
                    BILLOW_FRACTAL
                );
                const rim = Math.min(Math.max((density - KEEP) / RIM_FADE, 0), 1);
                color
                    .set(SCENE.cloud)
                    .multiplyScalar(
                        brightness *
                            (1 - TOP_LIFT + TOP_LIFT * Math.min(dy, 1)) *
                            (1 + BILLOW_SHADE * billow) *
                            (RIM_SHADE + (1 - RIM_SHADE) * rim)
                    );
                const hex = color.getHex(),
                    bx = x - Math.floor(w / 2),
                    bz = z - Math.floor(d / 2);
                if (density >= KEEP) {
                    boxes.push([bx, y, bz, 1, 1, 1, hex]);
                    continue;
                }
                // Wisp band: dither loose micro voxels, denser the nearer the body.
                const chance = (WISP_DENSITY * (density - (KEEP - WISP_BAND))) / WISP_BAND;
                for (let i = 0; i < SUB; i++)
                    for (let j = 0; j < SUB; j++)
                        for (let k = 0; k < SUB; k++)
                            if (rnd() < chance)
                                boxes.push([bx + i * micro, y + j * micro, bz + k * micro, micro, micro, micro, hex]);
            }
    return boxes;
}

/**
 * The cloud shell, centred on the origin (place it at the camera): a depth pre-pass, then colour.
 * `detail` is the micro voxels per macro voxel edge (the tier's sub); the mesher's detail is restored.
 */
export function makeClouds(detail: number, seed = 7) {
    const rnd = rng(seed),
        noise = noise3(seed),
        previous = SUB;
    setVoxelDetail(detail);
    const clouds: THREE.BufferGeometry[] = [];
    for (let i = 0; i < COUNT; i++) {
        const boxes = cloudBoxes(rnd, noise);
        if (!boxes.length) continue;
        // Mostly small clouds, a few large ones; fewer towards the poles.
        const voxel = MIN_VOXEL + EXTRA_VOXEL * rnd() ** 2;
        const direction = new THREE.Vector3().setFromSphericalCoords(
            1,
            Math.acos((rnd() * 2 - 1) * 0.85),
            rnd() * Math.PI * 2
        );
        const depth = rnd(),
            cloud = faceGeometry(voxelFaces(boxes, TILE_SHADE).solid, voxel);
        // Depth shading: darker colours blend closer to the backdrop, so farther clouds read fainter.
        const colors = cloud.attributes.color.array;
        for (let c = 0; c < colors.length; c++) colors[c] *= 1 - (1 - FAR_SHADE) * depth;
        clouds.push(
            cloud
                .rotateY(rnd() * Math.PI * 2)
                .translate(...direction.multiplyScalar(NEAR + depth * (FAR - NEAR)).toArray())
        );
    }
    setVoxelDetail(previous);
    const geometry = mergeGeometries(clouds);
    for (const cloud of clouds) cloud.dispose();
    const group = new THREE.Group();
    group.name = "clouds";
    // The pre-pass writes only depth (in the opaque pass), so the colour pass draws the front surface once.
    const depth = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ colorWrite: false })),
        colour = new THREE.Mesh(
            geometry,
            new THREE.MeshLambertMaterial({
                vertexColors: true,
                transparent: true,
                opacity: OPACITY,
                depthWrite: false,
                depthFunc: THREE.LessEqualDepth,
                fog: false,
            })
        );
    for (const mesh of [depth, colour]) {
        mesh.frustumCulled = false;
        group.add(mesh);
    }
    return group;
}

/** Release the clouds' geometry and materials. */
export function disposeClouds(group: THREE.Group) {
    const meshes = group.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[];
    meshes[0]?.geometry.dispose();
    for (const mesh of meshes) mesh.material.dispose();
}
