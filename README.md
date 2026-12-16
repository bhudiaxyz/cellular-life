# Cellular Life

A browser-based 3D cellular automata lab. Seed a voxel lattice, shape the rules, and explore how
life and matter emerge over time.

## Explore

- Run classic 3D Life with built-in or custom birth, survival, and decay rules.
- Switch to spatial matter and watch sand, water, and other materials interact.
- Every cell is a micro voxel and evolves on its own; a complete 3×3×3 block of one state is drawn
  as a single macro voxel, its 27 micro voxels showing as tiles.
- Choose the Macro clusters seed to see full macro cores with scattered microvoxel attachments.
- Pick from 18 rule presets or type your own, and save favourites in your browser.
- Mirror any seed to grow symmetric, crystal-like structures; a run pauses itself once the lattice
  stops changing, and the status shows when it settles into a two-step oscillation.
- Colour by palette, density, age, neighbours, distance or layers; every palette colour comes in
  several shades so large masses never look flat. Add cell outlines or slice into the lattice.
- Paint cells directly, orbit and zoom the 3D view, or start from a generated seed.
- The top bar shows the seed number each pattern (and the faint backdrop clouds) came from.
- Export and import seeds as JSON (with their seed number), export a self-contained HTML viewer that steps with the same rules, masks and rule sets, save the view as a PNG, or
  copy a link that opens the same rule, neighbourhood, boundary and size.
- Use WebGPU when available; the CPU simulation remains available as a fallback.

## Run it

```sh
npm install
npm run dev        # http://localhost:5031/cellular-life/
npm run typecheck  # TypeScript check
npm run check      # deterministic simulation assertions
npm run layers     # source layer rules
npm run build      # production build in dist/
```

## Controls

- Drag to orbit, scroll or pinch to zoom, and click a voxel to paint with the selected element.
- Right-drag, Shift + drag or two fingers move the view; the on-screen pad steps it, and ● recentres.
- Space toggles Run/Pause; `.` or Right Arrow advances one generation.
- `R` creates a new seed; Escape pauses the simulation; `W` / `S` fly into and out of the lattice.
- In **Additional rule sets**, click a rule set to add it and click it again to remove it.
- The **?** button in the top bar opens a guide to every setting; each panel section's **?** opens
  its own page, and **Search** finds any topic.

## License

Released under the [MIT License](LICENSE).
