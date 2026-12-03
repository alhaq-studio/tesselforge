# Project: TesselForge

## Architecture Overview
TesselForge is a VS Code and Antigravity IDE extension delivering an interactive 3D Webview viewport, a dual AI asset generation pipeline (Google Gemini procedural synthesis & HuggingFace mesh inference), an automated `@gltf-transform` web optimization engine (Draco compression, WebP texture conversion, payload budget gating), and full Antigravity plugin integration (`SKILL.md` and Model Context Protocol MCP tools).

```
┌─────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                          TESSELFORGE ARCHITECTURE                                        │
├─────────────────────────────────────────┬───────────────────────────────────────────────────────────────┤
│        VS CODE EXTENSION HOST (Node.js)  │                 WEBVIEW 3D VIEWPORT (Browser)                 │
├─────────────────────────────────────────┼───────────────────────────────────────────────────────────────┤
│                                         │                                                               │
│  ┌───────────────────────────────────┐  │  ┌─────────────────────────────────────────────────────────┐  │
│  │   Extension Core & Lifecycle      │  │  │               Three.js Viewport Engine                  │  │
│  │  - src/extension.ts               │  │  │  - Scene, PerspectiveCamera, WebGLRenderer             │  │
│  │  - OutputChannel ("TesselForge")   │  │  │  - OrbitControls (damping enabled)                     │  │
│  │  - Command & Menu Registry        │  │  │  - Procedural IBL (RoomEnvironment + PMREMGenerator)    │  │
│  │  - Antigravity Chat Participant   │  │  │  - Default PBR Sphere & Pedestal                        │  │
│  └─────────────────┬─────────────────┘  │  │  - Wireframe Engine (scene traversal)                   │  │
│                    │                     │  │  - Live Inspector HUD (Triangles, Vertices, Textures,   │  │
│                    ▼                     │  │    File Size, Draw Calls, Bounding Box)                │  │
│  ┌───────────────────────────────────┐  │  │  - GLTFLoader (Draco-capable)                           │  │
│  │   Configuration & Settings        │  │  │  - GLTFExporter (geometry capture)                      │  │
│  │  - tesselforge.geminiApiKey        │  │  └───────────────────────────┬─────────────────────────────┘  │
│  │  - tesselforge.huggingFaceToken    │  │                              ▲                                │
│  │  - tesselforge.assetsDirectory     │  │                              │                                │
│  │  - tesselforge.autoOptimize        │  │      postMessage Bridge      │                                │
│  └─────────────────┬─────────────────┘  │      (HostToWebviewMessage / │                                │
│                    │                     │       WebviewToHostMessage)  │                                │
│                    ▼                     │                              │                                │
│  ┌───────────────────────────────────┐  │                              │                                │
│  │    Antigravity SKILL & MCP Tools  │  │                              │                                │
│  │  - SKILL.md root integration      │  │                              │                                │
│  │  - tesselforge_generate_3d         │  │                              │                                │
│  │  - tesselforge_optimize_3d         │  │                              │                                │
│  │  - tesselforge_preview_3d          │  │                              │                                │
│  │  - tesselforge_list_assets         │  │                              │                                │
│  └─────────────────┬─────────────────┘  │                              │                                │
│                    │                     │                              │                                │
│                    ▼                     │                              │                                │
│  ┌───────────────────────────────────┐  │  evalProceduralCode          │                                │
│  │    Mode A: Gemini Generator       ├──┼──────────────────────────────┘                                │
│  │  - @google/generative-ai SDK      │  │  (Parametric Three.js Code)                                   │
│  │  - Prompt engineering & sanitize  │  │                                                               │
│  └─────────────────┬─────────────────┘  │  modelExported (Raw GLB)                                      │
│                    │                     │◄─────────────────────────────┐                                │
│                    ▼                     │                              │                                │
│  ┌───────────────────────────────────┐  │                              │                                │
│  │    Mode B: HuggingFace Client     │  │                              │                                │
│  │  - Endpoint catalog dropdown      │  │                              │                                │
│  │  - Binary GLB stream ingestion    │  │                              │                                │
│  └─────────────────┬─────────────────┘  │                              │                                │
│                    │ (Raw GLB binary)    │                              │                                │
│                    ▼                     │                              │                                │
│  ┌───────────────────────────────────┐  │                              │                                │
│  │      Web Optimization Engine      │  │                              │                                │
│  │  - @gltf-transform/core (NodeIO)  │  │                              │                                │
│  │  - @gltf-transform/functions:     │  │                              │                                │
│  │    * prune() & dedup()            │  │                              │                                │
│  │    * draco() Vertex Compression   │  │                              │                                │
│  │    * textureResize() & WebP       │  │                              │                                │
│  │  - Payload Gating (<5MB Budget)   │  │                              │                                │
│  └─────────────────┬─────────────────┘  │                              │                                │
│                    │                     │                              │                                │
│                    ▼                     │  loadOptimizedModel          │                                │
│  ┌───────────────────────────────────┐  │  (Optimized GLB + Stats)     │                                │
│  │    Workspace Asset Exporter       ├──┼──────────────────────────────┘                                │
│  │  - Sandboxed ./3d-assets/ write   │  │                                                               │
│  │  - Auto-refresh in Viewport       │  │                                                               │
│  └───────────────────────────────────┘  │                                                               │
└─────────────────────────────────────────┴───────────────────────────────────────────────────────────────┘
```

---

## Feature Inventory

Every requirement and capability discovered during Survey is mapped below:

| # | Feature | Description | Milestone | Source |
|---|---------|-------------|-----------|--------|
| 1 | Extension Manifest & Structure | `package.json` with commands, configuration, menus, activationEvents, scripts | M1 | R1, R5, AC |
| 2 | TypeScript Build Config | `tsconfig.json` targeting ES2022/CommonJS with strict typechecking | M1 | R5, AC |
| 3 | Extension Lifecycle & Channel | `src/extension.ts` activation, `TesselForge` OutputChannel, context disposables | M1 | R1, AC |
| 4 | Configuration Manager | Reads `tesselforge.*` keys (`geminiApiKey`, `huggingFaceToken`, `assetsDirectory`, etc.) | M1 | R1, AC |
| 5 | Command Registration | `tesselforge.openViewport`, `tesselforge.generateModel`, `tesselforge.optimizeModel`, `tesselforge.previewAsset` | M1 | R1, AC |
| 6 | Workspace Asset Storage | Sandboxed saving into active workspace root or configurable `./3d-assets/` directory | M1 | R1, AC |
| 7 | Antigravity SKILL.md | Root `SKILL.md` conforming to Antigravity guidelines with tool docs and prompt recipes | M1 | R1, AC |
| 8 | MCP Tools Integration | JSON-RPC / programmatic MCP tool endpoints (`generate_3d`, `optimize_3d`, `preview_3d`, `list_assets`) | M1 | R1, AC |
| 9 | Chat Participant & Slash Commands | `@tesselforge` with `/generate`, `/optimize`, `/preview`, `/help` | M1 | R1 |
| 10 | ViewportPanel Webview Manager | `src/panels/ViewportPanel.ts` singleton, ViewColumn.Beside, retainContextWhenHidden, CSP nonces | M2 | R2, AC |
| 11 | Plain Three.js Viewport Engine | WebGLRenderer, Scene, PerspectiveCamera, OrbitControls with damping, resize listener | M2 | R2, AC |
| 12 | Procedural Environment Lighting | `RoomEnvironment` + `PMREMGenerator` (zero external HDR file download), ACESFilmic tone mapping | M2 | R2, AC |
| 13 | Default Geometry | Initial aesthetic PBR metallic/roughness sphere & pedestal rendered on open | M2 | R2, AC |
| 14 | Wireframe Mode Toggle | Non-destructive scene graph traversal toggling `material.wireframe` across all mesh nodes | M2 | R2, AC |
| 15 | Live Model Inspector HUD | Glassmorphic HUD computing Triangles, Vertices, Meshes, Textures, File Size, Bounding Box | M2 | R2, AC |
| 16 | Host-Webview RPC Bridge | Bidirectional JSON message protocol for model loading, code evaluation, and export | M2 | R2, AC |
| 17 | Lightweight Rendering Defaults | Clamped DPR (`min(window.devicePixelRatio, 2)`), 1024x1024 PCFSoft shadows, memory disposal | M2 | R2 |
| 18 | Mode A: Gemini Generator | `@google/generative-ai` client, parametric prompt engineering, code sanitizer/stripper | M3 | R3, AC |
| 19 | Mode A: Webview Hot-Reload | Dynamic execution of parametric Three.js geometry in webview sandbox with exportable meshes | M3 | R3, AC |
| 20 | Mode A: Scene Geometry Export | `GLTFExporter` in webview capturing generated scene geometry to binary GLB ArrayBuffer | M3 | R3, AC |
| 21 | Mode B: HuggingFace Client | HF Inference API client, endpoint catalog dropdown (TripoSR, Hunyuan3D, Shap-E, Point-E) | M3 | R3, AC |
| 22 | Mode B: GLB Stream Ingestion | Binary streaming response parsing, validation, and loading into Three.js `GLTFLoader` | M3 | R3, AC |
| 23 | Pipeline Error Handling | Clear UI notifications for missing API keys/tokens, HTTP errors, rate limits, timeouts | M3 | R3, AC |
| 24 | Web Optimization Engine Core | `@gltf-transform/core` NodeIO read/write pipeline | M4 | R4, AC |
| 25 | Draco Geometric Compression | `@gltf-transform/functions` `draco()` vertex compression on position, normal, uv, color | M4 | R4, AC |
| 26 | Texture Downscaling & Format | Resize oversized textures (max 2048/1024) and convert to WebP / KTX2 where supported | M4 | R4, AC |
| 27 | Mesh Pruning & Deduplication | `@gltf-transform/functions` `prune()`, `dedup()`, `weld()`, `resample()` for clean asset delivery | M4 | R4, AC |
| 28 | Payload Budget Gating | Strict payload verification ensuring output is < 5MB; logs compression ratio & byte savings | M4 | R4, AC |
| 29 | Automated Post-Gen Pipeline | Automated trigger: Raw Model Generated -> Optimize -> Save to Workspace -> Reload in Viewport | M4 | R4, AC |
| 30 | Build & Compilation | Clean TypeScript compilation with `npm run compile` (zero errors) | M5 | R5, AC |
| 31 | VSCE Packaging | Clean `.vsix` packaging with `npx @vscode/vsce package` | M5 | R5, AC |
| 32 | E2E Testing Suite (Tiers 1-4) | Comprehensive test suite covering features, edge cases, combinations, real workflows | M6 | AC, VP |
| 33 | Adversarial Coverage Hardening | White-box adversarial testing, edge case stress test, memory leak verification | M6 | AC, VP |

---

## Milestones

| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | Extension Core & Antigravity MCP | `package.json`, `tsconfig.json`, `src/extension.ts`, `src/config/`, `src/commands/`, `src/mcp/`, `src/chat/`, `SKILL.md` | none | DONE |
| M2 | Webview 3D Viewport & Inspector | `src/panels/ViewportPanel.ts`, `media/viewport/` (HTML, Three.js engine, OrbitControls, IBL, Wireframe, Inspector HUD) | M1 | IN_PROGRESS |
| M3 | Dual AI Generation Pipeline | `src/pipeline/gemini/`, `src/pipeline/huggingface/`, `src/pipeline/types.ts`, prompt templates, GLB streaming | M1, M2 | PLANNED |
| M4 | Web Optimization Engine | `src/optimization/OptimizationEngine.ts`, `src/optimization/types.ts`, Draco, WebP, Prune, <5MB gating | M1, M3 | PLANNED |
| M5 | Build & Packaging Verification | Clean `npm run compile`, `npx @vscode/vsce package`, dependency resolution check | M1, M2, M3, M4 | PLANNED |
| M6 | Final E2E Test Suite & Hardening | Opaque-box E2E test suite (Tiers 1-4) passing 100% + Adversarial Hardening (Tier 5) | M1..M5, TEST_READY | PLANNED |

---

## Interface Contracts

### 1. Host ↔ Webview RPC Protocol (`src/panels/types.ts`)

```typescript
// Messages sent from Extension Host -> Webview
export type HostToWebviewMessage =
  | { type: 'loadModel'; glbBase64: string; fileName: string; fileSize: number }
  | { type: 'evalProceduralCode'; code: string; prompt: string }
  | { type: 'setWireframe'; enabled: boolean }
  | { type: 'resetCamera' }
  | { type: 'showLoading'; message: string }
  | { type: 'hideLoading' }
  | { type: 'showError'; message: string };

// Messages sent from Webview -> Extension Host
export type WebviewToHostMessage =
  | { type: 'webviewReady' }
  | { type: 'modelExported'; glbBase64: string; prompt: string; mode: 'gemini' | 'huggingface' }
  | { type: 'modelMetricsUpdated'; metrics: ViewportMetrics }
  | { type: 'requestGenerate'; mode: 'gemini' | 'huggingface'; prompt: string; endpoint?: string }
  | { type: 'requestOptimize'; glbBase64: string; fileName: string }
  | { type: 'log'; level: 'info' | 'warn' | 'error'; message: string };

export interface ViewportMetrics {
  triangles: number;
  vertices: number;
  submeshes: number;
  textures: number;
  textureMaxDimension: number;
  estimatedFileSize: number; // in bytes
  drawCalls: number;
  dimensions: { x: number; y: number; z: number };
}
```

### 2. AI Pipeline Interfaces (`src/pipeline/types.ts`)

```typescript
export interface GeminiGenerationOptions {
  prompt: string;
  apiKey: string;
  modelName?: string; // default: 'gemini-1.5-pro' or 'gemini-1.5-flash'
  temperature?: number;
}

export interface HuggingFaceGenerationOptions {
  prompt: string;
  token: string;
  endpoint: string; // e.g. 'stabilityai/TripoSR' or custom HF space/router
  negativePrompt?: string;
  timeoutMs?: number;
}

export interface GenerationResult {
  success: boolean;
  mode: 'gemini' | 'huggingface';
  code?: string; // Parametric code for Gemini
  glbBinary?: Uint8Array; // Raw GLB for HuggingFace
  error?: string;
}
```

### 3. Optimization Engine Interfaces (`src/optimization/types.ts`)

```typescript
export interface OptimizationOptions {
  enableDraco?: boolean; // default: true
  dracoCompressionLevel?: number; // 0-10, default: 7
  maxTextureSize?: number; // default: 2048
  convertToWebP?: boolean; // default: true
  enablePrune?: boolean; // default: true
  enableDedup?: boolean; // default: true
  maxPayloadBytes?: number; // default: 5 * 1024 * 1024 (5MB)
}

export interface OptimizationStats {
  originalSizeBytes: number;
  optimizedSizeBytes: number;
  compressionRatio: number; // e.g., 0.35 (65% reduction)
  dracoApplied: boolean;
  texturesProcessed: number;
  payloadUnderBudget: boolean;
  durationMs: number;
}

export interface OptimizationResult {
  success: boolean;
  optimizedGlb: Uint8Array;
  stats: OptimizationStats;
  error?: string;
}
```

### 4. MCP Tools & Antigravity Integration (`src/mcp/types.ts`)

```typescript
export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required: string[];
  };
}

// Available MCP Tools:
// 1. tesselforge_generate_3d: { prompt: string, mode?: 'gemini'|'huggingface', endpoint?: string, autoOptimize?: boolean }
// 2. tesselforge_optimize_3d: { inputFilePath: string, outputFilePath?: string, draco?: boolean, maxPayloadMB?: number }
// 3. tesselforge_preview_3d: { filePath: string }
// 4. tesselforge_list_assets: { subfolder?: string }
```

---

## Code Layout

```
/media/habib/Dev/PROJECTS/TesselForge/
├── package.json                   # Extension manifest, commands, settings, scripts, dependencies
├── tsconfig.json                  # TypeScript build configuration (ES2022, CommonJS)
├── SKILL.md                       # Antigravity IDE Agent Skill definition
├── media/                         # Webview client assets
│   └── viewport/
│       ├── index.html             # Viewport Webview HTML shell & HUD overlay
│       ├── viewport.js            # Three.js viewport bundle (WebGLRenderer, Controls, HUD, RPC)
│       └── viewport.css           # Glassmorphic HUD & viewport styling
├── src/
│   ├── extension.ts               # Extension entry point, activation, command wiring
│   ├── config/
│   │   ├── ConfigManager.ts       # Settings reader & validator
│   │   └── types.ts               # Configuration schema definitions
│   ├── commands/
│   │   ├── OpenViewportCommand.ts # Command handler for tesselforge.openViewport
│   │   ├── GenerateModelCommand.ts# Command handler for tesselforge.generateModel
│   │   ├── OptimizeModelCommand.ts# Command handler for tesselforge.optimizeModel
│   │   └── index.ts
│   ├── panels/
│   │   ├── ViewportPanel.ts       # WebviewPanel lifecycle manager & RPC controller
│   │   └── types.ts               # HostToWebview and WebviewToHost message definitions
│   ├── pipeline/
│   │   ├── gemini/
│   │   │   ├── GeminiClient.ts    # @google/generative-ai client & prompt formatter
│   │   │   └── PromptTemplates.ts # Parametric Three.js geometry prompt definitions
│   │   ├── huggingface/
│   │   │   ├── HuggingFaceClient.ts# HF Inference router & binary GLB streamer
│   │   │   └── Endpoints.ts       # Supported HF endpoints catalog
│   │   └── types.ts               # AI pipeline input/output types
│   ├── optimization/
│   │   ├── OptimizationEngine.ts  # @gltf-transform Draco, WebP, Prune pipeline
│   │   └── types.ts               # Optimization options and stats
│   ├── storage/
│   │   └── AssetStorage.ts        # Sandboxed ./3d-assets/ file manager
│   ├── chat/
│   │   └── ChatParticipant.ts     # Antigravity @tesselforge chat participant & slash commands
│   └── mcp/
│       ├── McpServer.ts           # MCP Tool server / executor
│       └── tools.ts               # MCP tool schemas & handlers
└── test/                          # Unit, integration, and E2E test suites
    ├── suite/
    │   ├── core.test.ts           # Core, configuration, asset storage tests
    │   ├── viewport.test.ts       # ViewportPanel & RPC bridge tests
    │   ├── gemini.test.ts         # Gemini pipeline & prompt sanitizer tests
    │   ├── huggingface.test.ts    # HuggingFace pipeline & binary ingestion tests
    │   ├── optimization.test.ts   # gltf-transform Draco & WebP tests
    │   ├── mcp.test.ts            # Antigravity SKILL & MCP tool execution tests
    │   └── e2e.test.ts            # Full end-to-end integration flow tests
    └── runTest.ts                 # Test runner bootstrap
```

## Publishing (Open VSX)

- **Publisher Namespace**: `alhaq-studio` (`alhaq-studio.tesselforge`)
- **Local Token Locations**:
  - Gitignored `.env` (`OVSX_PAT`; see `.env.example` for the template)
  - `~/.config/ovsx/token` (`chmod 600`)
- **Install CLI**:
  ```bash
  npm install -g ovsx
  ```
- **Local Automation**:
  ```bash
  # Validate token, VSIX artifact, and ovsx CLI without publishing
  npm run publish:ovsx:dry

  # Package and publish to Open VSX (add -- --create-namespace on first release)
  npm run publish:ovsx
  ```
- **CI Automation**:
  - `.github/workflows/publish-ovsx.yml` runs on `v*` tag pushes or manual `workflow_dispatch`, builds/tests/packages the `.vsix`, installs `ovsx` globally, and publishes using the repository secret `OVSX_PAT`.
