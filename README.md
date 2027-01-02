<div align="center">

# TesselForge 3D Studio
### Standalone 3D Viewport, Parametric CAD, Robotics Simulation, AI Synthesis & Optimization Studio for VS Code, Antigravity IDE & Web
**Built by [Al-Haq Studio](https://alhaq.uk)**

[![Version](https://img.shields.io/badge/version-0.2.0-cyan.svg)](https://alhaq.uk)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE.md)
[![Platform](https://img.shields.io/badge/platform-VS%20Code%20%7C%20Antigravity%20%7C%20Web-purple.svg)](web/index.html)
[![Web App](https://img.shields.io/badge/Web%20App-Standalone%20Browser%20Studio-orange.svg)](web/index.html)
[![VS Code Marketplace](https://img.shields.io/badge/VS%20Code%20Marketplace-alhaq--studio.tesselforge-007ACC.svg)](https://marketplace.visualstudio.com/items?itemName=alhaq-studio.tesselforge)
[![Open VSX](https://img.shields.io/badge/Open%20VSX-alhaq--studio.tesselforge-a60ee5.svg)](https://open-vsx.org/extension/alhaq-studio/tesselforge)

</div>

---

## Showcase

Rendered headlessly at **2K (`2560x1440`)** using TesselForge's built-in `tesselforge_render_png` tool (offline Chrome SwiftShader WebGL, zero external plugins or API keys):

| 15-inch Pro Laptop (`laptop_15in_pro.glb`) | 6-DOF Geared Cobot Arm (`demo_arm_geared.urdf`) |
| :---: | :---: |
| ![TesselForge 15-inch Pro Laptop 2K Render](docs/media/laptop_15in_pro_2k.png) | ![TesselForge 6-DOF Geared Cobot Arm 2K Render](docs/media/demo_arm_geared_2k.png) |
| 143 parts, 76 individual keys, OLED display texture, studio IBL | True involute brass & steel `.stl` gears bundled offline via `urdfMeshMap` |

`laptop_15in_pro.glb` ships as the default model. `demo_arm_geared.urdf` is a showcase example and is not bundled.

---

## Install & Marketplaces

- **VS Code Marketplace**: [alhaq-studio.tesselforge](https://marketplace.visualstudio.com/items?itemName=alhaq-studio.tesselforge) (`code --install-extension alhaq-studio.tesselforge`)
- **Open VSX Registry** (Cursor, Windsurf, VSCodium): [alhaq-studio.tesselforge](https://open-vsx.org/extension/alhaq-studio/tesselforge)
- **Plugins & Offline MCP Bundle**: [GitHub Releases](https://github.com/alhaq-studio/tesselforge/releases)
- **Web Studio**: [forge.alhaq.uk](https://forge.alhaq.uk)

TesselForge comes in two parts that work together:

- The **plugin** provides the chat commands and MCP tools. It needs Node.js 20 or later on `PATH`.
- The **extension** provides the interactive 3D viewport.

Download the plugin archive for your editor from [GitHub Releases](https://github.com/alhaq-studio/tesselforge/releases), or build it with `npm run package:plugin`.

### VS Code

1. Install the extension: `code --install-extension alhaq-studio.tesselforge`.
2. Extract the Copilot plugin: `unzip tesselforge-copilot-0.2.0.zip -d ~/tesselforge-copilot`.
3. Add the folder to your user `settings.json`, using its absolute path:
   ```json
   {
     "chat.plugins.enabled": true,
     "chat.pluginLocations": { "/home/you/tesselforge-copilot": true }
   }
   ```
4. Open a Copilot chat and type `/tesselforge`.

Plugin support was verified on VS Code 1.151.1.

### Cursor

1. Install the extension: `cursor --install-extension alhaq-studio.tesselforge`.
2. Extract the Cursor plugin: `unzip tesselforge-cursor-0.2.0.zip -d ~/.cursor/plugins/local/tesselforge`.
3. Restart Cursor and type `/tesselforge` in chat.

### Antigravity

1. Extract the Antigravity plugin: `unzip tesselforge-antigravity-0.2.0.zip -d ~/.gemini/config/plugins/tesselforge`.
2. Validate it: `agy plugin validate ~/.gemini/config/plugins/tesselforge --strict`.
3. Enable **tesselforge** in the Plugins Manager.

### API keys for the plugin

The plugin does not read extension settings. For optional AI generation, set `GEMINI_API_KEY` or `HUGGINGFACE_TOKEN` in the environment before starting your editor.

### Chat commands

| VS Code | Cursor and Antigravity | Purpose |
| :--- | :--- | :--- |
| `/tesselforge:generate` | [`/tesselforge-generate`](skills/tesselforge-generate/SKILL.md) | Create an object or terrain world offline, or use Gemini on request |
| `/tesselforge:refine` | [`/tesselforge-refine`](skills/tesselforge-refine/SKILL.md) | Change parts built in this session, or a saved `.js` model with Gemini |
| `/tesselforge:preview` | [`/tesselforge-preview`](skills/tesselforge-preview/SKILL.md) | Show a model in the viewport or as a PNG |
| `/tesselforge:optimize` | [`/tesselforge-optimize`](skills/tesselforge-optimize/SKILL.md) | Save a Draco-compressed copy of a `.glb` |
| `/tesselforge:export` | [`/tesselforge-export`](skills/tesselforge-export/SKILL.md) | Convert a model to `glb`, `gltf`, `obj`, `stl`, or `ply` |
| `/tesselforge:help` | [`/tesselforge-help`](skills/tesselforge-help/SKILL.md) | Show status, assets, and commands |

The domain skills below follow the same naming, so `tesselforge-cad` is `/tesselforge:cad` in VS Code.

The extension also keeps the `@tesselforge` chat participant, with commands such as `@tesselforge /generate`. It works only in VS Code's older Local chat harness, where VS Code shows a deprecation notice. Use the plugin commands in Copilot agent chat.

### Synced Plugin Skills & Rules

- [SKILL.md](SKILL.md) (`tesselforge-3d`) — canonical standalone overview & full 23-tool reference
- [skills/tesselforge-cad/SKILL.md](skills/tesselforge-cad/SKILL.md) — precision parametric CAD, CSG, involute gears, clearances
- [skills/tesselforge-product/SKILL.md](skills/tesselforge-product/SKILL.md) — consumer hardware enclosures, PBR presets, UVs, multi-angle renders
- [skills/tesselforge-robotics/SKILL.md](skills/tesselforge-robotics/SKILL.md) — offline URDF `<mesh>` bundling, `<mimic>` joints, Rapier simulation
- [skills/tesselforge-world/SKILL.md](skills/tesselforge-world/SKILL.md) — deterministic offline `pipeline: "local"` terrain & AI world synthesis
- [rules/AGENTS.md](rules/AGENTS.md) — unit consistency, parametric discipline, verification, and zero-emoji guardrails

---

## Overview

**TesselForge** is a 100% standalone 3D authoring, visualization, physics simulation, robotics preview, and web optimization studio built for developers, mechanical/robotics designers, and technical 3D artists. All hosts share the same canonical Three.js viewport ([src/engine/viewportHtml.ts](src/engine/viewportHtml.ts)) and MCP tool engine ([src/server/agentHub.ts](src/server/agentHub.ts)):

- **`manifold-3d` (WASM)**: Watertight parametric solids, hollow enclosures (`wallThickness`, `openFace`), and CSG booleans (`union`, `difference`, `intersection`).
- **Three.js**: WebGL viewport with procedural studio IBL (`PMREMGenerator`), Exploded View, Section Plane clipping, hover/click part dimensions, `1.45x` auto-framing, beveled `roundedBox`, and true involute spur `gear` primitives with normalized `[0, 1]` `TEXCOORD_0` UVs.
- **`@dimforge/rapier3d-compat` (WASM)**: Deterministic rigid-body and articulated multibody simulation (`box`, `sphere`, `cylinder`, `convexHull`, `trimesh`, `colliderMode`, and `fixed`/`revolute`/`prismatic` joints with enforced `setLimits`).
- **`urdf-loader`**: Offline `.urdf` robotics viewer with interactive joint sliders, `<mimic>` mirrored coupling, and in-memory `urdfMeshMap` bundling (4 MB cap, `fs.realpathSync()` symlink protection).
- **`@gltf-transform` + bundled Draco WASM**: Offline Draco geometry compression (`draco_encoder.wasm` / `draco_decoder.wasm`), `prune()`, `dedup()`, and `< 5 MB` payload budget checks.

---

## Included MCP Tools (23 Tools)

All 23 tools are defined in [src/mcp/tools.ts](src/mcp/tools.ts) and served over `Content-Length` or NDJSON JSON-RPC stdio by `McpStdioServer.js`:

| Category | Tools | Key Capabilities |
| :--- | :--- | :--- |
| **Parametric CAD & CSG** | `tesselforge_build_part`, `tesselforge_transform`, `tesselforge_boolean`, `tesselforge_pattern`, `tesselforge_merge`, `tesselforge_measure_and_check` | `box`, `cylinder` (`cylinderAxis` X/Y/Z), `sphere`, beveled `roundedBox`, true involute `gear` (`teeth`, `module`, `boreRadius`, `pressureAngleDeg`), hollow `wallThickness`/`openFace`, `linear`/`grid` (with `stepY`)/`radial` arrays, deduplicated PBR materials, UV textures, emissive accents, watertightness, `fillFactor`/`shellThickness`, normalized `narrowPhase` overlap filtering |
| **Physics & Robotics** | `tesselforge_simulate`, `tesselforge_solve_ik` (plus `.urdf` support in `tesselforge_preview_3d` / `tesselforge_render_png`) | `box`, `sphere`, `cylinder`, `convexHull`, `trimesh`, `colliderMode`, `fixed`/`revolute`/`prismatic` joints with enforced `setLimits`, keyframes, inverse kinematics, offline `urdfMeshMap` (4 MB cap), `<mimic>` mirrored gripper coupling |
| **Generation, Export & Optimization** | `tesselforge_generate_3d`, `tesselforge_refine_3d`, `tesselforge_export_3d`, `tesselforge_optimize_3d` | Offline deterministic `pipeline: "local"` procedural world generator (`seed`, `biome`, `worldSize`), optional BYO-key Gemini (`gemini-2.5-flash` default) & HuggingFace (`HUGGINGFACE_TOKEN`), direct `.glb`/`.gltf`/`.obj`/`.stl`/`.ply` conversion, offline bundled Draco WASM `< 5 MB` optimization. Gemini output is saved as a `.js` file |
| **Viewport & Workspace** | `tesselforge_preview_3d`, `tesselforge_open_file`, `tesselforge_render_png`, `tesselforge_list_assets`, `tesselforge_project_context`, `tesselforge_get_scene_delta` (app-only), `tesselforge_delete_asset` (app-only), `tesselforge_status`, `tesselforge_record_pick`, `tesselforge_viewport_control`, `tesselforge_viewport_inspect` | Zero-copy RAM preview, symlink/traversal-hardened asset access (`fs.realpathSync()`), headless Chrome SwiftShader PNG rendering (6-frame settle), safe `directory` filtering + `.urdf` listing, strict project context management, runtime status, and viewport control and inspection |

See [SKILL.md](SKILL.md) for full parameter documentation.

### Stdio server behavior

- **Assets folder.** The server uses the first match: `TESSELFORGE_ASSETS_DIR`, `$TESSELFORGE_WORKSPACE/3d-assets`, a per-user folder when a packaged plugin starts in its own root, then `./3d-assets`. The per-user folder is `tesselforge/3d-assets` under `$XDG_DATA_HOME` or `~/.local/share` (Linux), `~/Library/Application Support` (macOS), or `%LOCALAPPDATA%` (Windows). The folder is created on the first write. `tesselforge_status` reports it as `assetsDir`.
- **Reusing paths.** Generate, merge, export, optimize, and render results include an absolute `resolvedPath` that later calls accept.
- **Preview.** `tesselforge_preview_3d` returns a `previewUrl` only when `TESSELFORGE_URL` is set. Without an interactive viewport, use `tesselforge_render_png`.
- **Opening files in the IDE.** Run **TesselForge: Preview in 3D Viewport** from the Command Palette to open `.glb`, `.gltf`, `.obj`, `.stl`, `.ply`, `.urdf`, or `.js` files, including saved Gemini output.

---

## Standalone Web Application & Universal Converter

TesselForge runs natively in the browser without requiring an IDE or terminal installation.

- **Local Web App Access**: Open [`web/index.html`](web/index.html) directly in any modern browser.
- **Official Web Portal**: Visit [forge.alhaq.uk](https://forge.alhaq.uk).
- **Bidirectional 3D / Code Conversion**: Import `.glb`, `.gltf`, `.obj`, `.stl`, `.ply`, `.json`, `.urdf`, `.js`, `.ts`, or `.tsx` assets and export across 11 industry and frontend formats.
- **Direct Node Conversions (`tesselforge_export_3d`)**: Converts `.glb`, `.gltf`, and `.obj` sources to `.glb`, `.gltf`, `.obj`, `.stl`, or `.ply` offline.

---

## Key Features

### 1. Hardware-Accelerated 3D Viewport Engine
- **Three.js WebGL Core**: 60 FPS rendering with clamped DPR, procedural studio IBL (`PMREMGenerator`), Exploded View, Section Plane clipping, hover part-name tooltips, click part dimensions, and `1.45x` auto-framing.
- **Three Viewport Modes**: **Preview (`[1]`)**, **Studio (`[2]`)** with TransformControls gizmos, and **Wireframe (`[3]`)**.
- **Security Hardened**: Built-in `<meta http-equiv="Content-Security-Policy">` tag and safe DOM node construction (zero `innerHTML` injection from mesh names).

### 2. Offline-First & Optional BYO-Key AI Pipelines
- **100% Offline CAD, Physics, Robotics & Worlds**: `manifold-3d` CSG, involute spur gears, Rapier WASM physics, `urdf-loader` with local `.stl`/`.obj`/`.glb` mesh bundling, Draco WASM optimization, and `pipeline: "local"` seeded procedural worlds require **zero API keys**.
- **Mode A — Google Gemini Procedural Synthesis** (optional): Generates editable parametric Three.js code (`gemini-2.5-flash` default). Set `GEMINI_API_KEY` for the plugin or `tesselforge.geminiApiKey` for the extension.
- **Mode B — HuggingFace Neural Inference** (optional): Streams neural `.glb` meshes from HTTPS endpoints. Set `HUGGINGFACE_TOKEN` for the plugin or `tesselforge.huggingFaceToken` for the extension.

### 3. Multi-Format 3D & Code Exporter (11 Studio Formats)
- **Direct offline conversions** (`tesselforge_export_3d`, from `.glb`, `.gltf`, or `.obj` sources): `.glb`, `.gltf`, `.obj`, `.stl`, `.ply`
- **Additional studio/web exports**: `.usdz`, `.html`, `.js`, `.ts`, `.tsx`, `.json`
- **Robotics discovery & preview**: `.urdf` (with offline `urdfMeshMap` + `<mimic>` joints)

### 4. Keyboard Shortcuts Reference

| Shortcut | Action | Description |
| :--- | :--- | :--- |
| <kbd>1</kbd> | **Preview Mode** | Clean 3D presentation lighting |
| <kbd>2</kbd> | **Studio Mode** | Authoring mode with Transform Gizmos |
| <kbd>3</kbd> | **Wireframe Mode** | Non-destructive mesh topology view |
| <kbd>W</kbd> | **Translate Gizmo** | Position manipulation handle |
| <kbd>E</kbd> | **Rotate Gizmo** | 3D rotation ring handles |
| <kbd>R</kbd> | **Scale Gizmo** | Uniform and axis scale handles |
| <kbd>S</kbd> | **Toggle Snap** | Toggle grid snapping (0.25m / 15 deg) |
| <kbd>F</kbd> | **Fit Camera** | Focus and center camera on active mesh |
| <kbd>G</kbd> | **Toggle Grid** | Show/hide ground reference grid |
| <kbd>Tab</kbd> | **Toggle Drawer** | Open/close scene & material side drawer |
| <kbd>Shift + G</kbd> / <kbd>End</kbd> | **Drop to Ground** | Align bottom of mesh flush to Y = 0.0 |
| <kbd>Shift + R</kbd> | **Reset Scale** | Reset selected mesh scale to (1.0, 1.0, 1.0) |
| <kbd>Ctrl + Z</kbd> / <kbd>Ctrl + Y</kbd> | **Undo / Redo** | Revert or reapply scene transform state |
| <kbd>Numpad 7 / 1 / 3</kbd> | **Top / Front / Right** | Orthogonal camera viewplanes |
| <kbd>Numpad 5</kbd> | **Projection Toggle** | Toggle Perspective / Orthographic camera |

---

## Configuration & Settings

Configure TesselForge via VS Code Settings (`Ctrl+,` or `Cmd+,`) or environment variables for headless MCP stdio:

| Setting Key / Env Var | Default | Description |
| :--- | :--- | :--- |
| `tesselforge.geminiApiKey` / `GEMINI_API_KEY` | `""` | Optional Google Gemini API Key (`gemini-2.5-flash` default) |
| `tesselforge.huggingFaceToken` / `HUGGINGFACE_TOKEN` | `""` | Optional HuggingFace User Access Token |
| `tesselforge.assetsDirectory` | `"./3d-assets"` | Workspace directory used by the IDE extension |
| `TESSELFORGE_ASSETS_DIR` | unset | Assets directory for the stdio server (see [Stdio server behavior](#stdio-server-behavior)) |
| `TESSELFORGE_WORKSPACE` | unset | Workspace whose `3d-assets` folder the stdio server uses |
| `TESSELFORGE_URL` | unset | Web studio URL returned as `previewUrl` by the stdio server |
| `tesselforge.autoOptimize` | `true` | Automatically run Draco & WebP optimization on generated assets |
| `tesselforge.dracoCompression` | `true` | Enable Draco vertex compression for exports |
| `tesselforge.maxPayloadMB` | `5` | Maximum payload budget threshold for delivered `.glb` assets |

---

## Testing & Packaging

```bash
# Compile TypeScript & rebuild viewport bundle
npm run compile

# Package the Cursor, Antigravity, and Copilot plugins
npm run package:plugin

# Check packaged skills and MCP entries
npm run check:packages

# Run the unit & integration test suite (Node 22.6 or later)
npm test

# Run extended CAD / Robotics / Physics / Headless Render suites
npx tsx test/suite/phase2.test.ts
npx tsx test/suite/phase3.test.ts
npx tsx test/suite/batchB.test.ts
npx tsx test/suite/batchC.test.ts
npx tsx test/suite/batchD.test.ts
npx tsx test/suite/batchE.test.ts

# Package VS Code / Open VSX extension
npm run package
```

---

## Author & Credits

- **Built by**: [Al-Haq Studio](https://alhaq.uk)
- **Publisher**: `alhaq-studio`
- **Website**: [https://alhaq.uk](https://alhaq.uk)
- **Repository**: [https://github.com/alhaq-studio/tesselforge](https://github.com/alhaq-studio/tesselforge)
- **License**: MIT
