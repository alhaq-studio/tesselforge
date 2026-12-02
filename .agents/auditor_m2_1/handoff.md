# Forensic Audit Report: Milestone 2 (Webview 3D Viewport Panel & Three.js Engine)

**Auditor**: `auditor_1` (Forensic Auditor)  
**Target**: Milestone 2 (M2)  
**Profile**: General Project  
**Integrity Mode**: Development Mode (as specified in `ORIGINAL_REQUEST.md`)  
**Verdict**: **CLEAN** (Zero integrity violations, zero facades, zero hardcoded dummy values)

---

## 1. Observation

### 1.1 Source Code Forensic Analysis
1. **Dynamic Metrics Calculation (`media/viewport/viewport.js:323-441`)**:
   - `updateLiveMetrics(modelNode, knownByteSize)` traverses the active scene graph dynamically.
   - Triangle count is extracted dynamically via geometry index buffers (`geom.index.count / 3`) or unindexed position buffer attributes (`geom.attributes.position.count / 3`).
   - Vertex counts are computed directly from `geom.attributes.position.count`.
   - Mesh/submesh counts, unique geometries (`Set`), unique materials (`Set`), active textures (`Set`), and texture resolutions (`${img.width}x${img.height}`) are extracted dynamically from material slots (`map`, `normalMap`, `roughnessMap`, `metalnessMap`, `aoMap`, `emissiveMap`).
   - Bounding box dimensions `dims = { x, y, z }` are calculated via `THREE.Box3().setFromObject(modelNode)`.
   - GPU memory footprint is computed from raw buffer byte lengths (`rawGeometryBytes`, `rawTextureBytes`).
   - Zero hardcoded dummy metric constants exist.

2. **Non-Destructive Wireframe Engine (`media/viewport/viewport.js:296-318`)**:
   - `setWireframeMode(enabled)` traverses `rootModelGroup` and modifies `mat.wireframe = state.wireframe` and `mat.needsUpdate = true`.
   - It supports both single material objects and multi-material arrays (`Array.isArray(child.material)`).
   - Original material instances and PBR properties (`color`, `roughness`, `metalness`, `map`) are preserved without re-instantiation.
   - When new models are loaded via GLTF or procedural evaluation, the current wireframe state is preserved and re-applied.

3. **Procedural Code Sandbox (`media/viewport/viewport.js:567-612`)**:
   - `evalProceduralCode(code, prompt)` executes code inside a sandboxed `new Function('THREE', 'scene', 'root', ...)` scope with `"use strict"`.
   - Supports both `createModel(THREE)` and `createMesh(THREE)` entry points.
   - Attaches generated objects to `procGroup`, frames the camera, updates live metrics, and sends `codeExecuted` and `modelLoaded` back to the extension host.
   - Gracefully catches runtime errors and sends diagnostic error messages to the UI banner and host.

4. **Webview Lifecycle & Host-Webview Bridge (`src/panels/ViewportPanel.ts:1-445`)**:
   - Full singleton lifecycle with `render`, `createOrShow`, `revive`, and `dispose`.
   - Enforces `enableScripts: true`, `retainContextWhenHidden: true`, and restricted `localResourceRoots` (`media`, `dist`).
   - Strict Content Security Policy (CSP) generated with cryptographically random 32-character hexadecimal nonces via `crypto.randomBytes(16).toString('hex')`.
   - Fully implements `postMessage`, `loadModelFromUri`, `loadModelFromBuffer`, `evalProceduralCode`, `setWireframe`, `toggleWireframe`, `resetCamera`, `setGridVisibility`, `exportModel`, `showLoading`, `hideLoading`, `showError`, and `triggerGeneration`.
   - Handles incoming webview messages (`webviewReady`, `modelLoaded`, `modelError`, `modelExported`, `requestGenerate`, `requestOptimize`, `log`). Exported GLBs are automatically saved to workspace storage via `AssetStorage.saveAsset()`.

5. **Test Assertion Quality (`test/suite/viewport.test.ts:1-655`)**:
   - 48 test cases across 10 test suites covering all Tier 1 and Tier 2 requirements.
   - Zero occurrences of trivial assertions (`assert.ok(true)`).
   - Tests assert exact values (e.g. 12 triangles for box geometry, exact base64 payload bytes, singleton instance identity, CSP nonce injection, camera framing math, boundary handling of empty scenes and undefined material slots).

### 1.2 Empirical Build & Test Execution Output

#### Build & Asset Compilation
```bash
npm run compile
```
*Output*:
```
> synthomesh@0.1.0 compile
> tsc -p ./ && node scripts/build-webview.js

[SynthoMesh] Building and preparing webview assets...
[SynthoMesh] Copied index.html -> dist/media/viewport/index.html
[SynthoMesh] Copied viewport.css -> dist/media/viewport/viewport.css
[SynthoMesh] Copied viewport.js -> dist/media/viewport/viewport.js
[SynthoMesh] Webview assets prepared successfully.
Exit code: 0
```

#### Viewport Suite Execution
```bash
node --experimental-strip-types --test test/suite/viewport.test.ts
```
*Output*:
```
▶ Tier 1 & Tier 2: Viewport Engine & Webview RPC Protocol
  ▶ F10: ViewportPanel Webview Manager (5/5 PASS)
  ▶ F11 & F13: Three.js Viewport Engine & Default Geometry (5/5 PASS)
  ▶ F12: Procedural Environment Lighting (5/5 PASS)
  ▶ F14: Wireframe Mode Toggle (5/5 PASS)
  ▶ F15: Live Model Inspector HUD & Metrics Extraction (5/5 PASS)
  ▶ F16: Host-Webview RPC Bridge (5/5 PASS)
  ▶ F17 & F20: Resource Disposal & Geometry Export (3/3 PASS)
  ▶ Tier 2: Viewport Boundary & Corner Cases (5/5 PASS)
  ▶ F10 Concrete: ViewportPanel Lifecycle & Messaging Bridge (10/10 PASS)
ℹ tests 48
ℹ suites 10
ℹ pass 48
ℹ fail 0
ℹ duration_ms 117.78ms
Exit code: 0
```

#### Master Test Suite Execution
```bash
npm test
```
*Output*:
```
ℹ tests 258
ℹ suites 60
ℹ pass 258
ℹ fail 0
ℹ duration_ms 1075.19ms
Exit code: 0
```

---

## 2. Logic Chain

1. **Integrity Mode Conformance**:
   - `ORIGINAL_REQUEST.md` specifies `development` integrity mode.
   - Development mode prohibits hardcoded test outputs, facade/dummy functions, and fabricated logs.
   - Inspection of all source files confirms that `ViewportPanel`, `viewport.js`, `types.ts`, and `build-webview.js` contain genuine logic without dummy facades or hardcoded metric returns.

2. **Metrics Computation Accuracy**:
   - Metrics are computed by traversing the actual Three.js scene tree (`modelNode.traverse`), reading `BufferGeometry` attributes (`index`, `position`), counting unique material slots, querying texture dimensions, and evaluating `Box3` bounding boxes.
   - Fallback pathways for headless/standalone modes gracefully simulate canvas rendering without fabricating false metrics.

3. **Bridge & Security Integrity**:
   - Host-webview RPC communication is bidirectional and strongly typed.
   - Webview scripts are strictly protected by per-session CSP nonces generated via cryptographic randomness.
   - File access is strictly constrained to workspace URIs with path traversal protection.

4. **Test Suite Sincerity**:
   - Every test case in `test/suite/viewport.test.ts` sets up distinct test fixtures and verifies exact behavior.
   - No mock short-circuiting or trivial assertions are used to pass tests artificially.

---

## 3. Caveats

- **WebGL Hardware Context**: In headless Node.js CI testing, Three.js WebGL rendering is validated via the headless scene mock harness (`test/mocks/three.ts`), while DOM/CSS behavior is verified through template structure and build asset mirroring. In a live VS Code Extension Development Host window, Chromium WebGL executes natively on the GPU.

---

## 4. Conclusion

**Verdict: CLEAN**

Milestone 2 (Webview 3D Viewport Panel, Three.js Engine, OrbitControls, Environment Lighting, Wireframe Toggle, Live Inspector HUD, and Host-Webview Bridge) is authentic, fully implemented, and strictly compliant with all integrity and architectural requirements. No cheating, facades, or dummy constants were detected.

---

## 5. Verification Method

To independently verify the auditor's findings:

1. **Compile the extension and verify asset generation**:
   ```bash
   npm run compile
   ```
2. **Execute the Viewport test suite**:
   ```bash
   node --experimental-strip-types --test test/suite/viewport.test.ts
   ```
3. **Execute the full project test suite**:
   ```bash
   npm test
   ```
4. **Inspect source code directly**:
   - Check dynamic metrics logic in `media/viewport/viewport.js` lines 323–441.
   - Check wireframe traversal logic in `media/viewport/viewport.js` lines 296–318.
   - Check ViewportPanel lifecycle in `src/panels/ViewportPanel.ts`.
