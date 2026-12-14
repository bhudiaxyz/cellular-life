/**
 * check — deterministic headless checks for the cellular automata app. `npm run check`.
 *
 * Purpose
 *   Exercise the pure simulation, rule, seed, difficulty and GPU-tier modules without a browser.
 *
 * See also: src/automata/, src/core/, scripts/ts-resolve.mjs.
 */
import { ChunkedVoxelWorld } from "../src/automata/chunked-world.ts";
import { step, stepSpatial, makeSeed, index3, importSeed } from "../src/automata/engine.ts";
import { stepProgram } from "../src/automata/advanced-spatial.ts";
import { parseRuleProgram, EXAMPLE_PROGRAM, toLifeRule } from "../src/automata/rule-language.ts";
import { MATERIAL_ID } from "../src/automata/reactions.ts";
import { tickChunkedWorld } from "../src/automata/world-simulation.ts";
import { lifeStep, LIFE_N, PULSAR } from "../src/core/life.ts";
import { classifyGpu, TIER_SETTINGS } from "../src/render/tier.ts";
import { dailyN, difficulty, scoreFor, starsFor, todaySeed, worldSize } from "../src/core/difficulty.ts";

let failed = 0;
function ok(condition: unknown, message: string) {
    if (!condition) {
        failed++;
        console.error("FAIL", message);
    }
}

const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);
const count = (cells: Uint8Array, state: number) => cells.reduce((n, value) => n + Number(value === state), 0);

// The splash oscillator returns to its seed after two generations.
const nextPulsar = lifeStep(PULSAR, LIFE_N);
ok(
    count(PULSAR, 1) === 24 && !same(nextPulsar, PULSAR) && same(lifeStep(nextPulsar, LIFE_N), PULSAR),
    "life: the pulsar has period two"
);

// Seed generation and import validation.
ok(same(makeSeed(8, "random", 0.3, 42), makeSeed(8, "random", 0.3, 42)), "seed: a fixed seed is deterministic");
const seed = makeSeed(8, "sphere", 0.22, 42);
ok(
    importSeed({ version: 1, size: 8, cells: Array.from(seed), rule: "Amoeba" }).cells.length === 8 ** 3,
    "seed: valid export imports"
);
let invalidSeedRejected = false;
try {
    importSeed({ version: 1, size: 8, cells: [9], rule: "Amoeba" });
} catch {
    invalidSeedRejected = true;
}
ok(invalidSeedRejected, "seed: invalid cell states are rejected");

// A dead cell with five Moore neighbours is born; the input generation stays untouched.
{
    const cells = new Uint8Array(3 ** 3);
    const center = index3(1, 1, 1, 3);
    for (const [x, y, z] of [
        [0, 1, 1],
        [2, 1, 1],
        [1, 0, 1],
        [1, 2, 1],
        [1, 1, 0],
    ])
        cells[index3(x, y, z, 3)] = 1;
    const out = step(cells, {
        size: 3,
        rule: { name: "B5/S45", birth: [5], survive: [4, 5], states: 2, description: "" },
        neighbourhood: "moore",
        boundary: "dead",
    });
    ok(out[center] === 1 && cells[center] === 0, "engine: birth uses a synchronous source generation");
}

// Wrapping allows a boundary cell to see the opposite side.
{
    const cells = new Uint8Array(3 ** 3);
    cells[index3(0, 1, 1, 3)] = 1;
    const rule = { name: "B1/S", birth: [1], survive: [], states: 2, description: "" };
    const cfg = { size: 3, rule, neighbourhood: "von-neumann" as const, boundary: "dead" as const };
    const dead = step(cells, cfg);
    const wrapped = step(cells, { ...cfg, boundary: "wrap" });
    ok(dead[index3(2, 1, 1, 3)] === 0 && wrapped[index3(2, 1, 1, 3)] === 1, "engine: boundary mode controls wrapping");
}

// Spatial sand falls one cell, conserving its material.
{
    const cells = new Uint8Array(4 ** 3);
    cells[index3(1, 2, 1, 4)] = MATERIAL_ID.sand;
    const out = stepSpatial(cells, 4);
    ok(
        out[index3(1, 1, 1, 4)] === MATERIAL_ID.sand && count(out, MATERIAL_ID.sand) === 1,
        "spatial: sand falls one cell"
    );
}

// Parse and execute a local material conversion, and retain the life-rule projection.
{
    const program = parseRuleProgram("rule Reef\nconvert water to algae when life >= 1");
    const cells = new Uint8Array(3 ** 3);
    cells[index3(1, 1, 1, 3)] = MATERIAL_ID.water;
    cells[index3(0, 1, 1, 3)] = MATERIAL_ID.life;
    const out = stepProgram(cells, 3, program);
    ok(out[index3(1, 1, 1, 3)] === MATERIAL_ID.algae, "spatial rules: conversion uses adjacent catalysts");
    ok(
        toLifeRule(parseRuleProgram(EXAMPLE_PROGRAM)).name === "Reef Garden",
        "spatial rules: example parses and compiles"
    );
}

// Sparse chunks preserve signed coordinates through serialization.
{
    const world = new ChunkedVoxelWorld();
    world.set(-1, -16, 16, MATERIAL_ID.sand);
    const copy = ChunkedVoxelWorld.fromJSON(world.toJSON());
    ok(copy.get(-1, -16, 16) === MATERIAL_ID.sand && copy.occupiedCount === 1, "chunks: signed coordinates round-trip");
    copy.set(-1, -16, 16, 0);
    ok(copy.chunkCount === 0, "chunks: empty storage is reclaimed");
}

// Two waters converging on one empty location must not overwrite and destroy one another.
{
    const world = new ChunkedVoxelWorld();
    world.set(1, -1, 0, MATERIAL_ID.stone);
    world.set(0, -1, 1, MATERIAL_ID.stone);
    world.set(-1, 0, 1, MATERIAL_ID.stone);
    world.set(1, 0, 0, MATERIAL_ID.water);
    world.set(0, 0, 1, MATERIAL_ID.water);
    const next = tickChunkedWorld(world, 0, []);
    ok(
        [...next.entries()].filter(([, , , material]) => material === MATERIAL_ID.water).length === 2,
        "chunk simulation: colliding water moves conserve mass"
    );
}

// Difficulty endpoints, daily date stability and score thresholds.
ok(difficulty(0).band === 1 && difficulty(99).t === 1, "difficulty: curve reaches its final band");
ok(
    difficulty(25, 1).band === 4 && difficulty(25, 1).size === difficulty(25).size,
    "difficulty: mode shifts band, not island size"
);
ok(worldSize(0) === 36 && worldSize(99) <= 48, "difficulty: island size stays within its configured range");
ok(todaySeed(new Date(2026, 0, 1)) === todaySeed(new Date(2026, 0, 1)), "daily: date seed is stable");
ok(dailyN(20260101) >= 20 && dailyN(20260101) < 60, "daily: selected world is in its configured range");
ok(
    starsFor({ won: true, time: 20, par: 30, byWonder: false, lost: 0 }) === 3,
    "score: a fast clean win earns three stars"
);
ok(
    scoreFor({ won: false, time: 1, par: 30, byWonder: true, lost: 0, band: 1, era: 2 }) === 0,
    "score: a loss earns no points"
);

// Representative GPU classification and low-tier constraints.
ok(
    classifyGpu({ renderer: "ANGLE (NVIDIA GeForce RTX 3070)", mobile: false, cores: 16 }) === "high",
    "tier: desktop GPU classification"
);
ok(
    classifyGpu({ renderer: "Adreno (TM) 530", mobile: true, cores: 8 }) === "very-low",
    "tier: older mobile GPU classification"
);
ok(
    TIER_SETTINGS["very-low"].sub === 1 && TIER_SETTINGS["very-low"].maxFps === 30,
    "tier: very-low limits rendering cost"
);

if (failed) {
    console.error(`${failed} check(s) failed`);
    process.exit(1);
}
console.log("all checks passed");
