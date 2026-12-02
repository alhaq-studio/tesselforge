# Context: SynthoMesh Project

## Technology Stack
- **Extension Framework**: VS Code Extension API (TypeScript, node target)
- **Webview UI**: Plain Three.js (r128+ / latest modular), OrbitControls, Canvas WebGL renderer, HTML5/CSS3 overlay for inspector & controls
- **AI Integrations**:
  - Gemini: `@google/generative-ai` SDK, parametric Three.js script generator, safe eval / worker execution into scene graph with exportable GLTF
  - HuggingFace: Inference API / REST / Hub client, 3D model synthesis endpoints (TripoSR, Hunyuan3D, Shap-E, etc.) returning GLB binaries
- **Optimization**: `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions`, Draco vertex compression (`draco()`), texture downscaling (`textureResize()`), format conversion (WebP/KTX2), <5MB file size enforcement
- **Antigravity Integration**:
  - `SKILL.md` root file describing capabilities, tools, and usage instructions for Antigravity AI
  - MCP Tool registration (`synthomesh_generate_3d`, `synthomesh_optimize_3d`, `synthomesh_preview_3d`, etc.) allowing Antigravity agents to invoke 3D generation programmatically
- **Build & Packaging**: `npm run compile` (tsc), `vsce package` (.vsix package)

## Key Technical Challenges
1. Three.js webview isolation: Webviews in VS Code run in an iframe sandbox with strict Content Security Policy (CSP) and local resource roots (`webview.asWebviewUri`).
2. Gemini code generation & safe execution: Generating Three.js scene assembly code and executing it dynamically within the webview or Node context to generate exportable geometry (`GLTFExporter`).
3. HuggingFace binary streaming: Handling multipart/binary responses or base64 streams from HuggingFace endpoints and loading into Three.js (`GLTFLoader`).
4. gltf-transform pipeline: In-memory/Node.js pipeline to parse `.glb`, apply Draco compression extensions, optimize textures, and write back to disk.
5. Headless testability: Testing VS Code extension commands, Webview messaging, Gemini API clients, HuggingFace clients, and gltf-transform optimization without requiring a physical display.
