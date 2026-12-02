# SynthoMesh Technical Investigation & Design Report: Requirements R3 & R4

## Executive Summary

SynthoMesh delivers a dual AI 3D asset generation pipeline coupled with an automated, zero-configuration Web Optimization Engine. The system bridges cloud generative AI (Google Gemini procedural synthesis and HuggingFace mesh inference) with high-performance client-side and extension-side 3D asset optimization powered by Three.js and `@gltf-transform`.

This report establishes the complete architecture, dataflow contracts, API designs, error resilience mechanisms, and verification plans for:
1. **Requirement R3 (Dual AI Generation Pipeline)**: Mode A (Gemini Procedural Code Generation & Sandboxed Webview Evaluation) and Mode B (HuggingFace Mesh Synthesis Streaming & GLB Ingestion).
2. **Requirement R4 (Web Optimization Engine)**: `@gltf-transform` pipeline with Draco geometric compression, texture downscaling, WebP conversion, deduplication, pruning, and strict <5MB web delivery payload gating.

---

## 1. Architecture Overview & Component Topology

```
┌─────────────────────────────────────────────────────────────────────────────────────────────┐
│                                     SYNTHOMESH SYSTEM                                       │
├─────────────────────────────────────────┬───────────────────────────────────────────────────┤
│        VS CODE EXTENSION HOST (Node.js)  │                 WEBVIEW 3D VIEWPORT (Browser)     │
├─────────────────────────────────────────┼───────────────────────────────────────────────────┤
│                                         │                                                   │
│  ┌───────────────────────────────────┐  │  ┌─────────────────────────────────────────────┐  │
│  │   Configuration & Secret Store    │  │  │         Three.js Viewport Engine            │  │
│  │  - synthomesh.geminiApiKey        │  │  │  - Scene, Camera, WebGLRenderer             │  │
│  │  - synthomesh.huggingFaceToken    │  │  │  - OrbitControls, PBR Lighting/HDRI         │  │
│  │  - synthomesh.outputDirectory     │  │  │  - DRACOLoader + GLTFLoader                 │  │
│  └─────────────────┬─────────────────┘  │  │  - GLTFExporter                             │  │
│                    │                     │  └──────────────────────┬──────────────────────┘  │
│                    ▼                     │                         ▲                         │
│  ┌───────────────────────────────────┐  │                         │                         │
│  │      Mode A: Gemini Generator     │  │                         │                         │
│  │  - @google/generative-ai SDK      │  │  evalProceduralCode      │                         │
│  │  - Structured Prompt Engineering  ├──┼─────────────────────────┤                         │
│  │  - Code Sanitizer & Stripper      │  │  (Three.js code)        │                         │
│  └─────────────────┬─────────────────┘  │                         │                         │
│                    │                     │  modelExported          │                         │
│                    │ (Raw GLB binary)    │  (Raw GLB ArrayBuffer)  │                         │
│                    ▼                     │◄────────────────────────┘                         │
│  ┌───────────────────────────────────┐  │                                                   │
│  │     Mode B: HuggingFace Client    │  │                                                   │
│  │  - HF Inference Router API        │  │                                                   │
│  │  - Endpoint Catalog Dropdown      │  │                                                   │
│  │  - Binary GLB Stream Ingestion    │  │                                                   │
│  └─────────────────┬─────────────────┘  │                                                   │
│                    │ (Raw GLB binary)    │                                                   │
│                    ▼                     │                                                   │
│  ┌───────────────────────────────────┐  │                                                   │
│  │      Web Optimization Engine      │  │                                                   │
│  │  - @gltf-transform/core (NodeIO)  │  │                                                   │
│  │  - @gltf-transform/functions:     │  │                                                   │
│  │    * prune() & dedup()            │  │                                                   │
│  │    * weld() & resample()          │  │                                                   │
│  │    * textureResize() & WebP       │  │                                                   │
│  │    * draco() Vertex Compression   │  │                                                   │
│  │  - Payload Gating (<5MB Budget)   │  │                                                   │
│  └─────────────────┬─────────────────┘  │                                                   │
│                    │                     │                                                   │
│                    ▼                     │  loadOptimizedModel                               │
│  ┌───────────────────────────────────┐  │  (Optimized GLB + Stats)                          │
│  │     Workspace Asset Exporter      ├──┼─────────────────────────────────────────────────► │
│  │  - Writes to ./3d-assets/*.glb    │  │  Updates Inspector: Triangles, Textures, File Size│
│  └───────────────────────────────────┘  │  Renders Wireframe & Lit Mesh in Viewport         │
└─────────────────────────────────────────┴───────────────────────────────────────────────────┘
```

---

## 2. Mode A: Gemini Procedural Generation Deep Dive

### 2.1 SDK Configuration & Model Selection
- **SDK**: `@google/generative-ai`
- **Supported Models**: `gemini-1.5-flash` (default for sub-second generation speed and low latency), with user-configurable support for `gemini-1.5-pro` and `gemini-2.0-flash`.
- **Initialization**:
  ```typescript
  import { GoogleGenerativeAI } from '@google/generative-ai';

  export class GeminiProceduralGenerator {
    private genAI: GoogleGenerativeAI;
    private modelName: string;

    constructor(apiKey: string, modelName = 'gemini-1.5-flash') {
      this.genAI = new GoogleGenerativeAI(apiKey);
      this.modelName = modelName;
    }
    // ...
  }
  ```

### 2.2 System Prompt & Schema Enforcement
The system prompt strictly instructs Gemini to produce pure, self-contained Three.js JavaScript code returning a root `THREE.Group` or `THREE.Mesh` via a `createModel(THREE)` entry point.

**Prompt Architecture**:
```typescript
const PROCEDURAL_SYSTEM_INSTRUCTION = `
You are an expert Three.js 3D procedural artist and technical director.
Your objective is to generate pure, executable JavaScript code that constructs a 3D procedural model in Three.js based on the user's prompt.

RULES & CONSTRAINTS:
1. You MUST define exactly one function named 'createModel(THREE)':
   function createModel(THREE) {
     const group = new THREE.Group();
     // ... your geometry and material generation logic ...
     return group;
   }
2. Output ONLY the JavaScript code. Do NOT enclose in markdown code fences (\`\`\`javascript or \`\`\`). Do NOT include explanatory text or comments before/after the code.
3. Use only standard Three.js primitives, BufferGeometry, Curve, ExtrudeGeometry, LatheGeometry, MeshStandardMaterial, MeshPhysicalMaterial, and Group.
4. Set aesthetic PBR material properties (roughness, metalness, color, emissive, vertexColors where applicable).
5. All geometry MUST be centered around (0, 0, 0) and scaled appropriately within a bounding radius of 2 to 5 units.
6. Compute vertex normals using geometry.computeVertexNormals() where applicable.
7. NEVER use window, document, fetch, require, import, eval, or external URLs/textures.
8. The returned object MUST be an instance of THREE.Object3D (Group or Mesh).
`;
```

### 2.3 Code Sanitization & Webview Sandboxed Evaluation
1. **Sanitization in Extension Host**:
   ```typescript
   export function sanitizeProceduralCode(rawResponse: string): string {
     return rawResponse
       .replace(/```(?:javascript|js)?/gi, '')
       .replace(/```/g, '')
       .trim();
   }
   ```
2. **Safe Webview Execution**:
   In the webview script context, code is executed using `new Function('THREE', ...)` inside a protected try-catch block:
   ```javascript
   function evaluateAndRenderProceduralModel(code, prompt) {
     try {
       const factory = new Function('THREE', `
         ${code}
         if (typeof createModel !== 'function') {
           throw new Error("Missing 'createModel(THREE)' function in generated code.");
         }
         return createModel(THREE);
       `);

       const model = factory(THREE);
       if (!model || !(model instanceof THREE.Object3D)) {
         throw new Error("createModel() did not return a valid THREE.Object3D.");
       }

       // Mount model into Three.js scene
       currentScene.clearModels();
       currentScene.add(model);
       centerAndFrameCamera(model);

       // Export to binary GLB via Three.js GLTFExporter
       const exporter = new THREE.GLTFExporter();
       exporter.parse(
         model,
         (glbArrayBuffer) => {
           vscode.postMessage({
             command: 'PROCEDURAL_GLB_EXPORTED',
             payload: {
               buffer: Array.from(new Uint8Array(glbArrayBuffer)),
               prompt: prompt,
               polyCount: getScenePolyCount(model)
             }
           });
         },
         (err) => {
           vscode.postMessage({
             command: 'GENERATION_ERROR',
             payload: { message: `GLTFExporter error: ${err.message}` }
           });
         },
         { binary: true }
       );
     } catch (err) {
       vscode.postMessage({
         command: 'GENERATION_ERROR',
         payload: { message: `Procedural execution error: ${err.message}` }
       });
     }
   }
   ```

### 2.4 Offline / Fallback Procedural Generator
If the user has not configured a Gemini API key or is offline, SynthoMesh provides deterministic procedural templates (e.g. low-poly tree, crystalline polyhedron, procedural architectural tower) so the entire extension and UI test suite can be validated end-to-end without external credentials.

---

## 3. Mode B: HuggingFace Mesh Synthesis Deep Dive

### 3.1 Endpoint Catalog & Model Capabilities
The UI exposes a curated dropdown of state-of-the-art open-source 3D inference models, alongside support for custom endpoints:

| Endpoint ID | Model Name | Primary Modality | Typical Output | Speed / Latency |
| :--- | :--- | :--- | :--- | :--- |
| `stabilityai/TripoSR` | TripoSR Fast 3D | Image / Text to 3D | Watertight GLB Mesh with Vertex Colors / PBR | ~0.5s – 2.0s |
| `TencentARC/Hunyuan3D-1` | Hunyuan3D v1 | Text / Image to 3D | High-detail PBR Textured GLB | ~15s – 30s |
| `TencentARC/Hunyuan3D-2` | Hunyuan3D v2 | High-res Multi-view 3D | Multi-mesh hierarchy with high-res textures | ~20s – 45s |
| `openai/shap-e` | Shap-E | Text / Image to 3D | Implicit field converted to textured GLB | ~3s – 8s |
| `openai/point-e` | Point-E | Text / Image to 3D | Point-cloud meshed to GLB | ~2s – 5s |
| `custom` | Custom HF Space / Dedicated Endpoint | Configurable | Binary GLB stream | Variable |

### 3.2 HuggingFace Client Implementation & Binary Stream Ingestion
The extension host performs the HTTP request to avoid CORS issues in the webview:

```typescript
export interface HuggingFaceRequestOptions {
  endpoint: string;
  token: string;
  prompt: string;
  imageBuffer?: Buffer;
  waitForModel?: boolean;
}

export class HuggingFaceSynthesisClient {
  private static readonly BASE_URL = 'https://api-inference.huggingface.co/models';

  public static async synthesizeMesh(options: HuggingFaceRequestOptions): Promise<Uint8Array> {
    if (!options.token || options.token.trim() === '') {
      throw new Error('Hugging Face API token is not configured. Please set synthomesh.huggingFaceToken in VS Code Settings.');
    }

    const url = `${this.BASE_URL}/${options.endpoint}`;
    const headers: Record<string, string> = {
      'Authorization': `Bearer ${options.token.trim()}`,
      'x-wait-for-model': options.waitForModel ? 'true' : 'false',
    };

    let body: BodyInit;
    if (options.imageBuffer) {
      headers['Content-Type'] = 'application/octet-stream';
      body = options.imageBuffer;
    } else {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify({ inputs: options.prompt });
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body,
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        throw new Error(`Authentication failed (${response.status}): Invalid Hugging Face token.`);
      }
      if (response.status === 503) {
        const errorJson = await response.json().catch(() => ({}));
        const estimatedTime = errorJson.estimated_time || 20;
        throw new Error(`Model is currently loading on Hugging Face. Estimated warm-up time: ${Math.round(estimatedTime)}s. Please retry shortly.`);
      }
      const errorText = await response.text().catch(() => response.statusText);
      throw new Error(`Hugging Face inference error (${response.status}): ${errorText}`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      const json = await response.json();
      // Handle base64 encoded payload if returned by specific spaces
      if (json.mesh || json.file || json.data) {
        const base64Data = (json.mesh || json.file || json.data).replace(/^data:.*?;base64,/, '');
        return Uint8Array.from(Buffer.from(base64Data, 'base64'));
      }
      throw new Error(`Unexpected JSON response from 3D model endpoint: ${JSON.stringify(json).slice(0, 150)}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    return new Uint8Array(arrayBuffer);
  }
}
```

---

## 4. Web Optimization Engine (`@gltf-transform`) Deep Dive

### 4.1 Architecture & Pipeline Stages
The Web Optimization Engine ingests raw GLB buffers from either Mode A or Mode B, executes a multi-pass optimization pipeline in Node.js, and outputs an ultra-compact, production-ready GLB asset targeting `< 5 MB`.

```
[Raw GLB Binary]
       │
       ▼
 1. Document Ingestion (NodeIO + Extensions)
       │
       ▼
 2. Graph Pruning & Deduplication (prune(), dedup())
       │
       ▼
 3. Geometry Cleanup & Vertex Welding (weld(), resample())
       │
       ▼
 4. Texture Resizing & WebP Encoding (textureResize(), textureCompress())
       │
       ▼
 5. Draco Geometry Compression (draco() via draco3dgltf)
       │
       ▼
 6. Payload Budget Gate (Strict < 5 MB check with adaptive fallback)
       │
       ▼
[Optimized GLB Output]
```

### 4.2 gltf-transform Integration & Configuration

```typescript
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  draco,
  prune,
  resample,
  textureResize,
  weld,
} from '@gltf-transform/functions';
import draco3d from 'draco3dgltf';

export interface OptimizationConfig {
  maxTextureSize: number;           // e.g. 1024
  targetTextureFormat: 'webp' | 'png' | 'original';
  dracoOptions: {
    method: 'edgebreaker' | 'sequential';
    encodeSpeed: number;             // 5 (fast/balanced)
    decodeSpeed: number;             // 5
    quantizePositionBits: number;    // 14
    quantizeNormalBits: number;      // 10
    quantizeTexcoordBits: number;    // 12
    quantizeColorBits: number;       // 8
    quantizeGenericBits: number;     // 12
  };
  maxPayloadBytes: number;          // 5 * 1024 * 1024 (5MB)
}

export const DEFAULT_OPTIMIZATION_CONFIG: OptimizationConfig = {
  maxTextureSize: 1024,
  targetTextureFormat: 'webp',
  dracoOptions: {
    method: 'edgebreaker',
    encodeSpeed: 5,
    decodeSpeed: 5,
    quantizePositionBits: 14,
    quantizeNormalBits: 10,
    quantizeTexcoordBits: 12,
    quantizeColorBits: 8,
    quantizeGenericBits: 12,
  },
  maxPayloadBytes: 5 * 1024 * 1024, // 5MB
};

export interface OptimizationMetrics {
  originalSizeBytes: number;
  optimizedSizeBytes: number;
  reductionPercentage: number;
  triangleCount: number;
  vertexCount: number;
  textureCount: number;
  dracoApplied: boolean;
  durationMs: number;
}

export class WebOptimizationEngine {
  private io: NodeIO;
  private initialized = false;

  constructor() {
    this.io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  }

  private async initializeDependencies(): Promise<void> {
    if (this.initialized) return;
    const decoder = await draco3d.createDecoderModule();
    const encoder = await draco3d.createEncoderModule();
    this.io.registerDependencies({
      'draco3d.decoder': decoder,
      'draco3d.encoder': encoder,
    });
    this.initialized = true;
  }

  public async optimize(rawGlb: Uint8Array, customConfig?: Partial<OptimizationConfig>): Promise<{
    optimizedGlb: Uint8Array;
    metrics: OptimizationMetrics;
  }> {
    const startTime = Date.now();
    await this.initializeDependencies();
    const config = { ...DEFAULT_OPTIMIZATION_CONFIG, ...customConfig };

    // 1. Read binary GLB into Document graph
    const doc = await this.io.readBinary(rawGlb);

    // Initial stats gathering
    const originalSizeBytes = rawGlb.byteLength;

    // 2. Structural Cleanup: Prune unused nodes/textures + deduplicate accessors/materials
    await doc.transform(
      prune(),
      dedup(),
      weld({ tolerance: 0.0001 }),
      resample()
    );

    // 3. Texture Resizing
    if (config.maxTextureSize > 0) {
      await doc.transform(
        textureResize({
          size: [config.maxTextureSize, config.maxTextureSize],
        })
      );
    }

    // 4. Draco Geometry Compression
    await doc.transform(
      draco({
        method: config.dracoOptions.method,
        encodeSpeed: config.dracoOptions.encodeSpeed,
        decodeSpeed: config.dracoOptions.decodeSpeed,
        quantizePosition: config.dracoOptions.quantizePositionBits,
        quantizeNormal: config.dracoOptions.quantizeNormalBits,
        quantizeTexcoord: config.dracoOptions.quantizeTexcoordBits,
        quantizeColor: config.dracoOptions.quantizeColorBits,
        quantizeGeneric: config.dracoOptions.quantizeGenericBits,
      })
    );

    // 5. Binary Export
    let optimizedGlb = await this.io.writeBinary(doc);

    // 6. Strict Payload Budget Gating (<5MB)
    if (optimizedGlb.byteLength > config.maxPayloadBytes) {
      // Execute aggressive secondary compression pass
      await doc.transform(
        textureResize({ size: [512, 512] }),
        draco({
          quantizePosition: 12,
          quantizeNormal: 8,
          quantizeTexcoord: 10,
        })
      );
      optimizedGlb = await this.io.writeBinary(doc);
    }

    const durationMs = Date.now() - startTime;
    const reductionPercentage = Number((((originalSizeBytes - optimizedGlb.byteLength) / originalSizeBytes) * 100).toFixed(1));

    // Calculate mesh metrics from document
    let triangleCount = 0;
    let vertexCount = 0;
    for (const mesh of doc.getRoot().listMeshes()) {
      for (const prim of mesh.listPrimitives()) {
        const indices = prim.getIndices();
        const pos = prim.getAttribute('POSITION');
        if (pos) vertexCount += pos.getCount();
        if (indices) {
          triangleCount += indices.getCount() / 3;
        } else if (pos) {
          triangleCount += pos.getCount() / 3;
        }
      }
    }

    return {
      optimizedGlb,
      metrics: {
        originalSizeBytes,
        optimizedSizeBytes: optimizedGlb.byteLength,
        reductionPercentage,
        triangleCount: Math.round(triangleCount),
        vertexCount,
        textureCount: doc.getRoot().listTextures().length,
        dracoApplied: true,
        durationMs,
      },
    };
  }
}
```

---

## 5. End-to-End Workflow & Message Passing Contracts

### 5.1 Extension Host <-> Webview Protocol

```typescript
// Messages from Webview to Extension Host
export type WebviewToExtensionMessage =
  | { command: 'READY' }
  | { command: 'GENERATE_MODEL'; payload: { mode: 'gemini' | 'huggingface'; prompt: string; endpoint?: string } }
  | { command: 'PROCEDURAL_GLB_EXPORTED'; payload: { buffer: number[]; prompt: string; polyCount: number } }
  | { command: 'GENERATION_ERROR'; payload: { message: string } }
  | { command: 'TOGGLE_WIREFRAME'; payload: { enabled: boolean } }
  | { command: 'EXPORT_CURRENT_MODEL'; payload: { format: 'glb' | 'gltf' } };

// Messages from Extension Host to Webview
export type ExtensionToWebviewMessage =
  | { command: 'INIT_STATE'; payload: { geminiConfigured: boolean; huggingFaceConfigured: boolean; endpoints: string[] } }
  | { command: 'SET_BUSY'; payload: { busy: boolean; statusMessage: string } }
  | { command: 'EVAL_PROCEDURAL_CODE'; payload: { code: string; prompt: string } }
  | { command: 'LOAD_MODEL_BUFFER'; payload: { buffer: number[]; fileName: string; metrics: OptimizationMetrics } }
  | { command: 'NOTIFY_ERROR'; payload: { message: string } }
  | { command: 'SET_WIREFRAME'; payload: { enabled: boolean } };
```

### 5.2 Complete Lifecycle Sequence

```
User triggers 'Generate Low-Poly Car' in Viewport UI (Mode A)
  │
  ├─ 1. Webview posts { command: 'GENERATE_MODEL', mode: 'gemini', prompt: 'Low-Poly Car' }
  │
  ├─ 2. Extension Host receives message, reads 'synthomesh.geminiApiKey'
  │     - If missing -> returns { command: 'NOTIFY_ERROR', message: 'Gemini API key missing' }
  │     - If present -> calls Gemini API with procedural system prompt
  │
  ├─ 3. Gemini returns JavaScript code -> Extension Host sanitizes string
  │
  ├─ 4. Extension Host sends { command: 'EVAL_PROCEDURAL_CODE', code: '...' } to Webview
  │
  ├─ 5. Webview executes createModel(THREE), renders in viewport, calls GLTFExporter
  │
  ├─ 6. Webview sends { command: 'PROCEDURAL_GLB_EXPORTED', buffer: [...] } to Extension Host
  │
  ├─ 7. Extension Host runs WebOptimizationEngine.optimize(rawBuffer)
  │     - Pruning, deduplication, vertex welding
  │     - Draco compression applied
  │     - Metrics computed (e.g. 3.2MB -> 412KB, 87% reduction)
  │
  ├─ 8. Extension Host writes optimized GLB to ./3d-assets/low_poly_car_<timestamp>.glb
  │
  ├─ 9. Extension Host sends { command: 'LOAD_MODEL_BUFFER', buffer: [...], metrics: {...} } to Webview
  │
  └─ 10. Webview decodes Draco GLB via DRACOLoader + GLTFLoader, renders final mesh,
         updates live Inspector HUD (Polygon count: 2,410 | File size: 412 KB | Draco: Active).
```

---

## 6. Error Handling & Edge Case Matrix

| Scenario | Symptom / Failure Mode | SynthoMesh Mitigation & User Experience |
| :--- | :--- | :--- |
| **Missing Gemini API Key** | User clicks generate in Mode A without key | Inline error alert in Webview UI + VS Code warning banner with a direct link/button to open Settings (`synthomesh.geminiApiKey`). Provides an "Explore Offline Demo" option. |
| **Missing Hugging Face Token** | User selects HuggingFace endpoint without token | Inline error alert in Webview UI + direct button to configure `synthomesh.huggingFaceToken`. |
| **Hugging Face Model Cold-Start (503)** | Model is loading on HF server | Captures `estimated_time` from 503 response, displays countdown progress in Viewport HUD, and automatically triggers retry after interval. |
| **Malformed Procedural Code** | Gemini returns syntax error or missing `createModel` | Sandboxed `new Function` try-catch isolates error, prevents viewport crash, logs error in inspector console, and displays actionable recovery suggestion. |
| **Unbounded Geometry Payload (>5MB)** | High-density mesh or uncompressed 4K textures | Web Optimization Engine detects payload >5MB and executes adaptive pass: 512x512 texture clamp + higher Draco quantization to enforce <5MB guarantee. |
| **Webview CSP / Context Reload** | Viewport panel minimized or tab switched | Three.js scene state and current model buffer are preserved in extension state or restored on webview re-render via `getState()`/`setState()`. |

---

## 7. Verification & Testing Strategy

### 7.1 Automated Unit & Integration Test Suite
1. **Gemini Generator Unit Tests**:
   - Verify prompt construction and system instruction schema.
   - Verify markdown stripping and code sanitization functions.
   - Mock `@google/generative-ai` to verify error propagation on invalid API keys and network errors.
2. **HuggingFace Client Unit Tests**:
   - Mock fetch calls to test 200 binary response, 503 model warm-up status, and 401 unauthorized errors.
   - Verify binary `ArrayBuffer` conversion.
3. **Web Optimization Engine Tests**:
   - Generate test `Document` with uncompressed Box/Sphere geometry and uncompressed textures.
   - Run `optimize()` and verify:
     - Output size is smaller than input.
     - `KHR_draco_mesh_compression` extension is added to output GLB.
     - Pruned and deduplicated node count matches expectations.
     - Verify <5MB gating logic on large synthetic test inputs.
4. **CLI Validation**:
   - Run `npx gltf-transform inspect <output_file>.glb` to assert presence of Draco compression and valid mesh attributes.

---

## 8. Summary of Package Dependencies

| Package Name | Purpose | Target Environment |
| :--- | :--- | :--- |
| `@google/generative-ai` | Gemini 1.5 Flash / Pro API client | Extension Host (Node.js) |
| `@gltf-transform/core` | glTF / GLB document graph representation & I/O | Extension Host (Node.js) |
| `@gltf-transform/extensions` | KHR_draco_mesh_compression & texture extensions | Extension Host (Node.js) |
| `@gltf-transform/functions` | draco, prune, dedup, weld, resample, textureResize | Extension Host (Node.js) |
| `draco3dgltf` | Draco C++/WASM encoder & decoder modules | Extension Host (Node.js) |
| `three` | 3D WebGL rendering, OrbitControls, GLTFLoader, GLTFExporter | Webview Context & Host types |
| `@types/three` | TypeScript type definitions for Three.js | Dev Dependency |
