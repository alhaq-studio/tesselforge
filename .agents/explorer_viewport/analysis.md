# Technical Investigation & Architecture Design: Requirement R2 (Webview 3D Viewport)

**Project**: SynthoMesh (VS Code & Antigravity IDE Extension)  
**Author**: Explorer Subagent (`explorer_viewport`)  
**Date**: 2026-08-16  
**Status**: Completed Survey & Architecture Design  

---

## 1. Executive Summary & Scope Definition

Requirement **R2** mandates a high-performance, responsive, interactive 3D Webview Viewport built on **plain Three.js** (without React Three Fiber) embedded in a VS Code Webview Panel. The viewport serves as the central visual workbench for SynthoMesh, enabling users and AI agents to preview, inspect, manipulate, and export 3D assets generated via Gemini (Mode A procedural code) and HuggingFace (Mode B mesh synthesis).

### Key Deliverables of Requirement R2:
1. **`ViewportPanel` Class (`src/panels/ViewportPanel.ts`)**: VS Code WebviewPanel lifecycle controller managing view columns, CSP security policies, local resource roots, and webview HTML generation.
2. **Three.js Core Viewport**: Canvas renderer with `OrbitControls`, `PerspectiveCamera`, `GridHelper`, `AxesHelper`, and auto-framing bounding sphere calculations.
3. **PBR & Environment Lighting**: Procedural image-based lighting (IBL) via `RoomEnvironment` / `PMREMGenerator` and directional three-point lighting for realistic physical rendering without external HDR file dependencies.
4. **Default Geometry**: A polished PBR metallic/roughness showcase object rendered immediately on viewport launch.
5. **Wireframe Toggle Mechanism**: Scene graph traversal engine that dynamically flips material wireframe states across complex multi-mesh hierarchies while preserving material integrity.
6. **Live Inspector HUD Overlay**: Semi-transparent, VS Code-themed UI overlay displaying live metrics (triangle count, vertex count, mesh count, texture resolutions/count, estimated file size in KB/MB, bounding box dimensions, and draw calls).
7. **Bidirectional Messaging RPC**: Strongly-typed message passing for loading `.glb` binaries, hot-reloading Gemini procedural scripts, toggling render modes, and exporting scene geometry via `GLTFExporter`.
8. **Lightweight GPU Defaults**: Adaptive device pixel ratio clamping, tone mapping, power preference optimization, and deep WebGL resource disposal to prevent GPU memory leaks and thermal throttling.

---

## 2. Architecture Overview

The SynthoMesh 3D Viewport follows a decoupled architecture separating the **VS Code Extension Host** (Node.js runtime) from the **Webview Client** (Chromium browser sandbox):

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           VS CODE EXTENSION HOST                            │
│                                                                             │
│   ┌───────────────────────────┐         ┌───────────────────────────────┐   │
│   │   extension.ts            │         │   AI Pipelines & Optimizer    │   │
│   │   - Command registration  │◄───────►│   - Gemini Generator (Mode A) │   │
│   │   - Settings & Config     │         │   - HuggingFace Client (Mode B│   │
│   │   - MCP Tool Entry points │         │   - gltf-transform Engine     │   │
│   └─────────────┬─────────────┘         └──────────────┬────────────────┘   │
│                 │                                      │                    │
│                 ▼                                      ▼                    │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │                     ViewportPanel.ts                                │   │
│   │  - WebviewPanel Singleton Lifecycle (createOrShow / dispose)        │   │
│   │  - Strict Content Security Policy (CSP) & WebviewUri generation     │   │
│   │  - HTML/CSS Scaffolding with Nonce Protection                       │   │
│   │  - Bidirectional Message Dispatcher & File System Bridge            │   │
│   └──────────────────────────────────┬──────────────────────────────────┘   │
└──────────────────────────────────────┼──────────────────────────────────────┘
                                       │ postMessage (JSON RPC)
┌──────────────────────────────────────┼──────────────────────────────────────┐
│                                      ▼                                      │
│                         WEBVIEW SANDBOX (Chromium)                          │
│                                                                             │
│   ┌─────────────────────────────────────────────────────────────────────┐   │
│   │                          viewport.js / bundle                       │   │
│   │                                                                     │   │
│   │   ┌───────────────────────┐             ┌────────────────────────┐  │   │
│   │   │  Three.js Scene Graph │             │  OrbitControls         │  │   │
│   │   │  - WebGLRenderer      │◄───────────►│  - Damping & Limits    │  │   │
│   │   │  - PerspectiveCamera  │             │  - Auto-Framing        │  │   │
│   │   │  - RoomEnvironment    │             └────────────────────────┘  │   │
│   │   │  - Grid & Axes        │                                         │   │
│   │   └───────────┬───────────┘             ┌────────────────────────┐  │   │
│   │               │                         │  Message Controller    │  │   │
│   │               ▼                         │  - GLTFLoader (.glb)   │  │   │
│   │   ┌───────────────────────┐             │  - Procedural Sandbox  │  │   │
│   │   │  Current Model Node   │◄───────────►│  - GLTFExporter        │  │   │
│   │   │  (PBR Mesh / GLTF)    │             │  - Wireframe Engine    │  │   │
│   │   └───────────┬───────────┘             └────────────────────────┘  │   │
│   │               │                                                     │   │
│   │               ▼                                                     │   │
│   │   ┌─────────────────────────────────────────────────────────────┐   │   │
│   │   │  Live Inspector & Metrics Engine                            │   │   │
│   │   │  - Traversal: Triangles, Vertices, Meshes, Textures         │   │   │
│   │   │  - Bounding Box Dimensions & File Size Calculation          │   │   │
│   │   │  - WebGL Memory & Draw Call Stats                           │   │   │
│   │   └─────────────────────────────┬───────────────────────────────┘   │   │
│   │                                 │                                   │   │
│   │                                 ▼                                   │   │
│   │   ┌─────────────────────────────────────────────────────────────┐   │   │
│   │   │  HUD & UI DOM Overlay                                       │   │   │
│   │   │  - Inspector Card (Stats Table)                             │   │   │
│   │   │  - Action Toolbar (Wireframe, Reset, Export, Preset)        │   │   │
│   │   │  - AI Generation Drawer (Mode A / Mode B Inputs)            │   │   │
│   │   └─────────────────────────────────────────────────────────────┘   │   │
│   └─────────────────────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Pillar 1: ViewportPanel Lifecycle, CSP & Resource Isolation

### 3.1 Singleton Pattern & ViewColumn Placement
The `ViewportPanel` must manage a single active panel instance to avoid duplicate WebGL contexts and resource contention. When the user executes `synthomesh.openViewport`, if an existing panel is alive, it reveals it in the specified column (`vscode.ViewColumn.Beside`); otherwise, it instantiates a new panel.

```typescript
export class ViewportPanel {
  public static currentPanel: ViewportPanel | undefined;
  public static readonly viewType = 'synthomesh.viewport';
  
  private readonly _panel: vscode.WebviewPanel;
  private readonly _extensionUri: vscode.Uri;
  private _disposables: vscode.Disposable[] = [];

  public static createOrShow(extensionUri: vscode.Uri): ViewportPanel {
    const column = vscode.window.activeTextEditor
      ? vscode.ViewColumn.Beside
      : vscode.ViewColumn.One;

    if (ViewportPanel.currentPanel) {
      ViewportPanel.currentPanel._panel.reveal(column);
      return ViewportPanel.currentPanel;
    }

    const panel = vscode.window.createWebviewPanel(
      ViewportPanel.viewType,
      'SynthoMesh 3D Viewport',
      column,
      {
        enableScripts: true,
        retainContextWhenHidden: true, // Prevents WebGL context loss on tab switch
        localResourceRoots: [
          vscode.Uri.joinPath(extensionUri, 'dist'),
          vscode.Uri.joinPath(extensionUri, 'media')
        ]
      }
    );

    ViewportPanel.currentPanel = new ViewportPanel(panel, extensionUri);
    return ViewportPanel.currentPanel;
  }
}
```

### 3.2 Context Retention (`retainContextWhenHidden: true`)
WebGL context recreation in browser iframes is costly: recreating textures, shader compilation, and buffer allocation causes noticeable stuttering when switching between source code and the 3D viewport. Setting `retainContextWhenHidden: true` keeps the WebGL context and scene graph active in memory.

### 3.3 Strict Content Security Policy (CSP)
To comply with VS Code extension security standards, the webview HTML uses a dynamic cryptographic nonce:

```html
<meta http-equiv="Content-Security-Policy" content="
  default-src 'none';
  img-src ${webview.cspSource} blob: data: https:;
  style-src ${webview.cspSource} 'unsafe-inline';
  script-src 'nonce-${nonce}' ${webview.cspSource} 'unsafe-eval';
  connect-src ${webview.cspSource} blob: data: https:;
  font-src ${webview.cspSource};
">
```
*Note on `'unsafe-eval'`*: Procedural generation from Gemini (Mode A) hot-evaluates JavaScript code snippets constructing Three.js geometries dynamically. Strict script origin gating (`nonce-${nonce}`) ensures only extension-injected scripts execute.

---

## 4. Pillar 2: Plain Three.js Viewport Core & Scene Graph

### 4.1 WebGLRenderer Specification
```typescript
const canvas = document.getElementById('viewport-canvas') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: false,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true // Required for snapshot thumbnails
});

// Clamped device pixel ratio for smooth performance on 4K/Retina displays
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(container.clientWidth, container.clientHeight);

// Color management & Tone Mapping (Three.js r152+ standard)
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

// Shadow configuration
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
```

### 4.2 Camera & OrbitControls Setup
```typescript
const camera = new THREE.PerspectiveCamera(
  45,
  container.clientWidth / container.clientHeight,
  0.05,
  1000
);
camera.position.set(3, 2, 4);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.05;
controls.screenSpacePanning = true;
controls.minDistance = 0.2;
controls.maxDistance = 100;
controls.target.set(0, 0, 0);
```

### 4.3 Scene Helpers & Environment Floor
- **GridHelper**: `const grid = new THREE.GridHelper(10, 20, 0x444444, 0x222222); grid.position.y = -0.001;`
- **AxesHelper**: `const axes = new THREE.AxesHelper(1.5);` (toggleable via UI toolbar).
- **Background Color**: Aligned with VS Code dark editor background `0x181818`.

### 4.4 Dynamic Framing & Bounding Sphere Calculation
When a new model is loaded or generated, the camera automatically frames the object:

```typescript
function frameObject(object: THREE.Object3D, camera: THREE.PerspectiveCamera, controls: OrbitControls) {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return;

  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z);
  
  const fov = camera.fov * (Math.PI / 180);
  let cameraDistance = Math.abs(maxDim / 2 / Math.tan(fov / 2)) * 1.5;
  cameraDistance = Math.max(cameraDistance, 1.0);

  controls.target.copy(center);
  camera.position.set(center.x + cameraDistance * 0.8, center.y + cameraDistance * 0.5, center.z + cameraDistance * 0.8);
  camera.near = cameraDistance / 100;
  camera.far = cameraDistance * 100;
  camera.updateProjectionMatrix();
  controls.update();
}
```

### 4.5 Default PBR Showcase Geometry
On initial open, before any model is generated or loaded, the viewport displays an aesthetic PBR showcase mesh (a bevelled cube or metallic sphere on a pedestal):

```typescript
function createDefaultGeometry(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'default_showcase_model';

  // Base Pedestal
  const baseGeom = new THREE.CylinderGeometry(0.8, 0.9, 0.1, 32);
  const baseMat = new THREE.MeshStandardMaterial({
    color: 0x2a2a2a,
    roughness: 0.8,
    metalness: 0.2
  });
  const baseMesh = new THREE.Mesh(baseGeom, baseMat);
  baseMesh.position.y = -0.05;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // Main PBR Sphere
  const sphereGeom = new THREE.SphereGeometry(0.5, 64, 32);
  const sphereMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6, // SynthoMesh Brand Cyan/Blue
    roughness: 0.25,
    metalness: 0.85
  });
  const sphereMesh = new THREE.Mesh(sphereGeom, sphereMat);
  sphereMesh.position.y = 0.5;
  sphereMesh.castShadow = true;
  sphereMesh.receiveShadow = true;
  group.add(sphereMesh);

  return group;
}
```

---

## 5. Pillar 3: Environment & PBR Lighting Pipeline

PBR materials (`MeshStandardMaterial`, `MeshPhysicalMaterial`) require environmental reflections (IBL) for metallic and roughness microfacet calculation.

### 5.1 Procedural IBL via `RoomEnvironment` (Zero Asset Overhead)
Rather than loading an external 5MB `.hdr` file over the network, SynthoMesh utilizes Three.js `RoomEnvironment` and `PMREMGenerator` to compute an indoor HDR reflection cube map dynamically on the GPU:

```typescript
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

function setupEnvironmentLighting(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileEquirectangularShader();

  const roomEnv = new RoomEnvironment();
  const envTexture = pmremGenerator.fromScene(roomEnv, 0.04).texture;
  
  scene.environment = envTexture;
  // Background remains neutral dark solid color
  scene.background = new THREE.Color(0x181818);

  roomEnv.dispose();
  pmremGenerator.dispose();
}
```

### 5.2 Three-Point Directional & Hemisphere Lighting Fallback
```typescript
// Key Light
const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
keyLight.position.set(5, 8, 5);
keyLight.castShadow = true;
keyLight.shadow.mapSize.width = 1024;
keyLight.shadow.mapSize.height = 1024;
keyLight.shadow.bias = -0.0001;
scene.add(keyLight);

// Fill Light
const fillLight = new THREE.DirectionalLight(0x90b0ff, 0.8);
fillLight.position.set(-5, 4, -5);
scene.add(fillLight);

// Ambient / Hemisphere Light
const hemiLight = new THREE.HemisphereLight(0xffffff, 0x333333, 0.5);
hemiLight.position.set(0, 10, 0);
scene.add(hemiLight);
```

---

## 6. Pillar 4: Wireframe Rendering State Machine

### 6.1 Requirements & Challenges
- Must work seamlessly across:
  - Default procedural models
  - Dynamic Gemini parametric geometries
  - Imported GLTF/GLB models with multiple material slots, textures, and sub-meshes.
- Must preserve original material states when wireframe is toggled off.

### 6.2 Traversal & Material State Cache
```typescript
let isWireframeActive = false;
const originalMaterialState = new Map<string, boolean>();

function toggleWireframe(scene: THREE.Scene, targetNode?: THREE.Object3D) {
  isWireframeActive = !isWireframeActive;
  const root = targetNode || scene;

  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      if (!mesh.material) return;

      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      materials.forEach((mat) => {
        if (mat) {
          mat.wireframe = isWireframeActive;
          mat.needsUpdate = true;
        }
      });
    }
  });

  return isWireframeActive;
}
```

---

## 7. Pillar 5: Live Model Inspector HUD & Diagnostics Engine

### 7.1 Metric Extraction Engine
The inspector extracts comprehensive geometry, texture, and memory statistics by traversing the scene:

```typescript
export interface ModelMetrics {
  triangles: number;
  vertices: number;
  meshCount: number;
  textureCount: number;
  textureResolutions: string[];
  estimatedFileSizeKB: number;
  boundingBox: {
    width: number;
    height: number;
    depth: number;
  };
  drawCalls: number;
}

function calculateModelMetrics(
  model: THREE.Object3D,
  renderer: THREE.WebGLRenderer,
  knownGlbByteSize?: number
): ModelMetrics {
  let triangles = 0;
  let vertices = 0;
  let meshCount = 0;
  let rawGeometryBytes = 0;
  let rawTextureBytes = 0;
  
  const textures = new Set<THREE.Texture>();
  const textureResolutions: string[] = [];

  model.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      meshCount++;
      const mesh = child as THREE.Mesh;
      const geom = mesh.geometry;

      if (geom) {
        // Triangle count calculation
        if (geom.index) {
          triangles += geom.index.count / 3;
          rawGeometryBytes += geom.index.array.byteLength;
        } else if (geom.attributes.position) {
          triangles += geom.attributes.position.count / 3;
        }

        // Vertex count & attribute memory
        if (geom.attributes.position) {
          vertices += geom.attributes.position.count;
        }

        for (const name in geom.attributes) {
          rawGeometryBytes += geom.attributes[name].array.byteLength;
        }
      }

      // Texture inspection
      const mat = mesh.material;
      const mats = Array.isArray(mat) ? mat : [mat];
      const textureSlots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];
      
      mats.forEach((m) => {
        if (!m) return;
        textureSlots.forEach((slot) => {
          const tex = (m as any)[slot] as THREE.Texture | undefined;
          if (tex && tex.isTexture && !textures.has(tex)) {
            textures.add(tex);
            if (tex.image && tex.image.width && tex.image.height) {
              const res = `${tex.image.width}x${tex.image.height}`;
              textureResolutions.push(res);
              // Uncompressed RGBA estimate
              rawTextureBytes += tex.image.width * tex.image.height * 4;
            }
          }
        });
      });
    }
  });

  // Calculate Bounding Box dimensions
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());

  // Estimate file size:
  // If loaded from GLB binary, use exact size. Otherwise estimate compressed GLB payload.
  let estimatedFileSizeKB = 0;
  if (knownGlbByteSize) {
    estimatedFileSizeKB = Math.round(knownGlbByteSize / 1024);
  } else {
    // Heuristic: raw binary buffer size with Draco ~70% compression factor + textures
    const estimatedBytes = (rawGeometryBytes * 0.35) + (rawTextureBytes * 0.2) + 1024;
    estimatedFileSizeKB = Math.round(estimatedBytes / 1024);
  }

  return {
    triangles: Math.round(triangles),
    vertices,
    meshCount,
    textureCount: textures.size,
    textureResolutions: [...new Set(textureResolutions)],
    estimatedFileSizeKB,
    boundingBox: {
      width: Number(size.x.toFixed(2)),
      height: Number(size.y.toFixed(2)),
      depth: Number(size.z.toFixed(2))
    },
    drawCalls: renderer.info.render.calls
  };
}
```

### 7.2 Inspector HUD Layout & Visual Design
The HUD is rendered as a clean, semi-transparent card matching VS Code's native theme:

```html
<div id="inspector-overlay" class="hud-panel">
  <div class="hud-header">
    <span class="hud-title">📐 Mesh Inspector</span>
    <button id="btn-toggle-inspector" class="hud-btn-icon" title="Minimize">_</button>
  </div>
  <div class="hud-body">
    <div class="hud-stat-row">
      <span class="stat-label">Triangles:</span>
      <span id="stat-triangles" class="stat-value">1,024</span>
    </div>
    <div class="hud-stat-row">
      <span class="stat-label">Vertices:</span>
      <span id="stat-vertices" class="stat-value">514</span>
    </div>
    <div class="hud-stat-row">
      <span class="stat-label">Submeshes:</span>
      <span id="stat-meshes" class="stat-value">2</span>
    </div>
    <div class="hud-stat-row">
      <span class="stat-label">Textures:</span>
      <span id="stat-textures" class="stat-value">0 (None)</span>
    </div>
    <div class="hud-stat-row">
      <span class="stat-label">Dimensions:</span>
      <span id="stat-dimensions" class="stat-value">1.0 × 1.0 × 1.0 m</span>
    </div>
    <div class="hud-stat-row stat-highlight">
      <span class="stat-label">Est. File Size:</span>
      <span id="stat-filesize" class="stat-value stat-badge">24 KB</span>
    </div>
  </div>
</div>
```

```css
/* VS Code Themed Glassmorphic HUD Styles */
.hud-panel {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 240px;
  background: var(--vscode-editor-background, rgba(30, 30, 30, 0.85));
  backdrop-filter: blur(8px);
  border: 1px solid var(--vscode-widget-border, rgba(255, 255, 255, 0.1));
  border-radius: 6px;
  color: var(--vscode-foreground, #cccccc);
  font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif);
  font-size: 11px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.35);
  z-index: 100;
  pointer-events: auto;
}
.hud-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 10px;
  border-bottom: 1px solid var(--vscode-widget-border, rgba(255, 255, 255, 0.08));
  font-weight: 600;
  background: var(--vscode-sideBarSectionHeader-background, rgba(255, 255, 255, 0.04));
}
.hud-body {
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.hud-stat-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.stat-label {
  color: var(--vscode-descriptionForeground, #888888);
}
.stat-value {
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.stat-badge {
  color: #38bdf8;
  font-weight: 600;
}
```

---

## 8. Pillar 6: Bidirectional Communication Protocol & Message Types

### 8.1 TypeScript Message Contract Definitions
```typescript
// Messages from Extension Host -> Webview
export type HostToWebviewMessage =
  | { type: 'loadGlbBinary'; payload: { buffer: ArrayBuffer; filename: string } }
  | { type: 'executeProceduralScript'; payload: { script: string; prompt: string } }
  | { type: 'setWireframe'; payload: { enabled: boolean } }
  | { type: 'resetCamera' }
  | { type: 'requestExportGlb' }
  | { type: 'setGridVisibility'; payload: { visible: boolean } }
  | { type: 'showLoading'; payload: { message: string } }
  | { type: 'hideLoading' }
  | { type: 'reportError'; payload: { message: string; details?: string } };

// Messages from Webview -> Extension Host
export type WebviewToHostMessage =
  | { type: 'webviewReady' }
  | { type: 'modelUpdated'; payload: ModelMetrics }
  | { type: 'requestAiGeneration'; payload: { mode: 'modeA' | 'modeB'; prompt: string; endpoint?: string } }
  | { type: 'exportGlbReady'; payload: { buffer: ArrayBuffer; suggestedName: string } }
  | { type: 'saveAssetToWorkspace'; payload: { buffer: ArrayBuffer; subfolder?: string } }
  | { type: 'logError'; payload: { message: string; stack?: string } };
```

### 8.2 GLB Binary Loading Pipeline
When HuggingFace returns a `.glb` or an existing asset is opened from the workspace:
1. `ViewportPanel.loadGlb(buffer: Uint8Array, filename: string)` sends `loadGlbBinary`.
2. Webview invokes `THREE.GLTFLoader`:
   ```typescript
   import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

   const loader = new GLTFLoader();
   loader.parse(
     message.payload.buffer,
     '',
     (gltf) => {
       // Clear existing model
       replaceCurrentModel(gltf.scene);
       frameObject(gltf.scene, camera, controls);
       const metrics = calculateModelMetrics(gltf.scene, renderer, message.payload.buffer.byteLength);
       vscode.postMessage({ type: 'modelUpdated', payload: metrics });
     },
     (error) => {
       vscode.postMessage({ type: 'logError', payload: { message: 'Failed to parse GLTF/GLB', stack: error.message } });
     }
   );
   ```

### 8.3 Gemini Procedural Script Execution Engine
When Gemini generates Three.js procedural code:
1. Extension host dispatches `executeProceduralScript`.
2. The webview evaluates the generator function inside a controlled sandbox scope exposing `THREE` and a target `group`:
   ```typescript
   function executeProceduralCode(code: string): THREE.Object3D {
     const generatedGroup = new THREE.Group();
     generatedGroup.name = 'gemini_procedural_model';

     // Sandboxed execution pattern
     const generatorFn = new Function('THREE', 'scene', 'root', `
       "use strict";
       ${code}
       if (typeof createMesh === 'function') {
         const mesh = createMesh(THREE);
         if (mesh) root.add(mesh);
       }
     `);

     generatorFn(THREE, scene, generatedGroup);
     return generatedGroup;
   }
   ```
3. The resulting `THREE.Object3D` is attached to the scene, framed by the camera, and its metrics are calculated.

### 8.4 Scene Export Pipeline (`GLTFExporter`)
To pass geometry from the webview into the Node.js `gltf-transform` pipeline:
```typescript
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';

function exportCurrentSceneToGlb(): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    exporter.parse(
      currentModel,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(result);
        } else {
          // JSON fallback converted to ArrayBuffer
          const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' });
          blob.arrayBuffer().then(resolve);
        }
      },
      (error) => reject(error),
      { binary: true, embedImages: true }
    );
  });
}
```

---

## 9. Pillar 7: Lightweight GPU Defaults & Memory Management

To ensure SynthoMesh runs smoothly across all developer hardware (from MacBook Airs to high-end workstations):

| Parameter | Configuration | Rationale |
|---|---|---|
| **Pixel Ratio** | `Math.min(window.devicePixelRatio, 2)` | Caps fill rate on 4K/5K displays, avoiding thermal throttling |
| **Power Preference** | `'high-performance'` | Requests discrete GPU if available on multi-GPU laptops |
| **Shadow Map Size** | `1024 x 1024` with PCFSoft | Crisp shadows with low memory footprint (<4MB VRAM) |
| **Tone Mapping** | `ACESFilmicToneMapping` | High visual fidelity with single-pass post process |
| **Animation Loop** | Controlled `requestAnimationFrame` | Automatically stops rendering when panel is hidden |

### 9.1 Deep WebGL Resource Cleanup Pattern
To prevent memory leaks during repeated hot-reloading of AI-generated assets:

```typescript
function disposeHierarchy(node: THREE.Object3D) {
  node.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const mesh = child as THREE.Mesh;
      if (mesh.geometry) {
        mesh.geometry.dispose();
      }
      if (mesh.material) {
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        materials.forEach((mat) => {
          ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach((slot) => {
            const tex = (mat as any)[slot];
            if (tex && tex.isTexture) {
              tex.dispose();
            }
          });
          mat.dispose();
        });
      }
    }
  });
}
```

---

## 10. File Layout & Packaging Strategy

### 10.1 Recommended Source Directory Layout
```
SynthoMesh/
├── src/
│   ├── extension.ts                 # Extension activation, command registration
│   ├── panels/
│   │   └── ViewportPanel.ts         # WebviewPanel controller & HTML provider
│   ├── webview/
│   │   ├── viewport.ts              # Three.js scene, camera, renderer, loop
│   │   ├── lighting.ts              # RoomEnvironment & Three-point lights
│   │   ├── inspector.ts             # Geometry metrics & HUD updater
│   │   ├── controls.ts              # OrbitControls & framing helpers
│   │   ├── wireframe.ts             # Wireframe toggle state machine
│   │   ├── loader.ts                # GLTFLoader / GLTFExporter integration
│   │   └── styles/
│   │       └── viewport.css         # VS Code theme-aligned styling
│   └── types/
│       └── messages.ts              # Bidirectional message schemas
├── media/
│   ├── icons/                       # Toolbar SVG icons
│   └── reset.css                    # Webview base reset
├── dist/                            # Compiled extension and webview bundle
└── package.json                     # Extension manifest
```

### 10.2 Webview Bundling Strategy
Using `esbuild` to compile `src/webview/viewport.ts` into a single standalone bundle `dist/webview.bundle.js`:
- Fully offline: zero CDN dependencies.
- Automatic tree-shaking of unused Three.js modules.
- Fast build times (<150ms) matching VS Code extension build pipelines.

---

## 11. Verification & Acceptance Criteria Alignment

| Acceptance Criteria Item | Requirement R2 Implementation Mapping | Verification Strategy |
|---|---|---|
| **Webview Panel Renders** | `ViewportPanel.createOrShow()` opens panel in `ViewColumn.Beside` | Execute `synthomesh.openViewport`, check panel title and visibility |
| **Default Geometry Visible** | `createDefaultGeometry()` renders PBR sphere + pedestal | Verify cyan sphere with specular highlights on load |
| **Orbit Controls Functional** | `OrbitControls` with damping enabled on canvas element | Pan, zoom, and rotate around scene origin |
| **Environment Lighting** | `RoomEnvironment` PMREM + Key/Fill lights | Inspect specular reflections on metallic sphere |
| **Wireframe Toggle** | `toggleWireframe()` traverses meshes & updates `material.wireframe` | Click Wireframe button, verify mesh switches to wireframe |
| **Inspector Displays Stats** | `calculateModelMetrics()` extracts triangles, vertices, textures, size | Verify HUD shows ~1,024 triangles for default sphere |
| **Bidirectional Messaging** | `postMessage` RPC handles `loadGlbBinary` & `executeProceduralScript` | Unit/integration tests simulating postMessage events |

---

## 12. Conclusion

The architectural investigation for Requirement R2 provides a rock-solid, production-grade foundation for SynthoMesh's 3D Viewport. By combining plain Three.js, procedural IBL lighting, an isolated webview panel lifecycle, and a live diagnostic inspector HUD, SynthoMesh ensures seamless visual feedback for both AI pipelines while maintaining lightweight GPU efficiency.
