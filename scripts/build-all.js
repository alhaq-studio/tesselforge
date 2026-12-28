#!/usr/bin/env node
/**
 * Unified build pipeline per DESKTOP_PLAN.md:
 *   1. npm run compile          -> shared engine, MCP server, viewport assets
 *   2. npm run build:web        -> apps/web/dist/ (Cloudflare Workers Static Assets)
 *   3. npm run build:desktop    -> Tauri v2 desktop wrapper (if scaffolded)
 *
 * Pass --with-plugin to also run scripts/package-plugin.js.
 */
const { execSync } = require('child_process');
const path = require('path');

const root = path.resolve(__dirname, '..');
const withPlugin = process.argv.includes('--with-plugin');

const steps = [
  ['Core compile', 'npm run compile'],
  ...(withPlugin ? [['Plugin package', 'node scripts/package-plugin.js']] : []),
  ['Static web build', 'node scripts/build-web.js'],
  ['Desktop build', 'node scripts/build-desktop.js']
];

for (const [label, cmd] of steps) {
  console.log(`\n[TesselForge build:all] ${label}: ${cmd}`);
  execSync(cmd, { cwd: root, stdio: 'inherit' });
}

console.log('\n[OK] Unified build pipeline complete.');
