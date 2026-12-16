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
import {
    makeSeed,
    importSeed,
    mirrorSeed,
    DEFAULT_DENSITY,
    DEFAULT_SEED,
    SIMULATION_MODES,
    type SeedData,
} from "../src/sim/seeds.ts";
import { classifyStep, DEFAULT_LATTICE, MACRO_CELLS, MAX_LATTICE, MICRO_PER_MACRO } from "../src/sim/lattice.ts";
import { stepProgram } from "../src/sim/advanced-spatial.ts";
import { parseRuleProgram, EXAMPLE_PROGRAM, toLifeRule } from "../src/sim/rule-language.ts";
import { MATERIAL_ID } from "../src/sim/reactions.ts";
import { EMBLEM, PULSAR } from "../src/app/splash.ts";
import { standaloneRule, standaloneStep } from "../src/store/seed-files.ts";
import { SimulationSession } from "../src/state/simulation-session.ts";
import { classifyGpu, TIER_SETTINGS } from "../src/render/tier.ts";
import { MAX_STATES, NEIGHBOUR_MASKS, PRESETS, type EngineConfig } from "../src/sim/rules.ts";
import { decodeRuleLink, encodeRuleLink } from "../src/store/rule-link.ts";
import { parseUserPresets } from "../src/store/user-presets.ts";
import { findMacroVoxelGroups } from "../src/render/voxel.ts";
import { getPalette, SHADES } from "../src/render/palettes.ts";
import { cellColor, type CellLook } from "../src/render/cell-colors.ts";
import { Color } from "three";
import { isChoice, sortChoices } from "../src/components/control-panel.ts";
import { upper } from "../src/components/top-bar.ts";
import { cellHash, fbm, noise2, noise3 } from "../src/lib/noise.ts";
import { voxelHash } from "../src/render/voxel.ts";
import { ID, SEL } from "../src/ui/ids.ts";
import { seedText, voxelsText } from "../src/ui/labels.ts";
import { makeClouds } from "../src/render/clouds.ts";
import { plainText, searchHelp } from "../src/components/help-pages.ts";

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
const nextPulsar = step(PULSAR, EMBLEM);
ok(
    count(PULSAR, 1) === 24 && !same(nextPulsar, PULSAR) && same(step(nextPulsar, EMBLEM), PULSAR),
    "life: the pulsar has period two"
);

// The standalone HTML page steps exactly like the engine, for every rule option it can carry.
{
    const size = 10,
        start = makeSeed(size, "random", 0.35, 7);
    const [amoeba, other] = [PRESETS[0], PRESETS[1]];
    const cases: { label: string; seed: Partial<SeedData>; cfg: Partial<EngineConfig> }[] = [
        { label: "Moore, dead", seed: {}, cfg: {} },
        {
            label: "von Neumann, wrap",
            seed: { neighbourhood: "von-neumann", boundary: "wrap" },
            cfg: { neighbourhood: "von-neumann", boundary: "wrap" },
        },
        { label: "two rule sets", seed: { ruleSets: [other] }, cfg: { ruleSets: [amoeba, other] } },
        {
            label: "intersection",
            seed: { ruleSets: [other], combine: "intersection" },
            cfg: { ruleSets: [amoeba, other], combine: "intersection" },
        },
        {
            label: "named mask",
            seed: { maskName: "Von Neumann" },
            cfg: { neighbourMask: NEIGHBOUR_MASKS["Von Neumann"] },
        },
        {
            label: "custom mask",
            seed: {
                maskName: "custom",
                neighbourMask: [
                    [1, 0, 0],
                    [0, -1, 0],
                    [0, 0, 1],
                ],
            },
            cfg: {
                neighbourMask: [
                    [1, 0, 0],
                    [0, -1, 0],
                    [0, 0, 1],
                ],
            },
        },
    ];
    for (const { label, seed, cfg } of cases) {
        const data = { version: 1, size, cells: [], rule: amoeba.name, ...seed } as SeedData;
        const config: EngineConfig = { size, rule: amoeba, neighbourhood: "moore", boundary: "dead", ...cfg };
        const rule = standaloneRule(data, amoeba);
        let a = start,
            b = start;
        for (let g = 0; g < 4; g++) {
            a = step(a, config);
            b = standaloneStep(b, size, rule);
        }
        ok(same(a, b), `export: the standalone page steps like the engine (${label})`);
    }
}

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
    const crystal = find("Snowflake"),
        builder = find("Builder");
    ok(
        PRESETS.length === 18 &&
            new Set(PRESETS.map((preset) => preset.name)).size === PRESETS.length &&
            find("Condense")?.birth.join() === "13,14,17,18,19" &&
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
    session.setPreset("Strata");
    const state = session.snapshot;
    ok(
        state.neighbourhood === "von-neumann" && state.seedKind === "box" && state.rule.states === 5,
        "session: a preset sets its neighbourhood and seed"
    );
    session.setPreset("Amoeba");
    ok(session.snapshot.neighbourhood === "moore", "session: presets without one return to Moore");
    session.dispose();
}

// A mirrored seed is symmetric across all three axes.
{
    const n = 12,
        mirrored = mirrorSeed(makeSeed(n, "random", 0.3, 5), n);
    let symmetric = true;
    for (let z = 0; z < n; z++)
        for (let y = 0; y < n; y++)
            for (let x = 0; x < n; x++) {
                const v = mirrored[index3(x, y, z, n)];
                if (v !== mirrored[index3(n - 1 - x, y, z, n)] || v !== mirrored[index3(x, n - 1 - y, n - 1 - z, n)])
                    symmetric = false;
            }
    ok(symmetric && mirrored.some(Boolean), "seed: mirrored seeds are symmetric in x, y and z");
}

// Stability: a step that changes nothing is stable (an empty lattice stays empty, and a run pauses
// itself); returning to the generation before last is a period-2 oscillation.
{
    const a = new Uint8Array([1, 0]),
        b = new Uint8Array([0, 1]);
    const session = new SimulationSession();
    session.setSize(12);
    session.reset();
    session.oneStep();
    ok(
        session.snapshot.stability === "stable" &&
            classifyStep(null, a, b) === "evolving" &&
            classifyStep(a, b, a) === "period-2" &&
            classifyStep(a, b, b) === "stable",
        "lattice: stable and period-2 steps are detected"
    );
    session.dispose();
}

// Cell colours: deterministic per voxel; spatial matter ignores the colour mode; buried cells are darker.
{
    const palette = getPalette("Automata");
    const look: CellLook = {
        x: 4,
        y: 5,
        z: 6,
        state: 1,
        spatial: false,
        around: 0,
        decayAge: 1,
        survived: 0,
        height: 0.5,
        centre: 8,
    };
    const hex = (mode: Parameters<typeof cellColor>[2], change: Partial<CellLook> = {}) =>
        cellColor(new Color(), palette, mode, { ...look, ...change }).getHex();
    ok(hex("palette") === hex("palette"), "cell colours: same voxel, same colour");
    ok(hex("neighbours") !== hex("palette"), "cell colours: the mode changes Life cells");
    ok(
        hex("neighbours", { spatial: true, state: 2 }) === hex("palette", { spatial: true, state: 2 }),
        "cell colours: spatial ignores the mode"
    );
    const lum = (around: number) =>
        cellColor(new Color(), palette, "palette", { ...look, around }).getHSL({ h: 0, s: 0, l: 0 }).l;
    ok(lum(20) < lum(0), "cell colours: buried cells are darker");
}

// Noise: deterministic, in [-1, 1], continuous; fbm honours octaves and lacunarity.
{
    const n3 = noise3(5),
        n2 = noise2(5);
    const samples = Array.from({ length: 200 }, (_, i) => n3(i * 0.37, i * 0.11, i * 0.73));
    ok(samples.every((v) => v >= -1 && v <= 1) && new Set(samples).size > 150, "noise3: in range and varied");
    ok(
        n3(1.3, 2.7, 3.1) === noise3(5)(1.3, 2.7, 3.1) && n3(1.3, 2.7, 3.1) !== noise3(6)(1.3, 2.7, 3.1),
        "noise3: seeded"
    );
    ok(Math.abs(n3(4.5, 1.25, 7) - n3(4.501, 1.25, 7)) < 0.01, "noise3: continuous");
    ok(fbm(n2, [0.3, 0.7], { octaves: 1 }) === n2(0.3, 0.7), "fbm: one octave is the noise itself");
    ok(fbm(n3, [0.3, 0.7, 0.2], { lacunarity: 2.17 }) !== fbm(n3, [0.3, 0.7, 0.2]), "fbm: lacunarity changes the sum");
    const clouds = (detail: number, seed?: number) =>
        (
            makeClouds(detail, seed).children[0] as unknown as {
                geometry: { attributes: { position: { count: number } } };
            }
        ).geometry.attributes.position.count;
    ok(clouds(1) > 0 && clouds(1) === clouds(1) && clouds(2) > clouds(1), "clouds: deterministic, finer with detail");
    ok(clouds(1, 1) !== clouds(1, 2), "clouds: each seed shapes its own backdrop");
    const session = new SimulationSession();
    session.initializeSeed();
    const first = session.snapshot.seedNumber;
    session.reseed();
    ok(first === DEFAULT_SEED && session.snapshot.seedNumber !== first, "seeds: a new seed records its number");
    const saved = JSON.parse(JSON.stringify(session.exportData()));
    ok(saved.seedNumber === session.snapshot.seedNumber, "seeds: Export JSON saves the seed number");
    const other = new SimulationSession();
    other.loadData(importSeed(saved));
    ok(other.snapshot.seedNumber === saved.seedNumber, "seeds: Import restores the seed number");
    let rejected = false;
    try {
        importSeed({ ...saved, seedNumber: -1 });
    } catch {
        rejected = true;
    }
    ok(rejected, "seeds: an invalid seed number is rejected");
    const { seedNumber: _, ...old } = saved;
    other.loadData(importSeed(old));
    ok(other.snapshot.seedNumber === null, "seeds: a file without a seed number loads without one");
    other.reset();
    ok(other.snapshot.seedNumber === null, "seeds: Clear leaves no seed number");
    other.dispose();
    session.dispose();
}

// Menus: options sort alphabetically (numbers by value) while pinned options keep their place.
{
    const menu = sortChoices([
        { value: "d", label: "Default", pinned: true },
        { value: 2, label: "Sand" },
        { value: 10, label: "Item 10" },
        { value: 9, label: "Item 9" },
        { value: "c", label: "Custom", pinned: true },
    ]);
    ok(
        menu.map((choice) => choice.label).join() === "Default,Item 9,Item 10,Sand,Custom",
        "menus: sorted with pinned ends"
    );
    ok(
        isChoice(SIMULATION_MODES, "spatial") &&
            !isChoice(SIMULATION_MODES, "Spatial") &&
            !isChoice(SIMULATION_MODES, 1),
        "menus: isChoice accepts only listed values"
    );
    ok(upper("µVoxels") === "µVOXELS", "top bar: labels upper-case but keep the micro sign");
    ok(voxelsText(5, 0) === "5" && voxelsText(5, 2) === "5 (2 m)", "labels: macro count only when there are any");
    ok(seedText(null) === "—" && seedText(7) === "7", "labels: a dash when there is no seed number");
    ok(
        SEL.ruleStack === "#rule-stack" && Object.keys(SEL).length === Object.keys(ID).length,
        "ids: one selector per id"
    );
    // The shared cell hash keeps voxel shading exactly as it was before it moved to lib/noise.
    const oldHash = (x: number, y: number, z: number) =>
        (((Math.imul(x + 101, 73856093) ^ Math.imul(y + 211, 19349663) ^ Math.imul(z + 307, 83492791)) >>> 0) % 997) /
        997;
    ok(
        voxelHash(3, 40, 77) === oldHash(3, 40, 77) &&
            (cellHash(9, 8, 7) & 1) === (((9 * 73856093) ^ (8 * 19349663) ^ (7 * 83492791)) & 1),
        "noise: cellHash matches the old inline hashes"
    );
}

// Help search: every word must match the page title or the text; marks are ignored.
{
    const pages = [
        { title: "Keys", items: ["[[Space]] run / pause", "**Drag** to orbit"] },
        { title: "Rules", paragraphs: ["*Birth* counts create a cell"] },
    ];
    const hits = searchHelp(pages, "  BIRTH cell ");
    ok(
        plainText("**a** *b* `c` [[d]]") === "a b c d" &&
            hits.length === 1 &&
            hits[0].index === 1 &&
            searchHelp(pages, "keys orbit")[0]?.entry === 1 &&
            !searchHelp(pages, "   ").length,
        "help: search matches all words across title and text"
    );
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
    ok(decodeRuleLink("") === null, "link: no rule means no link");
    ok(
        decodeRuleLink("#p=Nope")?.rule.name === PRESETS[0].name,
        "link: an unknown preset name falls back to the default"
    );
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
