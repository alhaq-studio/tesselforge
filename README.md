<div align="center">

# ⬡ TesselForge 3D Studio
### Modern 3D Viewport, AI Asset Synthesis & Web Optimization Studio for VS Code & Antigravity IDE
**Built by [Al-Haq Studio](https://alhaq.uk)**

[![Version](https://img.shields.io/badge/version-0.2.0-cyan.svg)](https://alhaq.uk)
[![Tests](https://img.shields.io/badge/tests-325%2F325%20passing-brightgreen.svg)](https://alhaq.uk)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE.md)
[![Platform](https://img.shields.io/badge/platform-VS%20Code%20%7C%20Antigravity%20%7C%20Web-purple.svg)](web/index.html)
[![Web App](https://img.shields.io/badge/Web%20App-Standalone%20Browser%20Studio-orange.svg)](web/index.html)
[![VS Code Marketplace](https://img.shields.io/badge/VS%20Code%20Marketplace-alhaq--studio.tesselforge-007ACC.svg)](https://marketplace.visualstudio.com/items?itemName=alhaq-studio.tesselforge)
[![Open VSX](https://img.shields.io/badge/Open%20VSX-alhaq--studio.tesselforge-a60ee5.svg)](https://open-vsx.org/extension/alhaq-studio/tesselforge)

</div>

---

## Install & Marketplaces

- **VS Code Marketplace**: [alhaq-studio.tesselforge](https://marketplace.visualstudio.com/items?itemName=alhaq-studio.tesselforge) (`code --install-extension alhaq-studio.tesselforge`)
- **Open VSX Registry** (Cursor, Windsurf, VSCodium): [alhaq-studio.tesselforge](https://open-vsx.org/extension/alhaq-studio/tesselforge)
- **Antigravity Plugin & Offline MCP Bundle**: [GitHub Releases](https://github.com/alhaq-studio/tesselforge/releases)
- **Web Studio**: [forge.alhaq.uk](https://forge.alhaq.uk)

### Antigravity Plugin & Offline MCP Setup

1. Download `tesselforge-plugin-0.1.0.zip` from [GitHub Releases](https://github.com/alhaq-studio/tesselforge/releases) and extract it:
   ```bash
   unzip tesselforge-plugin-0.1.0.zip -d ~/.gemini/config/plugins/tesselforge
   ```
2. Validate locally with the Antigravity CLI:
   ```bash
   agy plugin validate ~/.gemini/config/plugins/tesselforge --strict
   ```
3. Enable **tesselforge** in the Plugins Manager.

#### Included MCP Tools (`src/server/agentHub.ts`)
- **Local Solid / CSG (`manifold-3d`, offline)**: `tesselforge_build_part`, `tesselforge_transform`, `tesselforge_boolean` (exports both `.obj` and PBR `.glb`).
- **AI Generation, Refinement & Export**: `tesselforge_generate_3d`, `tesselforge_refine_3d`, `tesselforge_export_3d`.
- **Optimization & Workspace**: `tesselforge_optimize_3d`, `tesselforge_preview_3d`, `tesselforge_list_assets`, `tesselforge_project_context`.

See [SKILL.md](SKILL.md) for full parameter documentation and guidelines.

---

## 📖 Overview

**TesselForge** is a next-generation 3D authoring, visualization, and optimization environment designed for modern web developers, game creators, and technical 3D artists. Operating seamlessly as both a **VS Code / Antigravity IDE Extension** and a **Standalone Browser Web Application**, TesselForge unifies interactive WebGL inspection, generative AI procedural geometry synthesis, neural mesh inference, Draco geometric compression, and multi-format exporting into one lightweight studio.

---

## 🌐 Standalone Web Application & Universal Converter

TesselForge runs **100% natively in the web browser** without requiring an IDE or terminal installation.

- **Local Web App Access**: Open [`web/index.html`](web/index.html) directly in any modern web browser (Chrome, Edge, Firefox, Safari).
- **Official Web Portal**: Visit [alhaq.uk](https://alhaq.uk) for the latest hosted release, online documentation, and cloud features.
- **Universal Bidirectional 3D / Code Conversion**:
  - Import any 3D asset (`.glb`, `.gltf`, `.obj`, `.stl`, `.ply`, `.json`) and instantly convert/export to clean procedural JavaScript (`.js`), typed TypeScript (`.ts`), or declarative React Three Fiber components (`.tsx`).
  - Import procedural Three.js JavaScript or TypeScript code and instantly convert/export to binary GLB, Wavefront OBJ, STL for 3D printing, Apple USDZ, or standalone interactive HTML.
  - Full client-side browser direct download support for all formats.
- **Full Studio Capabilities**:
  - Drag-and-drop local `.glb`, `.gltf`, `.obj`, `.stl`, `.ply`, `.js`, `.ts`, `.tsx`, and `.json` 3D files.
  - Interactive Scene Hierarchy Tree & Sub-Mesh Inspector.
  - Full PBR Material tuning (Base Color, Metalness, Roughness, Transmission, Clearcoat).
  - Studio Lighting & Background presets with soft shadow maps.
  - Rigid body physics gravity simulation.
  - 11-format 3D and code export (GLB, GLTF, OBJ, STL, PLY, USDZ, HTML, JS, TS, TSX, JSON).

---

## ✨ Key Features

### 1. 🎨 Hardware-Accelerated 3D Viewport Engine
- **Three.js WebGL Core**: 60 FPS smooth rendering with clamped DPR and GPU memory management.
- **Three Viewport Modes**:
  - **Preview Mode `[1]`**: Clean, distraction-free presentation lighting.
  - **Studio Mode `[2]`**: Interactive authoring mode with X-Ray `TransformControls` gizmos for Translate, Rotate, and Scale.
  - **Wireframe Mode `[3]`**: Non-destructive unlit mesh topology inspection.
- **Procedural Environment Lighting**: Zero-download procedural IBL using `RoomEnvironment` and `PMREMGenerator` for instant photorealistic PBR reflections.
- **Camera Viewplanes**: Quick Numpad hotkeys for Top (`Num 7`), Front (`Num 1`), Right (`Num 3`), Isometric (`45°`), and Perspective vs. Orthographic projection toggling (`Num 5`).
- **Studio Lighting Presets**: Studio 3-Point, Cyberpunk Neon, High Sun, and Flat Neutral with toggleable PCF Soft Shadow Maps.
- **Background Customization**: Dark Slate, Pure Black, Studio Grey, Cyber Deep Blue swatches, plus transparent alpha background mode.

### 2. 🤖 Dual-Engine AI 3D Asset Generation
- **Mode A — Google Gemini Procedural Synthesis**:
  - Generates clean, parametric Three.js JavaScript & TypeScript code with automated syntax sanitization.
  - Bidirectional AST reverse-sync: edits made in the viewport automatically update procedural code.
- **Mode B — HuggingFace Neural Inference**:
  - Direct integration with open-source neural 3D models (TripoSR, Hunyuan3D, Shap-E, Point-E).
  - Binary GLB streaming ingestion and automated mesh loading.
- **Floating In-Viewport AI Refine Bar**:
  - Context-aware natural language delta prompting for selected meshes.
  - Quick action suggestion pills (e.g. *"Make metallic gold"*, *"Add glowing neon runes"*, *"Subdivide bevels"*).

### 3. 🔄 Universal Bidirectional 3D / Code Converter
- Convert effortlessly between 3D binary geometries and modern frontend code:
  - **3D Mesh ➔ Code**: Convert binary `.glb` or `.obj` files into clean JavaScript (`.js`), typed TypeScript (`.ts`), or React Three Fiber (`.tsx`) JSX components.
  - **Code ➔ 3D Mesh**: Run procedural code and export directly to `.glb`, `.obj`, `.stl`, `.ply`, or `.usdz`.

### 4. 🌳 Scene Outliner & Sub-Mesh Inspector
- **Scene Graph Hierarchy**: Full node tree inspection, sub-mesh selection, visibility toggles, and deletion.
- **Millimeter Precision**: Transform controls for Position, Rotation, and Scale with slider and numeric inputs.
- **Transform Utilities**: Drop object flush to ground (`Shift+G` / `End`) and reset scale (`Shift+R`).
- **Primitive Spawner**: Instantly spawn Box, Sphere, Cylinder, Torus, Cone, Plane, and Octahedron meshes into the live scene.

### 5. 🔬 PBR Material & Texture Studio
- **PBR Parameter Controls**: Base Color, Metalness, Roughness, Emissive Glow, Clearcoat, Transmission (glass/liquids), IOR, Wireframe, and Side rendering.
- **6-Slot Texture Inspector**: Live inspection of Base Color, Normal Map, Roughness Map, Metalness Map, Emissive Map, and Ambient Occlusion.

### 6. 🏎️ Rigid Body Physics Simulation
- Real-time gravity and collision simulation.
- Configurable Body Types: **Dynamic**, **Static**, and **Kinematic**.
- Collision Primitives: **Box**, **Sphere**, and **Cylinder**.
- Adjustable physics parameters: Mass (kg), Restitution (bounciness), and Surface Friction.

### 7. ⚡ Web Optimization & Draco Compression Engine
- Powered by `@gltf-transform` with NodeIO pipeline.
- **Google Draco Compression**: Compresses vertex positions, normals, and UVs for up to 80% filesize reduction.
- **Texture Transcoding**: Automated downscaling and WebP texture format conversion.
- **Asset Cleansing**: Node pruning (`prune()`), duplicate geometry deduplication (`dedup()`), and vertex welding (`weld()`).
- **Payload Gating**: Enforces web budgets (< 5MB) with automated before/after byte reduction reporting.

### 8. 💾 Multi-Format 3D & Code Exporter
Export your 3D assets to 11 standard industry and frontend formats with one click:
- **Binary GLTF (`.glb`)** — WebGL, Three.js, Babylon.js standard
- **JSON GLTF (`.gltf`)** — Human-readable JSON with separate buffers
- **Wavefront (`.obj`)** — Universal compatibility for Blender, Maya, Unreal, Unity
- **Stereolithography (`.stl`)** — 3D printing and CAD slicers
- **Polygon Format (`.ply`)** — 3D scanner and point cloud data
- **Apple Quick Look (`.usdz`)** — iOS AR and Apple Vision Pro
- **Interactive Webpage (`.html`)** — Standalone self-contained 3D page
- **Three.js Script (`.js`)** — Procedural JavaScript code
- **TypeScript Module (`.ts`)** — Typed procedural Three.js code with explicit interfaces
- **React Three Fiber (`.tsx`)** — Declarative React Three Fiber `<mesh>` component
- **Scene Object3D (`.json`)** — Native Three.js scene hierarchy

### 9. 🔌 Antigravity AI Agent & MCP Tool Integration
- **Model Context Protocol (MCP)** endpoints for AI coding agents:
  - `tesselforge_generate_3d`: Autonomous text-to-3D asset generation.
  - `tesselforge_optimize_3d`: Headless Draco and WebP asset optimization.
  - `tesselforge_preview_3d`: Visual inspection and telemetry retrieval.
  - `tesselforge_list_assets`: Workspace 3D asset cataloging.
- **SKILL.md**: Root AI instruction set conforming to Antigravity guidelines.
- **Chat Participant**: `@tesselforge` with `/generate`, `/optimize`, `/preview`, and `/help` slash commands.

---

## ⌨️ Keyboard Shortcuts Reference

| Shortcut | Action | Description |
| :--- | :--- | :--- |
| <kbd>1</kbd> | **Preview Mode** | Clean 3D presentation lighting |
| <kbd>2</kbd> | **Studio Mode** | Authoring mode with Transform Gizmos |
| <kbd>3</kbd> | **Wireframe Mode** | Non-destructive mesh topology view |
| <kbd>W</kbd> | **Translate Gizmo** | Position manipulation handle |
| <kbd>E</kbd> | **Rotate Gizmo** | 3D rotation ring handles |
| <kbd>R</kbd> | **Scale Gizmo** | Uniform and axis scale handles |
| <kbd>S</kbd> | **Toggle Snap** | Toggle grid snapping (0.25m / 15°) |
| <kbd>F</kbd> | **Fit Camera** | Focus and center camera on active mesh |
| <kbd>G</kbd> | **Toggle Grid** | Show/hide ground reference grid |
| <kbd>Tab</kbd> | **Toggle Drawer** | Open/close scene & material side drawer |
| <kbd>Shift + G</kbd> / <kbd>End</kbd> | **Drop to Ground** | Align bottom of mesh flush to Y = 0.0 |
| <kbd>Shift + R</kbd> | **Reset Scale** | Reset selected mesh scale to (1.0, 1.0, 1.0) |
| <kbd>Ctrl + Z</kbd> | **Undo** | Revert scene hierarchy transform state |
| <kbd>Ctrl + Y</kbd> | **Redo** | Reapply undone transform state |
| <kbd>Numpad 7</kbd> | **Top View** | Orthogonal top camera viewplane |
| <kbd>Numpad 1</kbd> | **Front View** | Orthogonal front camera viewplane |
| <kbd>Numpad 3</kbd> | **Right View** | Orthogonal right camera viewplane |
| <kbd>Numpad 5</kbd> | **Projection Toggle** | Toggle Perspective / Orthographic camera |
| <kbd>F1</kbd> / <kbd>?</kbd> | **Help Center** | Open interactive guide & FAQ modal |

---

## 🔑 API Setup & Configuration Guide

TesselForge features flexible configuration for both online AI synthesis and completely offline air-gapped workflows.

### 1. Google Gemini API Setup (Procedural 3D Mode A)
Google Gemini powers parametric Three.js procedural synthesis with live AST reverse-sync.
1. **Get an API Key**:
   - Go to [Google AI Studio](https://aistudio.google.com/app/apikey).
   - Sign in with your Google account and click **Create API Key**. (Google provides a generous **free tier** with high RPM limits for Gemini 1.5 Flash and Pro).
   - Copy your key string (starts with `AIzaSy...`).
2. **Configure in VS Code / Antigravity IDE**:
   - Press <kbd>Ctrl+,</kbd> (or <kbd>Cmd+,</kbd> on macOS) to open **Settings**.
   - Type `tesselforge.geminiApiKey` in the search bar.
   - Paste your API key into the input field.
   - *Alternative (Environment Variable)*: Add `export GEMINI_API_KEY="your-api-key"` to your `~/.bashrc` or `~/.zshrc`.

---

### 2. HuggingFace Access Token Setup (Neural Mesh Mode B)
HuggingFace powers direct inference on state-of-the-art neural 3D models (TripoSR, Hunyuan3D, Shap-E, Point-E).
1. **Get a User Access Token**:
   - Visit [HuggingFace Token Settings](https://huggingface.co/settings/tokens).
   - Click **Create new token**, name it (e.g. `TesselForge-Studio`), and select **Read** permissions.
   - Copy your token (starts with `hf_...`).
2. **Configure in VS Code / Antigravity IDE**:
   - Open **Settings** (<kbd>Ctrl+,</kbd>).
   - Type `tesselforge.huggingFaceToken`.
   - Paste your token into the input field.
   - *Alternative (Environment Variable)*: Add `export HUGGINGFACE_TOKEN="your-token"` to your shell environment.

---

### 3. Standalone Web App Mode (Browser Studio)
- When opening [`web/index.html`](web/index.html) in your browser:
  - Click the **AI Generate...** button in the top bar.
  - Links to generate your free Gemini key and HuggingFace token are provided directly inside Mode A and Mode B tabs.
  - Keys are stored securely in your browser's private `localStorage` and sent directly to Google/HuggingFace endpoints without passing through any third-party intermediary servers.

---

### 4. 100% Offline / Air-Gapped Mode
If you do not have network access or API keys, TesselForge operates completely offline with full studio features:
- ✅ Interactive Three.js WebGL canvas, OrbitControls, and camera viewplanes.
- ✅ Scene hierarchy outliner, multi-mesh selection, and X-Ray transform gizmos.
- ✅ Procedural Primitive Spawner (Boxes, Spheres, Cylinders, Toruses, Cones, Octahedrons).
- ✅ PBR material editor (Color, Roughness, Metalness, Transmission, Clearcoat, IOR).
- ✅ Rigid body physics gravity and collision drop simulator.
- ✅ Local file drag-and-drop (`.glb`, `.gltf`, `.js`, `.json`).
- ✅ Multi-format exporter (10 formats) and Draco vertex geometric compression.

---

## ⚙️ Configuration & Settings

Configure TesselForge via VS Code Settings (`Ctrl+,` or `Cmd+,` searching for `tesselforge`):

| Setting Key | Default | Description |
| :--- | :--- | :--- |
| `tesselforge.geminiApiKey` | `""` | Google Gemini API Key for procedural Three.js synthesis |
| `tesselforge.huggingFaceToken` | `""` | HuggingFace User Access Token for neural inference |
| `tesselforge.assetsDirectory` | `"./3d-assets"` | Workspace directory for generated and optimized assets |
| `tesselforge.autoOptimize` | `true` | Automatically run Draco & WebP optimization on generated assets |
| `tesselforge.dracoCompression` | `true` | Enable vertex geometric compression for exports |
| `tesselforge.maxPayloadMB` | `5` | Maximum payload budget threshold for web assets |

---

## 🚀 Getting Started

### Installation
1. Install from the VS Code Marketplace or load the packaged VSIX:
   ```bash
   code --install-extension tesselforge-0.2.0.vsix
   ```
2. Or use the **Standalone Web App** directly by opening [`web/index.html`](web/index.html) in your browser.

### Quick Workflow
1. Set up your **Google Gemini API Key** (optional, for AI generation).
2. Open the Viewport with <kbd>Ctrl+Shift+P</kbd> → **TesselForge: Open 3D Viewport**.
3. Click **AI Generate...** in the top bar or use the prompt bar at the bottom.
4. Select any sub-mesh to edit PBR materials, clearcoat, and textures.
5. Click **Export** in the top toolbar to download as `.glb`, standalone `.html`, or Draco-compressed asset.

---

## 🧪 Testing & Validation

TesselForge includes a rigorous 4-tier test infrastructure:
```bash
# Compile TypeScript
npm run compile

# Run complete 325-test suite
npm test

# Package VSIX distribution
npx vsce package --no-dependencies
```

- **325 tests passed across 65 suites (100% pass rate)**.
- Full verification coverage for Three.js metrics, Draco compression, Host-Webview RPC, and adversarial stress scenarios.

---

## 🏛️ Author & Credits

- **Built by**: [Al-Haq Studio](https://alhaq.uk)
- **Publisher**: `alhaq-studio`
- **Official Website**: [https://alhaq.uk](https://alhaq.uk)
- **Repository**: [https://github.com/alhaq-studio/tesselforge](https://github.com/alhaq-studio/tesselforge)
- **License**: MIT
