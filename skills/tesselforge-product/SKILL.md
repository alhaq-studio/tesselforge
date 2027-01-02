---
name: tesselforge-product
description: >-
  Use for consumer hardware and industrial design enclosures in TesselForge
  Studio (roundedBox, multi-material PBR, UV textures, emissive accents, studio
  IBL, multi-angle headless PNG renders). Don't use for URDF robotics kinematics
  or procedural outdoor terrain.
---

# TesselForge Product & Industrial Design Skill

Use this standalone workflow to design enclosures, laptops, peripherals, appliances, and consumer hardware prototypes with crisp silhouettes and studio-ready materials.

## Workflow
1. **Pick One Unit Scale**: Choose `cm`, `dm`, or `m` before creating the first part and keep every dimension, bevel, radius, and offset in that unit. Rest the assembled product on `y = 0`.
2. **Block Out Enclosures & Housings**:
   - Build chamfered shells, lids, keycaps, bumpers, and bezels using `tesselforge_build_part` with `primitive: "roundedBox"`, explicit `cornerRadius` (default `0.08`), `bevel` (default `0.02`), and optional `wallThickness`/`openFace` for hollow enclosures. Both `manifold-3d` primitives and `roundedBox` emit normalized `[0, 1]` box-projected UVs (`TEXCOORD_0`).
   - Use `primitive: "cylinder"` with explicit `cylinderAxis` (`"x"`, `"y"`, or `"z"`) for hinges, dials, feet, ports, and buttons.
   - Use `tesselforge_boolean` (`difference` / `union`) on `manifold-3d` solids (`box`, `cylinder`, `sphere`) for clean cutouts, vents, and pockets.
3. **Repeat Fine Hardware with `tesselforge_pattern`**:
   - Generate keyboard keys, speaker grilles, cooling vents, screws, rubber feet, and knurling in a single `linear`, `grid`, or `radial` call (`exportFiles: false` while building).
4. **Merge with Materials, Textures & Emissive Accents**:
   - Combine all sub-parts with `tesselforge_merge` into one named `.glb` (`cleanupParts: true` once verified).
   - Assign PBR presets per part via `materials` (`satinBlackEnamel`, `brushedSteel`, `polishedNickel`, `agedBrass`).
   - Attach UV-mapped PNG artwork (displays, legends, logos, speaker perforations) via `textures`.
   - Highlight status LEDs, backlit strips, and illuminated screens via `emissive` (`[r, g, b]` in `0..1`).
5. **Inspect Studio IBL & Multi-Angle Renders**:
   - TesselForge's viewport applies procedural studio IBL reflections (`THREE.PMREMGenerator`) automatically, plus Exploded View and Section Plane sliders inside `#inspector`.
   - Render multiple angles with `tesselforge_render_png` (`preset`: `"iso"`, `"front"`, `"top"`, `"side"`) and inspect every fresh render via `read_file` to verify silhouette, bevel highlights, texture alignment, and grounding before delivery. Never claim a visual defect is fixed without viewing a fresh render.
6. **Verify & Optimize**:
   - Run `tesselforge_measure_and_check` to confirm dimensions, part counts, and clearances.
   - Run `tesselforge_optimize_3d` (Draco compression, with a separate `outputPath`) if the `.glb` exceeds the `< 5 MB` delivery budget.

## Guardrails
- Keep every asset self-contained inside `3d-assets/` (or `TESSELFORGE_ASSETS_DIR`).
- Never leave loose `.obj` part files without a merged multi-material `.glb`.
- Follow the strict zero-emoji policy across code, labels, strings, and logs.
