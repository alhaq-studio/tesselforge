---
name: tesselforge-generate
description: Create a 3D object or world with TesselForge from a prompt.
disable-model-invocation: true
---

First check that the `tesselforge_*` tools are available in this session. Some hosts add a prefix to tool names, and some load them on demand, so look for them before deciding they are missing. If they are unavailable, tell the user to enable the TesselForge plugin's MCP server and to check that Node.js 20 or later is installed and on `PATH`, then stop.

# Generate a 3D model

If the user gave no prompt, ask what to create.

Call `tesselforge_status` and note `hasGeminiKey`. Then choose one route.

## AI generation, only on request
Use this route only when the user asks for AI or Gemini generation.
- If `hasGeminiKey` is false, say that AI generation requires a Gemini key set as `GEMINI_API_KEY` in the environment, and offer the offline routes below. Do not call Gemini.
- If `hasGeminiKey` is true, call `tesselforge_generate_3d` with `prompt` and `pipeline: "gemini"`. The output is saved as a `.js` file. Report `resolvedPath`. Viewing a `.js` model needs the IDE viewport: tell the user to run **TesselForge: Preview in 3D Viewport** from the Command Palette and choose that file. If the TesselForge extension is not installed, say that preview needs the IDE viewport.

## Worlds and terrain
Call `tesselforge_generate_3d` with `prompt`, `pipeline: "local"`, and `generationType: "world"`. Add `biome`, `seed`, or `worldSize` when the request implies them.

## Objects (default)
1. Pick one unit (`cm`, `dm`, or `m`) and split the object into a few simple parts.
2. Build each part with `tesselforge_build_part`, giving it a descriptive `partId` and explicit dimensions. Set `cylinderAxis` on cylinders. Parts are centered on the origin, and Y is up.
3. Position each part with `tesselforge_transform`, passing the part ID as both `solidId` and `outId`, plus `translate`. Reusing the ID lets the merge clean up intermediate files. Rest the whole object on `y = 0`.
4. Call `tesselforge_merge` with an `outId` for the object, every positioned part in `solidIds`, and `cleanupParts: true`. If `missing` is not empty, fix those parts and merge again.
5. Keep the list of part IDs, dimensions, materials, and positions in the conversation so `/tesselforge-refine` can change them later.

For detailed mechanical or product work, follow the `tesselforge-cad` or `tesselforge-product` skill.

## Finish
For a `.glb` result, report `resolvedPath` and show the model the way `/tesselforge-preview` describes: call `tesselforge_preview_3d` with that path as `filePath`, and if no interactive view opened, call `tesselforge_render_png` and show the image.
