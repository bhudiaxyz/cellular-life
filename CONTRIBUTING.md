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
2. `controls.ts` translates DOM and keyboard events into actions.
3. `SimulationView` projects read-only session state into controls and the renderer.
4. `AutomataRenderer` displays the current lattice and reports picked cells.

Keep state changes in the session. The view should not mutate simulation data, and event handlers
should not implement rule logic.

## 3. Architecture

```text
src/main.ts                 browser entry point
src/app/                    composition, startup, session, view, controls, seed files
src/automata/engine.ts      stable facade for rules, seeds, Life and spatial stepping
src/automata/rules.ts       rule types, presets, masks and engine configuration
src/automata/life.ts        bounded Life stepper and population statistics
src/automata/spatial.ts     bounded sand and water movement
src/automata/advanced-spatial.ts
                            compiled material-rule evaluation
src/automata/rule-language.ts
                            parser and compiler for spatial rule text
src/automata/chunked-world.ts
                            sparse signed-coordinate voxel storage
src/automata/world-simulation.ts, reactions.ts
                            chunked-world ticks and material reactions
src/automata/gpu.ts         optional WebGPU compute backend
src/automata/renderer.ts    three.js lattice rendering and picking
src/automata/orbit-controls.ts
                            camera orbit, zoom and pointer picking
src/automata/palettes.ts    renderer material palettes
src/core/life.ts            splash-emblem oscillator
src/core/colors.ts          shared color constants
src/core/palette.ts         legacy biome colors and color helpers used by the app
src/render/voxel.ts         macro / micro voxel mesher and shared material
src/render/tier.ts          GPU tier detection and render-quality settings
src/app/emblem.ts           splash emblem SVG renderer
index.html                  app shell, help dialog and splash markup
src/styles/app.css          app shell, splash and responsive layout
src/styles/theme.css        theme tokens (data-theme tables)
src/styles/form-controls.css, topbar.css, setup-panel.css, dialog.css
                            component styles, each with its own skinning tokens
src/components/             shared dialog component
```

`src/automata/` contains the simulation engine and rendering features. DOM responsibilities live in
`src/app/`; the app entry imports styles and starts the composition root.

## 4. Lattice and rules

The bounded lattice is a flat `Uint8Array` of `size ** 3` cells. The index is
`x + size * (y + size * z)`. State `0` is empty and `1` is living matter. In Life mode, values
above `1` represent refractory decay; in spatial mode, the values identify materials.

Each generation reads the previous buffer and writes a new buffer. Keep this synchronous update
model: the order in which cells are visited must not change the result.

The engine supports Moore and von Neumann neighborhoods, built-in or custom masks, dead or wrapping
boundaries, multiple rule sets, and union or intersection composition. Rule definitions and masks
belong in `src/automata/rules.ts`.

## 5. Spatial matter

The bounded spatial step moves sand down or diagonally down and moves water down or laterally.
Movement is limited to one cell per generation. A destination must be empty in the updated output
buffer so moving materials cannot overwrite one another.

The separate `ChunkedVoxelWorld` supports sparse worlds with signed coordinates. Its tick function
clones the previous world, applies movement, then evaluates reactions against the prior generation.
Do not conflate this unbounded storage API with the app's bounded lattice.

## 6. Rule language

Spatial rules are parsed from a fixed line-oriented grammar in `src/automata/rule-language.ts`.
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

Seed generation and validation live in `src/automata/seeds.ts`. The version `1` JSON format
contains dimensions, cell values, and a rule name; optional fields preserve the active mode,
neighborhood, boundaries, masks, and rule configuration.

Imports are untrusted input. Validate the version, lattice dimensions, cell count, cell states, and
custom offsets before the session changes. Current imports accept sizes from `8` through `64`;
the interface's size control uses its own supported steps.

`src/app/seed-files.ts` handles JSON import/export and the self-contained HTML export. Escape
dynamic text and prevent serialized seed content from terminating the generated script.

## 8. Rendering

`AutomataRenderer` owns the three.js scene, camera, instanced lattice meshes, palette application,
raycasting, and resource disposal. Living cells cast soft directional shadows onto a transparent
receiver just below the grid lines. `OrbitControls` owns pointer and wheel listeners. Picking
returns a lattice index to the app; the session owns the resulting state change.

Rendering reads the current lattice and does not advance or mutate simulation rules. Keep DOM
queries and simulation logic out of renderer frame work.

## 9. Voxel geometry and palettes

Voxel geometry lives in `src/render/voxel.ts`: the automata renderer builds its cell LODs there and
the splash emblem reuses its hash.

Palette selection lives in `src/automata/palettes.ts`. Shared named colors belong in
`src/core/colors.ts`; single-use colors should stay local to their feature. Avoid duplicate color
literals when a shared constant already exists.

## 10. Startup

`index.html` keeps the app shell inert while the splash is visible. `BootScreen` reports startup
stages; `CellularLifeApp` creates the renderer, initializes the seed, requests optional WebGPU
support, and completes startup after the first rendered frame. Before the renderer is created,
`detectTier()` (`src/render/tier.ts`) probes WebGL 2 and classifies the GPU; without WebGL 2, boot
fails with a visible message. `?tier=high|mobile-high|mid|low|very-low` forces a tier for testing. Preserve visible error reporting if
initialization fails.

## 11. Input and UI

The interface is defined in `index.html`. All CSS lives in `src/styles/`, imported in cascade order
by `src/main.ts`: `app.css` handles layout and the splash, `theme.css` holds the theme tokens, and
each component has its own file (`form-controls.css` for every field, `topbar.css`,
`setup-panel.css`, `dialog.css`). The default palette is selected by the document's `data-theme`
attribute. Add themes by defining the same `--theme-*` custom properties in `theme.css`; to reskin
one component, override its own tokens (`--field-*`, `--topbar-*`, `--panel-*`) for that theme. The
top bar shows the live run: generation, occupied voxels, the last step's births / deaths and time,
the active rule, status and compute backend. The setup panel collapses to a rail (to its header on
phones), and the top bar's help button opens the setup guide. `controls.ts` binds UI events and
keyboard shortcuts. The 3D stage supports drag-to-orbit, click-to-paint, and wheel zoom. Keep labels
accessible and insert dynamic text with `textContent`.

## 12. Checks and tooling

```sh
npm run typecheck
npm run check
npm run build
```

`npm run check` runs deterministic headless assertions for simulation rules, seeds, spatial
movement, chunk serialization, the session's reset, and device-tier classification. There is no
configured browser smoke-test script. Run `npm run build` for entry-point and bundle validation.

## 13. GPU compute and performance

WebGPU is optional. The session keeps the CPU lattice authoritative and uses the GPU backend only
for supported Life configurations. Initialization or stepping failures fall back to CPU; keep that
fallback explicit and testable.

The renderer chooses voxel detail by camera distance, up to the tier's finest level. The tier also
sets the pixel-ratio cap and pixel budget, MSAA on the composer target, bloom, the shadow map size
and softness, and the frame-rate cap. The shadow map redraws only when the cells or the LOD change. Changes to GPU
resource allocation must have a matching disposal path.

The frame loop idles to save battery and heat on phones and tablets (`app/app.ts`). The scene has
no time-based animation, so it only changes with input, a resize or a published generation. While
the simulation is paused, the loop draws for `SETTLE_MS` after the last of those, then stops
scheduling frames. `wake()` restarts it on pointer, wheel, key, touch and resize events, every
published session change, a return to the tab and a restored WebGL context. A hidden tab pauses
stepping, and the simulation resumes when the tab is shown again.

## 14. Retained modules

`src/core/noise.ts` is retained for procedural features but is not imported by the app. Verify
imports and callers before treating it as active architecture.

## 15. Browser lifecycle

Register event listeners with an owned cleanup mechanism where possible. Stop timers and dispose
renderer, material, geometry, and GPU resources when their owner ends. Handle page lifecycle events
without leaving detached UI or active callbacks behind.
