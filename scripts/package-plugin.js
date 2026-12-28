const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const pluginDir = process.env.TESSELFORGE_PLUGIN_DIR ||
  path.join(process.env.HOME || '', '.gemini', 'config', 'plugins', 'tesselforge');
const runtimeDir = path.join(pluginDir, 'runtime');

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

console.log('[TesselForge] Running compile step...');
execSync('npm run compile', { cwd: rootDir, stdio: 'inherit' });

console.log('[TesselForge] Packaging runtime into:', runtimeDir);
fs.rmSync(runtimeDir, { recursive: true, force: true });
copyDir(path.join(rootDir, 'dist'), path.join(runtimeDir, 'dist'));
copyDir(path.join(rootDir, 'media', 'viewport'), path.join(runtimeDir, 'media', 'viewport'));

// Copy runtime dependency manifold-3d if present
const manifoldSrc = path.join(rootDir, 'node_modules', 'manifold-3d');
if (fs.existsSync(manifoldSrc)) {
  copyDir(manifoldSrc, path.join(runtimeDir, 'node_modules', 'manifold-3d'));
  console.log('[TesselForge] Bundled manifold-3d WASM runtime.');
} else {
  console.warn('[WARNING] node_modules/manifold-3d not found; skipping.');
}

// Copy canonical SKILL.md into workspace and installed plugin directories
const canonicalSkill = path.join(rootDir, 'SKILL.md');
if (fs.existsSync(canonicalSkill)) {
  const skillTargets = [
    path.join(rootDir, '.agents', 'plugins', 'tesselforge', 'skills', 'tesselforge-3d', 'SKILL.md'),
    path.join(pluginDir, 'skills', 'tesselforge-3d', 'SKILL.md')
  ];
  for (const target of skillTargets) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(canonicalSkill, target);
  }
  console.log('[OK] Synced canonical SKILL.md to workspace and installed plugin.');
}

// Copy plugin logo asset into installed plugin
const iconSrc = path.join(rootDir, 'media', 'icon.png');
if (fs.existsSync(iconSrc)) {
  const logoDest = path.join(pluginDir, 'assets', 'logo.png');
  fs.mkdirSync(path.dirname(logoDest), { recursive: true });
  fs.copyFileSync(iconSrc, logoDest);
  console.log('[OK] Bundled plugin logo at:', logoDest);
}

// Write portable mcp_config.json using official ${PLUGIN_ROOT} and ${PLUGIN_DATA}
const mcpConfig = {
  mcpServers: {
    tesselforge: {
      command: 'node',
      args: ['${PLUGIN_ROOT}/runtime/dist/mcp/McpStdioServer.js'],
      cwd: '${PLUGIN_DATA}'
    }
  }
};
const mcpConfigPath = path.join(pluginDir, 'mcp_config.json');
fs.writeFileSync(mcpConfigPath, JSON.stringify(mcpConfig, null, 2) + '\n', 'utf8');

console.log('[OK] Updated portable mcp_config.json at:', mcpConfigPath);
console.log('[OK] Plugin packaging complete.');

// Optional release archive: node scripts/package-plugin.js --zip
if (process.argv.includes('--zip')) {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const releaseDir = path.join(rootDir, 'dist-release');
  fs.mkdirSync(releaseDir, { recursive: true });
  const zipPath = path.join(releaseDir, `tesselforge-plugin-${pkg.version}.zip`);
  try {
    execSync(`zip -rq "${zipPath}" .`, { cwd: pluginDir, stdio: 'inherit' });
    console.log('[OK] Created plugin archive:', zipPath);
  } catch (err) {
    console.warn('[WARNING] Could not create zip archive (is zip installed?):', err.message);
  }
}
