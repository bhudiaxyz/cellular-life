/**
 * Clouds — drifting voxel clouds in the player's local sky, plus a cloud-shadow coverage map.
 *
 * Purpose
 *   Keeps the sky overhead populated wherever the player stands on the planet, and supplies the
 *   coverage texture the post pass uses to cast cloud shadows on ground and water.
 *
 * Usage
 *   Optional retained-scene subsystem. The current automata app does not instantiate it.
 *   Call createClouds(scene, count, seed), then update, setColors, and renderShadow each frame.
 *
 * Highlights
 *   - The visible cloud pass and shadow-coverage pass use the same drifting instances.
 *
 * See also: cloud-shaders.ts, render/voxel.ts.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CLOUD } from "../core/colors";
import { CLOUD_FRAGMENT_SHADER, CLOUD_SHADOW_FRAGMENT_SHADER, CLOUD_VERTEX_SHADER } from "./cloud-shaders";

const RADIUS = 180; // disc radius around the player (world units)
const HEIGHT_MIN = 70,
    HEIGHT_MAX = 110;

/** Coverage map resolution, and the mean cloud-layer height the shadow pass projects to. */
const SHADOW_RES = 256;
export const CLOUD_LAYER_H = (HEIGHT_MIN + HEIGHT_MAX) / 2;

/** Cloud macro-voxel edge (before scale); each is CLOUD_SUB micro-voxels across in the shader. */
const CLOUD_MACRO = 2,
    CLOUD_SUB = 3;

/**
 * A handful of boxes stacked into a puffy voxel cloud, centred near the origin and aligned to the
 * cloud macro-voxel grid.
 */
function cloudShape(rnd: () => number, k: number) {
    const parts: THREE.BufferGeometry[] = [];
    const n = 3 + Math.floor(rnd() * 5);
    // Even macro counts: centred boxes then have their edges on the grid too.
    /** Snap an extent to an even number of cloud macro voxels. */
    const snap = (v: number) => Math.max(2, Math.round(v / CLOUD_MACRO / 2) * 2) * CLOUD_MACRO * k;
    /** Snap a coordinate to the cloud macro-voxel grid. */
    const at = (v: number) => Math.round(v / CLOUD_MACRO) * CLOUD_MACRO * k;
    for (let i = 0; i < n; i++) {
        const w = snap(6 + rnd() * 10),
            d = snap(5 + rnd() * 8),
            h = snap(2 + rnd() * 2.5);
        const g = new THREE.BoxGeometry(w, h, d);
        g.translate(at((rnd() - 0.5) * 14), i === 0 ? 0 : at(rnd() * 2.5), at((rnd() - 0.5) * 10));
        parts.push(g);
    }
    const merged = mergeGeometries(parts)!;
    for (const g of parts) g.dispose();
    return merged;
}

/**
 * Cellular Life: `scale` shrinks the whole cloud field (disc, heights, puffs) to island size and
 * `lift` offsets the layer height, so the clouds can drift below the floating island.
 */
/** Create the instanced cloud field and its optional shadow-coverage pass. */
export function createClouds(scene: THREE.Scene, count: number, seed = 7, scale = 1, lift = 0) {
    if (count <= 0)
        return {
            shadow: null,
            update() {},
            renderShadow() {
                return null;
            },
            setColors() {},
            dispose() {},
        };
    let s = seed >>> 0 || 1;
    /** Advance the local seeded generator for repeatable cloud placement. */
    const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;

    // Three shapes, instanced: enough variety that repeats don't read.
    const shapes = [cloudShape(rnd, scale), cloudShape(rnd, scale), cloudShape(rnd, scale)];
    const uniforms = THREE.UniformsUtils.merge([
        THREE.UniformsLib.fog,
        {
            uCentre: { value: new THREE.Vector3() },
            uE1: { value: new THREE.Vector3(1, 0, 0) },
            uE2: { value: new THREE.Vector3(0, 0, 1) },
            uUp: { value: new THREE.Vector3(0, 1, 0) },
            uDrift: { value: new THREE.Vector2() },
            uRadius: { value: RADIUS * scale },
            uMicro: { value: (CLOUD_MACRO / CLOUD_SUB) * scale },
            uScale: { value: scale },
            uColor: { value: new THREE.Color(CLOUD) },
            uShadow: { value: new THREE.Color(0xb3a6bc) },
            uOpacity: { value: 0.92 },
        },
    ]);
    const mat = new THREE.ShaderMaterial({
        vertexShader: CLOUD_VERTEX_SHADER,
        fragmentShader: CLOUD_FRAGMENT_SHADER,
        uniforms,
        fog: true,
        transparent: true,
        depthWrite: false,
    });

    // Shadow coverage: same vertex shader, coverage-only fragment, max-blended so
    // overlapping boxes don't over-darken.
    const shadowMat = new THREE.ShaderMaterial({
        vertexShader: CLOUD_VERTEX_SHADER,
        fragmentShader: CLOUD_SHADOW_FRAGMENT_SHADER,
        uniforms,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.MaxEquation,
    });
    const shadowTarget = new THREE.WebGLRenderTarget(SHADOW_RES, SHADOW_RES, {
        type: THREE.UnsignedByteType,
        magFilter: THREE.LinearFilter,
        minFilter: THREE.LinearFilter,
        depthBuffer: false,
    });
    // Looks straight down the local up from above the cloud layer; the view spans
    // the whole wrapped disc (±RADIUS on both tangent axes).
    const shadowCam = new THREE.OrthographicCamera(-RADIUS, RADIUS, RADIUS, -RADIUS, 1, 600);
    const shadowScene = new THREE.Scene();

    const group = new THREE.Group();
    group.name = "clouds";
    group.matrixAutoUpdate = false;
    const per = Math.ceil(count / shapes.length);
    for (const shape of shapes) {
        const geo = new THREE.InstancedBufferGeometry();
        geo.index = shape.index;
        geo.setAttribute("position", shape.attributes.position);
        geo.setAttribute("normal", shape.attributes.normal);
        const c = new Float32Array(per * 3),
            sh = new Float32Array(per * 2);
        for (let i = 0; i < per; i++) {
            c[i * 3] = (rnd() * 2 - 1) * RADIUS * scale;
            c[i * 3 + 1] = (rnd() * 2 - 1) * RADIUS * scale;
            c[i * 3 + 2] = (HEIGHT_MIN + rnd() * (HEIGHT_MAX - HEIGHT_MIN)) * scale + lift;
            sh[i * 2] = 1.3 + rnd() * 1.4;
            sh[i * 2 + 1] = rnd() * Math.PI * 2;
        }
        geo.setAttribute("aCloud", new THREE.InstancedBufferAttribute(c, 3));
        geo.setAttribute("aShape", new THREE.InstancedBufferAttribute(sh, 2));
        geo.instanceCount = per;
        geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = 1;
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        const sm = new THREE.Mesh(geo, shadowMat);
        sm.frustumCulled = false;
        sm.matrixAutoUpdate = false;
        shadowScene.add(sm);
    }
    scene.add(group);

    const frameRef = new THREE.Vector3();
    const _prevClear = new THREE.Color();
    /** Live references the post pass binds once (values update in place). */
    const shadow = {
        map: shadowTarget.texture,
        centre: uniforms.uCentre.value,
        e1: uniforms.uE1.value,
        e2: uniforms.uE2.value,
        up: uniforms.uUp.value,
        radius: RADIUS,
        layerH: CLOUD_LAYER_H,
    };
    return {
        shadow,
        /**
         * @param playerPos  player world position — the cloud disc is centred above it
         * @param windDir    2D wind direction (shared with the vegetation sway)
         */
        update(dt: number, playerPos: THREE.Vector3, windDir: THREE.Vector2) {
            const up = uniforms.uUp.value.copy(playerPos).normalize();
            // A stable tangent frame: project a fixed reference so the clouds don't
            // spin as the player turns (only drift moves them).
            frameRef.set(0, 1, 0);
            if (Math.abs(up.y) > 0.9) frameRef.set(1, 0, 0);
            const e1 = uniforms.uE1.value.copy(frameRef).addScaledVector(up, -frameRef.dot(up)).normalize();
            uniforms.uE2.value.crossVectors(up, e1);
            uniforms.uCentre.value.copy(playerPos);
            uniforms.uDrift.value.addScaledVector(windDir, dt * 2.2 * scale);
        },
        /**
         * Redraw the cloud-coverage map. Call once per frame after update().
         * Returns what the post pass needs to project into it.
         */
        renderShadow(renderer: THREE.WebGLRenderer) {
            const up = uniforms.uUp.value,
                c = uniforms.uCentre.value;
            // Camera above the disc centre, looking down -up, with e2 as screen-up so
            // texture (x, y) maps onto disc (e1, e2) directly.
            shadowCam.position.copy(c).addScaledVector(up, 400);
            shadowCam.up.copy(uniforms.uE2.value);
            shadowCam.lookAt(c);
            shadowCam.updateMatrixWorld();
            const prevTarget = renderer.getRenderTarget();
            const prevClear = renderer.getClearColor(_prevClear);
            const prevAlpha = renderer.getClearAlpha();
            renderer.setRenderTarget(shadowTarget);
            renderer.setClearColor(0x000000, 1);
            renderer.clear(true, false, false);
            renderer.render(shadowScene, shadowCam);
            renderer.setRenderTarget(prevTarget);
            renderer.setClearColor(prevClear, prevAlpha);
            return shadow;
        },
        /** Tint by time of day: lit colour and shadow colour (linear). */
        setColors(lit: THREE.Color, shade: THREE.Color, opacity = 0.92) {
            uniforms.uColor.value.copy(lit);
            uniforms.uShadow.value.copy(shade);
            uniforms.uOpacity.value = opacity;
        },
        /** Remove cloud meshes and dispose their geometry, materials, and shadow target. */
        dispose() {
            scene.remove(group);
            for (const m of group.children as THREE.Mesh[]) m.geometry.dispose();
            for (const g of shapes) g.dispose();
            mat.dispose();
            shadowMat.dispose();
            shadowTarget.dispose();
        },
    };
}
