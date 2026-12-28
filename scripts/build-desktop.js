#!/usr/bin/env node
/**
 * Builds the Tauri v2 desktop wrapper (apps/desktop/src-tauri/)
 * reusing the static frontend bundle in apps/web/dist/.
 */
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const webDist = path.join(root, 'apps', 'web', 'dist', 'index.html');
const tauriDir = path.join(root, 'apps', 'desktop', 'src-tauri');

if (!fs.existsSync(webDist)) {
  console.log('[TesselForge] apps/web/dist/index.html missing — running build-web.js first...');
  execSync('node scripts/build-web.js', { cwd: root, stdio: 'inherit' });
}

if (!fs.existsSync(path.join(tauriDir, 'Cargo.toml'))) {
  console.log('[INFO] apps/desktop/src-tauri/ is not scaffolded yet.');
  console.log('[INFO] Run Tauri v2 init inside apps/desktop/ to enable native desktop installers.');
  process.exit(0);
}

console.log('[TesselForge] Running Tauri v2 desktop build...');
execSync('npx tauri build', { cwd: path.join(root, 'apps', 'desktop'), stdio: 'inherit' });
console.log('[OK] Desktop build complete.');
