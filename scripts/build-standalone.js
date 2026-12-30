#!/usr/bin/env node
/**
 * scripts/build-standalone.js
 * Syncs the shared viewport UI (media/viewport/) into the Standalone Web/PWA & Desktop target (web/).
 */
const fs = require('fs');
const path = require('path');

const projectRoot = path.resolve(__dirname, '..');
const mediaViewportDir = path.join(projectRoot, 'media', 'viewport');
const webDir = path.join(projectRoot, 'web');

if (!fs.existsSync(webDir)) {
    fs.mkdirSync(webDir, { recursive: true });
}

const filesToCopy = ['viewport.js', 'viewport.css', 'lucide.min.js', 'three.bundle.js'];
for (const file of filesToCopy) {
    const src = path.join(mediaViewportDir, file);
    const dst = path.join(webDir, file);
    if (fs.existsSync(src)) {
        fs.copyFileSync(src, dst);
        console.log(`[TesselForge Standalone] Synced ${file} -> web/${file}`);
    }
}

const iconSrc = path.join(projectRoot, 'media', 'icon.png');
const iconDst = path.join(webDir, 'icon.png');
if (fs.existsSync(iconSrc)) {
    fs.copyFileSync(iconSrc, iconDst);
    console.log('[TesselForge Standalone] Synced media/icon.png -> web/icon.png');
}

const templateHtmlPath = path.join(mediaViewportDir, 'index.html');
const standaloneHtmlPath = path.join(webDir, 'index.html');
let html = fs.readFileSync(templateHtmlPath, 'utf8');

const standaloneCsp = "default-src 'none'; img-src * data: blob:; media-src * data: blob:; font-src 'self' https://fonts.gstatic.com data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; style-src-elem 'self' 'unsafe-inline' https://fonts.googleapis.com; script-src 'self' 'unsafe-eval' 'unsafe-inline' blob:; connect-src *;";

html = html
    .replace('{{CSP_POLICY}}', standaloneCsp)
    .replace('{{CSS_URI}}', 'viewport.css')
    .replace('<script nonce="{{NONCE}}" src="{{LUCIDE_URI}}"></script>', '<link rel="manifest" href="manifest.json">\n    <link rel="icon" href="icon.png">\n    <script src="lucide.min.js"></script>')
    .replace(
        /\s*<script nonce="\{\{NONCE\}\}" src="\{\{THREE_JS_URI\}\}"><\/script>\s*<script nonce="\{\{NONCE\}\}" src="\{\{JS_URI\}\}"><\/script>/,
        '\n\n    <!-- Standalone Web App Polyfill & Viewport Engine -->\n    <script src="standalone.js"></script>\n    <script src="three.bundle.js"></script>\n    <script src="viewport.js"></script>\n'
    );

fs.writeFileSync(standaloneHtmlPath, html, 'utf8');
console.log('[TesselForge Standalone] Generated web/index.html from media/viewport/index.html');

const defaultAssetsSrc = path.join(projectRoot, 'media', 'default-assets');
if (fs.existsSync(defaultAssetsSrc)) {
    const standaloneAssetsDir = path.join(webDir, '3d-assets');
    fs.mkdirSync(standaloneAssetsDir, { recursive: true });
    const manifestAssets = [];
    for (const entry of fs.readdirSync(defaultAssetsSrc, { withFileTypes: true })) {
        if (!entry.isFile() || !/\.(glb|gltf|obj|stl|ply|urdf)$/i.test(entry.name)) continue;
        fs.copyFileSync(path.join(defaultAssetsSrc, entry.name), path.join(standaloneAssetsDir, entry.name));
        manifestAssets.push({
            fileName: entry.name,
            relativePath: `3d-assets/${entry.name}`
        });
    }
    fs.writeFileSync(
        path.join(standaloneAssetsDir, 'manifest.json'),
        JSON.stringify({ assets: manifestAssets }, null, 2) + '\n',
        'utf8'
    );
    console.log(`[TesselForge Standalone] Bundled ${manifestAssets.length} default asset(s) into web/3d-assets/`);
}
