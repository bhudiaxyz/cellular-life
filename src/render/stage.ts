/**
 * The stage around the lattice: environment, backdrop, fog, lights, floor and backdrop clouds.
 *
 * Purpose
 *   Own everything in the scene that isn't a cell, so renderer.ts only draws and animates cells
 *   and frames the camera.
 *
 * Usage
 *   AutomataRenderer creates one Stage in its constructor, calls fit(n) when the lattice size
 *   changes, setClouds(seed, detail) on a new seed, frame(camera, depth) every frame, and dispose().
 *
 * Highlights
 *   - Soft room reflections, a dim sky / ground fill, a shadow-casting key light fitted to the
 *     lattice's bounding sphere and a rim light.
 *   - A cell-aligned floor: grid, shadow-catcher and (premium tier) a dim mirror, a small gap apart.
 *   - Fog scales with the view depth; the faint clouds (clouds.ts) follow the camera.
 *
 * See also: renderer.ts, clouds.ts, tier.ts, ../lib/colors.ts.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import type { TierSettings } from "./tier";
import { disposeClouds, makeClouds } from "./clouds";
import { cssHex, SCENE } from "../lib/colors";
import { MICRO_PER_MACRO } from "../sim/lattice";

/** The floor grid extends this share of the lattice edge beyond each side, in whole cells. */
const FLOOR_MARGIN = 0.75;
/** The gap between the lattice's base, the grid, the shadow plane and the reflector, in world units. */
const FLOOR_GAP = 0.02;
/** Fog: the share of the view depth (camera distance plus lattice edge) over which it builds up. */
const FOG_DEPTH = 0.55;
/** The strength of the soft room reflections on glossy voxels. */
const ENV_INTENSITY = 0.12;
/** Hemisphere (sky / ground) fill light, and the floor shadow's opacity. */
const SKY_FILL = 0.35,
    SHADOW_OPACITY = 0.5;
/**
 * Shadows: the key light's direction and the light-space margin around the lattice's bounding
 * sphere (a cube of edge n has radius n·√3/2) that the shadow camera covers.
 */
const KEY_DIRECTION = new THREE.Vector3(25, 35, 20).normalize(),
    SHADOW_MARGIN = 1.02;

export class Stage {
    private readonly envMap: THREE.Texture;
    private readonly backdrop: THREE.CanvasTexture;
    private readonly fog = new THREE.FogExp2(SCENE.background, 0);
    private readonly key: THREE.DirectionalLight;
    private readonly shadowPlane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
    private readonly reflector: Reflector | null = null;
    private grid = new THREE.GridHelper(1, 1);
    /** Faint voxel clouds on a shell around the camera (moved to it every frame); built by setClouds. */
    private clouds: THREE.Group | null = null;
    /** The seed the current clouds were built from. */
    private cloudSeed = NaN;

    /** Light and furnish the scene for the tier. */
    constructor(
        private readonly scene: THREE.Scene,
        renderer: THREE.WebGLRenderer,
        private readonly tier: TierSettings
    ) {
        // Soft room reflections, so glossy voxels show highlights beyond the three lights.
        const pmrem = new THREE.PMREMGenerator(renderer),
            room = new RoomEnvironment();
        this.envMap = pmrem.fromScene(room, 0.04).texture;
        room.dispose();
        pmrem.dispose();
        scene.environment = this.envMap;
        scene.environmentIntensity = ENV_INTENSITY;
        this.backdrop = makeBackdrop();
        scene.background = this.backdrop;
        scene.fog = this.fog;
        // Dim sky fill, so cells read by the shadows they cast on each other; a lighter ground bounce
        // keeps undersides green rather than black.
        scene.add(new THREE.HemisphereLight(SCENE.sky, SCENE.ground, SKY_FILL));
        const key = new THREE.DirectionalLight(SCENE.keyLight, 4);
        key.castShadow = tier.shadowMap > 0;
        key.shadow.mapSize.set(tier.shadowMap, tier.shadowMap);
        key.shadow.radius = tier.softShadows ? 2.5 : 1;
        this.key = key;
        scene.add(key);
        const rim = new THREE.DirectionalLight(SCENE.rimLight, 1);
        rim.position.set(-24, 12, -20);
        scene.add(rim);
        this.shadowPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.ShadowMaterial({ color: SCENE.shadow, opacity: SHADOW_OPACITY })
        );
        this.shadowPlane.rotation.x = -Math.PI / 2;
        this.shadowPlane.receiveShadow = true;
        this.shadowPlane.visible = tier.shadowMap > 0;
        scene.add(this.shadowPlane);
        if (tier.premium) {
            // A dim mirror under the lattice; the shadow floor and grid sit just above it.
            this.reflector = new Reflector(new THREE.PlaneGeometry(1, 1), {
                clipBias: 0.003,
                textureWidth: 1024,
                textureHeight: 1024,
                color: SCENE.mirror,
            });
            this.reflector.rotation.x = -Math.PI / 2;
            scene.add(this.reflector);
        }
        scene.add(this.grid);
    }

    /** Fit the floor and the key light's shadow camera to an n³ micro lattice. */
    fit(n: number) {
        const macroSize = n / MICRO_PER_MACRO;
        const cells = Math.ceil(macroSize + 2 * Math.round(macroSize * FLOOR_MARGIN));
        this.scene.remove(this.grid);
        disposeObject(this.grid);
        this.grid = new THREE.GridHelper(cells, cells, SCENE.gridCentre, SCENE.gridLines);
        this.grid.position.y = -macroSize / 2 - FLOOR_GAP;
        this.scene.add(this.grid);
        this.shadowPlane.scale.set(cells, cells, 1);
        this.shadowPlane.position.y = this.grid.position.y - FLOOR_GAP;
        if (this.reflector) {
            this.reflector.scale.set(cells, cells, 1);
            this.reflector.position.y = this.shadowPlane.position.y - FLOOR_GAP;
        }
        const radius = macroSize * (Math.sqrt(3) / 2) * SHADOW_MARGIN,
            cam = this.key.shadow.camera;
        this.key.position.copy(KEY_DIRECTION).multiplyScalar(radius * 2);
        cam.left = cam.bottom = -radius;
        cam.right = cam.top = radius;
        cam.near = radius * 0.5;
        // Past the lattice to the floor under it: its shadow falls away from the light.
        cam.far = radius * 5;
        cam.updateProjectionMatrix();
        // Biases in texels: cubes lit at a grazing angle would otherwise shadow themselves in stripes.
        const texel = (2 * radius) / (this.tier.shadowMap || 1);
        this.key.shadow.normalBias = texel * 1.5;
        this.key.shadow.bias = -0.0004;
    }

    /** Build the faint backdrop clouds from a seed at a detail, replacing others; nothing when the seed is unchanged. */
    setClouds(seed: number, detail: number) {
        if (seed === this.cloudSeed) return;
        if (this.clouds) {
            this.scene.remove(this.clouds);
            disposeClouds(this.clouds);
        }
        this.clouds = makeClouds(detail, seed);
        this.cloudSeed = seed;
        this.scene.add(this.clouds);
    }

    /** Per frame: keep the clouds around the camera and scale the fog to the view depth. */
    frame(camera: THREE.Camera, depth: number) {
        this.clouds?.position.copy(camera.position);
        // Fog scales with the view depth, so any lattice size fades at the back by a similar share.
        this.fog.density = FOG_DEPTH / depth;
    }

    /** Release the stage's GPU resources. */
    dispose() {
        this.reflector?.geometry.dispose();
        this.reflector?.dispose();
        this.backdrop.dispose();
        if (this.clouds) disposeClouds(this.clouds);
        this.envMap.dispose();
        disposeObject(this.grid);
        disposeObject(this.shadowPlane);
    }
}

/** Dispose a line or mesh's geometry and material. */
function disposeObject(object: THREE.Mesh | THREE.LineSegments) {
    object.geometry.dispose();
    (object.material as THREE.Material).dispose();
}

/** A radial backdrop: lighter behind the lattice, darkening toward the corners. */
function makeBackdrop() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (ctx) {
        const g = ctx.createRadialGradient(256, 230, 20, 256, 256, 380);
        g.addColorStop(0, cssHex(SCENE.backdropInner));
        g.addColorStop(0.55, cssHex(SCENE.backdropMid));
        g.addColorStop(1, cssHex(SCENE.backdropOuter));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, 512, 512);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
}
