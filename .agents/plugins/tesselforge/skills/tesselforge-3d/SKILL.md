---
name: tesselforge-3d
description: >-
  Interactive 3D asset generation, viewport inspection, and Draco/WebP web optimization studio.
  Enables procedural Three.js geometry synthesis via Google Gemini, neural mesh synthesis via HuggingFace,
  and automated gltf-transform optimization (<5MB delivery payload).
---

# TesselForge 3D Asset Studio Skill

TesselForge is the official 3D asset creation and optimization toolkit for VS Code and Antigravity IDE.
It equips agents to generate, preview, optimize, and inspect WebGL/PBR-ready 3D models (`.glb` / `.gltf`).

--------------------------------------------------------------------------------

## Capabilities & Architecture

TesselForge operates across core subsystems:
1. **Interactive Viewport (`tesselforge.openViewport`)**: Three.js WebGL canvas with OrbitControls, PBR/HDRI lighting, wireframe mode, and live polygon/texture inspector.
2. **Multi-Format 3D & Web Exporter**: One-click export supporting 9 industry-standard formats:
   - 📦 **Standard 3D**: Binary GLTF (`.glb`), JSON GLTF (`.gltf`), Wavefront OBJ (`.obj`), Stereolithography (`.stl`), Polygon Format (`.ply`), Apple USDZ (`.usdz`).
   - 🌐 **Web & Developer**: Standalone Interactive Web Viewer (`.html` with embedded Three.js and OrbitControls), Procedural Source Script (`.js` / `.ts`), and Scene Object3D JSON (`.json`).
3. **In-Viewport AI Refinement Bar (Delta Prompting)**: Floating natural language prompt bar to iterate and refine active 3D models with Gemini without rewriting from scratch.
4. **Interactive Sub-mesh Picking & Transform Gizmos**: Raycasting mesh selector with TransformControls (`[W]` Translate, `[E]` Rotate, `[R]` Scale, `[Esc]` Deselect) and real-time inspector HUD sync.
5. **Pre-built Realistic Asset Library**: Built-in procedural models (Mountain Terrain & Surfaces, Aquatic Water & Waves, Pine Forest & Trees, Ancient Obelisk, Cyberpunk Energy Core) available on demand with live code inspection.
6. **Live Auto-Reload & Document Sync**: Real-time hot-reloading as you type in workspace files (`.js`, `.ts`, `.html`) or in the in-viewport script editor with error isolation.
7. **Mode A — Procedural Three.js (Gemini)**: High-speed parametric mesh generation returning executable Three.js geometry exported to clean GLTF.
8. **Mode B — Neural Mesh Synthesis (HuggingFace)**: Text-to-3D or Image-to-3D inference (Hunyuan3D, TripoSR, Shap-E) streaming full `.glb` binaries.
9. **Optimization Engine (`@gltf-transform`)**: Automatic Draco geometry compression, WebP texture conversion, and strict `<5MB` payload enforcement.

--------------------------------------------------------------------------------

## Agent MCP Tools

When interacting with TesselForge programmatically, invoke these MCP tool endpoints:

### 1. `tesselforge_generate_3d`
Generate a 3D asset from a text description and save it into the workspace in any supported format.
- **Parameters**:
  - `prompt` (string, required): Detailed visual description of the 3D model.
  - `pipeline` (string, optional, default `"gemini"`): `"gemini"` (procedural code) or `"huggingface"` (neural mesh).
  - `model` (string, optional): Model ID (e.g. `"gemini-3.7-flash"`, `"TencentARC/Hunyuan3D-1"`).
  - `filename` (string, optional): Target output filename (e.g. `"wooden_chest.glb"`).
  - `format` (string, optional, default `"glb"`): Target format (`"glb"`, `"gltf"`, `"obj"`, `"stl"`, `"ply"`, `"usdz"`, `"html"`, `"js"`, `"json"`).
  - `optimize` (boolean, optional, default `true`): Apply Draco & WebP optimization.

### 2. `tesselforge_refine_3d`
Applies targeted natural language delta modifications to an existing procedural Three.js 3D model using Gemini without rewriting from scratch.
- **Parameters**:
  - `prompt` (string, required): Natural language refinement request (e.g. `"Add gold engravings and runic inlays"`).
  - `originalCode` (string, optional): Source code of existing `createModel(THREE)` script.
  - `assetPath` (string, optional): Path to existing `.js` procedural script file.
  - `model` (string, optional): Model variant (`"gemini-3.7-flash"`).

### 3. `tesselforge_export_3d`
Exports or converts 3D assets to standard 3D or web formats.
- **Parameters**:
  - `format` (string, required): One of `"glb"`, `"gltf"`, `"obj"`, `"stl"`, `"ply"`, `"usdz"`, `"html"`, `"js"`, `"json"`.
  - `inputPath` (string, optional): Path to input model. If omitted, exports the active viewport model.
  - `outputPath` (string, optional): Custom destination file path.

### 4. `tesselforge_optimize_3d`
Compress and optimize an existing `.glb` or `.gltf` asset in the workspace.
- **Parameters**:
  - `inputPath` (string, required): Relative or absolute path to the `.glb`/`.gltf` file.
  - `outputPath` (string, optional): Target output path (defaults to in-place replacement or `_optimized.glb`).
  - `draco` (boolean, optional, default `true`): Enable Draco vertex compression.
  - `textureFormat` (string, optional, default `"webp"`): Target texture format (`"webp"`, `"png"`, `"jpeg"`).
  - `maxTextureSize` (number, optional, default `1024`): Maximum texture resolution.

### 5. `tesselforge_preview_3d`
Open or reveal the 3D Viewport and load the specified model.
- **Parameters**:
  - `filePath` (string, required): Path to the 3D asset to render in the viewport.

### 6. `tesselforge_list_assets`
List all 3D assets in the configured workspace assets directory.
- **Parameters**:
  - `directory` (string, optional): Subdirectory to scan (defaults to configured `3d-assets`).

### 7. `tesselforge_project_context`
Create, switch, inspect, or reset persistent project-scoped 3D Model and 3D World design contexts.
- **Parameters**:
  - `action` (string, optional, default `"list"`): `"list"`, `"get"`, `"create"`, `"activate"`, or `"reset"`.
  - `projectId` (string, optional): Target project ID.
  - `name` (string, optional): Project name when `action` is `"create"`.
  - `mode` (string, optional): `"model"` or `"world"`.

## Universal Agent Transports & API Manager
- **MCP Stdio**: `node dist/mcp/McpStdioServer.js` (supports both `Content-Length` and NDJSON JSON-RPC 2.0 framing).
- **MCP Streamable HTTP**: `POST /api/mcp` and discovery at `/.well-known/mcp.json` (when running `npm run dev` / `npm start`).
- **OpenAPI 3.1 & Platform Snippets**: `GET /api/openapi.json` and `GET /api/agents/configs`.
- **Encrypted API Key Vault**: Browser-local AES-256-GCM vault (`web/cryptoVault.js`) passing ephemeral `X-User-Gemini-Key` / `X-User-HF-Key` headers per request.

--------------------------------------------------------------------------------

## Procedural Three.js Generation Guidelines (Gemini Mode A)

When prompting or generating procedural code via Gemini:
- Construct valid Three.js scene graphs using standard geometries (`BoxGeometry`, `CylinderGeometry`, `SphereGeometry`, `ExtrudeGeometry`) or custom `BufferGeometry`.
- Apply PBR materials (`MeshStandardMaterial`, `MeshPhysicalMaterial`) with roughness (0.2–0.8), metalness (0.0–1.0), and semantic vertex or material colors.
- Group sub-components under a root `THREE.Group()`.
- Center the object bounding box at `(0, 0, 0)` with the base resting on the ground plane `y = 0`.
- Ensure all meshes have computed vertex normals (`geometry.computeVertexNormals()`).

--------------------------------------------------------------------------------

## Web Optimization Standards

All generated assets are filtered through the `@gltf-transform` pipeline:
- **Draco Compression**: Compresses `POSITION`, `NORMAL`, `TEXCOORD_0`, and index buffers.
- **Texture Transcoding**: Resizes textures > 1024x1024 and transcodes PNG/JPEG into WebP for optimal browser transfer.
- **Payload Budget**: Target `< 5 MB` total file size for high-performance web and mobile delivery.
