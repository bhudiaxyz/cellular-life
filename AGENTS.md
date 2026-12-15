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
    - `npm run format`: run the configured Prettier command; format only files in scope when possible.
- There is no configured browser smoke-test script.
- `src/main.ts` starts `src/app/app.ts`, the composition root.
- `src/app/simulation-session.ts` owns simulation state; it has no DOM dependency.
- `src/app/simulation-view.ts` projects read-only state into the interface and renderer.
- `src/app/controls.ts` translates UI events into actions; it does not own simulation logic.
- `src/app/emblem.ts` draws the app-specific splash emblem.
- `src/automata/` contains rule definitions, seeds, bounded and sparse-world simulation, optional
  WebGPU compute, palettes, camera controls, and the three.js renderer.
- `src/core/life.ts`, `src/core/colors.ts`, and `src/core/palette.ts` support the splash and active
  automata visuals.
- `src/render/voxel.ts` is the public facade for `voxel-mesher.ts` and `voxel-shapes.ts`.
- `index.html` and `src/styles/app.css` define the app shell, splash, and responsive layout.
- `src/styles/` holds all CSS, imported in cascade order by `src/main.ts`: `app.css` (layout and
  splash), `theme.css` (theme tokens), then the components `form-controls.css` (fields),
  `topbar.css`, `setup-panel.css` and `dialog.css`. Each component reads the theme tokens through
  its own `--field-*`, `--topbar-*` or `--panel-*` tokens; skin a theme by overriding those.
- `src/components/` contains shared UI components (the message dialog); their styles are in `src/styles/`.
- Portions of `src/core/` and `src/render/` (`tier.ts`, `performance.ts`) are
  retained from an earlier game implementation and are not connected to the current app flow.
  Confirm actual imports and callers before extending them.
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
- Use the existing voxel mesher and shape helpers for voxel geometry.
- Use `textContent` for dynamic labels and escape values when generating standalone HTML.
- Keep imports one-way; use `import type` for type-only dependencies.
- Reuse existing rule, color, palette, and geometry helpers instead of duplicating constants.
- Do not add, remove, or upgrade dependencies unless required by the task.
- Do not commit, push, change branches, rewrite history, or discard unrelated work unless asked.

## Comments and docs

- Substantive TypeScript files start with a structured header containing `Purpose`, `Usage`,
  `Highlights`, and `See also`. Do not include an `Operations` section.
- Give each named function and method a concise doc comment describing its intent or contract.
  Clear containing functions may explain the role of trivial anonymous callbacks.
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
