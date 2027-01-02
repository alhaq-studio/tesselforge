---
name: tesselforge-export
description: Convert a 3D model to glb, gltf, obj, stl, or ply with TesselForge.
disable-model-invocation: true
---

First check that the `tesselforge_*` tools are available in this session. Some hosts add a prefix to tool names, and some load them on demand, so look for them before deciding they are missing. If they are unavailable, tell the user to enable the TesselForge plugin's MCP server and to check that Node.js 20 or later is installed and on `PATH`, then stop.

# Export a 3D model

1. Choose `inputPath`: the path the user gave, or the latest model `resolvedPath` from this session that is a `.glb`, `.gltf`, or `.obj`. Ignore paths to rendered PNG images. If there is none, call `tesselforge_list_assets` and ask which file to export. The source must be `.glb`, `.gltf`, or `.obj`.
2. Choose `format`: one of `glb`, `gltf`, `obj`, `stl`, or `ply`. If the format is missing or unsupported, list these five and ask.
3. Call `tesselforge_export_3d` with `inputPath` and `format`. Add `outputPath` only if the user named a destination.
4. Report the returned `resolvedPath` and `sizeBytes`.
