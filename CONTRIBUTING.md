# Cellular Life — design and contributor guide

Technical notes for changes to the browser-based 3D cellular-automata laboratory.

## 1. Overview

Cellular Life simulates rules over a bounded 3D voxel lattice and visualizes generations in a
three.js scene. Players can choose a rule preset or define one, paint cells, generate seeds, switch
to spatial materials, and import or export experiments.

The application has two simulation modes:

- **Life:** synchronous birth and survival rules with optional refractory decay.
- **Spatial matter:** local material interactions, including falling sand and flowing water.

## Contents

1. [Overview](#1-overview)
2. [Data flow](#2-data-flow)
3. [Architecture](#3-architecture)
4. [Lattice and rules](#4-lattice-and-rules)
5. [Spatial matter](#5-spatial-matter)
6. [Rule language](#6-rule-language)
7. [Seeds and files](#7-seeds-and-files)
8. [Rendering](#8-rendering)
9. [Voxel geometry and palettes](#9-voxel-geometry-and-palettes)
10. [Startup](#10-startup)
11. [Input and UI](#11-input-and-ui)
12. [Checks and tooling](#12-checks-and-tooling)
13. [GPU compute and performance](#13-gpu-compute-and-performance)
14. [Retained modules](#14-retained-modules)
15. [Browser lifecycle](#15-browser-lifecycle)

## 2. Data flow

`src/main.ts` starts `CellularLifeApp`, the browser composition root. The app connects these
responsibilities:

1. `SimulationSession` owns mutable automata state and simulation actions.
2. `bindControls` (`app/setup-panel.ts`) builds the `ui/` specs and translates DOM and
   keyboard events into session calls, or app actions where the panel, store or renderer is involved.
3. `SimulationView` (same file) projects read-only session state into controls and the renderer.
4. `AutomataRenderer` displays the current lattice and reports picked cells.

Keep state changes in the session. The view should not mutate simulation data, and event handlers
should not implement rule logic.

## 3. Architecture

Nine layers; each imports only from the layers before it (enforced by `npm run layers`, see
`scripts/layers.ts` and AGENTS.md "Architecture"). `lib/` and
`sim/` are pure: no DOM, storage, network or timers.

```text
src/lib/          1  pure helpers: math.ts, noise.ts, colors.ts (all colours and themes)
src/sim/          2  pure automata: lattice (micro/macro scale, size limits), rules, life, seeds,
                     spatial (sand / water),
                     rule-language, advanced-spatial, reactions, world (sparse chunked world)
src/compute/      3  gpu.ts, the optional WebGPU Life backend
src/state/        4  simulation-session.ts: simulation state and stepping, no DOM
src/components/   5  generic UI: dom.ts (element lookup and creation, full screen), message-dialog.ts,
                     control-panel.ts, top-bar.ts, help-pages.ts and stage-controls.ts (build UI from specs)
src/store/        6  load / save: seed-files.ts (seed JSON, standalone HTML, PNG, Copy link),
                     rule-link.ts (share-link URL hash), user-presets.ts (presets in localStorage)
src/render/       7  three.js: renderer.ts, cell-colors.ts (colour modes and per-voxel colour),
                     post-processing.ts (the tier's pass chain), stage.ts (environment, lights,
                     floor, fog, clouds), clouds.ts (faint backdrop
                     voxel clouds), voxel.ts (mesher, 3³ macro grouping),
                     orbit-controls.ts, palettes.ts, tier.ts (GPU tier detection and quality settings)
src/ui/           8  UI as data, no DOM: world-controls.ts, top-bar.ts, help.ts, stage-controls.ts (the specs
                     the components build); labels.ts (texts for live state), ids.ts
src/app/         9  app.ts (composition root), setup-panel.ts (panel / top-bar bindings and
                     view), splash.ts (boot stages and the voxel emblem); src/main.ts is the entry
db/                  cellular_life.sql: Supabase schema for saved presets (not used by the app yet)
index.html           small shell: splash, dialogs and empty hosts the code fills
src/styles/          app.css, theme.css (tokens), form-controls.css, topbar.css, setup-panel.css,
                     dialog.css: component styles, each with its own skinning tokens
```

## 4. Lattice and rules

The bounded lattice is a flat `Uint8Array` of `size ** 3` microvoxels. The index is
`x + size * (y + size * z)`. `src/sim/lattice.ts` holds the lattice scale: `MICRO_PER_MACRO` (3),
`MACRO_CELLS` (27), the size limits `MIN_LATTICE` / `MAX_LATTICE` / `LATTICE_STEP` /
`DEFAULT_LATTICE`, and `snapLattice`, which every size input goes through. State `0` is empty and `1` is living matter. In Life mode, values
above `1` represent refractory decay; in spatial mode, the values identify materials.

Each generation reads the previous buffer and writes a new buffer. Keep this synchronous update
model: the order in which cells are visited must not change the result. After each step the
session classifies it with `classifyStep` (`sim/lattice.ts`): `stable` when nothing changed (a run
pauses itself), `period-2` when it returned to the generation before last. `mirrorSeed`
(`sim/seeds.ts`) reflects a seed's low octant into the other seven when Mirror seed is on.

The engine supports Moore and von Neumann neighborhoods, built-in or custom masks, dead or wrapping
boundaries, multiple rule sets, and union or intersection composition. Rule definitions and masks
belong in `src/sim/rules.ts`, with the rule limits (`MAX_NEIGHBOURS`, `MIN_STATES`,
`MAX_STATES`) and the validation every input path shares: `isNeighbourCount`, `parseCounts`,
`sortedCounts`, `clampStates`, `isNeighbourOffset`, `toNeighbourhood` and `copyRule`.

## 5. Spatial matter

The bounded spatial step moves sand down or diagonally down and moves water down or laterally.
Movement is limited to one cell per generation. A destination must be empty in the updated output
buffer so moving materials cannot overwrite one another.

The separate `ChunkedVoxelWorld` supports sparse worlds with signed coordinates. Its tick function
clones the previous world, applies movement, then evaluates reactions against the prior generation.
Do not conflate this unbounded storage API with the app's bounded lattice.

## 6. Rule language

Spatial rules are parsed from a fixed line-oriented grammar in `src/sim/rule-language.ts`.
Supported statements include birth, survival, conversion, and decay. Example:

```text
rule Reef
birth life 5,6
survive life 4,5,6
convert water to algae when life >= 3
decay algae when life < 2
```

Keep parsing explicit and validate materials, operators, and counts. Never evaluate user text as
JavaScript or pass it to `eval`.

## 7. Seeds and files

Seed generation and validation live in `src/sim/seeds.ts`. The version `1` JSON format
contains dimensions, cell values, and a rule name; optional fields preserve the active mode,
neighborhood, boundaries, masks, and rule configuration.

Imports are untrusted input. Validate the version, lattice dimensions, cell count, cell states, and
custom offsets before the session changes. Seed dimensions count microvoxels, and imported cells
continue to evolve independently; macro grouping is render-only. Imports accept sizes from `8`
through `MAX_LATTICE`; the size slider uses `MIN_LATTICE` and `LATTICE_STEP`.

`src/store/seed-files.ts` handles JSON import/export, the self-contained HTML export, Save PNG and
Copy link. Escape dynamic text and prevent serialized seed content from terminating the generated
script. The HTML page steps with `standaloneStep`, a self-contained copy of the engine rule that the
page embeds by its source, given the seed's resolved rule (`standaloneRule`: rule sets, combine,
neighbour mask, decay). It must not reference outer names; `npm run check` compares it with
`sim/life.ts` `step` for every option, so change both together.

Share links (`src/store/rule-link.ts`) carry the rule, neighbourhood, boundary and size in the URL
hash, never cells; built-in presets go by name, anything else by counts. Saved presets
(`src/store/user-presets.ts`) live in localStorage. Both are untrusted on load and go through
the `sim/rules.ts` and `sim/lattice.ts` validators, and invalid entries are dropped.
`db/cellular_life.sql` repeats the same limits (counts 0–26, states 2–16, names up to 32
characters, 40 presets); keep it in step with those constants. Presets may
carry their own neighbourhood and centred box seed (`Rule.neighbourhood`, `Rule.seed`).

## 8. Rendering

`AutomataRenderer` owns the three.js scene, camera, instanced lattice meshes, palette application,
raycasting, and resource disposal. Everything that isn't a cell is the `Stage` (`render/stage.ts`):
room reflections, the radial backdrop, fog scaled to the view depth, the lights, the floor grid, shadow
catcher and (premium) mirror, and the faint backdrop clouds. Living cells cast soft directional
shadows onto a transparent receiver just below the grid lines. Tuning values are named constants at
the top of each file; don't add inline numbers. `OrbitControls` owns pointer and wheel listeners. Picking
returns a lattice index to the app; the session owns the resulting state change.

Rendering reads the current lattice and does not advance or mutate simulation rules. A complete
3³ block of live Life cells, or of one spatial material, is drawn as one macro voxel; its 27
microvoxels remain independent in the simulation and seed data. Slices that cut through a block
show its microvoxels instead. Macro voxels have their own instanced mesh (and pick indices) next to
the micro-voxel mesh, which also holds the dying cells of a birth / death transition. Cells grow,
shrink and decay about their centre. Keep DOM queries and simulation logic out of renderer frame
work.

## 9. Voxel geometry and palettes

Voxel geometry lives in `src/render/voxel.ts`: the automata renderer builds its cell LODs there and
the splash emblem reuses its hash. The per-cell hash itself is `cellHash` in `lib/noise.ts`, shared
with reactions and sand / water.

Colour data lives in `src/lib/colors.ts`: the material palettes, the 3D scene theme and the
standalone export page theme, so a future theme switch changes one file (the UI uses the CSS
variables in `src/styles/theme.css`). `src/render/palettes.ts` resolves a palette for rendering:
every colour is expanded into `SHADES` distinct shades, and Life mode takes its live, decay and
glow roles from the spatial materials (live from life, a stone-to-ash decay ramp, the halo from
fire). Keep every pair of materials in a palette at least ΔE 20 apart, so each stays recognisable
once shaded. Don't write colour literals outside those files.

A macro voxel is meshed at the full 3³ detail at any distance, with stronger per-micro-voxel
shading so its 27 micro voxels read as tiles; each voxel also gets a quarter turn and a hue shift.

## 10. Startup

`index.html` keeps the app shell inert while the splash is visible. `BootScreen`
(`app/splash.ts`) reports startup stages and draws the emblem, a B5/S45 pulsar stepped by the
engine's `step`; `CellularLifeApp` creates the renderer, builds the backdrop clouds in a step of their own (the
slowest part of startup, so the progress bar moves while they form), initializes the seed, requests optional WebGPU
support, and completes startup after the first rendered frame. Before the renderer is created,
`detectTier()` (`src/render/tier.ts`) probes WebGL 2 and classifies the GPU; without WebGL 2, boot
fails with a visible message. `?tier=high|mobile-high|mid|low|very-low` forces a tier for testing.
Preserve visible error reporting if initialization fails.

## 11. Input and UI

`index.html` is a small shell; the top bar, World controls, Help pages, transport and pan pad are
built at startup from the TOP_BAR, WORLD_CONTROLS, HELP_PAGES, TRANSPORT and PAN_PAD specs in `ui/`, so options, limits
and defaults come from the shared constants (rules, lattice, seeds, session, renderer). Menu options
are listed alphabetically; entries such as Custom, Default and Erase are `pinned` in place. All CSS lives in `src/styles/`, imported in cascade order
by `src/main.ts`: `app.css` handles layout and the splash, `theme.css` holds the theme tokens, and
each component has its own file (`form-controls.css` for every field, `topbar.css`,
`setup-panel.css`, `dialog.css`). The default palette is selected by the document's `data-theme`
attribute. Add themes by defining the same `--theme-*` custom properties in `theme.css`; to reskin
one component, override its own tokens (`--field-*`, `--topbar-*`, `--panel-*`) for that theme. The
top bar shows the live run: generation, occupied voxels, the last step's births / deaths and time,
the active rule, status and compute backend. The setup panel collapses to a rail (to its header on
phones), each numbered section folds from its title (expanded by default), the top bar's help
button opens Help (paged like the other projects' How to play, ◀ ▶, with a Search that jumps to
any paragraph), and each section's ? opens its own page. In Additional rule sets a click toggles
one rule set, without Ctrl / Cmd. Voxel appearance adds Colour by (palette, density, age,
neighbours, radial, layers), Cell outlines (a shader band on `SOLID`, switched by a uniform), a
Slice through the x layers, and an optional close-up depth of field on the high tier.
`app/setup-panel.ts` binds UI events and keyboard shortcuts with `listeners()`, narrowing
select values with `isChoice`. Element ids come from `ui/ids.ts` (`ID` in specs, `SEL` for lookups),
and texts that change with state (Run / Pause, status, readouts, messages) from `ui/labels.ts`;
session defaults are the first entry of each option list. The 3D stage supports
drag-to-orbit, click-to-paint, wheel zoom down to inside the lattice, and W / S to fly the view
forward and back. Keep labels accessible and insert dynamic text with `textContent`.

Each WORLD_CONTROLS section's `help` bullets document its controls; update them with the fields. Public
assets (icons, manifest) are linked by root-absolute path such as `/icons/icon.svg`, which Vite
prefixes with the `/cellular-life/` base in dev and build; `%BASE_URL%` would double it in dev.

## 12. Checks and tooling

```sh
npm run typecheck
npm run check
npm run layers
npm run build
```

`npm run check` runs deterministic headless assertions for simulation rules and presets, seeds
(including macro clusters), macro-voxel grouping, spatial movement, chunk serialization, the
session, share-link and stored-preset validation, palette shades, and device-tier classification.
It imports the shared constants rather than repeating them. `npm run layers` checks the layer
rules. There is no
configured browser smoke-test script. Run `npm run build` for entry-point and bundle validation.

## 13. GPU compute and performance

WebGPU is optional. The session keeps the CPU lattice authoritative and uses the GPU backend only
for supported Life configurations. Initialization or stepping failures fall back to CPU; keep that
fallback explicit and testable.

The renderer chooses micro-voxel detail by camera distance, up to the tier's finest level; macro
voxels always use the finest, since their sub-cells are their micro voxels. The tier also
sets the pixel-ratio cap and pixel budget, MSAA on the composer target, bloom, the shadow map size
and softness, and the frame-rate cap. The shadow map redraws only when the cells or the LOD
change. Fully enclosed cells are not instanced, and large lattices step the micro-voxel detail
down to keep micro and macro triangles within the tier's `triBudget`.
A single forward generation animates births and deaths for up to `TRANSITION_MS`; the idle loop's
`SETTLE_MS` keeps frames coming long enough for it to finish. Changes to GPU
resource allocation must have a matching disposal path.

The frame loop idles to save battery and heat on phones and tablets (`app/app.ts`). The scene has
no time-based animation, so it only changes with input, a resize or a published generation. While
the simulation is paused, the loop draws for `SETTLE_MS` after the last of those, then stops
scheduling frames. `wake()` restarts it on pointer, wheel, key, touch and resize events, every
published session change, a return to the tab and a restored WebGL context. A hidden tab pauses
stepping, and the simulation resumes when the tab is shown again.

## 14. Retained modules

`src/sim/world.ts` (the chunked world) is covered by checks but not used by the app yet. Verify
imports and callers before treating it as active architecture. `src/lib/noise.ts` is active: noise3
and fbm (octaves, lacunarity, gain) carve and shade the backdrop clouds (`src/render/clouds.ts`),
which stay faint, depth-shaded background so they never compete with the simulation.

## 15. Browser lifecycle

Register event listeners with an owned cleanup mechanism where possible. Stop timers and dispose
renderer, material, geometry, and GPU resources when their owner ends. Handle page lifecycle events
without leaving detached UI or active callbacks behind.
