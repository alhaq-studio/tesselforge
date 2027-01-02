---
name: tesselforge-help
description: Show TesselForge commands, status, and available assets.
disable-model-invocation: true
---

First check that the `tesselforge_*` tools are available in this session. Some hosts add a prefix to tool names, and some load them on demand, so look for them before deciding they are missing. If they are unavailable, tell the user to enable the TesselForge plugin's MCP server and to check that Node.js 20 or later is installed and on `PATH`, then stop.

# TesselForge help

Call `tesselforge_status`, then `tesselforge_list_assets`.

Summarize whether the modeling and physics engines and PNG rendering are ready, whether a Gemini key is set, where assets are stored (`assetsDir`), and which assets exist.

Then list these commands:
- `/tesselforge-generate`: create an object or a terrain world. No API key is needed.
- `/tesselforge-refine`: change a model built in this session, or a saved `.js` model with a Gemini key.
- `/tesselforge-preview`: show a model in the viewport or as an image.
- `/tesselforge-optimize`: save a Draco-compressed copy of a `.glb`.
- `/tesselforge-export`: convert a model to `glb`, `gltf`, `obj`, `stl`, or `ply`.
- `/tesselforge-help`: show this help.

Mention that with the TesselForge extension installed, **TesselForge: Preview in 3D Viewport** in the Command Palette opens model files.
