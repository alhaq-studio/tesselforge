---
name: tesselforge-preview
description: Preview a 3D model with TesselForge.
disable-model-invocation: true
---

First check that the `tesselforge_*` tools are available in this session. Some hosts add a prefix to tool names, and some load them on demand, so look for them before deciding they are missing. If they are unavailable, tell the user to enable the TesselForge plugin's MCP server and to check that Node.js 20 or later is installed and on `PATH`, then stop.

# Preview a 3D model

Use the path the user gave, or the latest model `resolvedPath` from this session. Ignore paths to rendered PNG images. If there is none, call `tesselforge_list_assets` and ask which file to open.

For a `.js` model, do not call the preview tools. Viewing a `.js` model needs the IDE viewport: tell the user to run **TesselForge: Preview in 3D Viewport** from the Command Palette and choose that file. If the TesselForge extension is not installed, say that preview needs the IDE viewport. Then stop.

1. Call `tesselforge_preview_3d` with the path as `filePath`.
2. If no interactive view opened, call `tesselforge_render_png` with the same `filePath` and show the image at the returned `resolvedPath`. Assume no view opened unless this host is known to display MCP App views or the user says one opened. Rendering supports `.glb`, `.gltf`, `.obj`, and `.urdf`. For `.stl` and `.ply`, or if rendering fails, report `resolvedPath` and any error.
3. Mention that with the TesselForge extension installed, **TesselForge: Preview in 3D Viewport** in the Command Palette opens the file in the interactive viewport.
