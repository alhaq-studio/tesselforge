#!/usr/bin/env node
/**
 * scripts/build-webview.js
 * Prepares, bundles, and validates webview assets for SynthoMesh 3D Viewport.
 */
const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const mediaDir = path.join(projectRoot, 'media', 'viewport');
const distMediaDir = path.join(projectRoot, 'dist', 'media', 'viewport');

console.log('[SynthoMesh] Building and preparing webview assets...');

// Ensure media/viewport directory exists
if (!fs.existsSync(mediaDir)) {
    fs.mkdirSync(mediaDir, { recursive: true });
}

// Ensure dist/media/viewport directory exists
if (!fs.existsSync(distMediaDir)) {
    fs.mkdirSync(distMediaDir, { recursive: true });
}

// Copy all media files to dist
if (fs.existsSync(mediaDir)) {
    const files = fs.readdirSync(mediaDir);
    for (const file of files) {
        const srcFile = path.join(mediaDir, file);
        const destFile = path.join(distMediaDir, file);
        if (fs.statSync(srcFile).isFile()) {
            fs.copyFileSync(srcFile, destFile);
            console.log(`[SynthoMesh] Copied ${file} -> dist/media/viewport/${file}`);
        }
    }
}

// Validate required webview files
const requiredFiles = ['index.html', 'viewport.css', 'viewport.js'];
for (const reqFile of requiredFiles) {
    const p = path.join(distMediaDir, reqFile);
    if (!fs.existsSync(p)) {
        console.warn(`[SynthoMesh] Warning: expected webview asset not found in dist: ${reqFile}`);
    }
}

console.log('[SynthoMesh] Webview assets prepared successfully.');
