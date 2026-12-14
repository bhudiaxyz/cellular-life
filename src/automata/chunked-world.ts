/** Sparse, signed-coordinate voxel storage. Empty chunks are never allocated and are reclaimed
 * automatically. Coordinates are unbounded integers; chunk payloads are compact Uint8Arrays. */
export const CHUNK_SIZE = 16,
    CHUNK_VOLUME = CHUNK_SIZE ** 3;
type Chunk = Uint8Array;
const floorDiv = (v: number) => Math.floor(v / CHUNK_SIZE),
    mod = (v: number) => ((v % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
export class ChunkedVoxelWorld {
    private chunks = new Map<string, Chunk>();
    get chunkCount() {
        return this.chunks.size;
    }
    get occupiedCount() {
        let n = 0;
        for (const c of this.chunks.values()) for (const v of c) if (v) n++;
        return n;
    }
    get(x: number, y: number, z: number): number {
        const c = this.chunks.get(key(floorDiv(x), floorDiv(y), floorDiv(z)));
        return c?.[mod(x) + CHUNK_SIZE * (mod(y) + CHUNK_SIZE * mod(z))] ?? 0;
    }
    set(x: number, y: number, z: number, value: number): void {
        if (!Number.isInteger(value) || value < 0 || value > 255)
            throw new Error("Voxel material must be an integer from 0 to 255.");
        const cx = floorDiv(x),
            cy = floorDiv(y),
            cz = floorDiv(z),
            k = key(cx, cy, cz),
            i = mod(x) + CHUNK_SIZE * (mod(y) + CHUNK_SIZE * mod(z));
        let c = this.chunks.get(k);
        if (!c && value) {
            c = new Uint8Array(CHUNK_VOLUME);
            this.chunks.set(k, c);
        }
        if (!c) return;
        c[i] = value;
        if (value === 0) {
            let any = false;
            for (const v of c)
                if (v) {
                    any = true;
                    break;
                }
            if (!any) this.chunks.delete(k);
        }
    }
    *entries(): IterableIterator<[number, number, number, number]> {
        for (const [k, c] of this.chunks) {
            const [cx, cy, cz] = k.split(",").map(Number);
            for (let i = 0; i < c.length; i++)
                if (c[i]) {
                    const x = i % CHUNK_SIZE,
                        y = Math.floor(i / CHUNK_SIZE) % CHUNK_SIZE,
                        z = Math.floor(i / (CHUNK_SIZE * CHUNK_SIZE));
                    yield [cx * CHUNK_SIZE + x, cy * CHUNK_SIZE + y, cz * CHUNK_SIZE + z, c[i]];
                }
        }
    }
    clear() {
        this.chunks.clear();
    }
    clone() {
        const w = new ChunkedVoxelWorld();
        for (const [k, c] of this.chunks) w.chunks.set(k, c.slice());
        return w;
    }
    toJSON() {
        return { version: 1, chunkSize: CHUNK_SIZE, voxels: Array.from(this.entries()) };
    }
    static fromJSON(value: unknown) {
        const d = value as { version?: number; chunkSize?: number; voxels?: number[][] };
        if (d?.version !== 1 || d.chunkSize !== CHUNK_SIZE || !Array.isArray(d.voxels))
            throw new Error("Unsupported chunked-world format.");
        const w = new ChunkedVoxelWorld();
        for (const v of d.voxels) {
            if (!Array.isArray(v) || v.length !== 4 || !v.every(Number.isInteger))
                throw new Error("Invalid voxel entry.");
            w.set(v[0], v[1], v[2], v[3]);
        }
        return w;
    }
}
