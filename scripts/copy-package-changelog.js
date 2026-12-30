#!/usr/bin/env node
/**
 * Copy a per-package changelog into a build artifact as CHANGELOG.md.
 *
 * Usage:
 *   node scripts/copy-package-changelog.js <ide-extension|plugin|web-studio|desktop> <destDir>
 */
const fs = require('fs');
const path = require('path');

const PACKAGE_FILES = {
  'ide-extension': 'ide-extension.md',
  plugin: 'plugin.md',
  'web-studio': 'web-studio.md',
  desktop: 'desktop.md'
};

function copyPackageChangelog(packageName, destDir) {
  const fileName = PACKAGE_FILES[packageName];
  if (!fileName) {
    throw new Error(`Unknown changelog package: ${packageName}`);
  }
  const rootDir = path.resolve(__dirname, '..');
  const src = path.join(rootDir, 'changelogs', fileName);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing changelog source: ${src}`);
  }
  fs.mkdirSync(destDir, { recursive: true });
  const dest = path.join(destDir, 'CHANGELOG.md');
  fs.copyFileSync(src, dest);
  return dest;
}

if (require.main === module) {
  const packageName = process.argv[2];
  const destDir = process.argv[3];
  if (!packageName || !destDir) {
    console.error('Usage: node scripts/copy-package-changelog.js <ide-extension|plugin|web-studio|desktop> <destDir>');
    process.exit(1);
  }
  const dest = copyPackageChangelog(packageName, path.resolve(destDir));
  console.log(`[TesselForge] Wrote ${packageName} changelog to ${dest}`);
}

module.exports = { copyPackageChangelog, PACKAGE_FILES };
