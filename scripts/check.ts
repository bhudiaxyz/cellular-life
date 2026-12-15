/**
 * check — deterministic headless checks for the cellular automata app. `npm run check`.
 *
 * Purpose
 *   Exercise the pure simulation, rule, seed, session and GPU-tier modules without a browser.
 *
 * See also: src/sim/, src/state/, scripts/ts-resolve.mjs.
 */
import { ChunkedVoxelWorld, tickChunkedWorld } from "../src/sim/world.ts";
import { step, index3, generationChange } from "../src/sim/life.ts";
import { stepSpatial } from "../src/sim/spatial.ts";
import { makeSeed, importSeed } from "../src/sim/seeds.ts";
import { stepProgram } from "../src/sim/advanced-spatial.ts";
import { parseRuleProgram, EXAMPLE_PROGRAM, toLifeRule } from "../src/sim/rule-language.ts";
import { MATERIAL_ID } from "../src/sim/reactions.ts";
import { lifeStep, LIFE_N, PULSAR } from "../src/features/splash.ts";
import { SimulationSession } from "../src/state/simulation-session.ts";
import { classifyGpu, TIER_SETTINGS } from "../src/render/tier.ts";

let failed = 0;

/** Record a failed assertion with its message; the run exits non-zero if any fail. */
function ok(condition: unknown, message: string) {
    if (!condition) {
        failed++;
        console.error("FAIL", message);
    }
}

/** Whether two lattice buffers hold identical cell states. */
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Count the cells in a lattice that hold a given state. */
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
    classifyGpu({ renderer: "Adreno (TM) 730", mobile: true, cores: 8 }) === "mobile-high" &&
        classifyGpu({ renderer: "ANGLE (Samsung Xclipse 920)", mobile: true, cores: 8 }) === "mobile-high" &&
        classifyGpu({ renderer: "Apple GPU", mobile: true, cores: 4 }) === "mobile-high",
    "tier: Galaxy S22 (both SoCs) and iPad classification"
);
ok(
    classifyGpu({ renderer: "Mali-G76", mobile: true, cores: 8 }) === "mid" &&
        classifyGpu({ renderer: "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11)", mobile: false, cores: 8 }) ===
            "low",
    "tier: 2019 phone and laptop classification"
);
ok(
    classifyGpu({
        renderer: "ANGLE (Intel, Intel(R) Arc(TM) Pro 140T GPU (32GB) (0x00007D51) Direct3D11 vs_5_0 ps_5_0, D3D11)",
        mobile: false,
        cores: 16,
    }) === "high" && TIER_SETTINGS.low.sub === 3,
    "tier: integrated Arc laptops are high, and micro voxels survive below very-low"
);
ok(
    TIER_SETTINGS["very-low"].sub === 1 &&
        TIER_SETTINGS["very-low"].maxFps === 30 &&
        TIER_SETTINGS["very-low"].shadowMap === 0 &&
        !TIER_SETTINGS["very-low"].bloom,
    "tier: very-low limits rendering cost"
);

// Reset: back to the seed (including cells painted at generation 0) after stepping, and only Clear
// or a new seed replaces it.
{
    const session = new SimulationSession();
    session.initializeSeed();
    session.toggleCell(0, 1);
    const seed = session.snapshot.cells.slice();
    session.oneStep();
    session.oneStep();
    const stepped = session.snapshot.generation === 2 && !session.snapshot.cells.every((v, i) => v === seed[i]);
    session.restart();
    const restored = session.snapshot.generation === 0 && session.snapshot.cells.every((v, i) => v === seed[i]);
    session.toggleCell(1, 1);
    session.restart();
    const painted = session.snapshot.cells[1] === 1;
    const cleared = session.snapshot.lastStep === null;
    session.reset();
    session.restart();
    ok(
        stepped && restored && painted && cleared && session.snapshot.cells.every((v) => v === 0),
        "session: reset returns to the current seed at generation 0"
    );
    session.dispose();
}

// Generation change: births are cells newly alive, deaths are live cells that decay or empty.
{
    const change = generationChange(Uint8Array.from([0, 1, 1, 2, 0]), Uint8Array.from([1, 1, 3, 0, 0]));
    ok(change.born === 1 && change.died === 1, "life: generation change counts births and deaths");
}

if (failed) {
    console.error(`${failed} check(s) failed`);
    process.exit(1);
}
console.log("all checks passed");
