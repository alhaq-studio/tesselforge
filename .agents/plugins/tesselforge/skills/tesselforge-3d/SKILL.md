---
name: tesselforge-3d
description: >-
  Interactive 3D asset generation, local parametric/boolean modeling (manifold-3d),
  viewport inspection, and Draco/WebP web optimization studio. Enables procedural
  Three.js synthesis via Gemini, neural mesh synthesis via HuggingFace, and
  automated gltf-transform optimization (<5MB delivery payload).
---

# TesselForge 3D Asset Studio Skill

TesselForge is the 3D asset creation, inspection, and optimization toolkit for VS Code, Antigravity IDE, and any MCP-compatible host.
All hosts share the single canonical viewport (`src/engine/viewportHtml.ts`) and MCP tool engine (`src/server/agentHub.ts`).

## Distribution & Marketplaces
- **VS Code Marketplace**: https://marketplace.visualstudio.com/items?itemName=alhaq-studio.tesselforge
- **Open VSX Registry**: https://open-vsx.org/extension/alhaq-studio/tesselforge
- **Releases & Offline MCP Bundle**: https://github.com/alhaq-studio/tesselforge/releases
- **Web Studio**: https://forge.alhaq.uk

--------------------------------------------------------------------------------

## Capabilities & Architecture

1. **Canonical Interactive Viewport (`src/engine/viewportHtml.ts`)**: Shared self-contained Three.js WebGL viewer used by the web app (`apps/web/dist/studio.html`), VS Code extension (`ViewportPanel.ts`), and Antigravity plugin (`ui://tesselforge/viewport.html`). Includes OrbitControls, PBR/HDRI lighting, wireframe mode, transform gizmos, and live polygon/texture inspection.
2. **Local Parametric & Boolean Engine (`manifold-3d`)**: Deterministic solid creation, transforms, and CSG booleans (`union`, `subtract`, `intersect`). Each operation exports both `3d-assets/<name>.obj` and `3d-assets/<name>.glb` with embedded PBR material presets.
3. **Mode A — Procedural Three.js (Gemini)**: Parametric mesh generation returning executable Three.js geometry exported to clean GLTF/GLB.
4. **Mode B — Neural Mesh Synthesis (HuggingFace)**: Text-to-3D or Image-to-3D inference streaming `.glb` binaries.
5. **Optimization Engine (`@gltf-transform`)**: Draco geometry compression, WebP texture transcoding, and `<5MB` delivery payload enforcement.
6. **Multi-Format Export**: Supports `.glb`, `.gltf`, `.obj`, `.stl`, `.ply`, `.usdz`, `.html`, `.js`, and `.json`.

--------------------------------------------------------------------------------

## Agent MCP Tools

All 10 tools registered in `src/server/agentHub.ts`:

### Local Solid / CSG Modeling (Automatic `.obj` + PBR `.glb` Export)

#### 1. `tesselforge_build_part`
Create a named parametric solid primitive with an optional PBR material preset and export both `.obj` and `.glb` to `3d-assets/`.

#### 2. `tesselforge_transform`
Apply translate/rotate/scale transforms to an existing solid created by `tesselforge_build_part`, exporting updated `.obj` and PBR `.glb` files.

#### 3. `tesselforge_boolean`
Perform CSG boolean operations (`union`, `subtract`, `intersect`) between two existing solids, exporting the resulting `.obj` and PBR `.glb` files.

### AI Generation, Refinement & Export

#### 4. `tesselforge_generate_3d`
Generate a 3D asset from a text prompt and save it into the workspace.
- `prompt` (string, required): Detailed visual description of the 3D model or world.
- `pipeline` (string, optional, default `"gemini"`): `"gemini"` or `"huggingface"`.
- `model` (string, optional): Model ID (e.g. `"gemini-3.7-flash"`, `"TencentARC/Hunyuan3D-1"`).
- `filename` (string, optional): Target output filename (e.g. `"wooden_chest.glb"`).
- `format` (string, optional, default `"glb"`): `"glb"`, `"gltf"`, `"obj"`, `"stl"`, `"ply"`, `"usdz"`, `"html"`, `"js"`, `"json"`.
- `optimize` (boolean, optional, default `true`): Apply Draco & WebP optimization.

#### 5. `tesselforge_refine_3d`
Apply targeted natural language delta modifications to an existing procedural Three.js model using Gemini without rewriting from scratch.
- `prompt` (string, required): Refinement request.
- `originalCode` (string, optional): Source code of existing `createModel(THREE)` script.
- `assetPath` (string, optional): Path to existing `.js` procedural script file.
- `model` (string, optional): Model variant (`"gemini-3.7-flash"`).

#### 6. `tesselforge_export_3d`
Export or convert 3D assets to standard 3D or web formats.
- `format` (string, required): `"glb"`, `"gltf"`, `"obj"`, `"stl"`, `"ply"`, `"usdz"`, `"html"`, `"js"`, `"json"`.
- `inputPath` (string, optional): Path to input model (omitted exports active viewport model).
- `outputPath` (string, optional): Custom destination path.

### Optimization, Preview & Workspace Management

#### 7. `tesselforge_optimize_3d`
Compress and optimize an existing `.glb` or `.gltf` asset in the workspace.
- `inputPath` (string, required): Relative or absolute path to `.glb`/`.gltf`.
- `outputPath` (string, optional): Target output path.
- `draco` (boolean, optional, default `true`): Enable Draco vertex compression.
- `textureFormat` (string, optional, default `"webp"`): `"webp"`, `"png"`, or `"jpeg"`.
- `maxTextureSize` (number, optional, default `1024`): Maximum texture resolution.

#### 8. `tesselforge_preview_3d`
Open or reveal the 3D Viewport and load the specified model.
- `filePath` (string, required): Path to the 3D asset to render.

#### 9. `tesselforge_list_assets`
List all 3D assets in the configured workspace assets directory.
- `directory` (string, optional): Subdirectory to scan (defaults to `3d-assets`).

#### 10. `tesselforge_project_context`
Create, switch, inspect, or reset persistent project-scoped 3D Model and 3D World design contexts.
- `action` (string, optional, default `"list"`): `"list"`, `"get"`, `"create"`, `"activate"`, or `"reset"`.
- `projectId` (string, optional): Target project ID.
- `name` (string, optional): Project name when `action` is `"create"`.
- `mode` (string, optional): `"model"` or `"world"`.

--------------------------------------------------------------------------------

## Universal Agent Transports & API Manager
- **MCP Stdio**: `node dist/mcp/McpStdioServer.js` (supports `Content-Length` and NDJSON JSON-RPC 2.0 framing).
- **MCP Streamable HTTP**: `POST /api/mcp` and discovery at `/.well-known/mcp.json`.
- **OpenAPI 3.1 & Platform Snippets**: `GET /api/openapi.json` and `GET /api/agents/configs`.
- **Encrypted API Key Vault**: Browser-local AES-256-GCM vault (`web/cryptoVault.js`) passing ephemeral `X-User-Gemini-Key` / `X-User-HF-Key` headers per request.

--------------------------------------------------------------------------------

## Procedural Three.js Generation Guidelines (Gemini Mode A)
- Construct valid Three.js scene graphs using standard geometries (`BoxGeometry`, `CylinderGeometry`, `SphereGeometry`, `ExtrudeGeometry`) or custom `BufferGeometry`.
- Apply PBR materials (`MeshStandardMaterial`, `MeshPhysicalMaterial`) with roughness (0.2-0.8), metalness (0.0-1.0), and semantic vertex or material colors.
- Group sub-components under a root `THREE.Group()`.
- Center the object bounding box at `(0, 0, 0)` with the base resting on the ground plane `y = 0`.
- Ensure all meshes have computed vertex normals (`geometry.computeVertexNormals()`).

--------------------------------------------------------------------------------

## Web Optimization Standards
- **Draco Compression**: Compresses `POSITION`, `NORMAL`, `TEXCOORD_0`, and index buffers.
- **Texture Transcoding**: Resizes textures > 1024x1024 and transcodes PNG/JPEG into WebP.
- **Payload Budget**: Target `< 5 MB` total file size for web and mobile delivery.
