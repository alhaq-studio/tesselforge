const fs = require('fs');
const os = require('os');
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

// Bundle McpStdioServer.js into a single self-contained file so zero npm dependencies
// (such as @google/genai, @gltf-transform/*, draco3d, three) are missing at runtime.
// Only manifold-3d stays external because it loads a sibling WASM binary.
const mcpEntry = path.join(rootDir, 'dist', 'mcp', 'McpStdioServer.js');
const mcpBundleOut = path.join(runtimeDir, 'dist', 'mcp', 'McpStdioServer.js');
const sharpStubPath = path.join(runtimeDir, 'sharp-stub.cjs');
fs.writeFileSync(sharpStubPath, 'module.exports = null;\n', 'utf8');
console.log('[TesselForge] Bundling McpStdioServer.js with esbuild...');
execSync(
  `npx -y esbuild "${mcpEntry}" --bundle --platform=node --target=node20 --external:manifold-3d --external:vscode --alias:sharp="${sharpStubPath}" --outfile="${mcpBundleOut}"`,
  { cwd: rootDir, stdio: 'inherit' }
);
fs.rmSync(sharpStubPath, { force: true });

// Copy runtime dependency manifold-3d if present
const manifoldSrc = path.join(rootDir, 'node_modules', 'manifold-3d');
if (fs.existsSync(manifoldSrc)) {
  copyDir(manifoldSrc, path.join(runtimeDir, 'node_modules', 'manifold-3d'));
  console.log('[TesselForge] Bundled manifold-3d WASM runtime.');
} else {
  console.warn('[WARNING] node_modules/manifold-3d not found; skipping.');
}

// Copy draco3d WASM binaries alongside McpStdioServer.js so tesselforge_optimize_3d works offline
const dracoDir = path.join(rootDir, 'node_modules', 'draco3d');
for (const wasmName of ['draco_encoder.wasm', 'draco_decoder.wasm']) {
  const srcWasm = path.join(dracoDir, wasmName);
  if (fs.existsSync(srcWasm)) {
    fs.copyFileSync(srcWasm, path.join(runtimeDir, 'dist', 'mcp', wasmName));
    console.log(`[TesselForge] Bundled ${wasmName} for Draco optimization.`);
  }
}

// Bundle default starter 3D assets (seeded once into ${PLUGIN_DATA}/3d-assets/)
const defaultAssetsSrc = path.join(rootDir, 'media', 'default-assets');
if (fs.existsSync(defaultAssetsSrc)) {
  copyDir(defaultAssetsSrc, path.join(runtimeDir, 'default-assets'));
  console.log('[OK] Bundled default starter assets into runtime/default-assets/');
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

// Copy all standalone domain skills under skills/ into installed plugin directory
const domainSkillsDir = path.join(rootDir, 'skills');
if (fs.existsSync(domainSkillsDir)) {
  for (const entry of fs.readdirSync(domainSkillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const skillFile = path.join(domainSkillsDir, entry.name, 'SKILL.md');
    if (!fs.existsSync(skillFile)) continue;
    const srcDir = path.join(domainSkillsDir, entry.name);
    const destDir = path.join(pluginDir, 'skills', entry.name);
    copyDir(srcDir, destDir);
    console.log(`[OK] Synced domain skill: ${entry.name}`);
  }
}

// Copy canonical rules/AGENTS.md into installed plugin directory
const canonicalRules = path.join(rootDir, 'rules', 'AGENTS.md');
if (fs.existsSync(canonicalRules)) {
  const rulesDest = path.join(pluginDir, 'rules', 'AGENTS.md');
  fs.mkdirSync(path.dirname(rulesDest), { recursive: true });
  fs.copyFileSync(canonicalRules, rulesDest);
  console.log('[OK] Synced rules/AGENTS.md to installed plugin.');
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

// Optional release archives: node scripts/package-plugin.js --zip
if (process.argv.includes('--zip')) {
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const releaseDir = path.join(rootDir, 'dist-release');
  fs.mkdirSync(releaseDir, { recursive: true });

  // 1. Antigravity plugin archive
  const zipPath = path.join(releaseDir, `tesselforge-plugin-${pkg.version}.zip`);
  try {
    fs.rmSync(zipPath, { force: true });
    execSync(`zip -rq "${zipPath}" .`, { cwd: pluginDir, stdio: 'inherit' });
    console.log('[OK] Created Antigravity plugin archive:', zipPath);
  } catch (err) {
    console.warn('[WARNING] Could not create Antigravity zip archive (is zip installed?):', err.message);
  }

  // 2. Grok Build (Cursor) plugin archive
  const grokZipPath = path.join(releaseDir, `tesselforge-grok-build-${pkg.version}.zip`);
  const grokStageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tesselforge-grok-build-'));
  try {
    for (const sub of ['runtime', 'skills', 'assets']) {
      const srcSub = path.join(pluginDir, sub);
      if (fs.existsSync(srcSub)) {
        copyDir(srcSub, path.join(grokStageDir, sub));
      }
    }

    const grokMcpServers = {
      tesselforge: {
        type: 'stdio',
        command: 'node',
        args: ['${CURSOR_PLUGIN_ROOT}/runtime/dist/mcp/McpStdioServer.js'],
        cwd: '${CURSOR_PLUGIN_ROOT}'
      }
    };

    const cursorPluginDir = path.join(grokStageDir, '.cursor-plugin');
    fs.mkdirSync(cursorPluginDir, { recursive: true });
    fs.writeFileSync(
      path.join(cursorPluginDir, 'plugin.json'),
      JSON.stringify(
        {
          name: 'tesselforge',
          displayName: pkg.displayName || 'TesselForge 3D Studio',
          version: pkg.version,
          description: pkg.description || 'Standalone 3D modeling, CAD, robotics URDF, Rapier physics, and WebGL studio.',
          mcpServers: grokMcpServers
        },
        null,
        2
      ) + '\n',
      'utf8'
    );

    fs.writeFileSync(
      path.join(grokStageDir, 'mcp.json'),
      JSON.stringify({ mcpServers: grokMcpServers }, null, 2) + '\n',
      'utf8'
    );

    const rulesSrc = path.join(pluginDir, 'rules', 'AGENTS.md');
    if (fs.existsSync(rulesSrc)) {
      const grokRulesDir = path.join(grokStageDir, 'rules');
      fs.mkdirSync(grokRulesDir, { recursive: true });
      const rulesBody = fs.readFileSync(rulesSrc, 'utf8');
      const mdcContent =
        '---\n' +
        'description: TesselForge 3D Studio standalone MCP and modeling guidelines\n' +
        'alwaysApply: true\n' +
        '---\n\n' +
        rulesBody;
      fs.writeFileSync(path.join(grokRulesDir, 'tesselforge.mdc'), mdcContent, 'utf8');
    }

    fs.rmSync(grokZipPath, { force: true });
    execSync(`zip -rq "${grokZipPath}" .`, { cwd: grokStageDir, stdio: 'inherit' });
    console.log('[OK] Created Grok Build plugin archive:', grokZipPath);
  } catch (err) {
    console.warn('[WARNING] Could not create Grok Build zip archive:', err.message);
  } finally {
    fs.rmSync(grokStageDir, { recursive: true, force: true });
  }
}
