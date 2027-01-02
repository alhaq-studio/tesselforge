---
name: tesselforge-cad
description: >-
  Use for standalone precision parametric/CSG solid modeling in TesselForge
  Studio (box, cylinder, sphere, roundedBox, gear, wallThickness/openFace
  hollowing, manifold-3d booleans, patterning, narrow-phase clearance checks,
  STL/OBJ/GLB export). Don't use for commercial desktop MCAD or organic terrain
  worlds.
---

# TesselForge Standalone Parametric CAD Skill

Use this standalone workflow to build deterministic, watertight mechanical parts and multi-part assemblies using TesselForge's built-in `manifold-3d` WASM kernel and geometry analyzer.

## Workflow
1. **Declare One Consistent Unit**:
   - Select `cm`, `dm`, or `m` once per assembly and record `unitScaleToMeters` for `tesselforge_measure_and_check` (for example `0.01` when modeling in `cm`, `1` for `m`).
2. **Create Parametric Solids (`tesselforge_build_part`)**:
   - Use `box`, `cylinder`, and `sphere` (via `manifold-3d`) whenever a part will enter CSG booleans.
   - Pass explicit `cylinderAxis` (`"x"`, `"y"`, or `"z"`, default `"z"`) for bores, pins, rods, bushings, and axles.
   - Use `primitive: "gear"` (`teeth`, `module`, `boreRadius`, `pressureAngleDeg`, `height`, `cylinderAxis`) for true involute spur gears (not boolean-cuttable; use `boreRadius` for the center bore).
   - Use `wallThickness` and `openFace` (`"none"|"top"|"bottom"|"front"|"back"|"left"|"right"`) to hollow `box`, `cylinder`, and `roundedBox` enclosures (closed-shell `sphere` supports `openFace: "none"` only).
   - Use `roundedBox` (`cornerRadius`, `bevel`) for standalone chamfered housings, brackets, and caps. Remember that `roundedBox` uses the Three.js geometry registry and cannot be passed directly into `tesselforge_boolean`; create boolean-cut blocks with `manifold-3d` primitives.
3. **Compose Features with Transforms & CSG Booleans**:
   - Position tool solids with `tesselforge_transform` (`translate`, `rotate` in degrees, `scale`).
   - Apply `tesselforge_boolean` (`union`, `difference`, `intersection`) to carve holes, slots, counterbores, and ribs while preserving watertight topology.
4. **Batch Repeat Features (`tesselforge_pattern`)**:
   - Use `linear`, `grid`, or `radial` arrays for fastener rings, cooling fins, slots, bosses, and studs instead of looping individual calls (`exportFiles: false` for fast merging).
5. **Merge & Inspect Topology (`tesselforge_merge` + `tesselforge_measure_and_check`)**:
   - Combine sub-parts into one named multi-material `.glb` with `tesselforge_merge`.
   - Run `tesselforge_measure_and_check` with the target `materialDensityKgPerM3` (e.g. `2700` for aluminum, `7850` for steel) and `unitScaleToMeters`.
   - Verify `isWatertight: true`, `openEdges: 0`, `nonManifoldEdges: 0`, exact bounds/volume/mass, and inspect `clearanceChecks` (overlaps sorted first) to eliminate unintended interference.
6. **Verify Resting Stability & Visuals**:
   - Optionally validate resting pose or stacking with `tesselforge_simulate` (Rapier WASM).
   - Inspect multi-angle snapshots using `tesselforge_render_png`, and use the viewport's Exploded View and Section Plane sliders inside `#inspector` to inspect internal fits.
7. **Export**:
   - Deliver merged `.glb` (`< 5 MB`, optimize via `tesselforge_optimize_3d` if needed) or convert to `.stl` / `.obj` / `.ply` via `tesselforge_export_3d` for fabrication or external downstream tools.

## Guardrails
- Runs 100% standalone on built-in `manifold-3d` and Three.js; zero external plugin dependencies.
- Always confirm watertightness and pairwise clearances before declaring a mechanical assembly complete.
- Follow the strict zero-emoji policy across code, part names, logs, and documentation.
