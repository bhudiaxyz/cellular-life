/**
 * Declarative spatial automaton evaluator.
 *
 * Purpose
 *   Execute compiled material rules against a bounded voxel lattice.
 *
 * Usage
 *   Called by the app session when a spatial rule program is active.
 *
 * Highlights
 *   - Applies conversions and decay from the previous generation before committing results.
 *
 * See also: rule-language.ts, reactions.ts, life.ts.
 */
import type { Program, RuleStatement } from "./rule-language";
import { MATERIAL_ID } from "./reactions";
import { index3 } from "./life";

const OFFSETS: readonly [number, number, number][] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
];

/** Executes declarative local material rules synchronously on a bounded lattice. */
export function stepProgram(cells: Uint8Array, size: number, program: Program): Uint8Array {
    const out = cells.slice(),
        /** Count matching face-adjacent materials in the previous generation. */
        countAt = (x: number, y: number, z: number, material: number) => {
            let n = 0;
            for (const [dx, dy, dz] of OFFSETS) {
                const X = x + dx,
                    Y = y + dy,
                    Z = z + dz;
                if (
                    X >= 0 &&
                    Y >= 0 &&
                    Z >= 0 &&
                    X < size &&
                    Y < size &&
                    Z < size &&
                    cells[index3(X, Y, Z, size)] === material
                )
                    n++;
            }
            return n;
        };

    /** Evaluate one parsed comparison operator. */
    const compare = (a: number, op: string, b: number) =>
        op === ">=" ? a >= b : op === ">" ? a > b : op === "=" ? a === b : op === "<=" ? a <= b : a < b;
    for (let z = 0; z < size; z++)
        for (let y = 0; y < size; y++)
            for (let x = 0; x < size; x++) {
                const i = index3(x, y, z, size),
                    state = cells[i];
                for (const s of program.statements) {
                    if (s.kind === "convert" && state === MATERIAL_ID[s.from as keyof typeof MATERIAL_ID]) {
                        const n = countAt(x, y, z, MATERIAL_ID[s.material as keyof typeof MATERIAL_ID]);
                        if (compare(n, s.op, s.count)) {
                            out[i] = MATERIAL_ID[s.to as keyof typeof MATERIAL_ID];
                            break;
                        }
                    }
                    if (s.kind === "decay" && state === MATERIAL_ID[s.material as keyof typeof MATERIAL_ID]) {
                        const neighbours = countAt(x, y, z, MATERIAL_ID[s.catalyst as keyof typeof MATERIAL_ID]);
                        if (compare(neighbours, s.op, s.count)) out[i] = 0;
                    }
                    if (s.kind === "birth" || s.kind === "survive") {
                        const material = MATERIAL_ID[s.material as keyof typeof MATERIAL_ID],
                            n = countAt(x, y, z, material);
                        if (s.kind === "birth" && state === MATERIAL_ID.air && s.counts.includes(n)) {
                            out[i] = material;
                            break;
                        }
                        if (s.kind === "survive" && state === material) {
                            if (!s.counts.includes(n)) out[i] = 0;
                            break;
                        }
                    }
                }
            }
    return out;
}
