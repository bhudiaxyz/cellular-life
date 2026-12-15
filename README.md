# Cellular Life

A browser-based 3D cellular automata lab. Seed a voxel lattice, shape the rules, and explore how
life and matter emerge over time.

## Explore

- Run classic 3D Life with built-in or custom birth, survival, and decay rules.
- Switch to spatial matter and watch sand, water, and other materials interact.
- Cells evolve individually at micro scale; complete 3×3×3 groups render together as macro voxels.
- Choose the Macro clusters seed to see full macro cores with scattered microvoxel attachments.
- Paint cells directly, orbit and zoom the 3D view, or start from a generated seed.
- Export and import seeds as JSON, or export a self-contained HTML viewer.
- Use WebGPU when available; the CPU simulation remains available as a fallback.

## Run it

```sh
npm install
npm run dev        # http://localhost:5031/cellular-life/
npm run typecheck  # TypeScript check
npm run check      # deterministic simulation assertions
npm run build      # production build in dist/
```

## Controls

- Drag to orbit, scroll to zoom, and click a voxel to paint with the selected element.
- Space toggles Run/Pause; `.` or Right Arrow advances one generation.
- `R` creates a new seed; Escape pauses the simulation.

## License

Released under the [MIT License](LICENSE).
