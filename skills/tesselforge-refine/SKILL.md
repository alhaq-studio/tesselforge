---
name: tesselforge-refine
description: Change an existing TesselForge 3D model.
disable-model-invocation: true
---

First check that the `tesselforge_*` tools are available in this session. Some hosts add a prefix to tool names, and some load them on demand, so look for them before deciding they are missing. If they are unavailable, tell the user to enable the TesselForge plugin's MCP server and to check that Node.js 20 or later is installed and on `PATH`, then stop.

# Refine a 3D model

If the user gave no change, ask what to change.

## Parts built in this session
Use this route when the model's parts were built with `tesselforge_build_part` in this session and the user did not ask for AI refinement.
1. For each part to change, call `tesselforge_transform` with the part's current ID as `solidId`, a new `outId`, and `scale`, `rotate`, or `translate`. Transforms apply around the origin, in that order. To resize a part in place, transform its original unpositioned part and include the full `translate` again.
2. For a shape change that a transform cannot make, build a replacement with `tesselforge_build_part` and position it.
3. Call `tesselforge_merge` with a new `outId` (for example `<name>_v2`), every part of the model in `solidIds` including unchanged ones, and `cleanupParts: true`.
4. If a part ID is missing because the server restarted, rebuild the parts with `tesselforge_build_part` or use the routes below.
5. Report `resolvedPath` and show the result as `/tesselforge-preview` describes.

## Saved `.js` model
Call `tesselforge_status`. If the model is a saved `.js` file and `hasGeminiKey` is true, call `tesselforge_refine_3d` with `prompt` and the file's path as `assetPath`. Use `resolvedPath` from an earlier result, or a name from `tesselforge_list_assets`. Report `resolvedPath`. Viewing a `.js` model needs the IDE viewport: tell the user to run **TesselForge: Preview in 3D Viewport** from the Command Palette and choose that file. If the TesselForge extension is not installed, say that preview needs the IDE viewport.

## Otherwise
Explain that AI refinement needs a Gemini key (`GEMINI_API_KEY` in the environment) and a `.js` model. Offer to rebuild the model with `tesselforge_build_part` and `tesselforge_merge`.
