#!/usr/bin/env node
/**
 * scripts/build-webview.js
 * Prepares, bundles, and validates webview assets for TesselForge 3D Viewport.
 */
const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const mediaDir = path.join(projectRoot, 'media', 'viewport');
const distMediaDir = path.join(projectRoot, 'dist', 'media', 'viewport');

console.log('[TesselForge] Building and preparing webview assets...');

// Ensure media/viewport directory exists
if (!fs.existsSync(mediaDir)) {
    fs.mkdirSync(mediaDir, { recursive: true });
}

// Ensure dist/media/viewport directory exists
if (!fs.existsSync(distMediaDir)) {
    fs.mkdirSync(distMediaDir, { recursive: true });
}

// Copy and bundle media files to dist
if (fs.existsSync(mediaDir)) {
    const files = fs.readdirSync(mediaDir);
    for (const file of files) {
        if (file === 'viewport.js') continue; // will bundle below
        const srcFile = path.join(mediaDir, file);
        const destFile = path.join(distMediaDir, file);
        if (fs.statSync(srcFile).isFile()) {
            fs.copyFileSync(srcFile, destFile);
            console.log(`[TesselForge] Copied ${file} -> dist/media/viewport/${file}`);
        }
    }
}

// Bundle Three.js + OrbitControls + TransformControls + GLTFLoader + MeshoptDecoder + DRACOLoader + Exporters + RoomEnvironment
try {
    const { execSync } = require('child_process');
    const threeEntryPath = path.join(__dirname, 'three-entry.js');
    const threeEntryContent = `
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import { PLYExporter } from 'three/examples/jsm/exporters/PLYExporter.js';
import { USDZExporter } from 'three/examples/jsm/exporters/USDZExporter.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import URDFLoader from 'urdf-loader';

const fullThree = Object.assign({}, THREE, {
  OrbitControls,
  TransformControls,
  BufferGeometryUtils,
  GLTFLoader,
  DRACOLoader,
  MeshoptDecoder,
  OBJLoader,
  STLLoader,
  PLYLoader,
  URDFLoader,
  GLTFExporter,
  OBJExporter,
  STLExporter,
  PLYExporter,
  USDZExporter,
  RoomEnvironment
});

if (typeof window !== 'undefined') {
  window.THREE = fullThree;
  window.MeshoptDecoder = MeshoptDecoder;
  window.URDFLoader = URDFLoader;
}
if (typeof globalThis !== 'undefined') {
  globalThis.THREE = fullThree;
  globalThis.MeshoptDecoder = MeshoptDecoder;
  globalThis.URDFLoader = URDFLoader;
}
export default fullThree;
`;
    fs.writeFileSync(threeEntryPath, threeEntryContent, 'utf8');

    const mediaThreeBundlePath = path.join(mediaDir, 'three.bundle.js');
    const distThreeBundlePath = path.join(distMediaDir, 'three.bundle.js');

    execSync(`npx -y esbuild "${threeEntryPath}" --bundle --minify --outfile="${mediaThreeBundlePath}"`, { stdio: 'inherit' });
    fs.copyFileSync(mediaThreeBundlePath, distThreeBundlePath);

    // Copy viewport.js directly into dist/media/viewport/
    fs.copyFileSync(path.join(mediaDir, 'viewport.js'), path.join(distMediaDir, 'viewport.js'));
    console.log('[TesselForge] Successfully prepared Three.js and Viewport Engine into media/ and dist/');
} catch (bundleErr) {
    console.warn('[TesselForge] Could not pre-bundle Three.js (fallback to standalone copy):', bundleErr.message);
    const srcViewport = path.join(mediaDir, 'viewport.js');
    const destViewport = path.join(distMediaDir, 'viewport.js');
    fs.copyFileSync(srcViewport, destViewport);
}

// Validate required webview files
const requiredFiles = ['index.html', 'viewport.css', 'viewport.js'];
for (const reqFile of requiredFiles) {
    const p = path.join(distMediaDir, reqFile);
    if (!fs.existsSync(p)) {
        console.warn(`[TesselForge] Warning: expected webview asset not found in dist: ${reqFile}`);
    }
}

console.log('[TesselForge] Webview assets prepared successfully.');
