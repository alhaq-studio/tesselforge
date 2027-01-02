# URDF Authoring & Offline Bundling Playbook

Focused reference for authoring `.urdf` mechanisms that preview, articulate, and render cleanly offline in TesselForge Studio.

## 1. Coordinate Frames & Units
- Use **meters (`m`)** and right-handed coordinates consistently across `<link>`, `<joint>`, `<visual>`, `<collision>`, and parametric parts built via `tesselforge_build_part`.
- URDF uses **Z-up**; TesselForge's Three.js viewport rotates loaded robots by `rotation.x = -Math.PI / 2` to map ROS Z-up into viewport Y-up automatically.
- Do not double-rotate root links inside the URDF to compensate for Y-up.

## 2. Offline Local Mesh Bundling (`urdfMeshMap`)
- Reference local `.stl`, `.obj`, `.glb`, or `.gltf` meshes using paths relative to the `.urdf` directory (for example `meshes/gear_shoulder.stl`).
- Both `tesselforge_preview_3d` and `tesselforge_render_png` bundle referenced local meshes into `urdfMeshMap` in memory up to a **4 MB** total budget.
- Blocked references (recorded in `skippedUrdfMeshes`): remote URLs (`http://`, `https://`, `ftp://`), `data:`, `package://`, symlinks, and path-traversal (`..`) escapes.
- Keep `meshes/` inside `3d-assets/` (or `TESSELFORGE_ASSETS_DIR`) alongside the `.urdf` file so portable bundles stay self-contained.

## 3. Joint Types & `<mimic>` Coupling
- Supported interactive joint types in `#urdfJointsSection`: `revolute`, `continuous`, and `prismatic`.
- Always provide explicit `<limit lower="..." upper="..." effort="..." velocity="..."/>` for `revolute` and `prismatic` joints (`continuous` defaults to `-PI..PI` in the slider).
- Use `<mimic joint="<parent_joint>" multiplier="-1" offset="0"/>` for mirrored parallel-jaw grippers or coupled linkages. The viewport automatically hides duplicate child sliders and appends `[+N]` to the master slider label.

## 4. Never Hardcode Jaw or Tool Axes
- Different arm revisions orient gripper closing axes along `+/-X` or `+/-Y`.
- Always read `<joint><axis xyz="..."/>` and link geometry bounds when computing grasp alignment or symmetric offsets instead of assuming a fixed axis.

## 5. Toothed Gears in URDF Assemblies
- Build watertight spur gears using `tesselforge_build_part` with `primitive: "gear"` (`teeth`, `module`, `boreRadius`, `pressureAngleDeg`, `height`, `cylinderAxis`).
- Verify `isWatertight: true` and positive volume with `tesselforge_measure_and_check`, then export binary `.stl` meshes into `3d-assets/meshes/` for crisp URDF referencing.
