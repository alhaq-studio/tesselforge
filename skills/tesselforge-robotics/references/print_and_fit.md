# Printability & Mechanical Fit Playbook

Focused reference for designing hollow, 3D-printable enclosures and mated robotic parts in TesselForge Studio.

## 1. Two-Pose Discipline: Print Pose vs Operational Pose
- **Print-bed pose** (flat at `y = 0`): evaluate overhangs, bed contact area, and support requirements with the part oriented how it will sit on the build plate.
- **Operational pose** (assembled/mounted): evaluate pairwise clearances, interference, and joint ranges in the working assembly coordinates.
- Checking overhangs in assembly orientation produces false failures; checking joint clearance in print orientation misses real collisions.

## 2. Hollow Shells & Thin-Walled Enclosures
- Use `wallThickness > 0` on `tesselforge_build_part` (`box`, `cylinder`, `roundedBox`, and closed-shell `sphere`) to generate real watertight cavities via `manifold-3d` boolean subtraction.
- Set `openFace` (`"top"`, `"bottom"`, `"front"`, `"back"`, `"left"`, `"right"`) for trays, cups, battery bays, and open housings; leave `"none"` for closed hollow shells.
- Ensure `wallThickness` is strictly less than half the smallest dimension (or radius for cylinder/sphere) on closed shells.

## 3. Mass & Overlap Accuracy
- For solid outer shells representing thin-walled assemblies (like laptop lids or chassis), pass `fillFactor` (`0..1`) or `shellThickness` to `tesselforge_measure_and_check` instead of treating the full bounding volume as solid metal.
- Keep `narrowPhase: true` (default) so rotated AABB-only near-misses are separated from real triangle-triangle overlaps (`aabb_only` vs true overlaps).
- Use `ignorePrefixes` or `ignorePairs` only for intentional seated contacts (for example keycaps seated inside bezel slots), and report ignored counts explicitly rather than hiding them.

## 4. Practical FDM Rules of Thumb
- Avoid thin ligaments `< 2.0 mm` between fastener bores and part edges.
- Keep unsupported overhangs below `45 deg` from vertical where possible, or reorient/add bevels (`roundedBox`).
- Target a single connected solid per printable part; split multi-body assemblies into separate `.stl` exports when printing individually.
