/**
 * check — deterministic headless checks for the cellular automata app. `npm run check`.
 *
 * Purpose
 *   Exercise the pure simulation, rule, seed, session, store, macro-grouping and GPU-tier modules
 *   without a browser.
 *
 * Usage
 *   `npm run check`; exits non-zero if any assertion fails.
 *
 * Highlights
 *   - Each `ok` block is a self-contained, deterministic scenario with a one-line description.
 *
 * See also: src/sim/, src/state/, scripts/ts-resolve.mjs.
 */
import { ChunkedVoxelWorld, tickChunkedWorld } from "../src/sim/world.ts";
import { step, index3, generationChange } from "../src/sim/life.ts";
import { stepSpatial } from "../src/sim/spatial.ts";
import { makeSeed, importSeed, DEFAULT_DENSITY } from "../src/sim/seeds.ts";
import { DEFAULT_LATTICE, MACRO_CELLS, MAX_LATTICE, MICRO_PER_MACRO } from "../src/sim/lattice.ts";
import { stepProgram } from "../src/sim/advanced-spatial.ts";
import { parseRuleProgram, EXAMPLE_PROGRAM, toLifeRule } from "../src/sim/rule-language.ts";
import { MATERIAL_ID } from "../src/sim/reactions.ts";
import { lifeStep, LIFE_N, PULSAR } from "../src/features/splash.ts";
import { SimulationSession } from "../src/state/simulation-session.ts";
import { classifyGpu, TIER_SETTINGS } from "../src/render/tier.ts";
import { MAX_STATES, PRESETS } from "../src/sim/rules.ts";
import { decodeRuleLink, encodeRuleLink } from "../src/store/rule-link.ts";
import { parseUserPresets } from "../src/store/user-presets.ts";
import { findMacroVoxelGroups } from "../src/render/voxel.ts";
import { getPalette, SHADES } from "../src/render/palettes.ts";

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
const seed = makeSeed(8, "sphere", DEFAULT_DENSITY, 42);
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

// Macro voxels are a rendering aggregation only: full uniform 3³ blocks group, while partial,
// mixed-state and slice-truncated blocks stay as independently simulated micro cells.
{
    const size = MICRO_PER_MACRO * 2,
        cells = new Uint8Array(size ** 3);
    for (let z = 0; z < MICRO_PER_MACRO; z++)
        for (let y = 0; y < MICRO_PER_MACRO; y++)
            for (let x = 0; x < MICRO_PER_MACRO; x++) cells[index3(x, y, z, size)] = 1;
    const full = findMacroVoxelGroups(cells, size);
    ok(full.count === 1 && count(full.members, 1) === MACRO_CELLS, "voxels: full uniform micro block groups");
    cells[index3(1, 1, 1, size)] = 0;
    ok(findMacroVoxelGroups(cells, size).count === 0, "voxels: partial block remains micro");
    cells[index3(1, 1, 1, size)] = 2;
    ok(findMacroVoxelGroups(cells, size).count === 0, "voxels: mixed-state block remains micro");
    ok(
        findMacroVoxelGroups(cells, size, size, true).count === 0,
        "voxels: spatial materials with mixed types remain micro"
    );
    cells.fill(2);
    ok(
        findMacroVoxelGroups(cells, size).count === 0 && findMacroVoxelGroups(cells, size, size, true).count === 8,
        "voxels: live-life groups and uniform spatial materials use their own promotion rules"
    );
    cells.fill(1);
    ok(
        findMacroVoxelGroups(cells, size, MICRO_PER_MACRO - 1).count === 0,
        "voxels: slice-truncated block remains micro"
    );
}

// Every palette role comes in SHADES distinct shades, so masses of one state don't render flat;
// unknown names fall back to Automata.
{
    const palette = getPalette("Automata"),
        roles = [palette.live, palette.decayFresh, palette.decayOld, ...palette.materials];
    ok(
        palette.materials.length === 8 &&
            roles.every((shades) => shades.length === SHADES && new Set(shades).size === SHADES) &&
            JSON.stringify(getPalette("No such palette")) === JSON.stringify(palette),
        "palettes: each role has distinct shades and unknown names fall back"
    );
}

// The macro-cluster seed supplies complete renderable cores plus independently represented fringe
// microvoxels without changing the simulation lattice.
{
    const seed = makeSeed(DEFAULT_LATTICE, "macro-clusters", DEFAULT_DENSITY, 42),
        groups = findMacroVoxelGroups(seed, DEFAULT_LATTICE),
        individual = count(seed, 1) - groups.count * MACRO_CELLS;
    ok(
        same(seed, makeSeed(DEFAULT_LATTICE, "macro-clusters", DEFAULT_DENSITY, 42)) &&
            groups.count > 0 &&
            individual > 0,
        "seed: macro clusters are deterministic and include full cores with micro attachments"
    );
}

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
    }) === "high" && TIER_SETTINGS.low.sub === MICRO_PER_MACRO,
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

// Presets from the Softology 3D list: von Neumann crystals, and presets that bring their own seed.
{
    const find = (name: string) => PRESETS.find((preset) => preset.name === name);
    const crystal = find("Crystal Growth 1"),
        builder = find("Builder");
    ok(
        PRESETS.length === 14 &&
            crystal?.neighbourhood === "von-neumann" &&
            crystal.birth.join() === "1,3" &&
            crystal.survive.join() === "0,1,2,3,4,5,6" &&
            builder?.birth.join() === "4,6,8,9" &&
            builder.states === 10,
        "rules: Softology presets expand their count ranges"
    );
    const box = makeSeed(12, "box", 1, 7, 1);
    const live = box.reduce((sum, v) => sum + v, 0);
    ok(live === 8 && box[index3(5, 5, 5, 12)] === 1 && box[0] === 0, "seed: a full box of half-edge 1 is centred");
    const session = new SimulationSession();
    session.setSize(16);
    session.setPreset("Crystal Growth 2");
    const state = session.snapshot;
    ok(
        state.neighbourhood === "von-neumann" && state.seedKind === "box" && state.rule.states === 5,
        "session: a preset sets its neighbourhood and seed"
    );
    session.setPreset("Amoeba");
    ok(session.snapshot.neighbourhood === "moore", "session: presets without one return to Moore");
    session.dispose();
}

// Share links: presets go by name, custom rules by counts; decoded values are validated.
{
    const amoeba = PRESETS[0];
    const back = decodeRuleLink(
        "#" + encodeRuleLink({ rule: amoeba, neighbourhood: "von-neumann", boundary: "wrap", size: 48 })
    );
    ok(
        back?.rule.name === amoeba.name &&
            back.neighbourhood === "von-neumann" &&
            back.boundary === "wrap" &&
            back.size === 48,
        "link: a preset link round-trips"
    );
    const custom = decodeRuleLink("b=3,99,3,-1&s=2,x&c=40&size=1000&n=bogus&e=bogus");
    ok(
        custom?.rule.name === "Custom" &&
            custom.rule.birth.join() === "3" &&
            custom.rule.survive.join() === "2" &&
            custom.rule.states === MAX_STATES &&
            custom.size === MAX_LATTICE &&
            custom.neighbourhood === "moore" &&
            custom.boundary === "dead",
        "link: custom counts, states, size and options are clamped"
    );
    ok(decodeRuleLink("") === null && decodeRuleLink("#p=Nope") === null, "link: no rule means no link");
}

// Browser presets: stored data is untrusted and only valid rules load.
{
    const rules = parseUserPresets(
        JSON.stringify([
            { name: " Mine ", birth: [5, 4, 4], survive: [6], states: 3, neighbourhood: "von-neumann" },
            { name: "", birth: [1], survive: [1], states: 2 },
            { name: "Bad", birth: [27], survive: [1], states: 2 },
            { name: "Bad states", birth: [1], survive: [1], states: 30 },
        ])
    );
    ok(
        rules.length === 1 && rules[0].name === "Mine" && rules[0].birth.join() === "4,5" && rules[0].user === true,
        "presets: stored presets are validated"
    );
    ok(
        parseUserPresets("{not json").length === 0 && parseUserPresets(null).length === 0,
        "presets: bad storage loads none"
    );
}

if (failed) {
    console.error(`${failed} check(s) failed`);
    process.exit(1);
}
console.log("all checks passed");
