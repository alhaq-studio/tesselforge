# 🚀 TesselForge: Universal 3D Asset Authoring & Procedural Synthesis Engine
## Comprehensive User Manual & Operational Guide

---

### 📖 Table of Contents
1. [Introduction & Overview](#1-introduction--overview)
2. [Viewport Modes & Navigation](#2-viewport-modes--navigation)
3. [Studio TransformControls & Direct Canvas Manipulation](#3-studio-transformcontrols--direct-canvas-manipulation)
4. [Primitive Spawning & Non-Destructive Lifecycle](#4-primitive-spawning--non-destructive-lifecycle)
5. [Visual PBR Material & Texture Studio](#5-visual-pbr-material--texture-studio)
6. [Rigid Body Physics & Collision Simulation](#6-rigid-body-physics--collision-simulation)
7. [AI Procedural Generation & AST Reverse-Sync](#7-ai-procedural-generation--ast-reverse-sync)
8. [Multi-Format 3D Asset Export Pipeline](#8-multi-format-3d-asset-export-pipeline)
9. [Complete Keyboard Shortcuts & Cheatsheet](#9-complete-keyboard-shortcuts--cheatsheet)

---

### 1. Introduction & Overview
**TesselForge** is an integrated 3D Asset Authoring and Procedural Synthesis Suite designed directly inside VS Code. It bridges real-time WebGL interactive manipulation with AI-assisted procedural JavaScript code and standard binary GLB exports.

---

### 2. Viewport Modes & Navigation
TesselForge provides 3 primary viewport modes:
- **Preview Mode (`1`):** Clean inspection mode with solid PBR shading, ground grid, and subtle lighting without manipulator overlays.
- **Studio Mode (`2`):** Full authoring suite with high-visibility **X-Ray TransformControls**, sub-mesh raycasting, selection outlines, and instant code synchronization.
- **Wireframe Mode (`3`):** Structural topology inspection mode rendering geometry wireframes across all meshes.

#### Camera Navigation:
- **Orbit Camera:** Left Click + Drag
- **Pan Camera:** Right Click + Drag or `Shift` + Left Click + Drag
- **Zoom:** Mouse Wheel
- **Frame Object:** Press `F` or `Home`
- **Preset Camera Views:** Top (`Numpad 7`), Front (`Numpad 1`), Right (`Numpad 3`), or use the **📷 View ▾** toolbar menu.

---

### 3. Studio TransformControls & Direct Canvas Manipulation
- **Translate Mode (`W`):** Move meshes along X, Y, and Z axes.
- **Rotate Mode (`E`):** Rotate meshes along Euler track rings.
- **Scale Mode (`R`):** Scale meshes non-uniformly along individual axes or uniformly via the center handle.
- **Toggle Snapping (`S`):** Enable/disable 0.25m grid snapping and 15° rotational snapping.
- **Direct Canvas Transform (`Shift + Drag`):** Hold `Shift` and drag directly on the 3D canvas for fast screen-space positioning.
- **Precision Nudging:**
  - `ArrowLeft` / `ArrowRight`: Translate X axis (±0.05m / ±0.25m)
  - `ArrowUp` / `ArrowDown`: Translate Z axis (±0.05m / ±0.25m)
  - `Shift + ArrowUp / Down`: Elevate/Lower Y axis (±0.05m)
  - `PageUp` / `PageDown`: Fast vertical elevation (±0.5m / ±1.0m)
  - `+` / `-`: Uniformly scale up / down (±0.05)
  - `Q` / `E`: Rotate around Y-axis (±15°)
- **Transform Resets:**
  - `Alt + G`: Reset Position to `(0, 0, 0)`
  - `Alt + R`: Reset Rotation to `(0°, 0°, 0°)`
  - `Alt + S`: Reset Scale to `(1.0, 1.0, 1.0)`
  - `Shift + G` or `End`: Drop object flush to ground (`Y = 0.0`)

---

### 4. Primitive Spawning & Non-Destructive Lifecycle
- **Spawn Primitives (`Shift + A`):** Instantly inject procedural primitives:
  - 📦 Box
  - 🔮 Sphere
  - 🥫 Cylinder
  - 🔺 Cone
  - 🍩 Torus
  - 📄 Plane
- **Dynamic Shape Morphing:** Switch shapes on-the-fly using the Shape dropdown in the side drawer inspector without losing transform offsets.
- **Duplicate (`Ctrl + D`):** Clones the active mesh with an offset.
- **Delete (`Delete` / `Backspace`):** Recursively frees GPU buffers and removes the mesh from the scene graph.
- **Undo / Redo (`Ctrl + Z` / `Ctrl + Y`):** Full 30-state historical undo/redo stack for all scene mutations.

---

### 5. Visual PBR Material & Texture Studio
Open the **🎨 Material** tab in the Side Drawer:
- **Base Color:** Real-time color picker and hex input.
- **Roughness & Metalness:** Precision sliders from 0.0 to 1.0.
- **Emissive Glow:** Emissive color and intensity controls.
- **Physical Glass & Transmission:** Clearcoat (0–1), Transmission (0–1), and Index of Refraction (IOR 1.0–2.33).
- **Wireframe & Side:** Toggle wireframe per-material and switch DoubleSide / FrontSide / BackSide.

---

### 6. Rigid Body Physics & Collision Simulation
Under the **Physics & Dynamics** section in the Side Drawer:
- **Body Type:** Dynamic (gravity-affected), Static (immovable floor/wall), Kinematic.
- **Collider Geometry:** Box, Sphere, Cylinder, Hull, or Auto-fit.
- **Properties:** Mass (kg), Restitution (bounciness 0–1), Friction (0–1).
- **Simulation Control:** Click **▶ Play Physics** in the toolbar or drawer to drop bodies and test real-time physics interactions.

---

### 7. AI Procedural Generation & AST Reverse-Sync
- **AI 3D Synthesis (`✨ AI Generate`):** Generate procedural 3D models from natural language prompts using Gemini AI.
- **AST Reverse-Sync:** Any transformations, shape changes, or material modifications made in the 3D viewport automatically write back to clean procedural JavaScript code.
- **Floating Code Editor:** Press the code icon in the Outliner or Library to open the floating, draggable, resizable script editor.

---

### 8. Multi-Format 3D Asset Export Pipeline
Click **Export ▾** in the top toolbar to export in:
- **Binary GLB (`.glb`):** Standard Khronos glTF 2.0 binary asset.
- **Interactive Webpage (`.html`):** Standalone, self-contained HTML page with embedded Three.js viewer.
- **Procedural Script (`.js`):** Clean, modular Three.js JavaScript source code.
- **Scene Hierarchy (`.json`):** Native Three.js Object3D JSON data.

---

### 9. Complete Keyboard Shortcuts & Cheatsheet
| Shortcut | Action |
|---|---|
| `F1` or `?` | Open Help & User Guide Center |
| `1` / `2` / `3` | Preview / Studio / Wireframe Mode |
| `W` / `E` / `R` | Translate / Rotate / Scale Gizmo Mode |
| `S` | Toggle Grid Snapping |
| `Escape` | Deselect Sub-Mesh |
| `Tab` | Toggle Side Drawer |
| `F` / `Home` | Frame Selected Object |
| `Shift + A` | Open Primitive Spawner Menu |
| `Ctrl + D` | Duplicate Selected Mesh |
| `Delete` / `Backspace` | Delete Selected Mesh |
| `Ctrl + Z` / `Ctrl + Y` | Undo / Redo Scene Mutation |
| `Alt + G` / `Alt + R` / `Alt + S` | Reset Position / Rotation / Scale |
| `Shift + G` / `End` | Drop Flush to Ground Floor |
| `Arrow Keys` | Precision Nudge X/Z (±0.05m / ±0.25m) |
| `Shift + ArrowUp/Down` | Elevate / Lower Y (±0.05m) |
| `PageUp` / `PageDown` | Fast Vertical Step (±0.5m / ±1.0m) |
| `+` / `-` | Uniform Scale Up / Down |
| `Q` / `E` | Rotate Y-axis CCW / CW |
| `Numpad 7 / 1 / 3` | Top / Front / Right Camera View |

---
*Generated automatically by TesselForge 3D Engine for VS Code.*
