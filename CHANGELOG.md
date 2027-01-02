# Changelog

All notable changes to the **TesselForge 3D Studio** extension and web platform are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [0.2.0] - 2026-12-30

### Added
- **Rebranded to TesselForge 3D Studio** (`tesselforge`, `https://github.com/alhaq-studio/tesselforge`).
- **Two-Flavor Architecture**: Shared viewport engine powering both the VS Code / Antigravity Extension and Standalone Web/PWA + Electron Desktop (Linux/Win/macOS) builds (`npm run build:all`).
- **In-App Settings & Custom AI Provider Manager**: Add, edit, test, and remove custom local or remote providers (Ollama, LM Studio, OpenAI-compatible APIs, HuggingFace models/endpoints, custom local/remote Mesh HTTP APIs, and Google Gemini) directly in the studio UI.
- **Universal MCP Stdio Server**: Supports both `Content-Length` and NDJSON framing with persistent project context (`tesselforge_project_context`).
- **Standalone CAD, Robotics, Physics & Offline World Engines**:
  - `manifold-3d` hollow enclosures (`wallThickness`, `openFace`) for `box`, `cylinder` (`cylinderAxis`-aware), `roundedBox`, and closed-shell `sphere`.
  - True involute spur gear primitive (`primitive: "gear"` with `teeth`, `module`, `boreRadius`, `pressureAngleDeg`) with backlash clearance.
  - `@dimforge/rapier3d-compat` rigid-body and articulated multibody simulation (`convexHull`, `trimesh`, `colliderMode`, and `fixed`/`revolute`/`prismatic` joints with enforced `setLimits`).
  - `urdf-loader` robotics viewer with offline local `<mesh>` bundling (`urdfMeshMap`, 4 MB cap) and `<mimic>` mirrored joint coupling.
  - Deterministic zero-API-key offline procedural world generator (`pipeline: "local"` with `seed`, `biome`, `worldSize`).
  - Bundled `draco_encoder.wasm` / `draco_decoder.wasm` for offline `tesselforge_optimize_3d`, plus `.gltf` and `.ply` conversion in `tesselforge_export_3d`.
  - Vertical `stepY` spacing in `tesselforge_pattern` (`grid` mode) and glTF PBR material deduplication in `writeSceneAsGlb`.
- **Viewport & Domain Skills**:
  - Procedural studio IBL reflections, Exploded View, Section Plane clipping, hover/click part dimensions, tighter `1.45x` auto-framing, and a 6-frame headless SwiftShader settle counter.
  - Synced canonical `SKILL.md` and domain skills (`tesselforge-cad`, `tesselforge-product`, `tesselforge-robotics`, `tesselforge-world`).

### Fixed & Hardened
- Enforced `fs.realpathSync()` symlink-escape protection in `resolveSafeAssetPath` and `collectUrdfLocalMeshMap`.
- Hardened `tesselforge_open_file` URI validation against raw `..`, `.`, `\`, `%5c`, `%2f`, `%2e`, and malformed percent-encoding.
- Replaced `partInspectEl.innerHTML` with safe DOM nodes and added a `<meta http-equiv="Content-Security-Policy">` tag in `viewportHtml.ts`.
- Isolated `Logger` and `@gltf-transform` transform logs to `stderr` so JSON-RPC `stdout` remains clean.
- Fixed normalized `[0, 1]` `TEXCOORD_0` UVs on `manifold-3d` primitives and `roundedBox`, unnormalized `narrowPhase` intersection lines, inverted `cylinderAxis: "y"` `openFace`, `delete_asset` directory/snapshot edge bugs, `list_assets` `directory`/`urdf` support, `project_context` strict validation, and collinear `convexHull` error handling.

---

## [0.1.0] - 2026-08-16

### Added
- **Interactive 3D Viewport Engine**:
  - Full WebGL 3D canvas powered by Three.js with hardware-accelerated 60 FPS rendering.
  - OrbitControls with smooth inertia damping, pan, zoom, and pitch controls.
  - Three distinct viewport modes: **Preview Mode (1)** for clean presentation, **Studio Mode (2)** with X-Ray TransformControls gizmos, and **Wireframe Mode (3)** for topology inspection.
  - Procedural IBL environment lighting (`RoomEnvironment` + `PMREMGenerator`) with zero external HDR network latency.
  - Camera Viewplanes with Numpad hotkeys: Top (`Num 7`), Front (`Num 1`), Right (`Num 3`), Isometric (`45°`), and Perspective vs. Orthographic projection toggling (`Num 5`).
  - Studio lighting presets: Studio 3-Point, Cyberpunk Neon, High Sun, and Flat Neutral with toggleable PCF Soft Shadow Maps.
  - Background presets: Dark Slate, Pure Black, Studio Grey, Cyber Deep Blue, and alpha transparency toggle.
- **Dual AI Asset Generation Pipeline**:
  - **Mode A (Gemini Procedural Synthesis)**: Generates parametric Three.js JavaScript code with automated syntax sanitization, AST-driven procedural code execution, and bidirectional sync.
  - **Mode B (HuggingFace Neural Inference)**: Native client for neural 3D model inference with endpoint catalog support (TripoSR, Hunyuan3D, Shap-E, Point-E) and binary GLB streaming ingestion.
  - **Floating In-Viewport AI Refine Bar**: In-scene delta prompt bar allowing natural language modifications to selected sub-mesh geometry, colors, and textures with instant suggestion pills.
- **Scene Outliner & Sub-Mesh Inspector**:
  - Hierarchical scene tree with node expand/collapse, sub-mesh selection, visibility toggles, and deletion.
  - Live Transform Inspector with millimeter-precise position, rotation, and scale numeric inputs.
  - Drop-to-ground (<kbd>Shift+G</kbd> / <kbd>End</kbd>) and Scale Reset (<kbd>Shift+R</kbd>) shortcuts.
  - Real-time Primitive Spawner for Boxes, Spheres, Cylinders, Toruses, Cones, Planes, and Octahedrons.
- **PBR Material & Texture Studio**:
  - Full PBR parameter controls: Base Color, Metalness, Roughness, Emissive Glow, Clearcoat, Transmission (glass/liquids), IOR, Wireframe, and Side rendering.
  - 6-slot Texture Inspector inspecting Base Color, Normal Map, Roughness Map, Metalness Map, Emissive Map, and Ambient Occlusion.
- **Rigid Body Physics Simulation**:
  - Integrated physics simulator with Dynamic, Static, and Kinematic body types.
  - Box, Sphere, and Cylinder collision primitives.
  - Customizable Mass, Restitution (bounciness), and Surface Friction with real-time gravity drop simulation.
- **Web Optimization & Draco Compression Engine**:
  - `@gltf-transform` pipeline with NodeIO read/write engine.
  - Vertex geometric compression via Google Draco algorithm (up to 80% filesize reduction).
  - Texture optimization: downscaling to power-of-two budgets and WebP format transcoding.
  - Mesh deduplication (`dedup()`), unreferenced node pruning (`prune()`), and vertex welding (`weld()`).
  - Strict payload budget gating (< 5MB) with automated before/after byte reduction reporting.
- **TypeScript & React Three Fiber (R3F) Integration**:
  - Full TypeScript (`.ts`) support with runtime sandbox type stripping (`transpileTypeScript`), allowing typed Three.js procedural scripts to execute dynamically without external compilers.
  - Declarative React Three Fiber (`.tsx`) code generation and export, constructing clean JSX hierarchies (`<mesh>`, `<boxGeometry>`, `<meshStandardMaterial>`, etc.).
- **Universal Bidirectional 3D / Code Converter**:
  - Convert any binary 3D file (`.glb`, `.obj`, `.stl`, `.ply`, `.json`) into clean JavaScript (`.js`), typed TypeScript (`.ts`), or React Three Fiber (`.tsx`).
  - Convert procedural scripts into 3D geometries and export to any of 11 supported formats.
  - Multi-format file ingestion supporting `.glb`, `.gltf`, `.obj`, `.stl`, `.ply`, `.json`, `.js`, `.ts`, and `.tsx`.
- **Multi-Format 3D & Code Exporter**:
  - Support for 11 export formats: Binary GLTF (`.glb`), JSON GLTF (`.gltf`), Wavefront (`.obj`), Stereolithography (`.stl`), Polygon Format (`.ply`), Apple Quick Look (`.usdz`), Self-Contained Webpage (`.html`), Three.js Script (`.js`), TypeScript Module (`.ts`), React Three Fiber (`.tsx`), and Scene Object3D (`.json`).
- **Standalone Web App (`web/index.html`)**:
  - Fully self-contained browser studio operating independently without requiring VS Code or Antigravity IDE.
  - Client-side direct browser downloads for all 11 export formats.
  - Local asset drag-and-drop, scene hierarchy outliner, PBR editing, physics, and multi-format export directly in the browser.
- **Antigravity AI Agent & MCP Integration**:
  - Model Context Protocol (MCP) tool endpoints: `tesselforge_generate_3d`, `tesselforge_optimize_3d`, `tesselforge_preview_3d`, and `tesselforge_list_assets`.
  - Comprehensive `SKILL.md` instruction guide and system prompt recipes for autonomous AI pair programming.
  - `@tesselforge` VS Code chat participant with `/generate`, `/optimize`, `/preview`, and `/help` slash commands.
- **Live Mesh Inspector HUD**:
  - Real-time metrics card tracking Triangles, Vertices, Unique Meshes, Geometries, Materials, Textures, File Size, Draw Calls, and Bounding Box dimensions.
- **Robust Test Infrastructure**:
  - 325 tests passing across 65 test suites covering unit logic, integration pipelines, Three.js metrics accuracy, and adversarial stress scenarios.

---

## [Initial Release] - 2026-08-16
- Built and published by **Al-Haq Studio** ([alhaq.uk](https://alhaq.uk)).
