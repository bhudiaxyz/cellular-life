# AGENTS

Instructions for coding agents working in this repository. Explicit user instructions take priority.

## Project facts

- Cellular Life is a browser-based 3D cellular-automata lab built with TypeScript, Vite, and three.js.
- Package manager: npm.
- Commands:
    - `npm run dev`: start Vite on port 5031 (`/cellular-life/`).
    - `npm run typecheck`: run `tsc --noEmit`.
    - `npm run check`: deterministic headless assertions in `scripts/check.ts`.
    - `npm run build`: type-check and create the Vite production bundle.
    - `npm run layers`: enforce the source layers (`scripts/layers.ts`).
    - `npm run format`: run the configured Prettier command; format only files in scope when possible.
- There is no configured browser smoke-test script.
- `src/main.ts` starts `src/app/app.ts`, the composition root.

## Architecture

Nine layers under `src/`. A layer imports only from the layers listed before it in this table, never
from a later one; there are no runtime import cycles, and `lib/`
and `sim/` stay pure (no DOM, storage, network or timers). `npm run layers` enforces all of this.

| Layer           | May import                                 | Contents                                                                                                                                                                                                                                                                         |
| --------------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1 `lib/`        | —                                          | `math.ts` (keep as-is), `noise.ts`, `colors.ts` (every colour: materials, palettes, scene + export themes)                                                                                                                                                                       |
| 2 `sim/`        | lib                                        | `lattice.ts` (micro/macro scale, size limits), rules (+ rule limits / validation), Life, seeds, spatial, rule language, reactions                                                                                                                                                |
| 3 `compute/`    | lib, sim                                   | `gpu.ts`, the optional WebGPU Life backend                                                                                                                                                                                                                                       |
| 4 `state/`      | lib, sim, compute                          | `simulation-session.ts`: simulation state, no DOM                                                                                                                                                                                                                                |
| 5 `components/` | lib                                        | generic UI: `dom.ts` (element lookup and creation, full screen), `message-dialog.ts`, spec builders `control-panel.ts`, `top-bar.ts`, `help-pages.ts`, `stage-controls.ts`                                                                                                       |
| 6 `store/`      | lib, sim, components                       | load / save: `seed-files.ts` (seed JSON, HTML, PNG, Copy link), `rule-link.ts` (URL hash), `user-presets.ts` (localStorage)                                                                                                                                                      |
| 7 `render/`     | lib, sim, state, components                | three.js: `renderer.ts`, `cell-colors.ts` (colour modes, per-voxel colour), `post-processing.ts`, `stage.ts` (environment, lights, floor, fog), `clouds.ts` (faint backdrop voxel clouds), `voxel.ts` (mesher, 3³ macro grouping), `orbit-controls.ts`, `palettes.ts`, `tier.ts` |
| 8 `ui/`         | lib, sim, state, components, store, render | UI as data, no DOM: `world-controls.ts` (WORLD_CONTROLS, readout texts), `top-bar.ts` (TOP_BAR), `help.ts` (HELP_INTRO, HELP_PAGES), `stage-controls.ts` (transport, pan pad), `labels.ts` (live-state texts), `ids.ts` (element ids: ID / SEL)                                  |
| 9 `app/`        | all earlier layers                         | `app.ts` (composition root), `setup-panel.ts` (bindings + SimulationView), `splash.ts` (boot stages + emblem)                                                                                                                                                                    |

- Put new code in the earliest layer that can hold it; keep files small but don't split a module
  below one coherent purpose (merge tiny helpers into their functional home instead).
- `sim/world.ts` (chunked world) is covered by checks but not used by the app yet; confirm callers
  before extending it. `lib/noise.ts` (noise2, noise3, fbm with octaves / lacunarity / gain) shapes
  the backdrop clouds; its `cellHash` is the one per-cell hash (voxel shading, reactions, sand / water).
- The backdrop clouds (`render/clouds.ts`) are always faint, depth-shaded background: never let them
  compete with the simulation's cells. Keep `OPACITY` low (about 0.1) with the depth shading and soft
  rims, and judge changes in a screenshot at the real opacity, not a high-opacity debug build.
- Keep `SimulationSession` (`state/`) separate from `CellularLifeApp`, so other components can
  read its state; don't fold one into the other. Stay with plain TypeScript and three.js: no React or
  other UI-framework rewrite (the `ui/` specs and `listeners()` already separate data from wiring).
- Load / save code (files, links, browser storage, and any future database sync) goes in `store/`;
  `db/cellular_life.sql` is the Supabase schema for saved presets.
- `index.html` is a small shell (splash, dialogs, empty top bar, `.pan-pad`, `.transport` and
  `#setup-body`); with `src/styles/app.css` it defines the responsive layout. The top bar, World
  controls, Help pages, transport and pan pad are built from the data specs in `ui/` (TOP_BAR,
  WORLD_CONTROLS, HELP_PAGES, TRANSPORT, PAN_PAD), whose
  options, limits and defaults come from the shared constants; never hard-code them in HTML. Reference public assets in `index.html` by root-absolute path (`/icons/icon.svg`): Vite
  adds the `/cellular-life/` base in dev and build, whereas `%BASE_URL%` doubles it in dev.
- Each WORLD_CONTROLS section carries its own `help` bullets (one Help page per section, opened by
  its ? button); keep them in step with the fields. Menu options are sorted alphabetically
  (`sortChoices`); mark fixed entries such as Custom with `pinned`. Narrow a select's value with
  `isChoice` against the same labelled list that built its options, and bind with `listeners()`
  (`components/dom.ts`). Settings go straight to the session; only actions that also touch the
  panel, store or renderer go through `ControlActions` (`restyle` changes the view and wakes it).
- Element ids have one home, `ui/ids.ts`: specs set `id: ID.x`, bindings look up `SEL.x`. Texts that
  change with state (Run / Pause, status, readouts, messages) live in `ui/labels.ts`, not in the
  bindings. Session defaults are each option list's first entry (`NEIGHBOURHOODS[0].value`, …).
- `render/stage.ts` owns everything in the scene that isn't a cell (environment, radial backdrop,
  fog, lights, floor, clouds); `renderer.ts` draws and animates cells and frames the camera. Name
  tuning values as constants at the top of the file rather than inline numbers.
- The standalone HTML export embeds `standaloneStep` (`store/seed-files.ts`) by its source, so it
  must stay self-contained; `npm run check` keeps it identical to `sim/life.ts` `step`.
- `src/styles/` holds all CSS, imported in cascade order by `src/main.ts`: `app.css` (layout and
  splash), `theme.css` (theme tokens), then the components `form-controls.css` (fields),
  `topbar.css`, `setup-panel.css` and `dialog.css`. Each component reads the theme tokens through
  its own `--field-*`, `--topbar-*` or `--panel-*` tokens; skin a theme by overriding those.
- `npm run check` imports TypeScript modules directly for headless checks. Avoid syntax unsupported
  by the configured Node type-stripping path in files reached by that script.

- Idle frame loop (`app/app.ts`): the loop stops when the simulation is paused and nothing has
  changed for `SETTLE_MS`. Anything that changes the view from outside a wake event (input, resize,
  a published generation, tab return) must call `wake()`.

## Working

- Read named files first, then inspect only the relevant callers, consumers, and checks.
- Make the smallest change that fully addresses the request; preserve unrelated user changes.
- Keep simulation state and rules separate from DOM presentation.
- Preserve synchronous generation semantics: read the old lattice and write the next generation
  separately.
- Validate imported seed data before changing session state. Never evaluate user-authored code.
- Use the existing voxel mesher (`src/render/voxel.ts`) for voxel geometry.
- Life and spatial rules run on individual microvoxels; `render/voxel.ts` groups complete 3³
  blocks of living cells or one shared spatial material for display only. The block scale and
  lattice limits live in `sim/lattice.ts`; do not merge groups in simulation state.
- Shared values have one home: lattice scale and sizes in `sim/lattice.ts`; neighbour / state
  limits, rule validation, mask names and the default box seed in `sim/rules.ts`; colours in `lib/colors.ts` (UI colours in
  `styles/theme.css`). Import them rather than repeating literals; HTML attributes and
  `db/cellular_life.sql` must repeat some and are noted where they do.
- Use `textContent` for dynamic labels and escape values when generating standalone HTML.
- Keep imports one-way; use `import type` for type-only dependencies.
- Reuse existing rule, colour, palette, lattice and geometry helpers instead of re-writing their logic.
- Do not add, remove, or upgrade dependencies unless required by the task.
- Do not commit, push, change branches, rewrite history, or discard unrelated work unless asked.

## Comments and docs

- Substantive TypeScript files start with a structured header containing `Purpose`, `Usage`,
  `Highlights`, and `See also`. Do not include an `Operations` section.
- Every function gets a concise `/** ... */` doc comment describing its intent or contract: function
  declarations, class methods and constructors, and named arrow functions (`const f = () =>`,
  class fields such as `resize = () =>`). Only anonymous inline callbacks are exempt; their
  containing function may explain their role.
- Spacing in `.ts` files: one blank line after the last import, and one blank line before each
  function, method, class, interface, type and enum definition (above its doc comment). The blank
  line is omitted only directly after an opening `{`, or where one already exists.
- Inline comments explain non-obvious constraints and invariants, not obvious statements.
- Keep `README.md` player-facing. Put architecture, simulation details, and development commands
  in `CONTRIBUTING.md`.
- Keep all Markdown documentation specific to Cellular Life and the current source tree.

## Testing and verification

- New or changed automata behavior should have a deterministic assertion in `scripts/check.ts`.
- Run the narrowest relevant check, generally `npm run typecheck` and `npm run check`.
- Run `npm run build` for entry-point, renderer, HTML, or bundling changes.
- State clearly what was and was not verified; do not claim unverified behavior.

## Safety

- Preserve unrelated user changes and never expose secrets.
- Do not bypass hooks or checks.
- Use only browser-safe APIs in browser modules; clean up listeners, timers, and GPU resources with
  their lifecycle.

## Reporting

- State the root cause first when a check fails.
- Keep routine implementation summaries concise; include relevant files and validation results.
