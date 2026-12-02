# Original User Request

## 2026-08-16T00:18:47Z

Build "SynthoMesh" — a functional VS Code and Antigravity IDE extension that provides an interactive 3D viewport and dual AI generation pipeline for creating lightweight, web-optimized 3D assets (.glb/.gltf). Both generation pipelines (Gemini procedural code and HuggingFace mesh synthesis) must work end-to-end. Rough edges in error handling and loading states are acceptable; core functionality must be solid. The extension should also integrate as a full Antigravity plugin with SKILL.md and MCP tool registration.

Working directory: /media/habib/Dev/PROJECTS/SynthoMesh
Integrity mode: development

## Requirements

### R1. Extension Core (TypeScript, VS Code Extension API)

A complete VS Code extension scaffolded from scratch (no `yo code` generator) with a clean TypeScript structure. The extension must:

- Register commands: `synthomesh.openViewport`, `synthomesh.generateModel`, and expose a Chat Participants / slash command entry point for Antigravity IDE.
- Read user-configured API keys from VS Code settings: `synthomesh.geminiApiKey` (Gemini) and `synthomesh.huggingFaceToken` (HuggingFace), both stored as strings in `vscode.workspace.getConfiguration('synthomesh')`.
- Save generated `.glb` / `.gltf` files directly into the active workspace directory (or a configurable subfolder like `./3d-assets/`).
- Include full Antigravity plugin integration: a `SKILL.md` file describing the extension's capabilities, and MCP tool registration so that Antigravity agents can invoke 3D generation programmatically.

### R2. Webview 3D Viewport (Plain Three.js)

A Webview Panel rendering a responsive, interactive 3D viewport using plain Three.js (no React Three Fiber). The viewport must include:

- Orbit controls for camera manipulation.
- Environment lighting (HDR environment map or PBR-style lighting setup).
- A wireframe toggle button.
- An inspector panel overlay showing: polygon count, texture resolution, and estimated file size of the currently loaded model.
- Lightweight rendering that does not heavily tax the client GPU — reasonable defaults for antialiasing, shadow quality, and post-processing.

### R3. Dual AI Generation Pipeline

Two distinct generation modes accessible from the viewport UI:

- **Mode A — Procedural Code via Gemini:** Sends a text prompt to the Gemini API (`@google/generative-ai`), receives parametric Three.js code or geometry definitions, and hot-reloads the result directly into the viewport. The generated code should produce exportable geometry.
- **Mode B — Mesh Synthesis via HuggingFace Inference:** Sends text or image prompts to open-source 3D model endpoints on HuggingFace (e.g., TripoSR, Hunyuan3D, or other available endpoints). The UI should include a dropdown selector for choosing the target model/endpoint. Retrieves the `.glb` binary stream and loads it into the viewport.

### R4. Web Optimization Engine (gltf-transform)

An automatic optimization step using `@gltf-transform/core`, `@gltf-transform/extensions`, and `@gltf-transform/functions` that runs on every generated or imported model before final save:

- Apply Draco compression on vertex attributes.
- Resize oversized textures and convert to WebP or KTX2/Basis Universal format where supported.
- Target a maximum web delivery payload of < 5 MB.

### R5. Project Structure and Build

- The project must compile and package cleanly with `npm run compile` and `vsce package`.
- Include a working `package.json` with all extension contribution points (commands, configuration, menus), scripts, and dependencies.
- Include `tsconfig.json` configured for the VS Code extension environment.
- All dependencies installed and resolvable: `three`, `@types/three`, `@google/generative-ai`, `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions`, and any other required packages.

## Acceptance Criteria

### Extension Loads and Activates
- [ ] Running `npm run compile` in the project root produces no TypeScript errors.
- [ ] The compiled extension activates in VS Code's Extension Development Host without errors (verified by opening the host and checking the Output panel for "SynthoMesh" activation log).
- [ ] The commands `synthomesh.openViewport` and `synthomesh.generateModel` appear in the Command Palette.

### Webview Viewport Renders
- [ ] Executing `synthomesh.openViewport` opens a Webview Panel that renders a Three.js scene with visible default geometry (a placeholder cube or sphere), orbit controls, and environment lighting.
- [ ] The wireframe toggle button switches the rendering mode visually.
- [ ] The inspector panel displays polygon count, texture resolution, and file size values (can show zeros/defaults when no user model is loaded).

### Gemini Pipeline (Mode A) Produces Geometry
- [ ] With a valid Gemini API key configured, entering a text prompt (e.g., "a low-poly tree") in Mode A sends a request to the Gemini API and renders resulting geometry in the viewport. If no API key is set, the extension shows a clear configuration error message instead of crashing.

### HuggingFace Pipeline (Mode B) Loads a Model
- [ ] With a valid HuggingFace token configured, the Mode B UI shows a dropdown of available endpoints. Selecting an endpoint and entering a prompt sends a request and loads the returned `.glb` into the viewport. If no token is set, the extension shows a clear configuration error message.

### Optimization Engine Works
- [ ] After any model is generated or loaded, the optimization step runs automatically. The saved `.glb` file in the workspace has Draco compression applied (verifiable by inspecting the file with `gltf-transform inspect <file>`).

### Antigravity Integration
- [ ] A `SKILL.md` file exists at the extension root describing the extension's capabilities.
- [ ] The extension exposes at least one MCP tool entry point that Antigravity agents can invoke.

### Build and Package
- [ ] `npm install` completes without errors.
- [ ] `npm run compile` completes without errors.
- [ ] The project structure includes: `package.json`, `tsconfig.json`, `src/extension.ts`, `src/panels/ViewportPanel.ts`, and the webview HTML/JS assets.

## Verification Plan

### Programmatic Verification
1. **Build check:** Run `npm install && npm run compile` — must exit with code 0.
2. **File structure check:** Verify the existence of required files: `package.json`, `tsconfig.json`, `src/extension.ts`, `src/panels/ViewportPanel.ts`, `SKILL.md`, and webview assets.
3. **Package.json validation:** Parse `package.json` and verify it contains `contributes.commands` entries for `synthomesh.openViewport` and `synthomesh.generateModel`, and `contributes.configuration` entries for `synthomesh.geminiApiKey` and `synthomesh.huggingFaceToken`.
4. **Dependency check:** Verify `node_modules` contains `three`, `@google/generative-ai`, `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions`.
5. **gltf-transform inspection:** If a sample `.glb` is generated during testing, run `npx gltf-transform inspect <file>` and verify Draco extension is listed.

### Manual Verification (by the user after delivery)
- Open the extension in VS Code Extension Development Host and visually confirm the 3D viewport renders.
- Test Mode A with a Gemini API key and Mode B with a HuggingFace token.
