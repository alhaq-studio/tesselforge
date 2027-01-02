# TesselForge Engineering Rules

Concise guardrails for agents generating, assembling, simulating, inspecting, and optimizing 3D assets with TesselForge Studio MCP tools.

## 1. Standalone Architecture
- TesselForge Studio runs 100% standalone across VS Code, Antigravity, GitHub, and Web using built-in open-source engines: `manifold-3d` (CSG/parametric solids), Three.js (rendering & procedural geometry), `@dimforge/rapier3d-compat` (rigid-body physics), `urdf-loader` (URDF robotics), and `@gltf-transform` (Draco + WebP optimization).
- Do not require, wire, or assume any external companion plugin. Users may optionally export `.glb`, `.gltf`, `.stl`, or `.obj` files to external tools of their choice.

## 2. Unit Convention
- Choose one explicit unit scale per assembly (`cm`, `dm`, or `m`) before building any part.
- Keep every sub-part, offset, radius, bevel, pattern step, and simulation parameter in that same unit; never mix unit systems within an assembly.
- State the chosen unit in part specs or summaries, and ground the finished model cleanly at `y = 0`.

## 3. Multi-Part Assemblies
- Combine multi-part assemblies with `tesselforge_merge` into a single named multi-material `.glb` asset.
- Do not leave loose individual `.obj` part files without a merged assembly `.glb`.
- Keep part IDs descriptive and deterministic so merges, transforms, physics checks, and revisions stay reproducible.

## 4. Repeated Geometry
- Use `tesselforge_pattern` (`linear`, `grid`, or `radial`) for repeated geometry such as keys, bolts, vents, fins, studs, or teeth.
- Avoid issuing loops of individual `tesselforge_build_part` and `tesselforge_transform` calls for uniform arrays.
- Leave `exportFiles: false` (default) when intermediates feed directly into `tesselforge_merge`.

## 5. Orientation, Primitives & Parametric Discipline
- Specify `cylinderAxis` (`x`, `y`, or `z`, default `z`) explicitly on `tesselforge_build_part` when orienting cylinders or `gear` parts so axles, pins, shafts, gears, and bores align without redundant rotation transforms.
- Use `roundedBox` with explicit `cornerRadius` and `bevel` for chamfered housings, caps, and enclosures, and `wallThickness` / `openFace` for hollow shells.
- Define structural dimensions (unit scale, wall thickness, clearances, radii, tooth counts) as explicit named parameters rather than ad-hoc literals, and propagate mating dimension edits across coupled parts.

## 6. Visual, Geometry & Physics Verification
- **No Fabricated Numbers or Unverified Claims**: Never invent volume, mass, clearance, or physics numbers; always report values returned by `tesselforge_measure_and_check` and `tesselforge_simulate`. If a tool or renderer is blocked, report the exact blocker honestly.
- **Zero Silent Omissions**: Account for every part in assembly merges, clearance checks, and revision diffs (mark unchanged parts unchanged).
- Run `tesselforge_measure_and_check` before finalizing multi-part mechanical assemblies to verify watertight topology (`isWatertight`, `openEdges`, `nonManifoldEdges`), mass/volume/bounds, and narrow-phase clearances or unintended overlaps.
- **Done Means Measured After Settle**: When running `tesselforge_simulate` (Rapier WASM), verify `asleep === true` (or near-zero `linearVelocity`), `groundContacts`, and `displacement` after settle before reporting stability.
- **Verify Fixes on Fresh Renders**: Visually inspect complex or multi-part models with `tesselforge_render_png` (viewed via `read_file`) before reporting completion. Never claim a visual or alignment defect is fixed without inspecting a fresh render.

## 7. Delivery Budget
- Enforce a `< 5 MB` payload budget for delivered `.glb` assets.
- When an asset exceeds budget or targets web/mobile delivery, run `tesselforge_optimize_3d` with Draco geometry compression and WebP textures (`maxTextureSize <= 1024`).

## 8. Zero-Emoji Policy
- Never use UTF-8 emojis or emoji-based Unicode characters in code, UI, strings, comments, logs, or commit messages.
- Use vector icon libraries for UI and plain-text status tags (`[OK]`, `[INFO]`, `[WARNING]`, `[ERROR]`) for logs and console output.

## 9. Read-Only Preview & Live Sync
- `tesselforge_preview_3d` is strictly read-only: it must never build, transform, merge, delete, or modify any model file or registry state. When a user requests only a preview, call `tesselforge_preview_3d` alone.
- After completing a multi-part build and merge, call `tesselforge_preview_3d` on the merged `.glb` so the viewport opens and automatically lists and refreshes new assets without requiring a manual user refresh.
