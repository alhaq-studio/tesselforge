# TesselForge Integration Rule

When working in a project that contains 3D assets (`.glb`, `.gltf`), or when the user asks about 3D model generation, optimization, or web-ready asset creation, consider using the TesselForge MCP tools:

- `tesselforge_generate_3d` — Generate a 3D model from a text prompt via Gemini (procedural code) or HuggingFace (neural mesh synthesis).
- `tesselforge_optimize_3d` — Apply Draco compression and texture optimization to reduce file size for web delivery.
- `tesselforge_preview_3d` — Open the interactive 3D viewport in VS Code to inspect a model.
- `tesselforge_list_assets` — List all `.glb`/`.gltf` assets in the workspace assets directory.

All generated assets are saved to the `3d-assets/` directory in the workspace root by default.
