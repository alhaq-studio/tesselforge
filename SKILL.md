---
name: tesselforge-3d
description: >-
  Use when creating, modifying, inspecting, simulating, or optimizing standalone
  3D assets in TesselForge Studio when no narrower domain skill applies. Don't
  use when a commercial desktop CAD/ECAD suite or physical robot hardware driver
  is explicitly requested.
---

# TesselForge 3D Asset Studio (Routing Hub)

TesselForge is a 100% standalone 3D creation, simulation, inspection, and optimization toolkit for VS Code, Antigravity IDE, Web, and any MCP-compatible host. Built-in open-source engines: `manifold-3d`, `Three.js`, `@dimforge/rapier3d-compat`, `urdf-loader`, and `@gltf-transform`.

## Domain Skills (Load the Single Matching Skill First)
| Domain | Skill | Primary Tools |
|---|---|---|
| Parametric / CSG solids, gears, hollow shells, clearances | `tesselforge-cad` | `tesselforge_build_part`, `boolean`, `transform`, `pattern`, `merge`, `measure_and_check` |
| Consumer hardware enclosures, PBR textures, studio renders | `tesselforge-product` | `roundedBox`, `tesselforge_pattern`, `merge` (`materials`/`textures`/`emissive`), `render_png` |
| URDF robotics, `<mimic>` joints, gears, Rapier physics | `tesselforge-robotics` | `tesselforge_preview_3d`, `build_part` (`gear`/`cylinderAxis`), `simulate`, `render_png` |
| Offline procedural worlds, AI generation, `< 5 MB` delivery | `tesselforge-world` | `tesselforge_generate_3d` (`local`/`gemini`/`huggingface`), `refine_3d`, `optimize_3d`, `export_3d` |

## Deep Engine & Reference Guides
- Robotics & simulation playbooks: `tesselforge-robotics/references/` (`urdf_authoring.md`, `rapier_sim_guide.md`, `print_and_fit.md`)
- Always-on guardrails: the TesselForge engineering rules bundled with the plugin

## Core Tool Index (23 MCP Tools)
- **Modeling & Assembly**: `tesselforge_build_part` (`box`, `cylinder`, `sphere`, `roundedBox`, `gear`, `wallThickness`, `openFace`), `tesselforge_transform`, `tesselforge_boolean`, `tesselforge_pattern`, `tesselforge_merge`
- **Verification & Physics**: `tesselforge_measure_and_check` (watertight, mass, `fillFactor`, `shellThickness`, `narrowPhase`, `checkPrintability`, `pinBaseline`/`diffBaseline`), `tesselforge_simulate` (Rapier WASM, `convexHull`/`trimesh`, `fixed`/`revolute`/`prismatic` joints, motors, `frictionCombineRule`, `slipMm`), `tesselforge_solve_ik` (URDF DLS inverse kinematics + ROM sweep)
- **AI Generation & Export**: `tesselforge_generate_3d` (`local`, `gemini`, `huggingface`), `tesselforge_refine_3d`, `tesselforge_export_3d` (converts to `glb`, `gltf`, `obj`, `stl`, `ply`), `tesselforge_optimize_3d` (Draco, `< 5 MB`)
- **Viewport, Rendering & Workspace**: `tesselforge_preview_3d` (`.glb`/`.gltf`/`.obj`/`.urdf`), `tesselforge_render_png` (`.glb`/`.gltf`/`.obj`/`.urdf` headless SwiftShader + 2x2 contact sheet), `tesselforge_viewport_control`, `tesselforge_viewport_inspect`, `tesselforge_status`, `tesselforge_open_file`, `tesselforge_list_assets`, `tesselforge_project_context`
- **App-Only Helpers**: `tesselforge_get_scene_delta`, `tesselforge_record_pick`, `tesselforge_delete_asset`

## Canonical Viewport & Transports
- **Shared Viewport (`src/engine/viewportHtml.ts`)**: OrbitControls, studio IBL (`PMREMGenerator`), Exploded View, Section Plane, wireframe/clay/code views, hover tooltip, click dimensions card, URDF `<mimic>` joint sliders, and offline local mesh decoding (`urdfMeshMap`).
- **Transports**: MCP Stdio (`dist/mcp/McpStdioServer.js`, respects `TESSELFORGE_ASSETS_DIR`), Streamable HTTP (`POST /api/mcp`), OpenAPI 3.1 (`GET /api/openapi.json`), and discovery (`/.well-known/mcp.json`).

## Distribution
- **VS Code Marketplace**: https://marketplace.visualstudio.com/items?itemName=alhaq-studio.tesselforge
- **Open VSX Registry**: https://open-vsx.org/extension/alhaq-studio/tesselforge
- **Releases & Offline MCP Bundle**: https://github.com/alhaq-studio/tesselforge/releases
- **Web Studio**: https://forge.alhaq.uk

## Guardrails
- Follow the TesselForge engineering rules: one unit scale per assembly, never fabricate numbers, verify fixes on fresh renders (`read_file`), keep `.glb` deliverables `< 5 MB`, and enforce the strict zero-emoji policy (`[OK]`, `[INFO]`, `[WARNING]`, `[ERROR]`).
