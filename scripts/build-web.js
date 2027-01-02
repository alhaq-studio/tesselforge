const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { copilotCommand } = require('./skill-names');
const { copyPackageChangelog } = require('./copy-package-changelog');

const rootDir = path.resolve(__dirname, '..');
const webDistDir = path.join(rootDir, 'apps', 'web', 'dist');
const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
const version = pkg.version;

console.log('[TesselForge] Compiling core engine...');
execSync('npm run compile', { cwd: rootDir, stdio: 'inherit' });

console.log('[TesselForge] Generating standalone static web app in:', webDistDir);
const { getViewportHtml } = require(path.join(rootDir, 'dist', 'engine', 'viewportHtml.js'));
const studioHtml = getViewportHtml();

fs.mkdirSync(webDistDir, { recursive: true });
const studioFile = path.join(webDistDir, 'studio.html');
fs.writeFileSync(studioFile, studioHtml, 'utf8');
const webChangelog = copyPackageChangelog('web-studio', webDistDir);
console.log('[OK] Wrote web studio changelog to', webChangelog);

const defaultAssetsSrc = path.join(rootDir, 'media', 'default-assets');
if (fs.existsSync(defaultAssetsSrc)) {
  const webAssetsDir = path.join(webDistDir, '3d-assets');
  fs.mkdirSync(webAssetsDir, { recursive: true });
  const manifestAssets = [];
  for (const entry of fs.readdirSync(defaultAssetsSrc, { withFileTypes: true })) {
    if (!entry.isFile() || !/\.(glb|gltf|obj|stl|ply|urdf)$/i.test(entry.name)) continue;
    fs.copyFileSync(path.join(defaultAssetsSrc, entry.name), path.join(webAssetsDir, entry.name));
    manifestAssets.push({
      fileName: entry.name,
      relativePath: `3d-assets/${entry.name}`
    });
  }
  fs.writeFileSync(
    path.join(webAssetsDir, 'manifest.json'),
    JSON.stringify({ assets: manifestAssets }, null, 2) + '\n',
    'utf8'
  );
  console.log(`[OK] Bundled ${manifestAssets.length} default asset(s) into apps/web/dist/3d-assets/`);
}

const landingHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>TesselForge — Local-First 3D CAD &amp; Studio</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    min-height: 100%;
    background: #0f1115;
    color: #e6e9ef;
    font: 15px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  }
  a { color: inherit; text-decoration: none; }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 18px 28px;
    border-bottom: 1px solid #22262e;
    max-width: 1120px;
    margin: 0 auto;
  }
  .brand {
    font: 700 13px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
    letter-spacing: 0.16em;
    color: #c5a059;
  }
  nav { display: flex; gap: 18px; align-items: center; font-size: 13px; color: #9aa5b1; }
  nav a:hover { color: #e6e9ef; }
  .btn-primary {
    display: inline-block;
    background: #c5a059;
    color: #121211;
    font-weight: 600;
    padding: 11px 22px;
    border-radius: 4px;
    font-size: 14px;
    transition: background 0.15s ease;
  }
  .btn-primary:hover { background: #d4b06a; }
  .btn-secondary {
    display: inline-block;
    border: 1px solid #303640;
    color: #e6e9ef;
    padding: 11px 20px;
    border-radius: 4px;
    font-size: 14px;
  }
  .btn-secondary:hover { border-color: #c5a059; color: #c5a059; }
  main { max-width: 1120px; margin: 0 auto; padding: 80px 28px 64px; }
  .badge {
    display: inline-block;
    font: 600 11px/1 ui-monospace, SFMono-Regular, Menlo, monospace;
    letter-spacing: 0.12em;
    color: #c5a059;
    border: 1px solid rgba(197,160,89,0.4);
    padding: 6px 10px;
    border-radius: 3px;
    margin-bottom: 22px;
  }
  h1 {
    font-size: clamp(32px, 5vw, 52px);
    line-height: 1.12;
    letter-spacing: -0.02em;
    max-width: 720px;
    margin-bottom: 18px;
  }
  .lead {
    color: #9aa5b1;
    font-size: 17px;
    max-width: 620px;
    margin-bottom: 32px;
  }
  .cta { display: flex; flex-wrap: wrap; gap: 12px; margin-bottom: 64px; }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 16px;
  }
  .card {
    background: #161920;
    border: 1px solid #22262e;
    border-radius: 6px;
    padding: 20px;
  }
  .card h2 { font-size: 15px; margin-bottom: 8px; color: #e6e9ef; }
  .card p { font-size: 13.5px; color: #9aa5b1; }
  .install-section { margin-top: 56px; }
  .install-section h2 { font-size: 20px; margin-bottom: 8px; }
  .install-lead { font-size: 14px; color: #9aa5b1; margin-bottom: 18px; }
  .tabs { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
  .tab-btn {
    background: #161920;
    border: 1px solid #22262e;
    color: #9aa5b1;
    padding: 7px 14px;
    border-radius: 4px;
    font: 600 12.5px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    cursor: pointer;
  }
  .tab-btn.active { border-color: #c5a059; color: #c5a059; background: rgba(197,160,89,0.08); }
  .tab-panel { display: none; background: #161920; border: 1px solid #22262e; border-radius: 6px; padding: 18px; }
  .tab-panel.active { display: block; }
  .tab-panel p { font-size: 13px; color: #9aa5b1; margin-bottom: 10px; }
  pre {
    background: #0b0d11;
    border: 1px solid #22262e;
    border-radius: 4px;
    padding: 12px 14px;
    overflow-x: auto;
    font: 12.5px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace;
    color: #e6e9ef;
  }
  footer {
    max-width: 1120px;
    margin: 0 auto;
    padding: 24px 28px 40px;
    border-top: 1px solid #22262e;
    color: #6b7280;
    font-size: 12px;
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 12px;
  }
</style>
</head>
<body>
<header>
  <span class="brand">TESSELFORGE</span>
  <nav>
    <a href="studio.html">Studio</a>
    <a href="https://github.com/alhaq-studio/tesselforge" target="_blank" rel="noreferrer">GitHub</a>
  </nav>
</header>
<main>
  <span class="badge">OPEN SOURCE / 100% CLIENT-SIDE</span>
  <h1>Local-first 3D modeling &amp; CAD inspection in your browser.</h1>
  <p class="lead">TesselForge runs entirely on your device using WebGL and WebAssembly. Inspect GLB, GLTF, and OBJ assemblies, switch shading modes, and measure parts with zero server uploads.</p>
  <div class="cta">
    <a class="btn-primary" href="studio.html">Launch Studio</a>
    <a class="btn-secondary" href="https://github.com/alhaq-studio/tesselforge" target="_blank" rel="noreferrer">View Source</a>
  </div>
  <section class="grid">
    <div class="card">
      <h2>Zero Server Overhead</h2>
      <p>Static HTML, Three.js WebGL, and manifold-3d WASM execute locally on your CPU and GPU. Your models never leave your device.</p>
    </div>
    <div class="card">
      <h2>Assembly Inspection</h2>
      <p>Toggle Solid, Wireframe, X-Ray, and Flat shading. Click any part to inspect its name and bounding box dimensions.</p>
    </div>
    <div class="card">
      <h2>One Core, Every Host</h2>
      <p>The same engine powers the web app, the portable Antigravity MCP plugin, and the planned Tauri v2 desktop shell.</p>
    </div>
  </section>
  <section class="install-section" id="install">
    <h2>Install for your IDE</h2>
    <p class="install-lead">The plugin provides chat commands and MCP tools, and the extension provides the 3D viewport. The plugin needs Node.js 20 or later. For optional AI generation, set <code>GEMINI_API_KEY</code> or <code>HUGGINGFACE_TOKEN</code> in your environment.</p>
    <div class="tabs" role="tablist" aria-label="IDE installation options">
      <button class="tab-btn active" type="button" data-tab="antigravity" role="tab" aria-selected="true">Antigravity IDE</button>
      <button class="tab-btn" type="button" data-tab="vscode" role="tab" aria-selected="false">VS Code &amp; Copilot</button>
      <button class="tab-btn" type="button" data-tab="ovsx" role="tab" aria-selected="false">Cursor / Windsurf / VSCodium</button>
      <button class="tab-btn" type="button" data-tab="mcp" role="tab" aria-selected="false">Any MCP Client (Offline)</button>
    </div>
    <div class="tab-panel active" id="tab-antigravity" role="tabpanel">
      <p>Download <code>tesselforge-antigravity-${version}.zip</code> from <a href="https://github.com/alhaq-studio/tesselforge/releases" target="_blank" rel="noreferrer" style="color:#c5a059;">GitHub Releases</a>, extract into your Antigravity plugins directory, and enable <strong>tesselforge</strong> in Plugins Manager.</p>
      <pre>unzip tesselforge-antigravity-${version}.zip -d ~/.gemini/config/plugins/tesselforge</pre>
      <p style="margin-top:12px;">Chat commands: <code>/tesselforge-generate</code>, <code>/tesselforge-refine</code>, <code>/tesselforge-preview</code>, <code>/tesselforge-optimize</code>, <code>/tesselforge-export</code>, <code>/tesselforge-help</code>.</p>
      <p style="margin-top:12px;">Or ask your agent to set it up:</p>
      <pre>Download tesselforge-antigravity-${version}.zip from https://github.com/alhaq-studio/tesselforge/releases, extract it to ~/.gemini/config/plugins/tesselforge, and tell me when it is ready to enable in Plugins Manager.</pre>
    </div>
    <div class="tab-panel" id="tab-vscode" role="tabpanel">
      <p>1. Install the extension for the 3D viewport from the <a href="https://marketplace.visualstudio.com/items?itemName=alhaq-studio.tesselforge" target="_blank" rel="noreferrer" style="color:#c5a059;">VS Code Marketplace</a>:</p>
      <pre>code --install-extension alhaq-studio.tesselforge</pre>
      <p style="margin-top:12px;">2. Download the Copilot plugin from <a href="https://github.com/alhaq-studio/tesselforge/releases" target="_blank" rel="noreferrer" style="color:#c5a059;">GitHub Releases</a> and extract it:</p>
      <pre>unzip tesselforge-copilot-${version}.zip -d ~/tesselforge-copilot</pre>
      <p style="margin-top:12px;">3. Add the folder's absolute path to your user <code>settings.json</code>. Plugin support was verified on VS Code 1.151.1.</p>
      <pre>{
  "chat.plugins.enabled": true,
  "chat.pluginLocations": { "/home/you/tesselforge-copilot": true }
}</pre>
      <p style="margin-top:12px;">Chat commands: <code>${copilotCommand('generate')}</code>, <code>${copilotCommand('refine')}</code>, <code>${copilotCommand('preview')}</code>, <code>${copilotCommand('optimize')}</code>, <code>${copilotCommand('export')}</code>, <code>${copilotCommand('help')}</code>. The <code>@tesselforge</code> chat participant remains available only in VS Code's older Local harness.</p>
      <p style="margin-top:12px;">Or ask your agent to set it up:</p>
      <pre>Install the TesselForge extension (alhaq-studio.tesselforge) in VS Code. Then download tesselforge-copilot-${version}.zip from https://github.com/alhaq-studio/tesselforge/releases, extract it to ~/tesselforge-copilot, and add that absolute path to chat.pluginLocations in my VS Code user settings with chat.plugins.enabled set to true.</pre>
    </div>
    <div class="tab-panel" id="tab-ovsx" role="tabpanel">
      <p>1. Install the extension for the 3D viewport from <a href="https://open-vsx.org/extension/alhaq-studio/tesselforge" target="_blank" rel="noreferrer" style="color:#c5a059;">Open VSX</a> or download the <code>.vsix</code> from <a href="https://github.com/alhaq-studio/tesselforge/releases" target="_blank" rel="noreferrer" style="color:#c5a059;">GitHub Releases</a>:</p>
      <pre>cursor --install-extension alhaq-studio.tesselforge</pre>
      <p style="margin-top:12px;">2. In Cursor, extract the plugin from <a href="https://github.com/alhaq-studio/tesselforge/releases" target="_blank" rel="noreferrer" style="color:#c5a059;">GitHub Releases</a> and restart Cursor:</p>
      <pre>unzip tesselforge-cursor-${version}.zip -d ~/.cursor/plugins/local/tesselforge</pre>
      <p style="margin-top:12px;">Chat commands: <code>/tesselforge-generate</code>, <code>/tesselforge-refine</code>, <code>/tesselforge-preview</code>, <code>/tesselforge-optimize</code>, <code>/tesselforge-export</code>, <code>/tesselforge-help</code>. For Windsurf or VSCodium, use the Any MCP Client tab.</p>
      <p style="margin-top:12px;">Or ask your agent to set it up:</p>
      <pre>Install the TesselForge extension (alhaq-studio.tesselforge) in Cursor. Then download tesselforge-cursor-${version}.zip from https://github.com/alhaq-studio/tesselforge/releases, extract it to ~/.cursor/plugins/local/tesselforge, and tell me when to restart Cursor.</pre>
    </div>
    <div class="tab-panel" id="tab-mcp" role="tabpanel">
      <p>1. Download a host plugin archive from <a href="https://github.com/alhaq-studio/tesselforge/releases" target="_blank" rel="noreferrer" style="color:#c5a059;">GitHub Releases</a> (<code>tesselforge-cursor-${version}.zip</code>, <code>tesselforge-antigravity-${version}.zip</code>, or <code>tesselforge-copilot-${version}.zip</code>) and extract it locally (includes <code>manifold-3d</code> WASM; requires Node.js 20 or later):</p>
      <pre>unzip tesselforge-cursor-${version}.zip -d ~/tesselforge-mcp
# or: unzip tesselforge-antigravity-${version}.zip -d ~/tesselforge-mcp
# or: unzip tesselforge-copilot-${version}.zip -d ~/tesselforge-mcp</pre>
      <p style="margin-top:12px;">2. Add it to your MCP client config (Claude Desktop, Codex CLI, Cline, Continue):</p>
      <pre>{
  "mcpServers": {
    "tesselforge": {
      "command": "node",
      "args": ["/path/to/tesselforge-mcp/runtime/dist/mcp/McpStdioServer.js"]
    }
  }
}</pre>
      <p style="margin-top:12px;">Or ask your agent to set it up:</p>
      <pre>Download tesselforge-cursor-${version}.zip, tesselforge-antigravity-${version}.zip, or tesselforge-copilot-${version}.zip from https://github.com/alhaq-studio/tesselforge/releases, extract it to ~/tesselforge-mcp, and add an MCP stdio server entry named "tesselforge" running node on ~/tesselforge-mcp/runtime/dist/mcp/McpStdioServer.js in my client config. If my IDE does not support full plugins, also copy ~/tesselforge-mcp/skills/tesselforge-3d/SKILL.md into my IDE's skills/instructions folder so you know how to use the tools.</pre>
    </div>
  </section>
</main>
<footer>
  <span>TesselForge by Al-Haq Studio</span>
  <span>Built for local-first 3D workflows</span>
</footer>
<script>
  document.querySelectorAll('.tab-btn').forEach(function(btn) {
    btn.addEventListener('click', function() {
      var target = btn.getAttribute('data-tab');
      document.querySelectorAll('.tab-btn').forEach(function(b) {
        var active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      document.querySelectorAll('.tab-panel').forEach(function(p) {
        p.classList.toggle('active', p.id === 'tab-' + target);
      });
    });
  });
</script>
</body>
</html>`;

const indexFile = path.join(webDistDir, 'index.html');
fs.writeFileSync(indexFile, landingHtml, 'utf8');

console.log('[OK] Built apps/web/dist/index.html (landing page, ' + (landingHtml.length / 1024).toFixed(1) + ' KB)');
console.log('[OK] Built apps/web/dist/studio.html (3D studio, ' + (studioHtml.length / 1024).toFixed(1) + ' KB)');
