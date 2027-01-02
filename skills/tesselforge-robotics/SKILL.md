---
name: tesselforge-robotics
description: >-
  Use for standalone URDF robotics authoring, interactive joint/<mimic> preview,
  local .stl/.glb mesh bundling, toothed spur gears, and Rapier WASM
  rigid-body/joint simulation in TesselForge Studio. Don't use for physical
  robot CAN/serial bring-up, camera calibration, or Python-only pipelines.
---

# TesselForge Robotics & URDF Skill

Use this standalone workflow to author, inspect, articulate, and simulate robotic arms, rovers, grippers, and kinematic mechanisms directly inside TesselForge Studio.

## Cost-Ordered Stop-Gate Workflow
Run checks from cheapest to most expensive and stop to fix defects before advancing:
`unit/frame check -> tesselforge_measure_and_check (watertight + clearances) -> tesselforge_simulate (verify after settle) -> tesselforge_render_png (fresh visual check via read_file)`.

## Reference Playbooks (Read Only When Needed)
- [urdf_authoring.md](references/urdf_authoring.md) — ROS Z-up vs Y-up frames, `<mimic>` coupling, local `.stl`/`.obj`/`.glb` bundling (`urdfMeshMap`), dynamic joint-axis discipline.
- [rapier_sim_guide.md](references/rapier_sim_guide.md) — `convexHull`/`trimesh` vs `box`, `fixed`/`revolute`/`prismatic` joints + limits, settle checks, friction combine gotchas.
- [print_and_fit.md](references/print_and_fit.md) — print-bed pose vs operational pose, FDM wall/overhang/ligament discipline, hollow `wallThickness` + `openFace`.

## Workflow
1. **Standardize Units & Frames**:
   - Use meters (`m`) and right-handed coordinates consistently across URDF links, collision shapes, and parametric parts so gravity (`[0, -9.81, 0]`) and inertia match physical scale.
2. **Author & Preview `.urdf` Models**:
   - Write self-contained `.urdf` XML files inside `3d-assets/` (or `TESSELFORGE_ASSETS_DIR`) using inline primitives or local `.stl`/`.obj`/`.glb`/`.gltf` `<mesh filename="..."/>` references (safely bundled in memory via `urdfMeshMap` up to `4 MB`; remote URLs, `package://`, symlinks, and traversal paths are blocked).
   - Call `tesselforge_list_assets` to confirm discovery (includes `"urdf"` in `supportedFormats` and supports safe `directory` filtering) and `tesselforge_preview_3d` to load the `.urdf` (served as `application/xml; charset=utf-8` with inline base64 up to `5 MB`).
   - Open the **Joints** section (`#urdfJointsSection`) in the viewport `#inspector` to scrub every `revolute`, `continuous`, and `prismatic` joint live within its configured `<limit lower="..." upper="...">` bounds (`-PI..PI` default for `continuous`); `<mimic>` child joints are coupled automatically to their parent slider without duplicate controls.
   - Inspect raw XML directly in `#codeView` inside the viewport.
3. **Build Mechanical Links, Shafts & Mounts**:
   - Use `tesselforge_build_part` with `cylinderAxis` (`"x"`, `"y"`, or `"z"`) for bearings, drive shafts, wheel hubs, and servo horns without manual rotation steps.
   - Use `tesselforge_pattern` (`radial` for bolt circles/gear teeth, `linear` for rail mounts) and `tesselforge_merge` to produce multi-material `.glb` sub-assemblies.
   - Check link spacing and watertightness with `tesselforge_measure_and_check` before rigging.
4. **Validate Physics & Contacts with `tesselforge_simulate`**:
   - Run deterministic rigid-body and articulated multibody checks via `@dimforge/rapier3d-compat` WASM using explicit `bodies[]` (`box`, `sphere`, `cylinder`, `convexHull`, `trimesh`), registry `solidIds[]`, or a merged `.glb`/`.obj` `filePath` (with `colliderMode`).
   - Connect links with `joints[]` (`fixed`, `revolute`, `prismatic`, optional `axis` and `limits` enforced via Rapier `setLimits`).
   - Set `mass: 0` for fixed base plates or frames, `groundY: 0` for floor contact checks, and `recordKeyframes: true` (`keyframeStride: 10`) when tracing drop or settle trajectories.
   - Inspect `finalBodies` (`position`, `rotationDeg`, `linearVelocity`, `asleep`, `displacement`), body-to-body `contacts`, and `groundContacts` to catch tipping, tunneling, or unintended collisions.
5. **Render & Document**:
   - Capture verification shots with `tesselforge_render_png` (supports `.glb`, `.gltf`, `.obj`, and `.urdf` with local `urdfMeshMap` bundling; presets: `iso`, `front`, `top`, `side`), inspect every fresh render via `read_file`, and report exact joint limits, link dimensions, and post-settle simulation outcomes.

## Guardrails
- Keep URDF files offline-ready using inline primitive visuals when external mesh packages are unavailable.
- Never require external robotics or CAD plugins; TesselForge runs standalone with `urdf-loader` and Rapier WASM.
- Follow the strict zero-emoji policy across URDF comments, part IDs, logs, and reports.
