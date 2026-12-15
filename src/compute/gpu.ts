/**
 * WebGPU compute backend.
 *
 * Purpose
 *   Evaluate supported Life generations on the GPU while keeping CPU state authoritative.
 *
 * Usage
 *   Created by app.ts; optional GPU failures leave the CPU engine available.
 *
 * Highlights
 *   - Readback keeps rendering, seed export, and simulation state on the same CPU buffer.
 *
 * See also: ../sim/rules.ts, ../sim/life.ts, ../state/simulation-session.ts.
 */
import type { EngineConfig } from "../sim/rules";

export class WebGPUAutomata {
    private device: any;
    private pipeline: any;
    private buffers: any[] = [];
    private size = 0;

    /** Wrap an already-created WebGPU device. */
    private constructor(device: any) {
        this.device = device;
    }

    /** Request a WebGPU device and build the Life compute pipeline when supported. */
    static async create(): Promise<WebGPUAutomata | null> {
        const gpu = (navigator as any).gpu;
        if (!gpu) return null;
        try {
            // Chrome ignores powerPreference on Windows and warns about it (crbug.com/369219127); elsewhere
            // (dual-GPU Macs) it still picks the faster GPU.
            const windows = /Windows/.test(navigator.userAgent);
            const adapter = await gpu.requestAdapter(windows ? undefined : { powerPreference: "high-performance" });
            if (!adapter) return null;
            const device = await adapter.requestDevice();
            const backend = new WebGPUAutomata(device);
            backend.pipeline = device.createComputePipeline({
                layout: "auto",
                compute: { module: device.createShaderModule({ code: WGSL }), entryPoint: "main" },
            });
            return backend;
        } catch {
            return null;
        }
    }

    /** Run one Life generation on the GPU and read the resulting lattice back to the CPU. */
    async step(cells: Uint8Array, cfg: EngineConfig): Promise<Uint8Array> {
        const n = cfg.size,
            bytes = cells.length * 4;
        if (this.size !== n) {
            this.disposeBuffers();
            this.size = n;
        }
        const usage = (globalThis as any).GPUBufferUsage;
        if (!this.buffers.length) {
            this.buffers = [
                this.device.createBuffer({ size: bytes, usage: usage.STORAGE | usage.COPY_DST }),
                this.device.createBuffer({ size: bytes, usage: usage.STORAGE | usage.COPY_SRC }),
                this.device.createBuffer({ size: 64, usage: usage.UNIFORM | usage.COPY_DST }),
                this.device.createBuffer({ size: bytes, usage: usage.MAP_READ | usage.COPY_DST }),
            ];
        }
        const [input, output, uniform, readback] = this.buffers;
        this.device.queue.writeBuffer(input, 0, Uint32Array.from(cells));

        /** Encode neighbor counts as a bit mask consumed by the shader. */
        const bits = (values: number[]) => values.reduce((v, x) => v | (1 << x), 0) >>> 0;
        const params = new ArrayBuffer(32),
            view = new DataView(params);
        view.setUint32(0, n, true);
        view.setUint32(4, cfg.rule.states, true);
        view.setUint32(8, bits(cfg.rule.birth), true);
        view.setUint32(12, bits(cfg.rule.survive), true);
        view.setUint32(16, cfg.neighbourhood === "moore" ? 1 : 0, true);
        view.setUint32(20, cfg.boundary === "wrap" ? 1 : 0, true);
        this.device.queue.writeBuffer(uniform, 0, params);
        const bind = this.device.createBindGroup({
            layout: this.pipeline.getBindGroupLayout(0),
            entries: [
                { binding: 0, resource: { buffer: input } },
                { binding: 1, resource: { buffer: output } },
                { binding: 2, resource: { buffer: uniform } },
            ],
        });
        const encoder = this.device.createCommandEncoder();
        const pass = encoder.beginComputePass();
        pass.setPipeline(this.pipeline);
        pass.setBindGroup(0, bind);
        pass.dispatchWorkgroups(Math.ceil(n / 4), Math.ceil(n / 4), Math.ceil(n / 4));
        pass.end();
        encoder.copyBufferToBuffer(output, 0, readback, 0, bytes);
        this.device.queue.submit([encoder.finish()]);
        await readback.mapAsync((globalThis as any).GPUMapMode.READ);
        const raw = new Uint32Array(readback.getMappedRange().slice(0));
        readback.unmap();
        return Uint8Array.from(raw);
    }

    /** Release reusable buffers and destroy the WebGPU device. */
    dispose() {
        this.disposeBuffers();
        this.device?.destroy?.();
    }

    /** Destroy any allocated compute and readback buffers. */
    private disposeBuffers() {
        for (const b of this.buffers) b.destroy();
        this.buffers = [];
    }
}

const WGSL = /* wgsl */ `
struct Params {
    n: u32,
    states: u32,
    birth: u32,
    survive: u32,
    moore: u32,
    wrap: u32,
    _a: u32,
    _b: u32,
};

@group(0) @binding(0) var<storage, read> src: array<u32>;
@group(0) @binding(1) var<storage, read_write> dst: array<u32>;
@group(0) @binding(2) var<uniform> p: Params;

fn idx(x: u32, y: u32, z: u32) -> u32 {
    return x + p.n * (y + p.n * z);
}

@compute @workgroup_size(4, 4, 4)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
    let n = p.n;
    let x = id.x;
    let y = id.y;
    let z = id.z;
    if (x >= n || y >= n || z >= n) {
        return;
    }
    let i = idx(x, y, z);
    let state = src[i];

    // Refractory decay counts down to empty; decaying cells are never reborn.
    if (state > 2u) {
        dst[i] = state - 1u;
        return;
    }
    if (state == 2u) {
        dst[i] = 0u;
        return;
    }

    var count = 0u;
    for (var dz: i32 = -1; dz <= 1; dz++) {
        for (var dy: i32 = -1; dy <= 1; dy++) {
            for (var dx: i32 = -1; dx <= 1; dx++) {
                if (dx == 0 && dy == 0 && dz == 0) {
                    continue;
                }
                // Von Neumann: the six face neighbours only.
                if (p.moore == 0u && abs(dx) + abs(dy) + abs(dz) != 1) {
                    continue;
                }
                var X = i32(x) + dx;
                var Y = i32(y) + dy;
                var Z = i32(z) + dz;
                if (p.wrap == 1u) {
                    X = (X + i32(n)) % i32(n);
                    Y = (Y + i32(n)) % i32(n);
                    Z = (Z + i32(n)) % i32(n);
                }
                if (X >= 0 && Y >= 0 && Z >= 0 && X < i32(n) && Y < i32(n) && Z < i32(n)) {
                    if (src[idx(u32(X), u32(Y), u32(Z))] == 1u) {
                        count++;
                    }
                }
            }
        }
    }

    // birth and survive are bit masks: bit k set means k live neighbours qualify.
    if (state == 1u) {
        if ((p.survive & (1u << count)) != 0u) {
            dst[i] = 1u;
        } else {
            dst[i] = select(0u, p.states - 1u, p.states > 2u);
        }
    } else {
        dst[i] = select(0u, 1u, (p.birth & (1u << count)) != 0u);
    }
}
`;
