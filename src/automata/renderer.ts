/**
 * Three.js renderer for the bounded automata lattice.
 *
 * Purpose
 *   Render voxel states as instanced, shaded micro-voxel geometry.
 *
 * Usage
 *   Owned by app.ts; pointer picks are routed back as lattice indices.
 *
 * Highlights
 *   - Shares voxel meshing and materials, blooms bright cells, casts shadows onto the lattice
 *     grid, and keeps automata palettes feature-local.
 *
 * See also: palettes.ts, orbit-controls.ts, ../render/voxel.ts.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { voxelFaces, faceGeometry, setVoxelDetail, SOLID, voxelHash } from "../render/voxel";
import { getPalette, getPaletteNames } from "./palettes";
import { MAX_PHI, MIN_PHI, OrbitControls, type OrbitState } from "./orbit-controls";
import { clamp } from "../core/math";

const GRID_SIZE = 120;
/**
 * Shadows: the key light's direction, its shadow map size, and the light-space margin around the
 * lattice's bounding sphere (a cube of edge n has radius n·√3/2) that the shadow camera covers.
 */
const KEY_DIRECTION = new THREE.Vector3(25, 35, 20).normalize(),
    SHADOW_MAP = 2048,
    SHADOW_MARGIN = 1.02;
/**
 * Bloom: a light halo on the brightest cells only (strength, radius, luminance threshold), and
 * the additive shell's opacity over decaying cells.
 */
const BLOOM_STRENGTH = 0.32,
    BLOOM_RADIUS = 0.4,
    BLOOM_THRESHOLD = 0.82,
    DECAY_GLOW = 0.14;
/** One press of a pan button moves the view by this share of its height. */
const PAN_STEP = 0.12;

export class AutomataRenderer {
    readonly scene = new THREE.Scene();
    readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
    readonly renderer: THREE.WebGLRenderer;
    private composer: EffectComposer;
    onCellClick: ((index: number) => void) | null = null;
    readonly controls: OrbitState & { target: THREE.Vector3 };
    private orbitControls: OrbitControls;
    private mesh: THREE.InstancedMesh;
    private decayMesh: THREE.InstancedMesh;
    private lodGeometry: THREE.BufferGeometry[] = [];
    private activeLod = -1;
    private dummy = new THREE.Object3D();
    private color = new THREE.Color();
    private raycaster = new THREE.Raycaster();
    private pointer = new THREE.Vector2();
    private cellIndices: Int32Array;
    private max: number;
    private palette = getPalette("Automata");
    private states: Uint8Array = new Uint8Array();
    private size = 0;
    private spatial = false;
    private canvas: HTMLCanvasElement;
    private resizeObserver: ResizeObserver;
    private grid: THREE.GridHelper;
    private key: THREE.DirectionalLight;
    private panRight = new THREE.Vector3();
    private panUp = new THREE.Vector3();
    private shadowSize = 0;
    private shadowPlane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
    /** Create the scene, voxel meshes, lighting, controls, and resize observer. */
    constructor(host: HTMLElement) {
        this.canvas = document.createElement("canvas");
        this.canvas.className = "world-canvas";
        host.append(this.canvas);
        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: true,
            alpha: false,
            powerPreference: "high-performance",
        });
        this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.composer = new EffectComposer(this.renderer);
        this.composer.setPixelRatio(this.renderer.getPixelRatio());
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(), BLOOM_STRENGTH, BLOOM_RADIUS, BLOOM_THRESHOLD));
        this.renderer.setClearColor(0x0b1725);
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.scene.background = new THREE.Color(0x0b1725);
        this.scene.fog = new THREE.FogExp2(0x0b1725, 0.008);
        // Less flat fill than direct light, so cells read by the shadows they cast on each other.
        this.scene.add(new THREE.HemisphereLight(0xcceaff, 0x263445, 1.3));
        const key = new THREE.DirectionalLight(0xffe4bd, 3.2);
        key.castShadow = true;
        key.shadow.mapSize.set(SHADOW_MAP, SHADOW_MAP);
        this.key = key;
        this.scene.add(key);
        const rim = new THREE.DirectionalLight(0x56a9ff, 1.5);
        rim.position.set(-24, 12, -20);
        this.scene.add(rim);
        const boxes = [[0, 0, 0, 1, 1, 1, 0xffffff] as [number, number, number, number, number, number, number]];
        for (const detail of [1, 2, 3]) {
            setVoxelDetail(detail);
            this.lodGeometry.push(faceGeometry(voxelFaces(boxes).solid, 1));
        }
        setVoxelDetail(2);
        this.max = 64 ** 3;
        this.cellIndices = new Int32Array(this.max);
        this.mesh = new THREE.InstancedMesh(this.lodGeometry[1], SOLID, this.max);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mesh.count = 0;
        this.mesh.castShadow = true;
        this.mesh.receiveShadow = true;
        this.mesh.frustumCulled = false;
        this.scene.add(this.mesh);
        const glowMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: DECAY_GLOW,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });
        this.decayMesh = new THREE.InstancedMesh(this.lodGeometry[1], glowMat, this.max);
        this.decayMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.decayMesh.count = 0;
        // A translucent halo, not matter: it neither casts nor receives shadows.
        this.decayMesh.castShadow = false;
        this.decayMesh.frustumCulled = false;
        this.scene.add(this.decayMesh);
        this.shadowPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(GRID_SIZE, GRID_SIZE),
            new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.32 })
        );
        this.shadowPlane.rotation.x = -Math.PI / 2;
        this.shadowPlane.receiveShadow = true;
        this.scene.add(this.shadowPlane);
        this.grid = new THREE.GridHelper(GRID_SIZE, 60, 0x34516a, 0x20364a);
        this.scene.add(this.grid);
        this.camera.position.set(25, 25, 34);
        this.orbitControls = new OrbitControls(
            this.canvas,
            (event) => this.pickCell(event),
            (dx, dy) => this.pan(dx, dy)
        );
        this.controls = Object.assign(this.orbitControls.state, { target: new THREE.Vector3() });
        this.resize();
        // The canvas, not the window: collapsing the setup panel resizes the view without a window resize.
        this.resizeObserver = new ResizeObserver(this.resize);
        this.resizeObserver.observe(this.canvas);
    }
    /** Replace the active material palette and recolor the current lattice. */
    setPalette(name: string) {
        this.palette = getPalette(name);
        this.update(this.states, this.size);
    }
    /** Return the names of palettes available to the UI. */
    getPaletteNames() {
        return getPaletteNames();
    }
    /** Rebuild instance transforms and colors from the current lattice buffer. */
    update(cells: Uint8Array, n: number, spatial = false) {
        this.states = cells;
        this.size = n;
        this.spatial = spatial;
        this.grid.position.y = -n / 2 - 0.6;
        // Keep the receiver slightly below the grid lines to avoid depth fighting.
        this.shadowPlane.position.y = this.grid.position.y - 0.02;
        this.grid.scale.setScalar(n / 48);
        this.shadowPlane.scale.setScalar(n / 48);
        this.fitShadow(n);
        let count = 0;
        const offset = (n - 1) / 2,
            heightScale = 1 / Math.max(1, n - 1);
        let glowCount = 0;
        for (let z = 0; z < n; z++)
            for (let y = 0; y < n; y++)
                for (let x = 0; x < n; x++) {
                    const s = cells[x + n * (y + n * z)];
                    if (!s) continue;
                    this.dummy.position.set(x - offset, y - offset, z - offset);
                    const scale = s > 1 ? 0.88 : 1;
                    this.dummy.scale.setScalar(scale);
                    this.dummy.updateMatrix();
                    this.mesh.setMatrixAt(count, this.dummy.matrix);
                    this.cellIndices[count] = x + n * (y + n * z);
                    const color = this.palette[spatial ? Math.min(s - 1, this.palette.length - 1) : s > 1 ? 3 : 0];
                    const tone = 0.82 + 0.14 * y * heightScale + 0.28 * voxelHash(x, y, z);
                    this.color.setHex(color).multiplyScalar(tone);
                    this.mesh.setColorAt(count, this.color);
                    count++;
                    if (s > 1 && !spatial) {
                        this.dummy.scale.setScalar(1.12);
                        this.dummy.updateMatrix();
                        this.decayMesh.setMatrixAt(glowCount, this.dummy.matrix);
                        this.color.setHex(this.palette[4] ?? 0xffc078);
                        this.decayMesh.setColorAt(glowCount, this.color);
                        glowCount++;
                    }
                }
        this.mesh.count = count;
        this.mesh.instanceMatrix.needsUpdate = true;
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
        this.decayMesh.count = glowCount;
        this.decayMesh.instanceMatrix.needsUpdate = true;
        if (this.decayMesh.instanceColor) this.decayMesh.instanceColor.needsUpdate = true;
    }
    /** Select a detail level for the current camera distance and render the scene. */
    render() {
        this.updateCamera();
        const radius = this.controls.radius;
        const lod = radius > 105 ? 0 : radius > 48 ? 1 : 2;
        if (lod !== this.activeLod) {
            this.mesh.geometry = this.lodGeometry[lod];
            this.decayMesh.geometry = this.lodGeometry[lod];
            this.activeLod = lod;
        }
        this.composer.render();
    }
    /**
     * Move the view across the camera plane by a screen-pixel delta (right and down positive), so
     * the lattice follows the pointer at any zoom. The target stays within reach of the lattice.
     */
    pan(dx: number, dy: number) {
        this.updateCamera();
        this.camera.updateMatrixWorld();
        const height = this.canvas.clientHeight || innerHeight,
            perPixel = (2 * this.controls.radius * Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2)) / height;
        this.panRight.setFromMatrixColumn(this.camera.matrixWorld, 0);
        this.panUp.setFromMatrixColumn(this.camera.matrixWorld, 1);
        const target = this.controls.target;
        target.addScaledVector(this.panRight, -dx * perPixel).addScaledVector(this.panUp, dy * perPixel);
        const reach = Math.max(this.size, 12);
        target.clampScalar(-reach, reach);
    }

    /** Move the view by a share of its height in one direction (the on-screen pad's buttons). */
    panStep(direction: "left" | "right" | "up" | "down") {
        const step = (this.canvas.clientHeight || innerHeight) * PAN_STEP;
        const [dx, dy] = { left: [step, 0], right: [-step, 0], up: [0, step], down: [0, -step] }[direction];
        this.pan(dx, dy);
    }

    /** Return the view's centre to the middle of the lattice. */
    recentre() {
        this.controls.target.set(0, 0, 0);
    }

    /** Resize the drawing buffer and update the camera projection. */
    resize = () => {
        const w = this.canvas.clientWidth || innerWidth,
            h = this.canvas.clientHeight || innerHeight;
        this.renderer.setSize(w, h, false);
        this.composer.setSize(w, h);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
    };
    /** Remove listeners and release renderer-owned GPU resources. */
    dispose() {
        this.resizeObserver.disconnect();
        this.orbitControls.dispose();
        this.composer.dispose();
        this.renderer.dispose();
        (this.decayMesh.material as THREE.Material).dispose();
        this.shadowPlane.geometry.dispose();
        this.shadowPlane.material.dispose();
        for (const g of this.lodGeometry) g.dispose();
    }
    /** Fit the key light's shadow camera to an n³ lattice, so shadow texels stay close to voxel size. */
    private fitShadow(n: number) {
        if (n === this.shadowSize) return;
        this.shadowSize = n;
        const radius = n * (Math.sqrt(3) / 2) * SHADOW_MARGIN,
            cam = this.key.shadow.camera;
        this.key.position.copy(KEY_DIRECTION).multiplyScalar(radius * 2);
        cam.left = cam.bottom = -radius;
        cam.right = cam.top = radius;
        cam.near = radius * 0.5;
        // Past the lattice to the floor under it: its shadow falls away from the light.
        cam.far = radius * 5;
        cam.updateProjectionMatrix();
        // Biases in texels: cubes lit at a grazing angle would otherwise shadow themselves in stripes.
        const texel = (2 * radius) / SHADOW_MAP;
        this.key.shadow.normalBias = texel * 1.5;
        this.key.shadow.bias = -0.0004;
    }

    /** Position the camera from the orbit-control state. */
    private updateCamera() {
        const c = this.controls;
        const p = clamp(c.phi, MIN_PHI, MAX_PHI);
        this.camera.position.set(
            c.target.x + c.radius * Math.sin(p) * Math.sin(c.theta),
            c.target.y + c.radius * Math.cos(p),
            c.target.z + c.radius * Math.sin(p) * Math.cos(c.theta)
        );
        this.camera.lookAt(c.target);
    }
    /** Raycast a pointer click and report the corresponding lattice index. */
    private pickCell(event: PointerEvent) {
        if (!this.onCellClick) return;
        const rect = this.canvas.getBoundingClientRect();
        this.pointer.set(
            ((event.clientX - rect.left) / rect.width) * 2 - 1,
            -((event.clientY - rect.top) / rect.height) * 2 + 1
        );
        this.updateCamera();
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const hit = this.raycaster.intersectObject(this.mesh, false)[0];
        if (hit?.instanceId !== undefined) this.onCellClick(this.cellIndices[hit.instanceId]);
    }
}
