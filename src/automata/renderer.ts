import * as THREE from "three";
import { voxelFaces, faceGeometry, setVoxelDetail, SOLID } from "../render/voxel";
import { EMBER, ICE, LEAF } from "../core/colors";
import { BIOME_PALETTES } from "../core/palette";

const meadow = BIOME_PALETTES.meadow,
    dunes = BIOME_PALETTES.dunes,
    frost = BIOME_PALETTES.frost,
    ember = BIOME_PALETTES.ember;
const PALETTES: Record<string, number[]> = {
    Automata: [LEAF, 0x5aae3e, 0x3a7f45, 0xc8a878, 0x8c8478, 0x6ebd79, 0x9bd8e8, 0xff713e],
    Meadow: [meadow.low, meadow.high, meadow.sand, meadow.rock, meadow.sea, 0x75b86c, 0x9bd8e8, 0xff713e],
    Ocean: [0x38bde8, 0x2476c5, 0x73e0e8, 0x174b87, 0xa3f4ff, 0x69c6a5, 0xb5e8ff, 0xff8b54],
    Dunes: [dunes.low, dunes.high, dunes.sand, dunes.rock, dunes.sea, 0x9aa75d, 0xe8d39b, 0xe66d35],
    Ember: [EMBER, ember.low, ember.high, ember.rock, 0xffe08a, 0x8eaf70, 0xffd28b, 0xff552e],
    Frost: [ICE, frost.low, frost.high, frost.rock, frost.sea, 0x7fb8a2, 0xd5f4ff, 0xff8c72],
    Spectrum: [0x7ce7d3, 0x79a9ff, 0xe38aff, 0xffb86b, 0xf7e77d, 0x70d6a3, 0xa8e4ff, 0xff695e],
    Monochrome: [0xf4f4f4, 0xbfc7d5, 0x8993a5, 0x586273, 0xdde3ed, 0xa8b4aa, 0xe0e7ef, 0x777777],
};
export class AutomataRenderer {
    readonly scene = new THREE.Scene();
    readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1000);
    readonly renderer: THREE.WebGLRenderer;
    onCellClick: ((index: number) => void) | null = null;
    readonly controls: {
        target: THREE.Vector3;
        dragging: boolean;
        x: number;
        y: number;
        theta: number;
        phi: number;
        radius: number;
    } = { target: new THREE.Vector3(), dragging: false, x: 0, y: 0, theta: 0.72, phi: 1.0, radius: 44 };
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
    private palette = PALETTES["Automata"];
    private states: Uint8Array = new Uint8Array();
    private size = 0;
    private spatial = false;
    private canvas: HTMLCanvasElement;
    private grid: THREE.GridHelper;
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
        this.renderer.setClearColor(0x0b1725);
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.scene.background = new THREE.Color(0x0b1725);
        this.scene.fog = new THREE.FogExp2(0x0b1725, 0.008);
        this.scene.add(new THREE.HemisphereLight(0xcceaff, 0x263445, 2.0));
        const key = new THREE.DirectionalLight(0xffe4bd, 2.8);
        key.position.set(25, 35, 20);
        this.scene.add(key);
        const rim = new THREE.DirectionalLight(0x56a9ff, 1.2);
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
        this.mesh.frustumCulled = false;
        this.scene.add(this.mesh);
        const glowMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.34,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
        });
        this.decayMesh = new THREE.InstancedMesh(this.lodGeometry[1], glowMat, this.max);
        this.decayMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.decayMesh.count = 0;
        this.decayMesh.frustumCulled = false;
        this.scene.add(this.decayMesh);
        this.grid = new THREE.GridHelper(120, 60, 0x34516a, 0x20364a);
        this.scene.add(this.grid);
        this.camera.position.set(25, 25, 34);
        this.bindControls();
        this.resize();
        window.addEventListener("resize", this.resize);
    }
    setPalette(name: string) {
        this.palette = PALETTES[name] ?? PALETTES["Automata"];
        this.update(this.states, this.size);
    }
    getPaletteNames() {
        return Object.keys(PALETTES);
    }
    update(cells: Uint8Array, n: number, spatial = false) {
        this.states = cells;
        this.size = n;
        this.spatial = spatial;
        this.grid.position.y = -n / 2 - 0.6;
        this.grid.scale.setScalar(n / 48);
        let count = 0;
        const offset = (n - 1) / 2;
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
                    const color =
                        this.palette[
                            spatial
                                ? Math.min(s - 1, this.palette.length - 1)
                                : s > 1
                                  ? 3
                                  : (x * 7 + y * 11 + z * 13) % this.palette.length
                        ];
                    this.color.setHex(color);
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
    render() {
        this.updateCamera();
        const radius = this.controls.radius;
        const lod = radius > 105 ? 0 : radius > 48 ? 1 : 2;
        if (lod !== this.activeLod) {
            this.mesh.geometry = this.lodGeometry[lod];
            this.decayMesh.geometry = this.lodGeometry[lod];
            this.activeLod = lod;
        }
        this.renderer.render(this.scene, this.camera);
    }
    resize = () => {
        const w = this.canvas.clientWidth || innerWidth,
            h = this.canvas.clientHeight || innerHeight;
        this.renderer.setSize(w, h, false);
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
    };
    dispose() {
        window.removeEventListener("resize", this.resize);
        this.renderer.dispose();
        (this.decayMesh.material as THREE.Material).dispose();
        for (const g of this.lodGeometry) g.dispose();
    }
    private updateCamera() {
        const c = this.controls;
        const p = Math.max(0.12, Math.min(Math.PI - 0.12, c.phi));
        this.camera.position.set(
            c.target.x + c.radius * Math.sin(p) * Math.sin(c.theta),
            c.target.y + c.radius * Math.cos(p),
            c.target.z + c.radius * Math.sin(p) * Math.cos(c.theta)
        );
        this.camera.lookAt(c.target);
    }
    private bindControls() {
        const el = this.canvas;
        let startX = 0,
            startY = 0,
            moved = false;
        el.addEventListener("pointerdown", (e) => {
            this.controls.dragging = true;
            this.controls.x = e.clientX;
            this.controls.y = e.clientY;
            startX = e.clientX;
            startY = e.clientY;
            moved = false;
            el.setPointerCapture(e.pointerId);
        });
        el.addEventListener("pointermove", (e) => {
            if (!this.controls.dragging) return;
            const dx = e.clientX - this.controls.x,
                dy = e.clientY - this.controls.y;
            if (Math.hypot(e.clientX - startX, e.clientY - startY) > 4) moved = true;
            this.controls.x = e.clientX;
            this.controls.y = e.clientY;
            this.controls.theta -= dx * 0.006;
            this.controls.phi = Math.max(0.12, Math.min(Math.PI - 0.12, this.controls.phi + dy * 0.006));
        });
        el.addEventListener("pointerup", (e) => {
            this.controls.dragging = false;
            if (moved || !this.onCellClick) return;
            const r = el.getBoundingClientRect();
            this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
            this.updateCamera();
            this.raycaster.setFromCamera(this.pointer, this.camera);
            const hit = this.raycaster.intersectObject(this.mesh, false)[0];
            if (hit?.instanceId !== undefined) this.onCellClick(this.cellIndices[hit.instanceId]);
        });
        el.addEventListener("pointercancel", () => (this.controls.dragging = false));
        el.addEventListener(
            "wheel",
            (e) => {
                this.controls.radius = Math.max(8, Math.min(240, this.controls.radius * Math.exp(e.deltaY * 0.001)));
            },
            { passive: true }
        );
    }
}
