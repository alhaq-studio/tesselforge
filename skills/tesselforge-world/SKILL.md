---
name: tesselforge-world
description: >-
  Use for offline seeded procedural terrain/biome worlds (pipeline: "local") or
  optional BYO-key Gemini/HuggingFace 3D scene generation and < 5 MB Draco+WebP
  optimization in TesselForge Studio. Don't use for precision mechanical CAD or
  URDF robotics.
---

# TesselForge 3D World & Environment Skill

Use this standalone workflow to generate, iteratively refine, light, inspect, and ship web-ready procedural 3D environments and composite scenes.

## Workflow
1. **Initialize a Persistent Project Context**:
   - Call `tesselforge_project_context` (`action: "create"`, `mode: "world"`, `name`, `stylePreset`, `description`) to maintain continuity across multi-turn environment builds.
   - Supported art directions include `realistic-pbr`, `stylized-lowpoly`, `cyberpunk-neon`, and `architectural-cad`.
2. **Generate Base Terrain & Architecture (`tesselforge_generate_3d`)**:
   - Use `generationType: "world"` with a clear, structured prompt specifying scale, terrain layout, landmarks, ground elevation (`y = 0`), lighting mood, and PBR material contrast.
   - Choose `pipeline: "local"` (with optional `seed`, `biome`: `"alpine"|"desert"|"island"|"canyon"|"forest"`, `worldSize`) for deterministic zero-API-key offline procedural terrain `.glb` generation (auto-selected when no Gemini key is configured), `pipeline: "gemini"` for editable procedural Three.js scene scripts, or `pipeline: "huggingface"` for neural mesh props exported as `.glb`.
   - Keep `optimize: true` so exported binary `.glb` assets apply Draco and WebP optimization automatically.
3. **Refine Iteratively (`tesselforge_refine_3d`)**:
   - Pass targeted natural language delta instructions (optionally scoped with `targetMeshName` and `projectId`) to adjust vegetation, architectural trim, lighting, or layout without regenerating from scratch.
   - Ground hero props and buildings cleanly on `y = 0` and maintain a consistent world unit scale (`m` recommended for scenes).
4. **Add Repeated Environmental Props (`tesselforge_pattern`)**:
   - Use `linear`, `grid`, or `radial` patterns for pillars, streetlights, bollards, fence posts, pavers, or trees built from modular parametric parts, then merge via `tesselforge_merge`.
5. **Inspect Lighting, Framing & Budget**:
   - Open the scene in the TesselForge Viewport (`tesselforge_preview_3d`) where procedural studio IBL (`THREE.PMREMGenerator`) illuminates metallic and rough surfaces consistently.
   - Capture verification frames with `tesselforge_render_png` (`preset`: `"iso"`, `"front"`, `"top"`, `"side"`, optional `darkBackground: true` for night/neon scenes).
   - Enforce the `< 5 MB` web delivery budget by running `tesselforge_optimize_3d` with `draco: true`, `textureFormat: "webp"`, and `maxTextureSize: 1024`.
6. **Export for Web or Apps**:
   - Use `tesselforge_export_3d` to output `.glb`, `.gltf`, `.html` (interactive standalone viewer), `.js`, `.ts`, `.tsx` (React Three Fiber), `.usdz`, or `.json`.

## Guardrails
- Store all generated scenes and textures under `3d-assets/` (or `TESSELFORGE_ASSETS_DIR`).
- Keep delivered `.glb` payloads under `5 MB` for smooth browser and mobile loading.
- Follow the strict zero-emoji policy across code, UI labels, comments, logs, and docs.
