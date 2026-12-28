const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const webDistDir = path.join(rootDir, 'apps', 'web', 'dist');

console.log('[TesselForge] Compiling core engine...');
execSync('npm run compile', { cwd: rootDir, stdio: 'inherit' });

console.log('[TesselForge] Generating standalone static web app in:', webDistDir);
const { getViewportHtml } = require(path.join(rootDir, 'dist', 'engine', 'viewportHtml.js'));
const studioHtml = getViewportHtml();

fs.mkdirSync(webDistDir, { recursive: true });
const studioFile = path.join(webDistDir, 'studio.html');
fs.writeFileSync(studioFile, studioHtml, 'utf8');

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
</main>
<footer>
  <span>TesselForge by Al-Haq Studio</span>
  <span>Built for local-first 3D workflows</span>
</footer>
</body>
</html>`;

const indexFile = path.join(webDistDir, 'index.html');
fs.writeFileSync(indexFile, landingHtml, 'utf8');

console.log('[OK] Built apps/web/dist/index.html (landing page, ' + (landingHtml.length / 1024).toFixed(1) + ' KB)');
console.log('[OK] Built apps/web/dist/studio.html (3D studio, ' + (studioHtml.length / 1024).toFixed(1) + ' KB)');
