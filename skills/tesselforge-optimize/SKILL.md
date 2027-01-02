---
name: tesselforge-optimize
description: Compress a .glb model with Draco using TesselForge.
disable-model-invocation: true
---

First check that the `tesselforge_*` tools are available in this session. Some hosts add a prefix to tool names, and some load them on demand, so look for them before deciding they are missing. If they are unavailable, tell the user to enable the TesselForge plugin's MCP server and to check that Node.js 20 or later is installed and on `PATH`, then stop.

# Optimize a 3D model

Use the path the user gave, or the latest model `resolvedPath` from this session that is a `.glb`. Ignore paths to rendered PNG images. If there is none, call `tesselforge_list_assets` and ask which file to optimize. The file must be a `.glb` inside the assets folder, which `tesselforge_status` reports as `assetsDir`.

1. Call `tesselforge_optimize_3d` with:
   - `inputPath`: the model's `resolvedPath`.
   - `outputPath`: a different file in the same folder, such as `<name>-optimized.glb`. Always set it, because the tool overwrites the input by default.
2. Report `originalSizeBytes`, `optimizedSizeBytes`, and the new `resolvedPath`. Pass on `warning` if the result has one.
