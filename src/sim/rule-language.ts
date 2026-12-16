/**
 * Safe spatial-rule parser and compiler.
 *
 * Purpose
 *   Turn the small declarative rule language into typed statements without evaluating JavaScript.
 *
 * Usage
 *   Called by app.ts when compiling the editable rule program or loading a seed.
 *
 * Highlights
 *   - Every statement is parsed from a fixed grammar and validated against known materials.
 *
 * See also: advanced-spatial.ts, rules.ts.
 */
import type { Rule } from "./rules";

/** Small, deterministic SpaceTode-inspired rule DSL. It deliberately avoids eval/code execution.
 * Syntax: rule name; birth life 5,6; survive life 4,5; convert water to algae when life >= 3;
 * decay algae when life < 2; every statement is one line and comments start with #. */
export type RuleStatement =
    | { kind: "birth" | "survive"; material: string; counts: number[] }
    | { kind: "convert"; from: string; to: string; material: string; op: ">=" | ">" | "=" | "<=" | "<"; count: number }
    | { kind: "decay"; material: string; catalyst: string; op: ">=" | ">" | "=" | "<=" | "<"; count: number };

export interface Program {
    name: string;
    statements: RuleStatement[];
    source: string;
}
const MATERIALS = new Set(["life", "algae", "sand", "water", "stone", "air", "crystal", "fire", "ash"]);

/** Parse and validate the line-oriented spatial rule language. */
export function parseRuleProgram(source: string): Program {
    const statements: RuleStatement[] = [];
    let name = "Custom spatial rules";
    for (const [i, raw] of source.split(/\r?\n/).entries()) {
        const line = raw.replace(/#.*$/, "").trim();
        if (!line) continue;
        let m: RegExpExecArray | null;
        if ((m = /^rule\s+([\w -]{1,48})$/i.exec(line))) {
            name = m[1].trim();
            continue;
        }
        if ((m = /^(birth|survive)\s+(\w+)\s+([\d, ]+)$/i.exec(line))) {
            const material = m[2].toLowerCase(),
                counts = [...new Set(m[3].split(",").map(Number))];
            if (!MATERIALS.has(material) || counts.some((n) => !Number.isInteger(n) || n < 0 || n > 6))
                throw new Error(`Line ${i + 1}: invalid material or neighbour count.`);
            statements.push({ kind: m[1].toLowerCase() as "birth" | "survive", material, counts });
            continue;
        }
        if ((m = /^convert\s+(\w+)\s+to\s+(\w+)\s+when\s+(\w+)\s*(>=|>|=|<=|<)\s*(\d+)$/i.exec(line))) {
            const [, from, to, material, op, count] = m;
            if (![from, to, material].every((v) => MATERIALS.has(v.toLowerCase())) || Number(count) > 6)
                throw new Error(`Line ${i + 1}: invalid conversion.`);
            statements.push({
                kind: "convert",
                from: from.toLowerCase(),
                to: to.toLowerCase(),
                material: material.toLowerCase(),
                op: op as ">=" | ">" | "=" | "<=" | "<",
                count: Number(count),
            });
            continue;
        }
        if ((m = /^decay\s+(\w+)\s+when\s+(\w+)\s*(>=|>|=|<=|<)\s*(\d+)$/i.exec(line))) {
            if (!MATERIALS.has(m[1].toLowerCase()) || !MATERIALS.has(m[2].toLowerCase()) || Number(m[4]) > 6)
                throw new Error(`Line ${i + 1}: invalid decay statement.`);
            statements.push({
                kind: "decay",
                material: m[1].toLowerCase(),
                catalyst: m[2].toLowerCase(),
                op: m[3] as ">=" | ">" | "=" | "<=" | "<",
                count: Number(m[4]),
            });
            continue;
        }
        throw new Error(`Line ${i + 1}: unrecognised statement.`);
    }
    if (!statements.length) throw new Error("The rule program contains no statements.");
    return { name, statements, source };
}

/** The sample program the panel's Example button restores: life colonises water as algae. */
export const EXAMPLE_PROGRAM = [
    "# Reef ecosystem: life colonises water and slowly becomes algae",
    "rule Reef Garden",
    "birth life 5,6",
    "survive life 4,5,6",
    "convert water to algae when life >= 3",
    "decay algae when life < 2",
].join("\n");

/** Derive the classic Life rule fields from a compiled spatial program. */
export function toLifeRule(program: Program): Rule {
    const birth = program.statements.find((s) => s.kind === "birth" && s.material === "life");
    const survive = program.statements.find((s) => s.kind === "survive" && s.material === "life");
    return {
        name: program.name,
        birth: birth?.kind === "birth" ? birth.counts : [5, 6],
        survive: survive?.kind === "survive" ? survive.counts : [4, 5, 6],
        states: 2,
        description: `Compiled from ${program.statements.length} spatial statements.`,
    };
}
