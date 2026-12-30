#!/usr/bin/env node
/**
 * Package the VS Code / Cursor extension with the IDE-specific changelog.
 * vsce always reads CHANGELOG.md from the extension root, so this script
 * stages changelogs/ide-extension.md for the duration of `vsce package`
 * and restores the repository CHANGELOG.md afterwards.
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const changelogPath = path.join(rootDir, 'CHANGELOG.md');
const ideChangelogPath = path.join(rootDir, 'changelogs', 'ide-extension.md');
const backupPath = path.join(rootDir, '.changelog-ide-package.bak');

if (!fs.existsSync(ideChangelogPath)) {
  console.error('[TesselForge] Missing changelogs/ide-extension.md');
  process.exit(1);
}

const original = fs.existsSync(changelogPath) ? fs.readFileSync(changelogPath) : null;
if (original) {
  fs.writeFileSync(backupPath, original);
}

try {
  fs.copyFileSync(ideChangelogPath, changelogPath);
  execSync('npx vsce package', { cwd: rootDir, stdio: 'inherit' });
} finally {
  if (original) {
    fs.writeFileSync(changelogPath, original);
  } else if (fs.existsSync(changelogPath)) {
    fs.rmSync(changelogPath, { force: true });
  }
  fs.rmSync(backupPath, { force: true });
}
