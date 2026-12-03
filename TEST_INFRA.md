# TesselForge Test Infrastructure & 4-Tier Test Specification (TEST_INFRA.md)

**Document Version**: 1.0.0  
**Project**: TesselForge (VS Code & Antigravity IDE 3D Studio Extension)  
**Methodology**: 4-Tier Opaque-Box Automated Test Matrix + Headless Mock Verification  

---

## 1. Overview & Test Infrastructure Architecture

The TesselForge test infrastructure is designed for 100% automated, deterministic, headless execution across local developer environments and CI/CD pipelines. It validates the full surface area of the extension—including Extension Host lifecycle, configuration management, 3D Webview RPC protocols, Three.js viewport metrics, Google Gemini procedural generation, HuggingFace mesh inference, `@gltf-transform` Draco/WebP optimization, Antigravity `SKILL.md`, and Model Context Protocol (MCP) tools.

```
┌─────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                   TESSELFORGE TEST RUNNER TOPOLOGY                               │
├─────────────────────────────────────────────────────────────────────────────────────────────────┤
│                                                                                                 │
│  ┌───────────────────────────────────────────────────────────────────────────────────────────┐  │
│  │                                 Test Runner (`test/runTest.ts`)                           │  │
│  │  - Headless Node.js Native Test Engine (`node:test` + `node:assert`)                      │  │
│  │  - Zero Live Network Dependencies (Deterministic Mocks & Synthetic Fixtures)             │  │
│  │  - Total Suites: 7 | Total Test Cases: 140+ across 4 Tiers                                │  │
│  └──────────────┬─────────────────────────────────────────────────────────────┬──────────────┘  │
│                 │                                                             │                 │
│                 ▼                                                             ▼                 │
│  ┌───────────────────────────────┐                             ┌─────────────────────────────┐  │
│  │      Mock & Fixture Layer     │                             │      Executable Suites      │  │
│  │  - `test/mocks/vscode.ts`     │                             │  - `test/suite/core.test.ts`│  │
│  │  - `test/mocks/gemini.ts`     │                             │  - `test/suite/viewport.ts` │  │
│  │  - `test/mocks/hf.ts`         │                             │  - `test/suite/gemini.ts`   │  │
│  │  - `test/mocks/gltf.ts`       │                             │  - `test/suite/hf.test.ts`  │  │
│  │  - `test/fixtures/*.glb`      │                             │  - `test/suite/opt.test.ts` │  │
│  │  - Synthetic GLB generators   │                             │  - `test/suite/mcp.test.ts` │  │
│  │                               │                             │  - `test/suite/e2e.test.ts` │  │
│  └───────────────────────────────┘                             └─────────────────────────────┘  │
│                                                                                                 │
└─────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 2. 4-Tier Test Methodology

The test suite is partitioned into four rigorous testing tiers:

- **Tier 1: Feature Coverage**: Exhaustive functional verification of all 33 features identified in `PROJECT.md` (minimum 5 test cases per feature).
- **Tier 2: Boundary & Corner Cases**: Stress and resilience testing with empty inputs, malformed binary GLB headers, missing API keys, path traversal, texture dimensional limits, network timeouts, 503 cold starts, and 0-vertex geometries (minimum 5 test cases per feature).
- **Tier 3: Cross-Feature Combinations**: Pairwise and multi-module interaction testing (e.g. Gemini Procedural Code -> Draco Compression -> Viewport HUD Metrics -> Workspace Save; HuggingFace Stream -> WebP Transcoding -> Inspector HUD).
- **Tier 4: Real-World Application Scenarios**: Complete end-to-end user workflows simulating game development asset creation, autonomous AI agent pipelines, technical artist asset optimization, and chat-driven interactions.

---

## 3. Tier 1: Feature Coverage Matrix (>= 5 Tests Per Feature)

| Feature ID | Feature Name | Test ID Range | Key Verification Assertions |
|:---|:---|:---|:---|
| **F01** | Extension Manifest & Structure | `T1-F01-01` to `05` | Validates `package.json` manifest syntax, required contributes (commands, menus, configuration, chatParticipants), engines, main entry point, and icon path. |
| **F02** | TypeScript Build Config | `T1-F02-01` to `05` | Validates `tsconfig.json` target ES2022, CommonJS module, strict mode, sourceMaps, outDir `dist`, and exclude patterns. |
| **F03** | Extension Lifecycle & Channel | `T1-F03-01` to `05` | Validates `activate()` creates "TesselForge" OutputChannel, pushes disposables to `context.subscriptions`, logs startup, and `deactivate()` cleans up. |
| **F04** | Configuration Manager | `T1-F04-01` to `05` | Validates reading `geminiApiKey`, `huggingFaceToken`, `assetsDirectory`, `autoOptimize`, `dracoCompression`, `textureFormat`, `maxPayloadMB`, and `onDidChangeConfiguration` listener. |
| **F05** | Command Registration | `T1-F05-01` to `05` | Validates registration and execution of `tesselforge.openViewport`, `tesselforge.generateModel`, `tesselforge.optimizeModel`, `tesselforge.previewAsset`, `tesselforge.openSettings`. |
| **F06** | Workspace Asset Storage | `T1-F06-01` to `05` | Validates default `3d-assets` directory resolution, recursive directory creation, collision-free filename generation (`slug_1.glb`), and binary write. |
| **F07** | Antigravity SKILL.md | `T1-F07-01` to `05` | Validates `SKILL.md` presence at root, YAML frontmatter (`name: tesselforge-3d`, `description`), tool definitions, prompt guidelines, and optimization standards. |
| **F08** | MCP Tools Integration | `T1-F08-01` to `05` | Validates registration and execution of `tesselforge_generate_3d`, `tesselforge_optimize_3d`, `tesselforge_preview_3d`, `tesselforge_list_assets` tools and schema compliance. |
| **F09** | Chat Participant & Slash Commands | `T1-F09-01` to `05` | Validates `@tesselforge` chat participant registration, `/generate`, `/optimize`, `/preview`, `/help` slash command handlers, and streamed response formatting. |
| **F10** | ViewportPanel Webview Manager | `T1-F10-01` to `05` | Validates singleton lifecycle (`createOrShow`), `ViewColumn.Beside`, `retainContextWhenHidden: true`, CSP nonces, and panel disposal. |
| **F11** | Plain Three.js Viewport Engine | `T1-F11-01` to `05` | Validates WebGLRenderer setup, PerspectiveCamera, OrbitControls damping, resize handlers, and auto-framing bounding sphere calculation. |
| **F12** | Procedural Environment Lighting | `T1-F12-01` to `05` | Validates `RoomEnvironment` + `PMREMGenerator` IBL setup, key light, fill light, hemisphere light, and zero external HDR download dependency. |
| **F13** | Default Geometry | `T1-F13-01` to `05` | Validates default PBR cyan sphere and pedestal geometry creation, mesh hierarchy, and initial scene mounting on viewport open. |
| **F14** | Wireframe Mode Toggle | `T1-F14-01` to `05` | Validates non-destructive scene traversal, toggling `material.wireframe` true/false across single and multi-material meshes while preserving material references. |
| **F15** | Live Model Inspector HUD | `T1-F15-01` to `05` | Validates HUD metric extraction: triangle count, vertex count, mesh count, texture count & resolutions, bounding box dimensions, and file size estimation. |
| **F16** | Host-Webview RPC Bridge | `T1-F16-01` to `05` | Validates bidirectional JSON-RPC messaging (`loadGlbBinary`, `executeProceduralScript`, `setWireframe`, `modelUpdated`, `saveAssetToWorkspace`, `reportError`). |
| **F17** | Lightweight Rendering Defaults | `T1-F17-01` to `05` | Validates device pixel ratio clamping (`min(DPR, 2)`), 1024x1024 shadow map, ACESFilmic tone mapping, and deep WebGL resource disposal (`disposeHierarchy`). |
| **F18** | Mode A: Gemini Generator | `T1-F18-01` to `05` | Validates `@google/generative-ai` client integration, system prompt templates, markdown fence stripping, and code sanitization. |
| **F19** | Mode A: Webview Hot-Reload | `T1-F19-01` to `05` | Validates sandboxed execution of `createModel(THREE)` in webview, scene graph replacement, and auto-framing. |
| **F20** | Mode A: Scene Geometry Export | `T1-F20-01` to `05` | Validates webview `GLTFExporter` invocation capturing procedural scene geometry to binary GLB ArrayBuffer with binary options. |
| **F21** | Mode B: HuggingFace Client | `T1-F21-01` to `05` | Validates HF Inference API client, authorization headers, model endpoint catalog (TripoSR, Hunyuan3D-1, Hunyuan3D-2, Shap-E, Point-E), and payload routing. |
| **F22** | Mode B: GLB Stream Ingestion | `T1-F22-01` to `05` | Validates binary response stream parsing, ArrayBuffer conversion, and GLTFLoader parsing into Three.js scene. |
| **F23** | Pipeline Error Handling | `T1-F23-01` to `05` | Validates user notifications and recovery actions for missing Gemini key, missing HF token, 401 Unauthorized, 503 Model Warm-up, and network errors. |
| **F24** | Web Optimization Engine Core | `T1-F24-01` to `05` | Validates `@gltf-transform/core` NodeIO read/write binary pipeline, extension registration, and document lifecycle. |
| **F25** | Draco Geometric Compression | `T1-F25-01` to `05` | Validates `@gltf-transform/functions` `draco()` application, position/normal/uv quantization, and `KHR_draco_mesh_compression` extension output. |
| **F26** | Texture Downscaling & Format | `T1-F26-01` to `05` | Validates texture resizing (clamping to max 1024/2048) and format conversion to WebP. |
| **F27** | Mesh Pruning & Deduplication | `T1-F27-01` to `05` | Validates `prune()`, `dedup()`, `weld()`, and `resample()` transforms eliminating redundant vertices and unused asset slots. |
| **F28** | Payload Budget Gating | `T1-F28-01` to `05` | Validates <5MB payload gating logic, compression ratio calculations, byte savings reporting, and adaptive secondary pass for oversized assets. |
| **F29** | Automated Post-Gen Pipeline | `T1-F29-01` to `05` | Validates full automated pipeline sequence: Raw model generated -> Optimization triggered -> Asset written to disk -> Viewport reloads with optimized GLB. |
| **F30** | Build & Compilation | `T1-F30-01` to `05` | Validates clean TypeScript compilation with zero errors, outDir structure, and webview asset generation scripts. |
| **F31** | VSCE Packaging | `T1-F31-01` to `05` | Validates `.vscodeignore` packaging rules, excluding development files (`.agents/`, `src/`, `test/`) and producing clean `.vsix`. |
| **F32** | E2E Testing Suite | `T1-F32-01` to `05` | Validates test runner execution, suite isolation, headless performance, and reporting format. |
| **F33** | Adversarial Hardening | `T1-F33-01` to `05` | Validates resistance to malicious prompts, infinite loops in procedural code, memory leak prevention during rapid hot-reloads, and boundary stress. |

---

## 4. Tier 2: Boundary & Corner Cases Matrix (>= 5 Tests Per Feature)

| Test ID | Target Feature | Input Condition | Expected System Behavior & Contract |
|:---|:---|:---|:---|
| `T2-B01` | Workspace Asset Storage | Empty workspace (no folder open in VS Code). | Returns descriptive error (`"No active workspace folder is open"`), prompts folder picker, does NOT crash with `undefined` dereference. |
| `T2-B02` | Workspace Asset Storage | Traversal path in configuration (`assetsDirectory: "../../etc"`). | Detects path escaping workspace root, throws security error (`"Security Violation: Configured asset directory escapes workspace root"`). |
| `T2-B03` | Workspace Asset Storage | Asset directory deeply nested and does not exist on disk (`assets/sub/models/`). | Recursively creates all intermediate directories via `vscode.workspace.fs.createDirectory` prior to write. |
| `T2-B04` | Workspace Asset Storage | Filename collisions with 10 existing files (`tree.glb`, `tree_1.glb` ... `tree_9.glb`). | Correctly resolves to `tree_10.glb` without overwriting existing assets. |
| `T2-B05` | Workspace Asset Storage | Prompt with special characters, unicode, spaces, and path delimiters (`"🏺 A Greek Urn / Vase (Gold & Blue)!"`). | Sanitizes slug to `"a_greek_urn_vase_gold_blue.glb"` ensuring filesystem safety across Windows, macOS, and Linux. |
| `T2-B06` | Gemini Generator | Empty API key string (`""` or whitespace `"   "`). | Intercepts before network dispatch, logs warning to OutputChannel, displays error notification with `"Open Settings"` button. |
| `T2-B07` | Gemini Generator | Empty or whitespace-only user prompt. | Rejects prompt before network dispatch with user notification: `"Please enter a valid description"`. |
| `T2-B08` | Gemini Generator | Gemini API returns rate limit `429 Too Many Requests`. | Catches error, reports rate-limit notice to user with exponential backoff guidance. |
| `T2-B09` | Gemini Generator | Gemini returns markdown code blocks with extra comments and trailing text. | Sanitizer cleanly extracts pure JavaScript, stripping ```` ```javascript ````, comments, and markdown wrappers. |
| `T2-B10` | Gemini Generator | Gemini generates invalid JavaScript syntax (e.g. unclosed brace or syntax error). | Sandboxed `new Function` catch block isolates error, prevents webview crash, logs syntax error to Inspector console. |
| `T2-B11` | HuggingFace Client | Empty HuggingFace token in settings. | Intercepts request before network call, displays error notification with direct link to HuggingFace token settings. |
| `T2-B12` | HuggingFace Client | HF endpoint returns `503 Service Unavailable` with `estimated_time: 25.0`. | Parses warm-up estimation, displays countdown notification to user, does not crash parser. |
| `T2-B13` | HuggingFace Client | HF endpoint returns `401 Unauthorized` (expired or invalid token). | Throws descriptive authentication error without leaking raw token into error logs. |
| `T2-B14` | HuggingFace Client | HF endpoint returns JSON payload with base64 data URI instead of raw binary. | Automatically detects `data:application/octet-stream;base64,` or JSON mesh payload and decodes to `Uint8Array`. |
| `T2-B15` | HuggingFace Client | Network request times out after configured threshold. | Aborts fetch via `AbortController`, cleans up streams, and notifies user with retry button. |
| `T2-B16` | Web Optimization Engine | Corrupted GLB binary buffer (missing `0x46546C67` magic header). | Catches header validation error, reports `"Invalid GLB binary header"`, leaves original file untouched. |
| `T2-B17` | Web Optimization Engine | 0-vertex or empty mesh (primitive without position accessor). | Handles gracefully without division-by-zero errors in triangle count or Draco encoder. |
| `T2-B18` | Web Optimization Engine | Huge 8K texture (8192x8192) in input GLTF. | Downscales texture to configured `maxTextureSize` (1024 or 2048) and transcodes to WebP without running out of memory. |
| `T2-B19` | Web Optimization Engine | Asset size exceeds 5MB after initial Draco pass (e.g. 8.5MB complex scan). | Triggers adaptive secondary optimization pass (512x512 texture clamp + higher quantization) to enforce <5MB budget. |
| `T2-B20` | Web Optimization Engine | Input GLTF is already Draco-compressed. | Detects existing `KHR_draco_mesh_compression` extension, avoids double compression, and performs pruning/texture optimization. |
| `T2-B21` | ViewportPanel & Three.js | Viewport opened when panel is already active and docked. | Does not recreate WebGL context or duplicate panels; reveals existing panel in `ViewColumn.Beside`. |
| `T2-B22` | ViewportPanel & Three.js | User rapidly toggles wireframe mode 50 times in 1 second. | State machine remains consistent, material references remain intact, zero visual glitches or memory leaks. |
| `T2-B23` | ViewportPanel & Three.js | Model with 0 triangles (point cloud or empty scene). | Inspector HUD displays `Triangles: 0`, `Vertices: N`, dimensions `0 x 0 x 0` without NaN or crashing. |
| `T2-B24` | ViewportPanel & Three.js | Extremely large coordinates / bounding box (scale > 10,000 units). | Auto-framing bounding sphere calculates appropriate `camera.near` and `camera.far` clipping planes without z-fighting. |
| `T2-B25` | MCP Server | MCP tool invoked with invalid JSON schema (missing required `prompt`). | Returns JSON-RPC error response with code `-32602` (Invalid params) and descriptive message. |

---

## 5. Tier 3: Cross-Feature Combinations Matrix (Pairwise Interactions)

| Test ID | Interaction Pair / Pipeline | Workflow Sequence | Verification Assertions |
|:---|:---|:---|:---|
| `T3-X01` | **Gemini -> Optimizer -> Storage -> Viewport** | 1. Prompt "low-poly pine tree" sent to Gemini.<br>2. Procedural Three.js code executed in sandbox.<br>3. Scene exported to raw GLB via `GLTFExporter`.<br>4. `@gltf-transform` applies Draco & pruning.<br>5. Saved to `./3d-assets/low_poly_pine_tree.glb`.<br>6. Viewport reloads optimized model. | - Raw GLB converted to Draco GLB.<br>- Compression ratio > 40%.<br>- File saved to active workspace.<br>- Viewport HUD displays triangle count & file size.<br>- Output channel logs each step. |
| `T3-X02` | **HuggingFace -> WebP Optimizer -> Inspector HUD** | 1. Prompt sent to HuggingFace TripoSR endpoint.<br>2. Binary GLB stream ingested.<br>3. Textures resized and converted to WebP.<br>4. Model loaded into Three.js scene.<br>5. Inspector HUD computes live metrics. | - Model rendered with PBR textures.<br>- Textures converted to WebP format.<br>- Inspector displays texture resolution & count.<br>- Estimated file size matches binary length. |
| `T3-X03` | **MCP Generate Tool -> Asset Manager -> MCP List Tool** | 1. MCP client calls `tesselforge_generate_3d`.<br>2. Generation and Draco optimization execute.<br>3. Asset written to workspace.<br>4. MCP client calls `tesselforge_list_assets`. | - Generated asset appears in `tesselforge_list_assets` array.<br>- Metadata contains `sizeBytes`, `modified`, and relative path.<br>- MCP responses conform to JSON-RPC schema. |
| `T3-X04` | **Chat Slash Command -> Preview Command -> Viewport Panel** | 1. User types `@tesselforge /generate wooden crate`.<br>2. Chat participant streams progress.<br>3. Interactive action button `"Open in 3D Viewport"` generated.<br>4. User clicks button, triggering `tesselforge.previewAsset`. | - Viewport panel opens in adjacent column.<br>- Model loaded into scene.<br>- Orbit controls centered on wooden crate bounding box. |
| `T3-X05` | **Wireframe Mode Toggle during Live Hot-Reload** | 1. Wireframe enabled in Viewport.<br>2. New procedural code hot-reloaded from Gemini.<br>3. Viewport updates scene graph.<br>4. Wireframe mode evaluated. | - New model inherits active wireframe state or resets cleanly without corrupting original materials. |
| `T3-X06` | **Workspace Configuration Change -> Storage Redirection** | 1. Configuration `tesselforge.assetsDirectory` changed to `"models/exports"`.<br>2. ConfigManager fires `onConfigChanged`.<br>3. New asset generated. | - Target directory automatically updated.<br>- Intermediate folders created.<br>- File saved in new path. |
| `T3-X07` | **Optimization Engine -> Payload Budget Secondary Pass** | 1. Input model has 4096x4096 textures (8MB).<br>2. Pass 1: Draco applied (6MB, > 5MB limit).<br>3. Budget gate detects violation -> Triggers Pass 2 (512x512 WebP). | - Final output byte length < 5,242,880 bytes (5MB).<br>- `payloadUnderBudget: true`.<br>- Warning logged to OutputChannel. |
| `T3-X08` | **Corrupted GLB Import -> Viewport Error Recovery** | 1. Context menu `tesselforge.previewAsset` on corrupted file.<br>2. GLTFLoader parsing fails.<br>3. Error captured in webview and posted to extension host. | - Viewport does not crash or display blank canvas.<br>- Notification banner displays error.<br>- Previous default geometry remains visible. |

---

## 6. Tier 4: Real-World Application Scenarios

### Scenario 1: Indie Game Developer Creating Web Props
- **Persona**: Web game developer building a low-poly medieval village.
- **Workflow**:
  1. Opens TesselForge Viewport beside code editor (`tesselforge.openViewport`).
  2. Enters prompt: *"A stylized medieval wooden water well with a stone base and thatched roof"*.
  3. Gemini generates parametric Three.js geometry in under 2 seconds.
  4. Developer orbits around model, zooms in to inspect roof details, toggles Wireframe mode to verify topology clean quad/tri distribution.
  5. Optimization engine automatically applies Draco compression and welds duplicate vertices (original 1.4MB -> 180KB).
  6. Asset saved to `3d-assets/water_well.glb`.
  7. Developer loads model directly in game engine (verified valid GLB).

### Scenario 2: Autonomous Antigravity AI Agent 3D Asset Pipeline
- **Persona**: Antigravity autonomous coding agent building a 3D product showcase page.
- **Workflow**:
  1. Agent reads `SKILL.md` to discover `tesselforge-3d` capabilities.
  2. Agent invokes MCP tool `tesselforge_generate_3d` with prompt: *"modern minimalist ergonomic office chair"*, pipeline: `"gemini"`.
  3. TesselForge generates model, optimizes geometry, writes file, and returns structured JSON with relative path and metrics.
  4. Agent queries `tesselforge_list_assets` to verify generated assets.
  5. Agent invokes `tesselforge_optimize_3d` on custom imported logo asset.
  6. Agent embeds optimized assets into HTML/Three.js web application.

### Scenario 3: Technical 3D Artist Optimizing Heavy External Assets
- **Persona**: 3D artist with a heavy 25MB photogrammetry model.
- **Workflow**:
  1. Right-clicks `scanned_statue.glb` in VS Code Explorer -> selects *"Optimize 3D Model (Draco & WebP)"*.
  2. TesselForge processes file:
     - 4096x4096 uncompressed textures resized to 1024x1024 WebP.
     - 250,000 vertices compressed with Draco quantization.
     - Unused material slots and empty nodes pruned.
  3. Model reduced from 25MB to 2.8MB (88.8% reduction, well under 5MB target).
  4. Toast notification displays reduction statistics and saved path.
  5. Viewport opens and displays optimized model with live Inspector HUD.

### Scenario 4: Natural Language Chat-Driven Workflow
- **Persona**: Developer using VS Code Chat assistant for rapid prototyping.
- **Workflow**:
  1. Developer opens Chat and types: `@tesselforge /generate low-poly red sports car`.
  2. TesselForge chat participant streams generation progress.
  3. Returns markdown summary card with polygon count and interactive button `[👁️ Open in 3D Viewport]`.
  4. Developer clicks button -> Viewport opens with red sports car rendered with metallic PBR reflections and ground shadow.

### Scenario 5: Offline / Air-Gapped Environment Resilience
- **Persona**: Developer working offline on a flight without internet connectivity or API keys.
- **Workflow**:
  1. Developer launches `tesselforge.generateModel`.
  2. Extension detects missing Gemini API key and offline state.
  3. Instead of crashing, displays clear configuration guide and offers deterministic offline procedural templates.
  4. Developer selects offline template -> Viewport renders procedural crystal polyhedron.
  5. Local Draco optimization runs offline via bundled WASM encoder.
  6. Asset saved successfully to workspace.

---

## 7. Test Suite Execution & Verification Commands

```bash
# 1. Run all test suites headlessly via test runner bootstrap
node test/runTest.js

# 2. Run specific test suites individually with Node test runner
node --test test/suite/core.test.js
node --test test/suite/viewport.test.js
node --test test/suite/gemini.test.js
node --test test/suite/huggingface.test.js
node --test test/suite/optimization.test.js
node --test test/suite/mcp.test.js
node --test test/suite/e2e.test.js

# 3. TypeScript compilation check
npm run compile
```

---
*Authored by E2E Testing Track Orchestrator. Conforms to TesselForge Dual Track Testing Specification.*
