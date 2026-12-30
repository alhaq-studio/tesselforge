const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { copyPackageChangelog } = require('./copy-package-changelog');

const rootDir = path.resolve(__dirname, '..');
const releaseDir = path.join(rootDir, 'dist-release');
const buildDir = path.join(releaseDir, '.plugin-build');
const runtimeDir = path.join(buildDir, 'runtime');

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

function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

function copySharedPluginFiles(destDir) {
  copyDir(runtimeDir, path.join(destDir, 'runtime'));

  const skillsSrc = path.join(buildDir, 'skills');
  if (fs.existsSync(skillsSrc)) {
    copyDir(skillsSrc, path.join(destDir, 'skills'));
  }

  const assetsSrc = path.join(buildDir, 'assets');
  if (fs.existsSync(assetsSrc)) {
    copyDir(assetsSrc, path.join(destDir, 'assets'));
  }

  const changelogSrc = path.join(buildDir, 'CHANGELOG.md');
  if (fs.existsSync(changelogSrc)) {
    fs.copyFileSync(changelogSrc, path.join(destDir, 'CHANGELOG.md'));
  }
}

function zipDirectory(srcDir, zipPath) {
  fs.rmSync(zipPath, { force: true });
  execSync(`zip -rq "${zipPath}" .`, { cwd: srcDir, stdio: 'inherit' });
}

console.log('[TesselForge] Running compile step...');
execSync('npm run compile', { cwd: rootDir, stdio: 'inherit' });

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const version = pkg.version;
const description = pkg.description ||
  'Standalone 3D modeling, CAD, robotics URDF, Rapier physics, and WebGL studio.';
const displayName = pkg.displayName || 'TesselForge 3D Studio';
const author = pkg.author || { name: 'Al-Haq Studio', url: 'https://alhaq.uk' };
const homepage = pkg.homepage || 'https://alhaq.uk';
const repositoryUrl = (pkg.repository && pkg.repository.url) ||
  'https://github.com/alhaq-studio/tesselforge';

fs.rmSync(buildDir, { recursive: true, force: true });
fs.mkdirSync(runtimeDir, { recursive: true });

console.log('[TesselForge] Packaging runtime into:', runtimeDir);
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

const manifoldSrc = path.join(rootDir, 'node_modules', 'manifold-3d');
if (fs.existsSync(manifoldSrc)) {
  copyDir(manifoldSrc, path.join(runtimeDir, 'node_modules', 'manifold-3d'));
  console.log('[TesselForge] Bundled manifold-3d WASM runtime.');
} else {
  console.warn('[WARNING] node_modules/manifold-3d not found; skipping.');
}

const dracoDir = path.join(rootDir, 'node_modules', 'draco3d');
for (const wasmName of ['draco_encoder.wasm', 'draco_decoder.wasm']) {
  const srcWasm = path.join(dracoDir, wasmName);
  if (fs.existsSync(srcWasm)) {
    fs.copyFileSync(srcWasm, path.join(runtimeDir, 'dist', 'mcp', wasmName));
    console.log(`[TesselForge] Bundled ${wasmName} for Draco optimization.`);
  }
}

const defaultAssetsSrc = path.join(rootDir, 'media', 'default-assets');
if (fs.existsSync(defaultAssetsSrc)) {
  copyDir(defaultAssetsSrc, path.join(runtimeDir, 'default-assets'));
  console.log('[OK] Bundled default starter assets into runtime/default-assets/');
}

const canonicalSkill = path.join(rootDir, 'SKILL.md');
if (fs.existsSync(canonicalSkill)) {
  const skillTargets = [
    path.join(rootDir, '.agents', 'plugins', 'tesselforge', 'skills', 'tesselforge-3d', 'SKILL.md'),
    path.join(buildDir, 'skills', 'tesselforge-3d', 'SKILL.md')
  ];
  for (const target of skillTargets) {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(canonicalSkill, target);
  }
  console.log('[OK] Synced canonical SKILL.md into the shared plugin skills payload.');
}

const domainSkillsDir = path.join(rootDir, 'skills');
if (fs.existsSync(domainSkillsDir)) {
  for (const entry of fs.readdirSync(domainSkillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const skillFile = path.join(domainSkillsDir, entry.name, 'SKILL.md');
    if (!fs.existsSync(skillFile)) continue;
    copyDir(path.join(domainSkillsDir, entry.name), path.join(buildDir, 'skills', entry.name));
    console.log(`[OK] Synced domain skill: ${entry.name}`);
  }
}

const canonicalRules = path.join(rootDir, 'rules', 'AGENTS.md');
if (fs.existsSync(canonicalRules)) {
  const rulesDest = path.join(buildDir, 'rules', 'AGENTS.md');
  fs.mkdirSync(path.dirname(rulesDest), { recursive: true });
  fs.copyFileSync(canonicalRules, rulesDest);
  console.log('[OK] Synced rules/AGENTS.md into the shared plugin payload.');
}

const iconSrc = path.join(rootDir, 'media', 'icon.png');
if (fs.existsSync(iconSrc)) {
  const logoDest = path.join(buildDir, 'assets', 'logo.png');
  fs.mkdirSync(path.dirname(logoDest), { recursive: true });
  fs.copyFileSync(iconSrc, logoDest);
  console.log('[OK] Bundled plugin logo at:', logoDest);
}

copyPackageChangelog('plugin', buildDir);
console.log('[OK] Bundled plugin changelog into the shared plugin payload.');

const cursorOut = path.join(releaseDir, `tesselforge-cursor-${version}`);
const antigravityOut = path.join(releaseDir, `tesselforge-antigravity-${version}`);
const copilotOut = path.join(releaseDir, `tesselforge-copilot-${version}`);

for (const outDir of [cursorOut, antigravityOut, copilotOut]) {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  copySharedPluginFiles(outDir);
}

// 1. Cursor / Grok Build plugin
const cursorMcpServers = {
  tesselforge: {
    type: 'stdio',
    command: 'node',
    args: ['${CURSOR_PLUGIN_ROOT}/runtime/dist/mcp/McpStdioServer.js'],
    cwd: '${CURSOR_PLUGIN_ROOT}'
  }
};
writeJson(path.join(cursorOut, '.cursor-plugin', 'plugin.json'), {
  name: 'tesselforge',
  displayName,
  version,
  description,
  author,
  homepage,
  repository: repositoryUrl,
  license: 'MIT',
  logo: 'assets/logo.png',
  mcpServers: cursorMcpServers
});
writeJson(path.join(cursorOut, 'mcp.json'), { mcpServers: cursorMcpServers });

const cursorRulesSrc = path.join(buildDir, 'rules', 'AGENTS.md');
if (fs.existsSync(cursorRulesSrc)) {
  const grokRulesDir = path.join(cursorOut, 'rules');
  fs.mkdirSync(grokRulesDir, { recursive: true });
  const rulesBody = fs.readFileSync(cursorRulesSrc, 'utf8');
  fs.writeFileSync(
    path.join(grokRulesDir, 'tesselforge.mdc'),
    '---\n' +
      'description: TesselForge 3D Studio standalone MCP and modeling guidelines\n' +
      'alwaysApply: true\n' +
      '---\n\n' +
      rulesBody,
    'utf8'
  );
}
console.log('[OK] Cursor plugin output:', cursorOut);

// 2. Antigravity plugin
writeJson(path.join(antigravityOut, 'plugin.json'), {
  $schema: 'https://antigravity.google/schemas/v1/plugin.json',
  name: 'tesselforge',
  displayName,
  version,
  description,
  logo: 'assets/logo.png',
  suggestedPrompts: [
    'Generate a 3D model from this prompt with TesselForge',
    'Optimize the current GLB with Draco and WebP',
    'Preview the latest 3D asset in the TesselForge viewport'
  ],
  author,
  homepage,
  repository: repositoryUrl,
  license: 'MIT',
  keywords: pkg.keywords || []
});
writeJson(path.join(antigravityOut, 'mcp_config.json'), {
  mcpServers: {
    tesselforge: {
      command: 'node',
      args: ['${PLUGIN_ROOT}/runtime/dist/mcp/McpStdioServer.js'],
      cwd: '${PLUGIN_DATA}'
    }
  }
});
const antigravityRulesSrc = path.join(buildDir, 'rules', 'AGENTS.md');
if (fs.existsSync(antigravityRulesSrc)) {
  const rulesDest = path.join(antigravityOut, 'rules', 'AGENTS.md');
  fs.mkdirSync(path.dirname(rulesDest), { recursive: true });
  fs.copyFileSync(antigravityRulesSrc, rulesDest);
}
console.log('[OK] Antigravity plugin output:', antigravityOut);

// 3. GitHub Copilot / VS Code Agent Plugins 1.0 package
const rootPluginJson = path.join(rootDir, 'plugin.json');
const rootMcpJson = path.join(rootDir, 'mcp.json');
if (!fs.existsSync(rootPluginJson) || !fs.existsSync(rootMcpJson)) {
  throw new Error('Missing repo-root plugin.json or mcp.json for the Copilot plugin output.');
}
fs.copyFileSync(rootPluginJson, path.join(copilotOut, 'plugin.json'));
writeJson(path.join(copilotOut, 'mcp.json'), {
  $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
  mcpServers: {
    tesselforge: {
      type: 'stdio',
      command: 'node',
      args: ['${PLUGIN_ROOT}/runtime/dist/mcp/McpStdioServer.js'],
      cwd: '${PLUGIN_ROOT}'
    }
  }
});
console.log('[OK] GitHub Copilot plugin output:', copilotOut);

console.log('[OK] Plugin packaging complete.');

if (process.argv.includes('--zip')) {
  const archives = [
    [cursorOut, path.join(releaseDir, `tesselforge-cursor-${version}.zip`)],
    [antigravityOut, path.join(releaseDir, `tesselforge-antigravity-${version}.zip`)],
    [copilotOut, path.join(releaseDir, `tesselforge-copilot-${version}.zip`)]
  ];
  for (const [srcDir, zipPath] of archives) {
    try {
      zipDirectory(srcDir, zipPath);
      console.log('[OK] Created plugin archive:', zipPath);
    } catch (err) {
      console.warn('[WARNING] Could not create zip archive:', zipPath, err.message);
    }
  }
}
