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
 *   - Cost follows the device tier (render/tier.ts): pixel ratio and budget, MSAA, bloom, shadow
 *     map, finest voxel detail and a triangle budget. The shadow map redraws only when the cells or
 *     the LOD change.
 *   - Fidelity: Neutral tone mapping and sRGB in a final OutputPass, soft room reflections, cells
 *     darkened by how buried they are, decay fading with age, births / deaths animated over one
 *     step, a cell-aligned floor grid and fog scaled to the view depth. Enclosed cells aren't drawn.
 *
 * See also: palettes.ts, orbit-controls.ts, voxel.ts, tier.ts.
 */
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { voxelFaces, faceGeometry, setVoxelDetail, SOLID, voxelHash, type Box } from "./voxel";
import type { TierSettings } from "./tier";
import { getPalette, getPaletteNames } from "./palettes";
import { MAX_PHI, MIN_PHI, OrbitControls, type OrbitState } from "./orbit-controls";
import { clamp } from "../lib/math";

/** The floor grid extends this share of the lattice edge beyond each side, in whole cells. */
const FLOOR_MARGIN = 0.75;
/** Fog: the share of the view depth (camera distance plus lattice edge) over which it builds up. */
const FOG_DEPTH = 0.55;
/** Tone-mapping exposure, and the strength of the soft room reflections on glossy voxels. */
const EXPOSURE = 0.95,
    ENV_INTENSITY = 0.12;
/** Darkening of a cell by how many of its 26 neighbours are occupied (creases read deeper). */
const BURIED_SHADE = 0.32;
/** Birth / death transition: duration, and above how many changing cells it is skipped. */
const TRANSITION_MS = 140,
    TRANSITION_MAX = 20000;
/**
 * Shadows: the key light's direction and the light-space margin around the lattice's bounding
 * sphere (a cube of edge n has radius n·√3/2) that the shadow camera covers.
 */
const KEY_DIRECTION = new THREE.Vector3(25, 35, 20).normalize(),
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
    /** Finest cell LOD index the tier allows (lodGeometry holds micro-voxel detail 1..3). */
    private maxLod: number;
    /** Triangles in one cell at each LOD. */
    private lodTris: number[] = [];
    private envMap: THREE.Texture;
    private floorSize = 0;
    /** The generation last drawn, to animate only a single forward step. */
    private generation = -1;
    private updatedAt = 0;
    /** Instances of live (current) cells; dying cells are appended after them during a transition. */
    private liveCount = 0;
    /** Transitioning instances, flattened as [instance, x, y, z, grows (1) or shrinks (0)]. */
    private moving: number[] = [];
    private transitionAt = 0;
    private transitionMs = TRANSITION_MS;

    /** Create the scene, voxel meshes, lighting, controls, and resize observer, sized to the tier. */
    constructor(
        host: HTMLElement,
        private readonly tier: TierSettings
    ) {
        this.canvas = document.createElement("canvas");
        this.canvas.className = "world-canvas";
        host.append(this.canvas);
        // No canvas MSAA: the composer draws the scene off-screen, so antialiasing lives on its target.
        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: false,
            alpha: false,
            powerPreference: "high-performance",
        });
        // Shadows only change with the cells (the light is fixed to the lattice), so the map is
        // redrawn on update() rather than every frame.
        this.renderer.shadowMap.enabled = tier.shadowMap > 0;
        this.renderer.shadowMap.autoUpdate = false;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.composer = new EffectComposer(this.renderer);
        this.composer.renderTarget1.samples = this.composer.renderTarget2.samples = tier.msaa;
        this.composer.addPass(new RenderPass(this.scene, this.camera));
        if (tier.bloom)
            this.composer.addPass(
                new UnrealBloomPass(new THREE.Vector2(), BLOOM_STRENGTH, BLOOM_RADIUS, BLOOM_THRESHOLD)
            );
        // Tone mapping and the sRGB conversion happen once, in the final OutputPass.
        this.composer.addPass(new OutputPass());
        this.renderer.toneMapping = THREE.NeutralToneMapping;
        this.renderer.toneMappingExposure = EXPOSURE;
        this.renderer.setClearColor(0x0b1725);
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        // Soft room reflections, so glossy voxels show highlights beyond the three lights.
        const pmrem = new THREE.PMREMGenerator(this.renderer),
            room = new RoomEnvironment();
        this.envMap = pmrem.fromScene(room, 0.04).texture;
        room.dispose();
        pmrem.dispose();
        this.scene.environment = this.envMap;
        this.scene.environmentIntensity = ENV_INTENSITY;
        this.scene.background = new THREE.Color(0x0b1725);
        this.scene.fog = new THREE.FogExp2(0x0b1725, 0.008);
        // Dim sky fill, so cells read by the shadows they cast on each other; a lighter ground bounce
        // keeps undersides green rather than black.
        this.scene.add(new THREE.HemisphereLight(0xcceaff, 0xa2b4c6, 0.35));
        const key = new THREE.DirectionalLight(0xffe4bd, 4);
        key.castShadow = tier.shadowMap > 0;
        key.shadow.mapSize.set(tier.shadowMap, tier.shadowMap);
        key.shadow.radius = tier.softShadows ? 2.5 : 1;
        this.key = key;
        this.scene.add(key);
        const rim = new THREE.DirectionalLight(0x56a9ff, 1);
        rim.position.set(-24, 12, -20);
        this.scene.add(rim);
        const boxes: Box[] = [[0, 0, 0, 1, 1, 1, 0xffffff]];
        this.maxLod = clamp(Math.round(tier.sub), 1, 3) - 1;
        for (let detail = 1; detail <= this.maxLod + 1; detail++) {
            setVoxelDetail(detail);
            this.lodGeometry.push(faceGeometry(voxelFaces(boxes).solid, 1));
        }
        this.lodTris = this.lodGeometry.map((g) => g.attributes.position.count / 3);
        this.max = 64 ** 3;
        this.cellIndices = new Int32Array(this.max);
        this.mesh = new THREE.InstancedMesh(this.lodGeometry[0], SOLID, this.max);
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
        this.decayMesh = new THREE.InstancedMesh(this.lodGeometry[0], glowMat, this.max);
        this.decayMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.decayMesh.count = 0;
        // A translucent halo, not matter: it neither casts nor receives shadows.
        this.decayMesh.castShadow = false;
        this.decayMesh.frustumCulled = false;
        this.scene.add(this.decayMesh);
        this.shadowPlane = new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.5 })
        );
        this.shadowPlane.rotation.x = -Math.PI / 2;
        this.shadowPlane.receiveShadow = true;
        this.shadowPlane.visible = tier.shadowMap > 0;
        this.scene.add(this.shadowPlane);
        this.grid = new THREE.GridHelper(1, 1);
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

    /**
     * Rebuild instance transforms and colors from the current lattice buffer. Fully enclosed cells
     * are skipped (they can't be seen or change a shadow); cells darken by how buried they are,
     * decaying cells fade and shrink with age, and a single forward generation animates births and
     * deaths.
     */
    update(cells: Uint8Array, n: number, spatial = false, generation = -1) {
        const now = performance.now(),
            prev = this.states;
        const animate =
            generation === this.generation + 1 &&
            n === this.size &&
            spatial === this.spatial &&
            prev.length === cells.length;
        this.transitionMs = Math.min(TRANSITION_MS, 0.8 * (now - this.updatedAt));
        this.updatedAt = now;
        this.generation = generation;
        this.states = cells;
        this.size = n;
        this.spatial = spatial;
        if (n !== this.floorSize) this.fitFloor(n);
        this.fitShadow(n);
        let maxState = 2;
        if (!spatial) for (const s of cells) if (s > maxState) maxState = s;
        const offset = (n - 1) / 2,
            heightScale = 1 / Math.max(1, n - 1);

        /** The lattice state at a coordinate; 0 outside the bounds. */
        const at = (x: number, y: number, z: number) =>
            x < 0 || y < 0 || z < 0 || x >= n || y >= n || z >= n ? 0 : cells[x + n * (y + n * z)];
        let count = 0,
            glowCount = 0;
        this.moving.length = 0;
        for (let z = 0; z < n; z++)
            for (let y = 0; y < n; y++)
                for (let x = 0; x < n; x++) {
                    const i = x + n * (y + n * z),
                        s = cells[i];
                    if (!s) continue;
                    if (
                        at(x + 1, y, z) &&
                        at(x - 1, y, z) &&
                        at(x, y + 1, z) &&
                        at(x, y - 1, z) &&
                        at(x, y, z + 1) &&
                        at(x, y, z - 1)
                    )
                        continue;
                    let around = 0;
                    for (let dz = -1; dz <= 1; dz++)
                        for (let dy = -1; dy <= 1; dy++)
                            for (let dx = -1; dx <= 1; dx++)
                                if ((dx || dy || dz) && at(x + dx, y + dy, z + dz)) around++;
                    // Decay age: 1 just after dying, 0 at the last decay state.
                    const decaying = s > 1 && !spatial,
                        age = decaying ? (s - 2) / Math.max(1, maxState - 2) : 1;
                    const scale = s > 1 ? (spatial ? 0.88 : 0.66 + 0.22 * age) : 1;
                    this.dummy.position.set(x - offset, y - offset, z - offset);
                    this.dummy.scale.setScalar(scale);
                    this.dummy.updateMatrix();
                    this.mesh.setMatrixAt(count, this.dummy.matrix);
                    this.cellIndices[count] = i;
                    if (animate && s === 1 && prev[i] !== 1)
                        this.moving.push(count, x - offset, y - offset, z - offset, 1);
                    const color = this.palette[spatial ? Math.min(s - 1, this.palette.length - 1) : s > 1 ? 3 : 0];
                    const tone =
                        (0.82 + 0.14 * y * heightScale + 0.28 * voxelHash(x, y, z)) *
                        (1 - (BURIED_SHADE * around) / 26) *
                        (decaying ? 0.45 + 0.55 * age : 1);
                    this.color.setHex(color).multiplyScalar(tone);
                    this.mesh.setColorAt(count, this.color);
                    count++;
                    if (decaying) {
                        this.dummy.scale.setScalar(scale * 1.27);
                        this.dummy.updateMatrix();
                        this.decayMesh.setMatrixAt(glowCount, this.dummy.matrix);
                        this.color.setHex(this.palette[4] ?? 0xffc078).multiplyScalar(0.4 + 0.6 * age);
                        this.decayMesh.setColorAt(glowCount, this.color);
                        glowCount++;
                    }
                }
        this.liveCount = count;
        // Cells alive last generation and empty now shrink away as extra, unpickable instances.
        if (animate)
            for (let i = 0; i < cells.length && count < this.max; i++) {
                if (prev[i] !== 1 || cells[i]) continue;
                const x = i % n,
                    y = Math.floor(i / n) % n,
                    z = Math.floor(i / (n * n));
                this.cellIndices[count] = -1;
                this.color.setHex(this.palette[0]).multiplyScalar(0.82 + 0.14 * y * heightScale);
                this.mesh.setColorAt(count, this.color);
                this.moving.push(count++, x - offset, y - offset, z - offset, 0);
            }
        if (this.moving.length / 5 > TRANSITION_MAX || this.transitionMs < 30) {
            // Too many changes, or generations too fast to see: draw the new generation directly.
            for (let k = 0; k < this.moving.length; k += 5) if (!this.moving[k + 4]) count--;
            this.moving.length = 0;
        }
        this.transitionAt = now;
        this.mesh.count = count;
        if (this.moving.length) this.animateTransition(now);
        this.mesh.instanceMatrix.needsUpdate = true;
        if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
        this.decayMesh.count = glowCount;
        this.decayMesh.instanceMatrix.needsUpdate = true;
        if (this.decayMesh.instanceColor) this.decayMesh.instanceColor.needsUpdate = true;
        this.renderer.shadowMap.needsUpdate = true;
    }

    /** Select a detail level for the current camera distance and render the scene. */
    render() {
        this.updateCamera();
        const radius = this.controls.radius;
        let lod = Math.min(radius > 105 ? 0 : radius > 48 ? 1 : 2, this.maxLod);
        // Big lattices step down a level of detail to stay within the tier's triangle budget.
        while (lod > 0 && this.mesh.count * this.lodTris[lod] > this.tier.triBudget) lod--;
        if (this.moving.length) this.animateTransition(performance.now());
        // Fog scales with the view depth, so any lattice size fades at the back by a similar share.
        (this.scene.fog as THREE.FogExp2).density = FOG_DEPTH / (radius + Math.max(this.size, 12));
        if (lod !== this.activeLod) {
            this.mesh.geometry = this.lodGeometry[lod];
            this.decayMesh.geometry = this.lodGeometry[lod];
            this.activeLod = lod;
            this.renderer.shadowMap.needsUpdate = true;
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

    /** Resize the drawing buffer within the tier's pixel-ratio cap and budget, and update the camera. */
    resize = () => {
        const w = this.canvas.clientWidth || innerWidth,
            h = this.canvas.clientHeight || innerHeight;
        const dpr = Math.max(
            0.5,
            Math.min(devicePixelRatio || 1, this.tier.dprCap, Math.sqrt(this.tier.maxPixels / (w * h)))
        );
        this.renderer.setPixelRatio(dpr);
        this.composer.setPixelRatio(dpr);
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
        this.envMap.dispose();
        this.grid.geometry.dispose();
        (this.grid.material as THREE.Material).dispose();
        this.shadowPlane.geometry.dispose();
        this.shadowPlane.material.dispose();
        for (const g of this.lodGeometry) g.dispose();
    }

    /** Animate births (growing in) and deaths (shrinking away); the last frame drops the dying instances. */
    private animateTransition(now: number) {
        const t = clamp((now - this.transitionAt) / this.transitionMs, 0, 1),
            eased = 1 - (1 - t) * (1 - t),
            m = this.moving;
        for (let k = 0; k < m.length; k += 5) {
            this.dummy.position.set(m[k + 1], m[k + 2], m[k + 3]);
            this.dummy.scale.setScalar(Math.max(m[k + 4] ? 0.45 + 0.55 * eased : 1 - eased, 1e-4));
            this.dummy.updateMatrix();
            this.mesh.setMatrixAt(m[k], this.dummy.matrix);
        }
        this.mesh.instanceMatrix.needsUpdate = true;
        if (t < 1) return;
        this.moving.length = 0;
        this.mesh.count = this.liveCount;
        this.renderer.shadowMap.needsUpdate = true;
    }

    /** Rebuild the floor grid with one line per cell boundary, and size the shadow floor to match. */
    private fitFloor(n: number) {
        this.floorSize = n;
        const cells = n + 2 * Math.round(n * FLOOR_MARGIN);
        this.scene.remove(this.grid);
        this.grid.geometry.dispose();
        (this.grid.material as THREE.Material).dispose();
        this.grid = new THREE.GridHelper(cells, cells, 0x2e4960, 0x1c3144);
        // n is even (the size slider steps by 4), so lines fall on cell faces at -n/2 + k.
        this.grid.position.y = -n / 2 - 0.02;
        this.scene.add(this.grid);
        this.shadowPlane.scale.set(cells, cells, 1);
        this.shadowPlane.position.y = this.grid.position.y - 0.02;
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
        const texel = (2 * radius) / (this.tier.shadowMap || 1);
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
        const index =
            hit?.instanceId !== undefined && hit.instanceId < this.liveCount ? this.cellIndices[hit.instanceId] : -1;
        if (index >= 0) this.onCellClick(index);
    }
}
