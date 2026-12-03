# TesselForge Desktop & Linux App

Standalone cross-platform desktop wrapper for **TesselForge 3D Studio** (Linux AppImage / `.deb`, Windows NSIS, macOS `.dmg`) with local Node.js Gemini, HuggingFace, and Draco/WebP optimization support.

## Setup & Run

1. From the repository root, build the shared extension + standalone web assets:
   ```bash
   npm run build:all
   ```
2. Install Electron dependencies inside `desktop/`:
   ```bash
   cd desktop
   npm install
   ```
3. Launch the desktop app:
   ```bash
   npm start
   ```

## Build Installers
- **Linux (AppImage & .deb)**: `npm run build:linux`
- **Windows (NSIS)**: `npm run build:win`
- **macOS (DMG)**: `npm run build:mac`
