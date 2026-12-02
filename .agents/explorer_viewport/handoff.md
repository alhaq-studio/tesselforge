# Handoff Report: Requirement R2 (Webview 3D Viewport in Plain Three.js)

**Agent**: Explorer Subagent (`explorer_viewport`)  
**Parent Orchestrator ID**: `aec34828-0436-4882-9a50-39dd179bf8b4`  
**Working Directory**: `/media/habib/Dev/PROJECTS/SynthoMesh/.agents/explorer_viewport/`  
**Handoff Type**: Hard (Investigation complete)  

---

## 1. Observation

Direct observations from workspace files and requirements:

1. **Requirement R2 in `ORIGINAL_REQUEST.md` (Lines 21–30)**:
   > "### R2. Webview 3D Viewport (Plain Three.js)
   > A Webview Panel rendering a responsive, interactive 3D viewport using plain Three.js (no React Three Fiber). The viewport must include:
   > - Orbit controls for camera manipulation.
   > - Environment lighting (HDR environment map or PBR-style lighting setup).
   > - A wireframe toggle button.
   > - An inspector panel overlay showing: polygon count, texture resolution, and estimated file size of the currently loaded model.
   > - Lightweight rendering that does not heavily tax the client GPU — reasonable defaults for antialiasing, shadow quality, and post-processing."

2. **Acceptance Criteria in `ORIGINAL_REQUEST.md` (Lines 60–64)**:
   > "### Webview Viewport Renders
   > - [ ] Executing `synthomesh.openViewport` opens a Webview Panel that renders a Three.js scene with visible default geometry (a placeholder cube or sphere), orbit controls, and environment lighting.
   > - [ ] The wireframe toggle button switches the rendering mode visually.
   > - [ ] The inspector panel displays polygon count, texture resolution, and file size values (can show zeros/defaults when no user model is loaded)."

3. **Required Project Files in `ORIGINAL_REQUEST.md` (Lines 81)**:
   > "The project structure includes: `package.json`, `tsconfig.json`, `src/extension.ts`, `src/panels/ViewportPanel.ts`, and the webview HTML/JS assets."

4. **Orchestration Context in `.agents/orchestrator_1/context.md` (Lines 4–5, 16)**:
   > "- **Webview UI**: Plain Three.js (r128+ / latest modular), OrbitControls, Canvas WebGL renderer, HTML5/CSS3 overlay for inspector & controls"
   > "1. Three.js webview isolation: Webviews in VS Code run in an iframe sandbox with strict Content Security Policy (CSP) and local resource roots (`webview.asWebviewUri`)."

---

## 2. Logic Chain

- **Step 1 (Webview Isolation & Panel Management)**: Based on Observation 1 and 4, the viewport must execute inside VS Code's sandboxed iframe environment. A singleton `ViewportPanel` class (`src/panels/ViewportPanel.ts`) with `retainContextWhenHidden: true` prevents costly WebGL context destruction on tab switches. Strict CSP with dynamic nonces and `localResourceRoots` ensures full security compliance.
- **Step 2 (Rendering Engine & PBR Lighting)**: Based on Observation 1, the viewport must use plain Three.js with environment lighting. To avoid external network dependencies on multi-megabyte `.hdr` files, Three.js `RoomEnvironment` coupled with `PMREMGenerator` provides GPU-procedural Image-Based Lighting (IBL) with ACESFilmic tone mapping and SRGB color space.
- **Step 3 (Default Geometry & Framing)**: Based on Observation 2, upon opening `synthomesh.openViewport`, the scene displays a default PBR sphere and pedestal with metallic (0.85) and roughness (0.25) properties, framed automatically via `Box3` bounding sphere calculation.
- **Step 4 (Wireframe State Traversal)**: Based on Observation 1 and 2, a non-destructive scene traversal algorithm toggles `material.wireframe` across all mesh nodes (including multi-material arrays in imported GLTF/GLB models).
- **Step 5 (Live Diagnostics Inspector HUD)**: Based on Observation 1 and 2, a glassmorphic HUD overlay calculates:
  - Triangles (`geom.index.count / 3` or `position.count / 3`)
  - Vertices (`geom.attributes.position.count`)
  - Submeshes (`isMesh` node count)
  - Textures (Set of unique maps and image dimensions)
  - Estimated file size (exact byte length for loaded GLB; Draco-compressed heuristic for procedural geometry)
  - Bounding box dimensions & draw calls.
- **Step 6 (Bidirectional Messaging RPC)**: Based on Observation 1, 2, and 4, strongly-typed JSON message protocols (`HostToWebviewMessage` and `WebviewToHostMessage`) connect the extension host to the webview for GLB binary streaming (`GLTFLoader`), Gemini procedural code execution (`new Function('THREE', ...)`), and GLB export (`GLTFExporter`).
- **Step 7 (Lightweight Defaults)**: Based on Observation 1, device pixel ratio is clamped to `min(window.devicePixelRatio, 2)`, shadow maps are optimized at `1024x1024` with PCFSoft, and deep traversal cleanup (`disposeHierarchy`) prevents VRAM leaks.

---

## 3. Caveats

1. **`unsafe-eval` in Webview CSP**: The Gemini procedural generation pipeline (Mode A) hot-evaluates parametric Three.js scripts sent from the Gemini API. This requires `'unsafe-eval'` in the webview CSP script directive. If strict CSP without `unsafe-eval` is required, procedural generation would have to compile to a declarative JSON scene AST rather than executable JavaScript.
2. **Multi-Model Concurrency**: The current design assumes a single primary active model in the viewport. If multi-model composite scenes are needed in the future, the model hierarchy root can be maintained as a group.
3. **Headless Testing of WebGL**: VS Code integration tests running in headless Linux CI environments without GPU hardware acceleration require software WebGL emulation (e.g. `xvfb` + SwiftShader or mock renderer checks).

---

## 4. Conclusion

Requirement R2 is fully scoped and specified with complete architecture designs:
1. `src/panels/ViewportPanel.ts` handles panel creation, view column positioning (`ViewColumn.Beside`), CSP nonce generation, and message dispatch.
2. The Webview Three.js bundle features `WebGLRenderer`, `OrbitControls`, `RoomEnvironment` procedural lighting, and PBR material setup.
3. An interactive wireframe toggle traverses all child meshes.
4. A live Inspector HUD overlay computes triangle counts, vertex counts, texture resolutions, and file sizes.
5. A robust bidirectional `postMessage` protocol enables GLB loading, code execution, and GLTF export.
6. The detailed architectural report has been published to `/media/habib/Dev/PROJECTS/SynthoMesh/.agents/explorer_viewport/analysis.md`.

---

## 5. Verification Method

To independently verify the architecture and deliverables:
1. **Inspect Analysis Artifact**:
   Read `/media/habib/Dev/PROJECTS/SynthoMesh/.agents/explorer_viewport/analysis.md` to verify all 7 architectural pillars and code specifications.
2. **Build and Type Check**:
   Once implemented in Milestone 2, verify compilation:
   ```bash
   npm install
   npm run compile
   ```
3. **Runtime Viewport Activation Verification**:
   Launch the extension in VS Code Extension Host:
   - Run command `SynthoMesh: Open 3D Viewport` (`synthomesh.openViewport`).
   - Confirm Webview panel opens beside active editor.
   - Confirm cyan PBR sphere is visible with specular reflection highlights.
   - Click "Wireframe" button to confirm material wireframe switches.
   - Inspect HUD to verify ~1,024 triangles, 514 vertices, and estimated file size display.
