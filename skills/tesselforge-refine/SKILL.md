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
1. For each part to change, rebuild it under the same `partId` with `tesselforge_build_part`, using the new dimensions or shape. Pass the part's `material` again, because rebuilding without it resets the material.
2. Position it again with `tesselforge_transform`, passing that ID as both `solidId` and `outId` and applying the full `scale`, `rotate`, and `translate`. Transforms work around the origin, in that order, so starting from a fresh part keeps the result predictable. To only move a part, skip the rebuild and pass the offset as `translate`.
3. Call `tesselforge_merge` with a new `outId` (for example `<name>_v2`), every part of the model in `solidIds` including unchanged ones, and `cleanupParts: true`. Pass the earlier `materials`, `emissive`, and `textures` maps again if they were used.
4. If a part ID is missing because the server restarted, rebuild the parts with `tesselforge_build_part` or use the routes below.
5. Report `resolvedPath` and show the result as `/tesselforge-preview` describes.

## Saved `.js` model
Call `tesselforge_status`. If the model is a saved `.js` file and `hasGeminiKey` is true, call `tesselforge_refine_3d` with `prompt` and the file's path as `assetPath`. Use `resolvedPath` from an earlier result, or a name from `tesselforge_list_assets`. Report `resolvedPath`. Viewing a `.js` model needs the IDE viewport: tell the user to run **TesselForge: Preview in 3D Viewport** from the Command Palette and choose that file. If the TesselForge extension is not installed, say that preview needs the IDE viewport.

## Otherwise
Explain that AI refinement needs a Gemini key (`GEMINI_API_KEY` in the environment) and a `.js` model. Offer to rebuild the model with `tesselforge_build_part` and `tesselforge_merge`.
