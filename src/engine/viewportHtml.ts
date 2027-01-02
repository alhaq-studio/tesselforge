import * as fs from 'fs';
import * as path from 'path';
import {
  getViewportAuthoringToolbarHtml,
  getViewportAuthoringToolsCss,
  getViewportAuthoringToolsScript
} from './viewportAuthoringTools';
import {
  resolveViewportFeatureFlags,
  ViewportFeatureFlags
} from './viewportFeatureFlags';

export {
  DEFAULT_VIEWPORT_FEATURE_FLAGS,
  STUDIO_AUTHORING_TOOLS_SETTING_KEY,
  resolveViewportFeatureFlags
} from './viewportFeatureFlags';
export type { ViewportFeatureFlags } from './viewportFeatureFlags';

/**
 * Canonical, zero-CDN, zero-port MCP App 3D Viewport (ui://tesselforge/viewport.html).
 * Powered by the bundled Three.js WebGL engine (three.bundle.js) with:
 * - Real 3D THREE.GridHelper ground plane & THREE.AxesHelper
 * - Direct in-memory GLTFLoader.parse(ArrayBuffer) & OBJLoader.parse(text)
 *   (zero fetch(), blob:, or data: URLs -- works inside strict sandboxed iframes)
 * - Studio 3-point lighting, OrbitControls, camera presets, collapsible Inspector
 */
export const TESSELFORGE_VIEWPORT_URI = 'ui://tesselforge/viewport.html';

function loadViewportBundle(fileName: string): string {
  const candidates = [
    path.resolve(__dirname, '..', 'media', 'viewport', fileName),
    path.resolve(__dirname, '..', '..', 'media', 'viewport', fileName),
    path.resolve(process.cwd(), 'media', 'viewport', fileName)
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf8');
    }
  }
  return '';
}

export interface GetViewportHtmlOptions {
  /** Optional settings-like object. Missing values keep authoring tools off. */
  features?: Partial<ViewportFeatureFlags> | Record<string, unknown> | null;
}

export function getViewportHtml(options?: GetViewportHtmlOptions): string {
  const threeJs = loadViewportBundle('three.bundle.js');
  const dracoJs = threeJs ? loadViewportBundle('draco.bundle.js') : '';
  // Both bundles share one script block; consumers expect exactly two inline scripts.
  const safeThreeJs = (dracoJs ? `${threeJs}\n;${dracoJs}` : threeJs).replace(/<\/script>/gi, '<\\/script>');
  const features = resolveViewportFeatureFlags(options && options.features);
  const authoringCss = features.studioAuthoringTools ? `${getViewportAuthoringToolsCss()}\n` : '';
  const authoringToolbar = features.studioAuthoringTools ? `${getViewportAuthoringToolbarHtml()}\n` : '';
  const authoringScript = features.studioAuthoringTools ? getViewportAuthoringToolsScript() : '';

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'self' http://127.0.0.1:* http://localhost:*; worker-src blob:;" />
<title>TesselForge 3D Viewport</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #e4e7ec;
    color: #1f2933;
    font: 12px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  body.dark {
    background: #121211;
    color: #e4e7ec;
  }
  #bar {
    position: fixed;
    top: 0;
    left: 0;
    right: 0;
    min-height: 38px;
    display: flex;
    flex-wrap: nowrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px;
    background: rgba(244,246,249,0.94);
    border-bottom: 1px solid #cbd2d9;
    z-index: 25;
  }
  #bar-controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px 6px;
    flex: 1;
    min-width: 0;
  }
  #btnInspector {
    flex-shrink: 0;
    align-self: flex-start;
  }
  body.dark #bar {
    background: rgba(24,24,22,0.94);
    border-bottom-color: #363632;
  }
  #bar .title {
    color: #7a5c1f;
    font-weight: 700;
    letter-spacing: 0.14em;
    margin-right: auto;
    white-space: nowrap;
  }
  body.dark #bar .title { color: #c5a059; }
  .sep {
    width: 1px;
    height: 18px;
    background: #cbd2d9;
    flex-shrink: 0;
  }
  body.dark .sep { background: #363632; }
  button, label.btn, select {
    background: #ffffff;
    color: #1f2933;
    border: 1px solid #bcccdc;
    padding: 4px 8px;
    font: inherit;
    font-size: 11px;
    cursor: pointer;
    white-space: nowrap;
    flex-shrink: 0;
  }
  body.dark button, body.dark label.btn, body.dark select {
    background: #1e1e1c;
    color: #e4e7ec;
    border-color: #42423d;
  }
  button:hover, label.btn:hover, select:hover, button.active {
    border-color: #9e7828;
    color: #7a5c1f;
  }
  body.dark button:hover, body.dark label.btn:hover, body.dark select:hover, body.dark button.active {
    border-color: #c5a059;
    color: #c5a059;
  }
  #file { display: none; }
  #stage {
    position: fixed;
    inset: 38px 0 0 0;
    display: block;
  }
  #stage canvas {
    display: block;
    width: 100%;
    height: 100%;
  }
  #inspector {
    position: fixed;
    top: 46px;
    right: 10px;
    width: 224px;
    max-height: calc(100vh - 82px);
    overflow-y: auto;
    background: rgba(244,246,249,0.95);
    border: 1px solid #cbd2d9;
    padding: 10px;
    z-index: 20;
    display: flex;
    flex-direction: column;
    gap: 10px;
    font-size: 11px;
  }
  body.dark #inspector {
    background: rgba(24,24,22,0.95);
    border-color: #363632;
  }
  #inspector.hidden { display: none; }
  .sec-title {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.12em;
    color: #7a5c1f;
    text-transform: uppercase;
    border-bottom: 1px solid #cbd2d9;
    padding-bottom: 3px;
    margin-bottom: 6px;
  }
  body.dark .sec-title {
    color: #c5a059;
    border-bottom-color: #363632;
  }
  .ctrl {
    display: flex;
    flex-direction: column;
    gap: 3px;
    margin-bottom: 6px;
  }
  .ctrl label {
    display: flex;
    justify-content: space-between;
    font-size: 11px;
  }
  .ctrl input[type="range"] {
    width: 100%;
    accent-color: #9e7828;
    cursor: pointer;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .row button {
    flex: 1 1 auto;
    text-align: center;
  }
  #hud {
    position: fixed;
    bottom: 8px;
    left: 12px;
    right: 12px;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    justify-content: space-between;
    pointer-events: none;
    color: #4b5563;
    font-size: 11px;
    z-index: 15;
  }
  body.dark #hud { color: #9aa5b1; }
  #hudActions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    pointer-events: auto;
  }
  .tf-attach-btn {
    border: 1px solid rgba(15, 23, 42, 0.22);
    background: rgba(255, 255, 255, 0.9);
    color: #0f172a;
    border-radius: 6px;
    padding: 3px 9px;
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    line-height: 1.4;
  }
  .tf-attach-btn:hover { background: #ffffff; }
  .tf-attach-btn.attached {
    border-color: #22604e;
    background: #22604e;
    color: #f3f1eb;
  }
  body.dark .tf-attach-btn {
    border-color: rgba(255, 255, 255, 0.2);
    background: rgba(24, 28, 34, 0.92);
    color: #e5e7eb;
  }
  body.dark .tf-attach-btn.attached {
    border-color: #8ed5bc;
    background: #22604e;
    color: #f3f1eb;
  }
  #drop {
    position: fixed;
    inset: 38px 0 0 0;
    display: none;
    align-items: center;
    justify-content: center;
    background: rgba(197,160,89,0.12);
    border: 2px dashed #c5a059;
    color: #c5a059;
    font-size: 14px;
    letter-spacing: 0.12em;
    pointer-events: none;
    z-index: 30;
  }
  @media (max-width: 560px) {
    #bar .title { width: 100%; margin-right: 0; font-size: 11px; }
    .sep { display: none; }
    button, label.btn { padding: 3px 7px; font-size: 10px; }
    #inspector { width: calc(100vw - 20px); max-height: 45vh; top: auto; bottom: 28px; }
  }
  #tfDeleteModal {
    position: fixed;
    inset: 0;
    display: none;
    align-items: center;
    justify-content: center;
    background: rgba(15, 23, 42, 0.45);
    backdrop-filter: blur(2px);
    z-index: 9999;
    padding: 16px;
  }
  #tfDeleteModal.open {
    display: flex;
  }
  .tf-modal-card {
    width: 100%;
    max-width: 360px;
    background: #f4f6f9;
    color: #1f2933;
    border: 1px solid #cbd2d9;
    border-radius: 8px;
    padding: 16px;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.25);
  }
  body.dark .tf-modal-card {
    background: #1c1c1a;
    color: #e4e7ec;
    border-color: #3a3a35;
    box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
  }
  .tf-modal-title {
    font-size: 13px;
    font-weight: 700;
    margin-bottom: 8px;
  }
  .tf-modal-desc {
    font-size: 11px;
    line-height: 1.5;
    color: #4b5563;
    margin-bottom: 14px;
    word-break: break-word;
  }
  body.dark .tf-modal-desc {
    color: #9aa5b1;
  }
  .tf-modal-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 6px;
  }
  .tf-btn-export {
    border-color: #c5a059;
    color: #8f6f2e;
  }
  body.dark .tf-btn-export {
    border-color: #c5a059;
    color: #e0bf78;
  }
  .tf-btn-danger {
    background: #dc2626;
    border-color: #b91c1c;
    color: #ffffff;
  }
  .tf-btn-danger:hover {
    background: #b91c1c;
  }
  #tfExportModal {
    position: fixed;
    inset: 0;
    display: none;
    align-items: center;
    justify-content: center;
    background: rgba(15, 23, 42, 0.45);
    backdrop-filter: blur(2px);
    z-index: 9999;
    padding: 16px;
  }
  #tfExportModal.open {
    display: flex;
  }
  .tf-modal-field {
    margin-bottom: 10px;
  }
  .tf-modal-label {
    display: block;
    font-size: 10px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #4b5563;
    margin-bottom: 4px;
  }
  body.dark .tf-modal-label {
    color: #9aa5b1;
  }
  .tf-modal-input {
    width: 100%;
    padding: 6px 8px;
    border-radius: 4px;
    border: 1px solid #cbd2d9;
    background: #ffffff;
    color: #1f2933;
    font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
  }
  body.dark .tf-modal-input {
    background: #121211;
    color: #e4e7ec;
    border-color: #3a3a35;
  }
  .tf-modal-presets {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-bottom: 10px;
  }
  .tf-preset-btn {
    font-size: 10px;
    padding: 2px 7px;
  }
  .tf-btn-primary {
    background: #c5a059;
    border-color: #a6823b;
    color: #121211;
    font-weight: 700;
  }
  .tf-btn-primary:hover {
    background: #b59048;
  }
${authoringCss}</style>
</head>
<body>
<div id="bar">
  <div id="bar-controls">
    <span class="title" style="display:inline-flex;align-items:center;gap:6px;">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
        <polygon points="12 2 21 7 21 17 12 22 3 17 3 7 12 2"/>
        <polyline points="3 7 12 12 21 7"/>
        <line x1="12" y1="12" x2="12" y2="22"/>
      </svg>
      TESSELFORGE STUDIO
    </span>
    <select id="modelSel" aria-label="Select 3D model">
      <option value="">Select model...</option>
    </select>
    <button id="btnDelete" type="button" title="Delete selected asset from 3d-assets/" aria-label="Delete selected model" disabled>Delete</button>
    <label class="btn" for="file" title="Import .GLB, .GLTF, .OBJ, .STL, .PLY, or .URDF">Import</label>
    <input id="file" type="file" accept=".glb,.gltf,.obj,.stl,.ply,.urdf" />
    <button id="btnExport" type="button" title="Export current model">Export</button>
    <span class="sep"></span>
    <button id="btnGrid" type="button" class="active icon-btn" title="Toggle Grid (ON)" aria-label="Toggle 3D Grid" style="display:inline-flex;align-items:center;gap:4px;">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="1"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/></svg>
      <span>Grid</span>
    </button>
    <button id="btnRotate" type="button" class="icon-btn" title="Auto-Rotate (OFF)" aria-label="Toggle Auto-Rotate" style="display:inline-flex;align-items:center;gap:4px;">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><polyline points="21 3 21 8 16 8"/></svg>
      <span>Spin</span>
    </button>
    <button id="btnBg" type="button" class="icon-btn" title="Theme: Light (switch to Dark)" aria-label="Toggle Light or Dark Background" style="display:inline-flex;align-items:center;gap:4px;">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
      <span>Theme</span>
    </button>
    <button id="btnWireframe" type="button" class="icon-btn" title="Toggle Wireframe" aria-label="Toggle Wireframe" style="display:inline-flex;align-items:center;gap:4px;">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
      <span>Wire</span>
    </button>
    <button id="btnReset" type="button" class="icon-btn" title="Reset Camera &amp; Lighting" aria-label="Reset Camera and Lighting" style="display:inline-flex;align-items:center;gap:4px;">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><polyline points="3 3 3 8 8 8"/></svg>
      <span>Reset</span>
    </button>
${authoringToolbar}    <button id="btnCode" type="button" title="Toggle 3D / Code View" aria-label="Toggle Code View">Code</button>
    <button id="btnClay" type="button" title="Toggle PBR Material / Clay Structure View" aria-label="Toggle Clay View">Clay</button>
    <button id="btnLive" type="button" class="active" title="Toggle Live Modeling Sync (ON)" aria-label="Toggle Live Sync">Live</button>
    <button id="btnRender" type="button" title="Render current view as PNG" aria-label="Render PNG Snapshot">Render</button>
  </div>
  <button id="btnInspector" type="button" class="active">Inspector</button>
</div>
<div id="stage"></div>
<pre id="codeView" style="display:none;position:fixed;left:0;right:0;top:38px;bottom:28px;margin:0;padding:16px;overflow:auto;background:#0f1115;color:#d6deeb;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;z-index:20;white-space:pre;"></pre>
<div id="partTooltip" style="display:none;position:fixed;pointer-events:none;z-index:26;padding:3px 7px;background:rgba(15,23,42,0.9);color:#f8fafc;border:1px solid #c5a059;font:11px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:nowrap;"></div>
<div id="partDimsCard" style="display:none;position:fixed;left:12px;top:50px;z-index:24;padding:8px 10px;background:rgba(15,23,42,0.92);color:#f8fafc;border:1px solid #c5a059;font:11px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;min-width:190px;max-width:280px;">
  <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid #334155;padding-bottom:3px;margin-bottom:5px;">
    <strong id="partDimsName" style="color:#f5c86b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></strong>
    <button id="partDimsClose" type="button" style="padding:0 5px;font-size:10px;background:transparent;color:#cbd5e1;border:1px solid #475569;cursor:pointer;" aria-label="Close part dimensions">x</button>
  </div>
  <div id="partDimsBody"></div>
</div>
<div id="renderModal" style="display:none;position:fixed;left:0;right:0;top:38px;bottom:28px;background:rgba(15,23,42,0.92);z-index:28;align-items:center;justify-content:center;flex-direction:column;gap:10px;padding:16px;">
  <img id="renderImg" alt="Rendered PNG preview" style="max-width:100%;max-height:calc(100% - 48px);border:1px solid #475569;background:#0b1120;" />
  <div style="display:flex;align-items:center;gap:8px;font-size:11px;color:#cbd5e1;">
    <span id="renderMeta"></span>
    <a id="renderDownload" class="btn" style="text-decoration:none;padding:4px 10px;background:#ffffff;color:#1f2933;border:1px solid #bcccdc;">Download PNG</a>
    <button id="renderClose" type="button">Close</button>
  </div>
</div>
<aside id="inspector">
  <div>
    <div class="sec-title">Lighting</div>
    <div class="ctrl">
      <label for="rngExposure"><span>Exposure</span><span id="valExposure">1.0</span></label>
      <input id="rngExposure" type="range" min="0.2" max="2.5" step="0.05" value="1.0" />
    </div>
    <div class="ctrl">
      <label for="rngKey"><span>Key Light</span><span id="valKey">1.8</span></label>
      <input id="rngKey" type="range" min="0" max="4" step="0.1" value="1.8" />
    </div>
  </div>
  <div>
    <div class="sec-title">Camera</div>
    <div class="ctrl">
      <label for="rngFov"><span>Field of View</span><span id="valFov">45deg</span></label>
      <input id="rngFov" type="range" min="20" max="75" step="1" value="45" />
    </div>
    <div class="row">
      <button type="button" data-preset="iso" class="preset">Iso</button>
      <button type="button" data-preset="front" class="preset">Front</button>
      <button type="button" data-preset="top" class="preset">Top</button>
      <button type="button" data-preset="side" class="preset">Side</button>
    </div>
  </div>
  <div>
    <div class="sec-title">Shading</div>
    <div class="row">
      <button type="button" data-shade="solid" class="shade active">Solid</button>
      <button type="button" data-shade="wire" class="shade">Wire</button>
      <button type="button" data-shade="xray" class="shade">X-Ray</button>
      <button type="button" data-shade="flat" class="shade">Flat</button>
    </div>
  </div>
  <div>
    <div class="sec-title">Exploded View</div>
    <div class="ctrl">
      <label for="rngExplode"><span>Explode</span><span id="valExplode">0%</span></label>
      <input id="rngExplode" type="range" min="0" max="100" step="1" value="0" aria-label="Exploded view percentage" />
    </div>
  </div>
  <div>
    <div class="sec-title">Section Plane</div>
    <div class="row" style="margin-bottom:6px;">
      <button type="button" data-sec-axis="off" class="sec-axis active" aria-label="Disable section plane">Off</button>
      <button type="button" data-sec-axis="x" class="sec-axis" aria-label="Section plane X axis">X</button>
      <button type="button" data-sec-axis="y" class="sec-axis" aria-label="Section plane Y axis">Y</button>
      <button type="button" data-sec-axis="z" class="sec-axis" aria-label="Section plane Z axis">Z</button>
    </div>
    <div class="ctrl">
      <label for="rngSection"><span>Offset</span><span id="valSection">Off</span></label>
      <input id="rngSection" type="range" min="-100" max="100" step="1" value="0" disabled aria-label="Section plane offset" />
    </div>
  </div>
  <div id="urdfJointsSection" style="display:none;">
    <div class="sec-title">Joints</div>
    <div id="urdfJointsList" style="display:flex;flex-direction:column;gap:6px;"></div>
  </div>
  <div>
    <div class="sec-title">Inspection</div>
    <div id="globalInspect" style="font-size:11px;line-height:1.5;word-break:break-word;">W: - | H: - | D: -<br/>Tris: - | Parts: -</div>
    <div id="partInspect" style="font-size:11px;line-height:1.5;margin-top:4px;opacity:0.85;word-break:break-word;">Click any part to inspect</div>
  </div>
  <div>
    <div class="sec-title">Scene Tree</div>
    <div id="sceneTree" style="display:flex;flex-direction:column;gap:4px;font-size:11px;max-height:140px;overflow-y:auto;"></div>
  </div>
  <div>
    <div class="sec-title">Model</div>
    <div id="modelMeta" style="font-size:11px;line-height:1.5;word-break:break-word;">Default scene (drop .glb/.gltf/.obj)</div>
  </div>
</aside>
<div id="hud">
  <span id="info">Drag to orbit | Scroll to zoom | Right-drag to pan</span>
  <span id="hudActions">
    <button id="btnAttachChat" type="button" class="tf-attach-btn" title="Pin the active model, selected part, and view state to your next chat message">Attach to Chat</button>
    <button id="btnClearAttach" type="button" class="tf-attach-btn" style="display:none;" title="Remove the pinned viewport context from your next chat message">Clear</button>
  </span>
  <span id="stats">Initializing WebGL...</span>
</div>
<div id="drop">DROP .GLB / .GLTF / .OBJ / .URDF TO INSPECT</div>
<div id="tfDeleteModal" role="dialog" aria-modal="true" aria-labelledby="tfDeleteTitle" aria-describedby="tfDeleteDesc">
  <div class="tf-modal-card">
    <div id="tfDeleteTitle" class="tf-modal-title">Delete 3D Asset</div>
    <p id="tfDeleteDesc" class="tf-modal-desc">Delete this model from 3d-assets/? This cannot be undone.</p>
    <div class="tf-modal-actions">
      <button id="btnDeleteCancel" type="button" aria-label="Cancel delete">Cancel</button>
      <button id="btnDeleteExport" type="button" class="tf-btn-export" aria-label="Export model and delete">Export &amp; Delete</button>
      <button id="btnDeleteConfirm" type="button" class="tf-btn-danger" aria-label="Confirm delete model">Delete</button>
    </div>
  </div>
</div>
<div id="tfExportModal" role="dialog" aria-modal="true" aria-labelledby="tfExportTitle" aria-describedby="tfExportHint">
  <div class="tf-modal-card">
    <div id="tfExportTitle" class="tf-modal-title">Export 3D Model</div>
    <div class="tf-modal-field">
      <label class="tf-modal-label" for="exportFormatSel">Format</label>
      <select id="exportFormatSel" class="tf-modal-input" aria-label="Export format">
        <option value="glb">GLB (Binary glTF)</option>
        <option value="obj">OBJ (Wavefront)</option>
        <option value="stl">STL (Binary Mesh)</option>
      </select>
    </div>
    <div class="tf-modal-field">
      <span class="tf-modal-label">Quick Folder</span>
      <div class="tf-modal-presets">
        <button type="button" class="tf-preset-btn" data-export-preset="downloads">Downloads</button>
        <button type="button" class="tf-preset-btn" data-export-preset="desktop">Desktop</button>
        <button type="button" class="tf-preset-btn" data-export-preset="assets">3d-assets</button>
      </div>
    </div>
    <div class="tf-modal-field">
      <label class="tf-modal-label" for="exportPathInput">Destination Path</label>
      <input id="exportPathInput" class="tf-modal-input" type="text" placeholder="~/Downloads/model.glb" aria-label="Export destination path" />
    </div>
    <p id="tfExportHint" class="tf-modal-desc">Supports ~/Downloads, ~/Desktop, absolute paths, or filenames in 3d-assets/.</p>
    <div class="tf-modal-actions">
      <button id="btnExportCancel" type="button" aria-label="Cancel export">Cancel</button>
      <button id="btnExportConfirm" type="button" class="tf-btn-primary" aria-label="Confirm export">Export</button>
    </div>
  </div>
</div>
${safeThreeJs ? `<script>\n${safeThreeJs}\n</script>` : ''}
<script>
(function () {
  var stage = document.getElementById('stage');
  var statsEl = document.getElementById('stats');
  var modelMeta = document.getElementById('modelMeta');
  var sceneTreeEl = document.getElementById('sceneTree');
  var dropEl = document.getElementById('drop');
  var fileEl = document.getElementById('file');
  var modelSel = document.getElementById('modelSel');
  var inspector = document.getElementById('inspector');
  var btnBg = document.getElementById('btnBg');
  var btnGrid = document.getElementById('btnGrid');
  var btnRotate = document.getElementById('btnRotate');
  var btnInspector = document.getElementById('btnInspector');
  var btnExport = document.getElementById('btnExport');
  var btnReset = document.getElementById('btnReset');
  var btnWireframe = document.getElementById('btnWireframe');
  var rngExposure = document.getElementById('rngExposure');
  var rngKey = document.getElementById('rngKey');
  var rngFov = document.getElementById('rngFov');
  var valExposure = document.getElementById('valExposure');
  var valKey = document.getElementById('valKey');
  var valFov = document.getElementById('valFov');
  var rngExplode = document.getElementById('rngExplode');
  var valExplode = document.getElementById('valExplode');
  var rngSection = document.getElementById('rngSection');
  var valSection = document.getElementById('valSection');
  var urdfJointsSectionEl = document.getElementById('urdfJointsSection');
  var urdfJointsListEl = document.getElementById('urdfJointsList');

  if (window.innerWidth < 600) {
    inspector.classList.add('hidden');
    btnInspector.classList.remove('active');
  }

  var THREE = window.THREE;
  if (!THREE) {
    statsEl.textContent = '[ERROR] three.bundle.js failed to load';
    return;
  }

  var vscodeApi = null;
  try {
    if (typeof acquireVsCodeApi === 'function') {
      vscodeApi = acquireVsCodeApi();
    }
  } catch (e) {}
  var isVsCodeHost = !!(vscodeApi && typeof vscodeApi.postMessage === 'function');
  function postToVsCodeHost(msg) {
    if (!isVsCodeHost) return;
    try { vscodeApi.postMessage(msg); } catch (e) {}
  }

  var darkBg = false;
  var showGrid = true;
  var autoRotate = false;
  var currentObject = null;

  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe4e7ec);

  var width = stage.clientWidth || window.innerWidth;
  var height = stage.clientHeight || Math.max(100, window.innerHeight - 38);

  var camera = new THREE.PerspectiveCamera(45, width / height, 0.01, 1000);
  camera.position.set(4, 3, 5);

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  } catch (err) {
    statsEl.textContent = '[ERROR] WebGL unavailable: ' + err.message;
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.localClippingEnabled = true;
  stage.appendChild(renderer.domElement);

  // Lightweight procedural studio IBL via PMREMGenerator (zero external deps)
  try {
    if (THREE.PMREMGenerator) {
      var pmrem = new THREE.PMREMGenerator(renderer);
      if (typeof pmrem.compileEquirectangularShader === 'function') {
        pmrem.compileEquirectangularShader();
      }
      var envScene = new THREE.Scene();
      envScene.background = new THREE.Color(0x3a3f47);
      var envDisposables = [];
      function addStudioPanel(w, h, colorHex, intensity, pos) {
        var pGeo = new THREE.PlaneGeometry(w, h);
        var pMat = new THREE.MeshBasicMaterial({
          color: new THREE.Color(colorHex).multiplyScalar(intensity),
          side: THREE.DoubleSide
        });
        var pMesh = new THREE.Mesh(pGeo, pMat);
        pMesh.position.set(pos[0], pos[1], pos[2]);
        pMesh.lookAt(0, 0, 0);
        envScene.add(pMesh);
        envDisposables.push(pGeo, pMat);
      }
      // 3 soft studio panels: key, cool fill, warm rim
      addStudioPanel(14, 10, 0xfff8ee, 2.2, [8, 10, 9]);
      addStudioPanel(12, 9, 0xdbeafe, 1.4, [-10, 5, -4]);
      addStudioPanel(12, 6, 0xffe4c4, 1.6, [0, 4, -11]);
      var envRT = pmrem.fromScene(envScene, 0.04);
      scene.environment = envRT.texture;
      for (var ei = 0; ei < envDisposables.length; ei++) {
        envDisposables[ei].dispose();
      }
      if (typeof envScene.clear === 'function') envScene.clear();
      pmrem.dispose();
    }
  } catch (envErr) {
    // Gracefully skip studio IBL if WebGL lacks support
  }

  var controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotate = autoRotate;
  controls.autoRotateSpeed = 1.2;

  var hemiLight = new THREE.HemisphereLight(0xffffff, 0x6b7280, 1.1);
  scene.add(hemiLight);
  var keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
  keyLight.position.set(6, 10, 7);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);
  var fillLight = new THREE.DirectionalLight(0xdbeafe, 0.7);
  fillLight.position.set(-6, 4, -5);
  scene.add(fillLight);

  var shadowFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.ShadowMaterial({ opacity: 0.18 })
  );
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.position.y = -0.001;
  shadowFloor.receiveShadow = true;
  scene.add(shadowFloor);

  var grid = new THREE.GridHelper(10, 20, 0x8b95a5, 0xc3cbd6);
  scene.add(grid);
  var axes = new THREE.AxesHelper(1.5);
  scene.add(axes);

  // Clean default sample box so the 3D perspective is immediately visible
  var sampleGeo = new THREE.BoxGeometry(1.6, 0.8, 1.0);
  var sampleMat = new THREE.MeshStandardMaterial({ color: 0x8d939c, metalness: 0.65, roughness: 0.35 });
  currentObject = new THREE.Mesh(sampleGeo, sampleMat);
  currentObject.position.y = 0.4;
  scene.add(currentObject);
  statsEl.textContent = '[OK] WebGL 3D ready';

  var currentCameraPreset = 'iso';
  var selectedPartId = null;
  var lastViewportCmdSeq = 0;
  var hostWireframeEnabled = false;

  function frameObject(obj, preset) {
    if (preset) currentCameraPreset = preset;
    var box = new THREE.Box3().setFromObject(obj);
    var size = box.getSize(new THREE.Vector3());
    var center = box.getCenter(new THREE.Vector3());
    var maxDim = Math.max(size.x, size.y, size.z, 0.1);
    var dist = maxDim * 1.45;
    controls.target.copy(center);
    if (preset === 'front') {
      camera.position.set(center.x, center.y, center.z + dist);
    } else if (preset === 'top') {
      camera.position.set(center.x, center.y + dist, center.z + 0.001);
    } else if (preset === 'side') {
      camera.position.set(center.x + dist, center.y, center.z);
    } else {
      camera.position.set(center.x + dist * 0.75, center.y + dist * 0.55, center.z + dist * 0.85);
    }
    camera.near = Math.max(0.001, maxDim / 500);
    camera.far = Math.max(100, maxDim * 50);
    camera.updateProjectionMatrix();
    controls.update();
  }

  var globalInspectEl = document.getElementById('globalInspect');
  var partInspectEl = document.getElementById('partInspect');
  var raycaster = new THREE.Raycaster();
  var pointer = new THREE.Vector2();
  var activeShade = 'solid';

  function countStats(obj) {
    var tris = 0, parts = 0;
    obj.traverse(function (c) {
      if (c.isMesh && c.geometry) {
        parts++;
        if (c.geometry.index) {
          tris += Math.floor(c.geometry.index.count / 3);
        } else if (c.geometry.attributes && c.geometry.attributes.position) {
          tris += Math.floor(c.geometry.attributes.position.count / 3);
        }
      }
    });
    return { tris: tris, parts: parts };
  }

  function updateInspection(obj) {
    if (!obj || !globalInspectEl) return;
    var box = new THREE.Box3().setFromObject(obj);
    var size = box.getSize(new THREE.Vector3());
    var st = countStats(obj);
    globalInspectEl.innerHTML =
      'W: ' + size.x.toFixed(2) + ' | H: ' + size.y.toFixed(2) + ' | D: ' + size.z.toFixed(2) +
      '<br/>Tris: ' + st.tris + ' | Parts: ' + st.parts;
    if (partInspectEl) partInspectEl.textContent = 'Click any part to inspect';
  }

  function applyShadingMode(mode) {
    activeShade = mode;
    if (!currentObject) return;
    currentObject.traverse(function (c) {
      if (!c.isMesh || !c.material) return;
      var mats = Array.isArray(c.material) ? c.material : [c.material];
      mats.forEach(function (m) {
        if (m.userData.__origOpacity === undefined) {
          m.userData.__origOpacity = m.opacity;
          m.userData.__origTransparent = m.transparent;
        }
        m.wireframe = (mode === 'wire');
        m.flatShading = (mode === 'flat');
        if (mode === 'xray') {
          m.transparent = true;
          m.opacity = 0.35;
          m.depthWrite = false;
        } else {
          m.transparent = m.userData.__origTransparent;
          m.opacity = m.userData.__origOpacity;
          m.depthWrite = true;
        }
        m.needsUpdate = true;
      });
    });
  }

  document.querySelectorAll('.shade').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var mode = btn.getAttribute('data-shade') || 'solid';
      applyShadingMode(mode);
      document.querySelectorAll('.shade').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-shade') === mode);
      });
    });
  });

  function syncWireframeButton() {
    if (!btnWireframe) return;
    btnWireframe.classList.toggle('active', hostWireframeEnabled);
    btnWireframe.setAttribute('title', hostWireframeEnabled ? 'Toggle Wireframe (ON)' : 'Toggle Wireframe');
  }

  function reportViewportOverride(action) {
    var state = typeof getViewportState === 'function' ? getViewportState() : {};
    var payload = {
      type: 'viewportOverride',
      action: action,
      wireframe: hostWireframeEnabled,
      cameraPreset: currentCameraPreset,
      viewportState: state
    };
    if (isVsCodeHost) {
      postToVsCodeHost(payload);
      return;
    }
    if (window.parent && window.parent !== window && typeof window.parent.postMessage === 'function') {
      try {
        window.parent.postMessage({
          jsonrpc: '2.0',
          method: 'ui/notifications/viewport-state',
          params: payload
        }, '*');
      } catch (e) {}
    }
  }

  function applyHostWireframe() {
    if (currentObject) {
      if (hostWireframeEnabled) {
        currentObject.traverse(function (c) {
          if (!c.isMesh || !c.material) return;
          var mats = Array.isArray(c.material) ? c.material : [c.material];
          mats.forEach(function (mat) {
            mat.wireframe = true;
            mat.needsUpdate = true;
          });
        });
      } else {
        applyShadingMode(activeShade);
      }
    }
    syncWireframeButton();
  }

  function setHostWireframe(enabled, reportManual) {
    if (typeof enabled === 'boolean') {
      hostWireframeEnabled = enabled;
    } else {
      hostWireframeEnabled = !hostWireframeEnabled;
    }
    applyHostWireframe();
    if (reportManual) reportViewportOverride('wireframe');
  }

  // Exploded View state & helpers
  var explodePct = 0;
  function resetExplodedView() {
    explodePct = 0;
    if (rngExplode) rngExplode.value = '0';
    if (valExplode) valExplode.textContent = '0%';
    if (!currentObject) return;
    currentObject.traverse(function (c) {
      if (c.isMesh && c.userData.__origExplodePos) {
        c.position.copy(c.userData.__origExplodePos);
      }
    });
  }

  function applyExplodedView(pct) {
    explodePct = Math.max(0, Math.min(100, pct));
    if (valExplode) valExplode.textContent = Math.round(explodePct) + '%';
    if (!currentObject) return;
    var meshes = [];
    currentObject.traverse(function (c) {
      if (c.isMesh && c !== currentObject) meshes.push(c);
    });
    if (explodePct === 0) {
      meshes.forEach(function (m) {
        if (m.userData.__origExplodePos) {
          m.position.copy(m.userData.__origExplodePos);
        }
      });
      return;
    }
    if (currentObject.userData.__explodeMaxDim === undefined) {
      currentObject.updateMatrixWorld(true);
      var rootBox = new THREE.Box3().setFromObject(currentObject);
      var rootCenter = rootBox.getCenter(new THREE.Vector3());
      var rootSize = rootBox.getSize(new THREE.Vector3());
      currentObject.userData.__explodeMaxDim = Math.max(rootSize.x, rootSize.y, rootSize.z, 0.1);
      meshes.forEach(function (m) {
        if (!m.userData.__origExplodePos) {
          m.userData.__origExplodePos = m.position.clone();
        }
        var mBox = new THREE.Box3().setFromObject(m);
        var mCenter = mBox.getCenter(new THREE.Vector3());
        var dir = mCenter.sub(rootCenter);
        if (dir.lengthSq() < 1e-6) {
          m.userData.__explodeDir = new THREE.Vector3(0, 0, 0);
        } else {
          dir.normalize();
          var localDir = dir.clone();
          if (m.parent) {
            var parentOrigin = new THREE.Vector3().setFromMatrixPosition(m.parent.matrixWorld);
            var invParent = new THREE.Matrix4().copy(m.parent.matrixWorld).invert();
            var v0 = parentOrigin.clone().applyMatrix4(invParent);
            var v1 = parentOrigin.clone().add(dir).applyMatrix4(invParent);
            localDir.copy(v1).sub(v0);
          }
          m.userData.__explodeDir = localDir;
        }
      });
    }
    var offset = (explodePct / 100) * currentObject.userData.__explodeMaxDim * 1.15;
    meshes.forEach(function (m) {
      if (m.userData.__origExplodePos && m.userData.__explodeDir) {
        m.position.copy(m.userData.__origExplodePos).addScaledVector(m.userData.__explodeDir, offset);
      }
    });
    clearPartSelection();
  }

  if (rngExplode) {
    rngExplode.addEventListener('input', function () {
      applyExplodedView(parseFloat(rngExplode.value) || 0);
    });
  }

  // Section Plane state & helpers
  var sectionPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  var sectionAxis = 'off';
  var sectionOffsetPct = 0;

  function setMaterialClipping(mat, active) {
    if (!mat) return;
    var mats = Array.isArray(mat) ? mat : [mat];
    for (var mi = 0; mi < mats.length; mi++) {
      var m = mats[mi];
      if (!m) continue;
      var hasPlane = Array.isArray(m.clippingPlanes) && m.clippingPlanes.length === 1 && m.clippingPlanes[0] === sectionPlane;
      if (active && !hasPlane) {
        m.clippingPlanes = [sectionPlane];
        m.clipShadows = true;
        m.needsUpdate = true;
      } else if (!active && m.clippingPlanes && m.clippingPlanes.length > 0) {
        m.clippingPlanes = null;
        m.clipShadows = false;
        m.needsUpdate = true;
      }
    }
  }

  function applySectionPlaneToObject(obj, active) {
    if (!obj) return;
    obj.traverse(function (c) {
      if (!c.isMesh) return;
      setMaterialClipping(c.material, active);
      if (c.userData && c.userData.__origMat) {
        setMaterialClipping(c.userData.__origMat, active);
      }
    });
    if (typeof clayMaterial !== 'undefined') {
      setMaterialClipping(clayMaterial, active);
    }
  }

  function updateSectionPlane() {
    var active = sectionAxis !== 'off';
    document.querySelectorAll('.sec-axis').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-sec-axis') === sectionAxis);
    });
    if (rngSection) {
      rngSection.disabled = !active;
      rngSection.value = String(sectionOffsetPct);
    }
    if (!active) {
      if (valSection) valSection.textContent = 'Off';
      applySectionPlaneToObject(currentObject, false);
      return;
    }
    if (valSection) valSection.textContent = sectionAxis.toUpperCase() + ' ' + Math.round(sectionOffsetPct) + '%';
    if (!currentObject) return;
    var box = new THREE.Box3().setFromObject(currentObject);
    var center = box.getCenter(new THREE.Vector3());
    var size = box.getSize(new THREE.Vector3());
    var t = sectionOffsetPct / 100;
    if (sectionAxis === 'x') {
      var px = center.x + t * Math.max(size.x, 0.1) * 0.55;
      sectionPlane.set(new THREE.Vector3(-1, 0, 0), px);
    } else if (sectionAxis === 'y') {
      var py = center.y + t * Math.max(size.y, 0.1) * 0.55;
      sectionPlane.set(new THREE.Vector3(0, -1, 0), py);
    } else if (sectionAxis === 'z') {
      var pz = center.z + t * Math.max(size.z, 0.1) * 0.55;
      sectionPlane.set(new THREE.Vector3(0, 0, -1), pz);
    }
    applySectionPlaneToObject(currentObject, true);
  }

  function resetSectionPlane() {
    sectionAxis = 'off';
    sectionOffsetPct = 0;
    updateSectionPlane();
  }

  document.querySelectorAll('.sec-axis').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var axis = btn.getAttribute('data-sec-axis') || 'off';
      sectionAxis = axis;
      if (axis === 'off') sectionOffsetPct = 0;
      updateSectionPlane();
    });
  });

  if (rngSection) {
    rngSection.addEventListener('input', function () {
      sectionOffsetPct = parseFloat(rngSection.value) || 0;
      updateSectionPlane();
    });
  }

  var partTooltipEl = document.getElementById('partTooltip');
  var partDimsCardEl = document.getElementById('partDimsCard');
  var partDimsNameEl = document.getElementById('partDimsName');
  var partDimsBodyEl = document.getElementById('partDimsBody');
  var partDimsCloseEl = document.getElementById('partDimsClose');
  var activePartHelper = null;
  var ptrDownX = 0;
  var ptrDownY = 0;

  function clearPartSelection() {
    selectedPartId = null;
    if (partDimsCardEl) partDimsCardEl.style.display = 'none';
    if (activePartHelper) {
      scene.remove(activePartHelper);
      if (activePartHelper.geometry) activePartHelper.geometry.dispose();
      if (activePartHelper.material) activePartHelper.material.dispose();
      activePartHelper = null;
    }
  }
  if (partDimsCloseEl) {
    partDimsCloseEl.addEventListener('click', clearPartSelection);
  }

  function getHitInfo(e) {
    if (!currentObject) return null;
    var rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    var hits = raycaster.intersectObject(currentObject, true);
    return hits.length > 0 ? hits[0] : null;
  }

  function getHitMesh(e) {
    var hit = getHitInfo(e);
    return hit ? hit.object : null;
  }

  renderer.domElement.addEventListener('pointermove', function (e) {
    if (!partTooltipEl) return;
    if (e.buttons !== 0) {
      partTooltipEl.style.display = 'none';
      return;
    }
    var hit = getHitMesh(e);
    if (hit) {
      var label = hit.name || (hit.parent && hit.parent !== currentObject && hit.parent.name) || 'Unnamed Mesh';
      partTooltipEl.textContent = label;
      partTooltipEl.style.left = Math.min(window.innerWidth - 160, e.clientX + 12) + 'px';
      partTooltipEl.style.top = Math.max(42, e.clientY - 26) + 'px';
      partTooltipEl.style.display = 'block';
      renderer.domElement.style.cursor = 'pointer';
    } else {
      partTooltipEl.style.display = 'none';
      renderer.domElement.style.cursor = 'grab';
    }
  });
  renderer.domElement.addEventListener('pointerleave', function () {
    if (partTooltipEl) partTooltipEl.style.display = 'none';
  });

  renderer.domElement.addEventListener('pointerdown', function (e) {
    ptrDownX = e.clientX;
    ptrDownY = e.clientY;
  });

  renderer.domElement.addEventListener('pointerup', function (e) {
    if (!currentObject || e.button !== 0) return;
    if (Math.hypot(e.clientX - ptrDownX, e.clientY - ptrDownY) > 5) return;
    var hit = getHitInfo(e);
    if (!hit || !hit.object) {
      clearPartSelection();
      return;
    }
    var m = hit.object;
    var b = new THREE.Box3().setFromObject(m);
    var s = b.getSize(new THREE.Vector3());
    var c = b.getCenter(new THREE.Vector3());
    var name = m.name || (m.parent && m.parent !== currentObject && m.parent.name) || 'Unnamed Mesh';
    var partId = m.name || m.uuid || name;
    selectedPartId = partId;
    if (partDimsNameEl && partDimsBodyEl && partDimsCardEl) {
      partDimsNameEl.textContent = name;
      partDimsBodyEl.innerHTML =
        '<div>W: ' + s.x.toFixed(3) + ' | H: ' + s.y.toFixed(3) + ' | D: ' + s.z.toFixed(3) + '</div>' +
        '<div style="color:#94a3b8;font-size:10px;margin-top:2px;">Center: (' + c.x.toFixed(2) + ', ' + c.y.toFixed(2) + ', ' + c.z.toFixed(2) + ')</div>';
      partDimsCardEl.style.display = 'block';
    }
    if (activePartHelper) {
      scene.remove(activePartHelper);
      if (activePartHelper.geometry) activePartHelper.geometry.dispose();
      if (activePartHelper.material) activePartHelper.material.dispose();
    }
    activePartHelper = new THREE.Box3Helper(b, 0xc5a059);
    scene.add(activePartHelper);
    if (partInspectEl) {
      partInspectEl.textContent = '';
      var strongEl = document.createElement('strong');
      strongEl.textContent = 'Part:';
      partInspectEl.appendChild(strongEl);
      partInspectEl.appendChild(document.createTextNode(' ' + name));
      partInspectEl.appendChild(document.createElement('br'));
      partInspectEl.appendChild(document.createTextNode('W: ' + s.x.toFixed(2) + ' | H: ' + s.y.toFixed(2) + ' | D: ' + s.z.toFixed(2)));
    }
    if (!isStandaloneWeb && !isVsCodeHost && typeof window.__tfRequestTool === 'function') {
      var pt = [
        Math.round(hit.point.x * 10000) / 10000,
        Math.round(hit.point.y * 10000) / 10000,
        Math.round(hit.point.z * 10000) / 10000
      ];
      var normalArr;
      if (hit.face && hit.face.normal) {
        var nMat = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
        var wn = hit.face.normal.clone().applyMatrix3(nMat).normalize();
        normalArr = [
          Math.round(wn.x * 10000) / 10000,
          Math.round(wn.y * 10000) / 10000,
          Math.round(wn.z * 10000) / 10000
        ];
      }
      var pickPayload = { point: pt, partId: partId, label: name };
      if (normalArr) pickPayload.normal = normalArr;
      window.__tfRequestTool('tesselforge_record_pick', pickPayload);
    }
  });

  function refreshSceneTree() {
    if (!sceneTreeEl || !currentObject) return;
    sceneTreeEl.innerHTML = '';
    var idx = 0;
    currentObject.traverse(function (node) {
      if (!node.isMesh && !node.isGroup) return;
      if (node === currentObject && node.isGroup && node.children.length > 0) return;
      idx += 1;
      var row = document.createElement('label');
      row.style.cssText = 'display:flex;align-items:center;gap:6px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = node.visible !== false;
      cb.addEventListener('change', function () {
        node.visible = cb.checked;
      });
      var span = document.createElement('span');
      span.textContent = (node.isGroup ? '[G] ' : '[M] ') + (node.name || (node.isGroup ? 'group_' + idx : 'part_' + idx));
      row.appendChild(cb);
      row.appendChild(span);
      sceneTreeEl.appendChild(row);
    });
    if (idx === 0) {
      sceneTreeEl.textContent = 'Empty scene';
    }
  }

  var activeUrdfMeshMap = null;

  function clearUrdfJoints() {
    if (urdfJointsListEl) urdfJointsListEl.innerHTML = '';
    if (urdfJointsSectionEl) urdfJointsSectionEl.style.display = 'none';
  }

  function parseUrdfMimicMap(xmlText) {
    var mimicMap = {};
    var mimickedBy = {};
    try {
      var doc = new DOMParser().parseFromString(xmlText, 'application/xml');
      var jointEls = doc.getElementsByTagName('joint');
      for (var i = 0; i < jointEls.length; i++) {
        var je = jointEls[i];
        var childName = je.getAttribute('name');
        if (!childName) continue;
        var mimicEls = je.getElementsByTagName('mimic');
        if (!mimicEls || !mimicEls.length) continue;
        var me = mimicEls[0];
        var parentName = me.getAttribute('joint');
        if (!parentName) continue;
        var mult = parseFloat(me.getAttribute('multiplier'));
        var off = parseFloat(me.getAttribute('offset'));
        if (!isFinite(mult)) mult = 1;
        if (!isFinite(off)) off = 0;
        if (!mimicMap[parentName]) mimicMap[parentName] = [];
        mimicMap[parentName].push({ child: childName, multiplier: mult, offset: off });
        mimickedBy[childName] = parentName;
      }
    } catch (e) {}
    return { mimicMap: mimicMap, mimickedBy: mimickedBy };
  }

  function applyJointWithMimic(robot, jointName, value, visited) {
    if (!robot || typeof robot.setJointValue !== 'function') return;
    if (!visited) visited = {};
    if (visited[jointName]) return;
    visited[jointName] = true;
    robot.setJointValue(jointName, value);
    var mMap = robot.userData && robot.userData.__mimicMap;
    var dependents = mMap && mMap[jointName];
    if (!dependents || !dependents.length) return;
    for (var i = 0; i < dependents.length; i++) {
      var dep = dependents[i];
      var nextVal = value * dep.multiplier + dep.offset;
      applyJointWithMimic(robot, dep.child, nextVal, visited);
    }
  }

  function populateUrdfJoints(robot) {
    clearUrdfJoints();
    if (!robot || !robot.joints || !urdfJointsListEl || !urdfJointsSectionEl) return;
    var movableTypes = { revolute: true, continuous: true, prismatic: true };
    var mimickedBy = (robot.userData && robot.userData.__mimickedBy) || {};
    var mimicMap = (robot.userData && robot.userData.__mimicMap) || {};
    var names = Object.keys(robot.joints);
    var added = 0;
    for (var i = 0; i < names.length; i++) {
      (function (jName) {
        var joint = robot.joints[jName];
        if (!joint || !movableTypes[joint.jointType]) return;
        if (mimickedBy[jName]) return;
        var deps = mimicMap[jName] || [];
        var isPrismatic = joint.jointType === 'prismatic';
        var isContinuous = joint.jointType === 'continuous';
        var lower = -Math.PI;
        var upper = Math.PI;
        if (isPrismatic) {
          lower = (joint.limit && isFinite(joint.limit.lower)) ? joint.limit.lower : -1;
          upper = (joint.limit && isFinite(joint.limit.upper) && joint.limit.upper > lower) ? joint.limit.upper : (lower + 1);
        } else if (!isContinuous) {
          lower = (joint.limit && isFinite(joint.limit.lower)) ? joint.limit.lower : -Math.PI;
          upper = (joint.limit && isFinite(joint.limit.upper) && joint.limit.upper > lower) ? joint.limit.upper : (lower + Math.PI);
        }
        var step = isContinuous ? 0.01 : Math.max(0.001, (upper - lower) / 200);
        var cur = 0;
        if (typeof joint.angle === 'number' && isFinite(joint.angle)) {
          cur = joint.angle;
        } else if (Array.isArray(joint.jointValue) && typeof joint.jointValue[0] === 'number' && isFinite(joint.jointValue[0])) {
          cur = joint.jointValue[0];
        }
        if (cur < lower) cur = lower;
        if (cur > upper) cur = upper;
        var unit = isPrismatic ? ' m' : ' rad';

        var ctrl = document.createElement('div');
        ctrl.className = 'ctrl';
        ctrl.style.marginBottom = '2px';

        var lbl = document.createElement('label');
        var nameSpan = document.createElement('span');
        nameSpan.textContent = deps.length > 0 ? (jName + ' [+' + deps.length + ']') : jName;
        if (deps.length > 0) {
          nameSpan.title = 'Coupled mimic joint(s): ' + deps.map(function (d) { return d.child; }).join(', ');
        }
        nameSpan.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:128px;';
        var valSpan = document.createElement('span');
        valSpan.textContent = cur.toFixed(2) + unit;
        lbl.appendChild(nameSpan);
        lbl.appendChild(valSpan);

        var rng = document.createElement('input');
        rng.type = 'range';
        rng.min = String(lower);
        rng.max = String(upper);
        rng.step = String(step);
        rng.value = String(cur);
        rng.setAttribute('aria-label', 'Joint ' + jName);
        rng.setAttribute('data-joint-name', jName);
        rng.setAttribute('data-joint-unit', unit);
        rng.addEventListener('input', function () {
          var v = parseFloat(rng.value);
          valSpan.textContent = v.toFixed(2) + unit;
          applyJointWithMimic(robot, jName, v);
        });

        ctrl.appendChild(lbl);
        ctrl.appendChild(rng);
        urdfJointsListEl.appendChild(ctrl);
        added++;
      })(names[i]);
    }
    if (added > 0) {
      urdfJointsSectionEl.style.display = 'block';
    }
  }

  function getCurrentJointValues() {
    var out = {};
    if (!currentObject || !currentObject.isURDFRobot || !currentObject.joints) return out;
    var movableTypes = { revolute: true, continuous: true, prismatic: true };
    var names = Object.keys(currentObject.joints);
    for (var i = 0; i < names.length; i++) {
      var jName = names[i];
      var joint = currentObject.joints[jName];
      if (!joint || !movableTypes[joint.jointType]) continue;
      if (typeof joint.angle === 'number' && isFinite(joint.angle)) {
        out[jName] = Math.round(joint.angle * 10000) / 10000;
      } else if (Array.isArray(joint.jointValue) && typeof joint.jointValue[0] === 'number' && isFinite(joint.jointValue[0])) {
        out[jName] = Math.round(joint.jointValue[0] * 10000) / 10000;
      }
    }
    return out;
  }

  function getViewportState() {
    return {
      cameraPreset: currentCameraPreset,
      sectionAxis: sectionAxis,
      sectionOffset: sectionOffsetPct,
      explode: explodePct,
      selectedPartId: selectedPartId,
      jointValues: getCurrentJointValues(),
      wireframe: hostWireframeEnabled
    };
  }

  function restoreAllMeshVisibility() {
    if (!currentObject) return;
    currentObject.traverse(function (c) {
      if (c.isMesh || c.isGroup) c.visible = true;
    });
    if (typeof refreshSceneTree === 'function') refreshSceneTree();
  }

  function isolatePartById(partId) {
    if (!currentObject) return;
    if (!partId) {
      selectedPartId = null;
      restoreAllMeshVisibility();
      return;
    }
    var target = String(partId);
    var matchedCount = 0;
    currentObject.traverse(function (c) {
      if (!c.isMesh) return;
      var parentName = (c.parent && c.parent !== currentObject) ? c.parent.name : '';
      var isMatch = (c.name === target || c.uuid === target || (parentName && parentName === target));
      if (isMatch) matchedCount++;
    });
    if (matchedCount === 0) return;
    currentObject.traverse(function (c) {
      if (c.isGroup) {
        c.visible = true;
        return;
      }
      if (!c.isMesh) return;
      var parentName = (c.parent && c.parent !== currentObject) ? c.parent.name : '';
      c.visible = (c.name === target || c.uuid === target || (parentName && parentName === target));
    });
    selectedPartId = target;
    if (typeof refreshSceneTree === 'function') refreshSceneTree();
  }

  function executeViewportCommand(cmd) {
    if (!cmd || typeof cmd !== 'object') return;
    var method = cmd.method;
    var opts = (cmd.options && typeof cmd.options === 'object') ? cmd.options : {};
    if (method === 'set_camera') {
      var preset = String(opts.preset || 'iso');
      if (currentObject) frameObject(currentObject, preset);
      document.querySelectorAll('.preset').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-preset') === preset);
      });
    } else if (method === 'set_section') {
      if (opts.axis === 'off' || opts.axis === 'x' || opts.axis === 'y' || opts.axis === 'z') {
        sectionAxis = opts.axis;
      }
      if (typeof opts.offset === 'number' && isFinite(opts.offset)) {
        sectionOffsetPct = Math.max(-100, Math.min(100, opts.offset));
      } else if (sectionAxis === 'off') {
        sectionOffsetPct = 0;
      }
      updateSectionPlane();
    } else if (method === 'set_explode') {
      var pct = typeof opts.percent === 'number' ? opts.percent : (typeof opts.value === 'number' ? opts.value : 0);
      if (isFinite(pct)) {
        var clamped = Math.max(0, Math.min(100, pct));
        if (rngExplode) rngExplode.value = String(clamped);
        applyExplodedView(clamped);
      }
    } else if (method === 'set_joint') {
      if (currentObject && currentObject.isURDFRobot && opts.name && typeof opts.value === 'number' && isFinite(opts.value)) {
        var jName = String(opts.name);
        applyJointWithMimic(currentObject, jName, opts.value);
        if (urdfJointsListEl) {
          var jInputs = urdfJointsListEl.querySelectorAll('input[data-joint-name]');
          for (var ji = 0; ji < jInputs.length; ji++) {
            if (jInputs[ji].getAttribute('data-joint-name') === jName) {
              jInputs[ji].value = String(opts.value);
              var unitStr = jInputs[ji].getAttribute('data-joint-unit') || '';
              var ctrlDiv = jInputs[ji].parentElement;
              var spans = ctrlDiv ? ctrlDiv.querySelectorAll('label span') : null;
              if (spans && spans.length >= 2) {
                spans[1].textContent = opts.value.toFixed(2) + unitStr;
              }
              break;
            }
          }
        }
      }
    } else if (method === 'isolate_part') {
      isolatePartById(opts.partId || null);
    } else if (method === 'reset_view') {
      resetExplodedView();
      resetSectionPlane();
      restoreAllMeshVisibility();
      clearPartSelection();
      if (currentObject) frameObject(currentObject, 'iso');
      document.querySelectorAll('.preset').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-preset') === 'iso');
      });
    }
  }

  function renderContactSheet(presets) {
    if (!currentObject || !Array.isArray(presets) || presets.length < 2) return;
    var count = Math.min(4, presets.length);
    var cssW = stage.clientWidth || window.innerWidth;
    var cssH = stage.clientHeight || window.innerHeight;
    var cols = 2;
    var rows = count > 2 ? 2 : 1;
    var qw = Math.floor(cssW / cols);
    var qh = Math.floor(cssH / rows);
    var prevAspect = camera.aspect;
    renderer.setScissorTest(true);
    for (var qi = 0; qi < count; qi++) {
      var col = qi % cols;
      var row = Math.floor(qi / cols);
      var qx = col * qw;
      var qy = (rows - 1 - row) * qh;
      renderer.setViewport(qx, qy, qw, qh);
      renderer.setScissor(qx, qy, qw, qh);
      camera.aspect = qw / Math.max(1, qh);
      camera.updateProjectionMatrix();
      frameObject(currentObject, presets[qi]);
      renderer.render(scene, camera);
    }
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, cssW, cssH);
    renderer.setScissor(0, 0, cssW, cssH);
    camera.aspect = prevAspect;
    camera.updateProjectionMatrix();
  }

  function setActiveModel(obj, label) {
    resetExplodedView();
    resetSectionPlane();
    clearPartSelection();
    if (currentObject) {
      scene.remove(currentObject);
    }
    currentObject = obj;
    scene.add(currentObject);
    if (currentObject && currentObject.isURDFRobot) {
      populateUrdfJoints(currentObject);
    } else {
      clearUrdfJoints();
    }
    applyShadingMode(activeShade);
    applyHostWireframe();
    updateInspection(currentObject);
    frameObject(currentObject, window.__TF_HEADLESS_PRESET__ || 'iso');
    statsEl.textContent = '[OK] ' + label;
    modelMeta.textContent = label;
    refreshSceneTree();
    if (window.__TF_HEADLESS_MODEL__) {
      currentObject.traverse(function (ch) {
        if (ch.isMesh) { ch.castShadow = true; ch.receiveShadow = true; }
      });
      var hmPresets = window.__TF_HEADLESS_MODEL__.presets;
      if (Array.isArray(hmPresets) && hmPresets.length >= 2) {
        renderContactSheet(hmPresets);
      } else {
        renderer.render(scene, camera);
      }
      window.__TF_HEADLESS_READY__ = true;
    }
  }

  function inlineGlbTextures(buf) {
    try {
      var dv = new DataView(buf);
      if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546c67) return buf;
      var jsonLen = dv.getUint32(12, true);
      if (dv.getUint32(16, true) !== 0x4e4f534a) return buf;
      var jsonBytes = new Uint8Array(buf, 20, jsonLen);
      var gltf = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes));
      if (!gltf.images || !gltf.images.length || !gltf.bufferViews) return buf;
      var binChunkOff = 20 + jsonLen;
      if (binChunkOff + 8 > buf.byteLength) return buf;
      var binLen = dv.getUint32(binChunkOff, true);
      var binStart = binChunkOff + 8;
      var changed = false;
      for (var i = 0; i < gltf.images.length; i++) {
        var img = gltf.images[i];
        if (!img || img.uri || img.bufferView === undefined) continue;
        var bv = gltf.bufferViews[img.bufferView];
        if (!bv) continue;
        var off = binStart + (bv.byteOffset || 0);
        var slice = new Uint8Array(buf, off, bv.byteLength);
        var binStr = '';
        for (var k = 0; k < slice.length; k += 8192) {
          binStr += String.fromCharCode.apply(null, slice.subarray(k, Math.min(k + 8192, slice.length)));
        }
        img.uri = 'data:' + (img.mimeType || 'image/png') + ';base64,' + btoa(binStr);
        delete img.bufferView;
        delete img.mimeType;
        changed = true;
      }
      if (!changed) return buf;
      var newJsonStr = JSON.stringify(gltf);
      var newJsonBytes = new TextEncoder().encode(newJsonStr);
      var pad = (4 - (newJsonBytes.length % 4)) % 4;
      var paddedJsonLen = newJsonBytes.length + pad;
      var totalLen = 12 + 8 + paddedJsonLen + 8 + binLen;
      var out = new ArrayBuffer(totalLen);
      var odv = new DataView(out);
      var outU8 = new Uint8Array(out);
      odv.setUint32(0, 0x46546c67, true);
      odv.setUint32(4, 2, true);
      odv.setUint32(8, totalLen, true);
      odv.setUint32(12, paddedJsonLen, true);
      odv.setUint32(16, 0x4e4f534a, true);
      outU8.set(newJsonBytes, 20);
      for (var p = 0; p < pad; p++) outU8[20 + newJsonBytes.length + p] = 0x20;
      var newBinOff = 20 + paddedJsonLen;
      odv.setUint32(newBinOff, binLen, true);
      odv.setUint32(newBinOff + 4, 0x004e4942, true);
      outU8.set(new Uint8Array(buf, binStart, binLen), newBinOff + 8);
      return out;
    } catch (e) {
      return buf;
    }
  }

  var tfDracoLoader = null;
  function getInlineDracoLoader() {
    if (tfDracoLoader) return tfDracoLoader;
    var embedded = window.__TF_DRACO__;
    if (!embedded || typeof embedded.createModule !== 'function' || typeof WebAssembly !== 'object') return null;
    var arrayTypes = {
      Float32Array: [Float32Array, 'DT_FLOAT32'],
      Int8Array: [Int8Array, 'DT_INT8'],
      Int16Array: [Int16Array, 'DT_INT16'],
      Int32Array: [Int32Array, 'DT_INT32'],
      Uint8Array: [Uint8Array, 'DT_UINT8'],
      Uint16Array: [Uint16Array, 'DT_UINT16'],
      Uint32Array: [Uint32Array, 'DT_UINT32']
    };
    var modulePending = null;
    function loadModule() {
      if (!modulePending) {
        modulePending = new Promise(function (resolve, reject) {
          embedded.createModule({
            wasmBinary: decodeBase64ToBytes(embedded.wasmBase64).buffer,
            onAbort: function (reason) { reject(new Error('Draco decoder failed to start: ' + reason)); },
            // The module is promise-like, so wrap it before resolving.
            onModuleLoaded: function (draco) { resolve({ draco: draco }); }
          });
        });
      }
      return modulePending;
    }
    function readArray(draco, Ctor, count, fill) {
      var byteLength = count * Ctor.BYTES_PER_ELEMENT;
      var ptr = draco._malloc(byteLength);
      try {
        fill(byteLength, ptr);
        return new Ctor(draco.HEAPF32.buffer, ptr, count).slice();
      } finally {
        draco._free(ptr);
      }
    }
    function decode(draco, buffer, attributeIDs, attributeTypes) {
      var decoder = new draco.Decoder();
      var mesh = new draco.Mesh();
      try {
        var bytes = new Int8Array(buffer);
        if (decoder.GetEncodedGeometryType(bytes) !== draco.TRIANGULAR_MESH) {
          throw new Error('Invalid Draco geometry');
        }
        var status = decoder.DecodeArrayToMesh(bytes, bytes.byteLength, mesh);
        if (!status.ok() || mesh.ptr === 0) {
          throw new Error('Draco decoding failed: ' + status.error_msg());
        }
        var geometry = new THREE.BufferGeometry();
        Object.keys(attributeIDs).forEach(function (attrName) {
          var attribute = decoder.GetAttributeByUniqueId(mesh, attributeIDs[attrName]);
          if (!attribute || attribute.ptr === 0) return;
          var spec = arrayTypes[attributeTypes[attrName]] || arrayTypes.Float32Array;
          var itemSize = attribute.num_components();
          var values = readArray(draco, spec[0], mesh.num_points() * itemSize, function (len, ptr) {
            decoder.GetAttributeDataArrayForAllPoints(mesh, attribute, draco[spec[1]], len, ptr);
          });
          geometry.setAttribute(attrName, new THREE.BufferAttribute(values, itemSize));
        });
        var indices = readArray(draco, Uint32Array, mesh.num_faces() * 3, function (len, ptr) {
          decoder.GetTrianglesUInt32Array(mesh, len, ptr);
        });
        geometry.setIndex(new THREE.BufferAttribute(indices, 1));
        return geometry;
      } finally {
        draco.destroy(mesh);
        draco.destroy(decoder);
      }
    }
    // Implements the subset of DRACOLoader that GLTFLoader calls, without fetch or workers.
    tfDracoLoader = {
      preload: function () {
        loadModule().catch(function () {});
        return tfDracoLoader;
      },
      decodeDracoFile: function (buffer, callback, attributeIDs, attributeTypes, _colorSpace, onError) {
        return loadModule().then(function (mod) {
          return decode(mod.draco, buffer, attributeIDs, attributeTypes);
        }).then(callback).catch(onError);
      }
    };
    return tfDracoLoader;
  }

  function createGltfLoader() {
    var loader = new THREE.GLTFLoader();
    var dracoLoader = getInlineDracoLoader();
    if (dracoLoader && typeof loader.setDRACOLoader === 'function') loader.setDRACOLoader(dracoLoader);
    return loader;
  }

  function hasUsableNormals(geo) {
    var normals = geo.getAttribute('normal');
    if (!normals) return false;
    for (var i = 0; i < normals.array.length; i++) {
      if (normals.array[i] !== 0) return true;
    }
    return false;
  }

  function parseMeshFile(buf, isPly, name) {
    var LoaderCtor = isPly ? THREE.PLYLoader : THREE.STLLoader;
    if (!LoaderCtor) throw new Error((isPly ? 'PLYLoader' : 'STLLoader') + ' is not available in bundle');
    var geo = new LoaderCtor().parse(buf);
    var position = geo.getAttribute('position');
    if (!position || position.count === 0) throw new Error('file contains no vertices');
    var hasColor = !!geo.getAttribute('color');
    var color = hasColor ? 0xffffff : 0x8d939c;
    var obj;
    if (isPly && !geo.index) {
      geo.computeBoundingSphere();
      obj = new THREE.Points(geo, new THREE.PointsMaterial({
        color: color,
        vertexColors: hasColor,
        size: Math.max(geo.boundingSphere.radius * 0.01, 1e-4)
      }));
    } else {
      if (!hasUsableNormals(geo)) geo.computeVertexNormals();
      obj = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: color, vertexColors: hasColor, metalness: 0.6, roughness: 0.4 }));
    }
    obj.name = name;
    return obj;
  }

  function loadModelFile(file) {
    if (!file) return;
    var name = file.name || 'model';
    var lower = name.toLowerCase();
    var kb = Math.max(1, Math.round(file.size / 1024));

    if (lower.endsWith('.glb') || lower.endsWith('.gltf')) {
      statsEl.textContent = 'Parsing ' + name + '...';
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var loader = createGltfLoader();
          var dataToParse = lower.endsWith('.glb') ? inlineGlbTextures(reader.result) : reader.result;
          var origCreateImageBitmap = window.createImageBitmap;
          try {
            window.createImageBitmap = undefined;
            loader.parse(dataToParse, '', function (gltf) {
              var texTotal = 0;
              var texOk = 0;
              gltf.scene.traverse(function (ch) {
                if (!ch.isMesh || !ch.material) return;
                var mats = Array.isArray(ch.material) ? ch.material : [ch.material];
                for (var mi = 0; mi < mats.length; mi++) {
                  var mat = mats[mi];
                  if (mat && mat.map) {
                    texTotal++;
                    if (mat.map.image && (mat.map.image.width > 0 || mat.map.image.complete)) {
                      texOk++;
                    }
                    mat.map.needsUpdate = true;
                    mat.needsUpdate = true;
                  }
                }
              });
              var texNote = texTotal > 0 ? ' | ' + texOk + '/' + texTotal + ' tex' : '';
              setActiveModel(gltf.scene, name + ' (' + kb + ' KB' + texNote + ')');
            }, function (err) {
              statsEl.textContent = '[ERROR] GLTF parse failed: ' + (err && err.message ? err.message : err);
            });
          } finally {
            window.createImageBitmap = origCreateImageBitmap;
          }
        } catch (err) {
          statsEl.textContent = '[ERROR] ' + err.message;
        }
      };
      reader.onerror = function () {
        statsEl.textContent = '[ERROR] Could not read ' + name;
      };
      reader.readAsArrayBuffer(file);
    } else if (lower.endsWith('.obj')) {
      statsEl.textContent = 'Parsing ' + name + '...';
      var textReader = new FileReader();
      textReader.onload = function () {
        try {
          var objLoader = new THREE.OBJLoader();
          var obj = objLoader.parse(String(textReader.result));
          obj.traverse(function (child) {
            if (child.isMesh && !child.material) {
              child.material = new THREE.MeshStandardMaterial({ color: 0x8d939c, metalness: 0.6, roughness: 0.4 });
            }
          });
          setActiveModel(obj, name + ' (' + kb + ' KB)');
        } catch (err) {
          statsEl.textContent = '[ERROR] OBJ parse failed: ' + err.message;
        }
      };
      textReader.readAsText(file);
    } else if (lower.endsWith('.urdf')) {
      statsEl.textContent = 'Parsing ' + name + '...';
      var urdfReader = new FileReader();
      urdfReader.onload = function () {
        try {
          var URDFLoaderCtor = THREE.URDFLoader || window.URDFLoader;
          if (!URDFLoaderCtor) {
            statsEl.textContent = '[ERROR] URDFLoader is not available in bundle';
            return;
          }
          var urdfLoader = new URDFLoaderCtor();
          urdfLoader.parseVisual = true;
          urdfLoader.parseCollision = false;
          urdfLoader.loadMeshCb = function (meshPath, _manager, _material, done) {
            var rawKey = String(meshPath || '');
            if (/^(https?|ftp|data):/i.test(rawKey)) {
              statsEl.textContent = '[WARNING] Remote URDF mesh rejected offline: ' + rawKey;
              done(new THREE.Group());
              return;
            }
            var lookup = activeUrdfMeshMap;
            var entry = null;
            if (lookup && typeof lookup === 'object') {
              var cleaned = rawKey.replace(/^file:\\/\\//i, '').replace(/^\\.\\//, '');
              var baseOnly = cleaned.split('/').pop();
              entry = lookup[rawKey] || lookup[cleaned] || (baseOnly ? lookup[baseOnly] : null);
            }
            if (!entry || !entry.base64) {
              statsEl.textContent = '[WARNING] External URDF mesh skipped offline: ' + rawKey;
              done(new THREE.Group());
              return;
            }
            try {
              var meshBytes = decodeBase64ToBytes(entry.base64);
              var lowerKey = rawKey.toLowerCase();
              var ab = meshBytes.buffer.slice(meshBytes.byteOffset, meshBytes.byteOffset + meshBytes.byteLength);
              if (lowerKey.endsWith('.stl') && THREE.STLLoader) {
                var stlGeo = new THREE.STLLoader().parse(ab);
                if (!stlGeo.getAttribute('normal')) stlGeo.computeVertexNormals();
                var stlMat = _material || new THREE.MeshStandardMaterial({ color: 0xb8bec8, roughness: 0.42, metalness: 0.35 });
                var stlMesh = new THREE.Mesh(stlGeo, stlMat);
                stlMesh.castShadow = true;
                stlMesh.receiveShadow = true;
                done(stlMesh);
                return;
              }
              if (lowerKey.endsWith('.obj') && THREE.OBJLoader) {
                var objText = new TextDecoder('utf-8').decode(meshBytes);
                var objGrp = new THREE.OBJLoader().parse(objText);
                objGrp.traverse(function (ch) {
                  if (ch.isMesh) {
                    if (_material) ch.material = _material;
                    ch.castShadow = true;
                    ch.receiveShadow = true;
                  }
                });
                done(objGrp);
                return;
              }
              if ((lowerKey.endsWith('.glb') || lowerKey.endsWith('.gltf')) && THREE.GLTFLoader) {
                createGltfLoader().parse(ab, '', function (gltf) {
                  done(gltf.scene);
                  if (window.__TF_HEADLESS_MODEL__ && currentObject) {
                    var hmUrdfPresets = window.__TF_HEADLESS_MODEL__.presets;
                    if (Array.isArray(hmUrdfPresets) && hmUrdfPresets.length >= 2) {
                      renderContactSheet(hmUrdfPresets);
                    } else {
                      frameObject(currentObject, window.__TF_HEADLESS_PRESET__ || 'iso');
                      renderer.render(scene, camera);
                    }
                  }
                }, function () {
                  done(new THREE.Group());
                });
                return;
              }
            } catch (meshErr) {
              statsEl.textContent = '[WARNING] Failed to decode local URDF mesh ' + rawKey + ': ' + (meshErr && meshErr.message ? meshErr.message : meshErr);
            }
            done(new THREE.Group());
          };
          var urdfXml = String(urdfReader.result);
          var mimicInfo = parseUrdfMimicMap(urdfXml);
          var robot = urdfLoader.parse(urdfXml);
          // Convert ROS URDF Z-up frame to Three.js Y-up viewport frame
          robot.rotation.x = -Math.PI / 2;
          robot.isURDFRobot = true;
          robot.userData = robot.userData || {};
          robot.userData.__mimicMap = mimicInfo.mimicMap;
          robot.userData.__mimickedBy = mimicInfo.mimickedBy;
          var jointNames = robot.joints ? Object.keys(robot.joints) : [];
          var movableCount = 0;
          for (var ji = 0; ji < jointNames.length; ji++) {
            var jt = robot.joints[jointNames[ji]] && robot.joints[jointNames[ji]].jointType;
            if ((jt === 'revolute' || jt === 'continuous' || jt === 'prismatic') && !mimicInfo.mimickedBy[jointNames[ji]]) movableCount++;
          }
          setActiveModel(robot, name + ' (' + kb + ' KB | ' + movableCount + ' joints)');
        } catch (err) {
          statsEl.textContent = '[ERROR] URDF parse failed: ' + (err && err.message ? err.message : err);
        }
      };
      urdfReader.onerror = function () {
        statsEl.textContent = '[ERROR] Could not read ' + name;
      };
      urdfReader.readAsText(file);
    } else if (lower.endsWith('.stl') || lower.endsWith('.ply')) {
      var isPly = lower.endsWith('.ply');
      statsEl.textContent = 'Parsing ' + name + '...';
      var meshReader = new FileReader();
      meshReader.onload = function () {
        try {
          setActiveModel(parseMeshFile(meshReader.result, isPly, name), name + ' (' + kb + ' KB)');
        } catch (err) {
          statsEl.textContent = '[ERROR] ' + (isPly ? 'PLY' : 'STL') + ' parse failed: ' + (err && err.message ? err.message : err);
        }
      };
      meshReader.onerror = function () {
        statsEl.textContent = '[ERROR] Could not read ' + name;
      };
      meshReader.readAsArrayBuffer(file);
    } else {
      statsEl.textContent = '[WARNING] Unsupported format: ' + name + ' (use .glb, .gltf, .obj, .stl, .ply, or .urdf)';
    }
  }

  fileEl.addEventListener('change', function () {
    if (fileEl.files && fileEl.files[0]) loadModelFile(fileEl.files[0]);
  });

  function buildSampleModel(kind) {
    if (kind === 'cylinder') {
      var cyl = new THREE.Mesh(
        new THREE.CylinderGeometry(0.6, 0.6, 1.4, 32),
        new THREE.MeshStandardMaterial({ color: 0x8d939c, metalness: 0.7, roughness: 0.3 })
      );
      cyl.position.y = 0.7;
      return { obj: cyl, label: 'Sample Cylinder' };
    }
    if (kind === 'chair') {
      var chair = new THREE.Group();
      var wood = new THREE.MeshStandardMaterial({ color: 0x8b5e3c, metalness: 0.08, roughness: 0.58 });
      var seat = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 1.1), wood);
      seat.position.y = 0.92;
      chair.add(seat);
      var legGeo = new THREE.CylinderGeometry(0.045, 0.032, 0.92, 16);
      [[-0.46, -0.46], [0.46, -0.46], [-0.46, 0.46], [0.46, 0.46]].forEach(function (c) {
        var leg = new THREE.Mesh(legGeo, wood);
        leg.position.set(c[0], 0.46, c[1]);
        chair.add(leg);
      });
      var postGeo = new THREE.CylinderGeometry(0.042, 0.042, 1.15, 16);
      [-0.46, 0.46].forEach(function (x) {
        var post = new THREE.Mesh(postGeo, wood);
        post.position.set(x, 1.48, -0.48);
        chair.add(post);
      });
      var slatGeo = new THREE.BoxGeometry(0.96, 0.16, 0.05);
      [1.55, 1.88].forEach(function (y) {
        var slat = new THREE.Mesh(slatGeo, wood);
        slat.position.set(0, y, -0.48);
        chair.add(slat);
      });
      return { obj: chair, label: 'Chair Assembly (sample)' };
    }
    var box = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.8, 1.0),
      new THREE.MeshStandardMaterial({ color: 0x8d939c, metalness: 0.65, roughness: 0.35 })
    );
    box.position.y = 0.4;
    return { obj: box, label: 'Sample Box' };
  }

  var btnDeleteEl = document.getElementById('btnDelete');
  var deleteModalEl = document.getElementById('tfDeleteModal');
  var deleteDescEl = document.getElementById('tfDeleteDesc');
  var btnDeleteCancelEl = document.getElementById('btnDeleteCancel');
  var btnDeleteExportEl = document.getElementById('btnDeleteExport');
  var btnDeleteConfirmEl = document.getElementById('btnDeleteConfirm');
  var exportModalEl = document.getElementById('tfExportModal');
  var exportTitleEl = document.getElementById('tfExportTitle');
  var exportFormatSelEl = document.getElementById('exportFormatSel');
  var exportPathInputEl = document.getElementById('exportPathInput');
  var exportHintEl = document.getElementById('tfExportHint');
  var btnExportCancelEl = document.getElementById('btnExportCancel');
  var btnExportConfirmEl = document.getElementById('btnExportConfirm');
  var pendingDeletePath = '';
  var pendingDeleteLabel = '';
  var pendingDeleteAfterExport = null;

  function getCurrentModelSource() {
    var val = (modelSel && modelSel.value) || '';
    var inputPath = '';
    if (val.indexOf('asset:') === 0) {
      inputPath = val.slice(6);
    } else if (pendingClickedPath) {
      inputPath = pendingClickedPath;
    }
    var rawName = inputPath ? (inputPath.split(/[\\/]/).pop() || 'model') : ((modelMeta && modelMeta.textContent) || 'model');
    if (rawName.indexOf('Default scene') === 0) rawName = 'model';
    var dotIdx = rawName.lastIndexOf('.');
    var stem = dotIdx > 0 ? rawName.slice(0, dotIdx) : rawName;
    var ext = dotIdx > 0 ? rawName.slice(dotIdx + 1).toLowerCase() : '';
    stem = stem.replace(/[^a-zA-Z0-9._-]+/g, '_').replace(/^_+|_+$/g, '') || 'model';
    return { inputPath: inputPath, stem: stem, ext: ext };
  }

  function buildPresetPath(preset, stem, fmt) {
    if (preset === 'desktop') return '~/Desktop/' + stem + '.' + fmt;
    if (preset === 'assets') return '3d-assets/' + stem + '.' + fmt;
    return '~/Downloads/' + stem + '.' + fmt;
  }

  function openExportModal(deleteTarget) {
    var src = getCurrentModelSource();
    if (!currentObject && !src.inputPath) {
      statsEl.textContent = '[WARNING] No model to export';
      return;
    }
    pendingDeleteAfterExport = deleteTarget || null;
    var defaultFmt = src.ext === 'glb' ? 'glb' : (src.ext === 'stl' ? 'stl' : (src.ext === 'obj' ? 'obj' : 'glb'));
    if (exportFormatSelEl) exportFormatSelEl.value = defaultFmt;
    if (exportPathInputEl) exportPathInputEl.value = buildPresetPath('downloads', src.stem, defaultFmt);
    if (exportTitleEl) exportTitleEl.textContent = pendingDeleteAfterExport ? 'Export Before Delete' : 'Export 3D Model';
    if (btnExportConfirmEl) btnExportConfirmEl.textContent = pendingDeleteAfterExport ? 'Export & Delete' : 'Export';
    if (exportHintEl) {
      exportHintEl.textContent = pendingDeleteAfterExport
        ? 'Choose where to save "' + pendingDeleteAfterExport.label + '" before it is deleted.'
        : 'Supports ~/Downloads, ~/Desktop, absolute paths, or filenames in 3d-assets/.';
    }
    if (exportModalEl) exportModalEl.classList.add('open');
    if (exportPathInputEl) {
      exportPathInputEl.focus();
      exportPathInputEl.select();
    }
  }

  function closeExportModal(clearPendingDelete) {
    if (clearPendingDelete !== false) {
      pendingDeleteAfterExport = null;
    }
    if (exportModalEl) {
      exportModalEl.classList.remove('open');
    }
  }

  function openDeleteModal(relPath, label) {
    pendingDeletePath = relPath;
    pendingDeleteLabel = label;
    if (deleteDescEl) {
      deleteDescEl.textContent = 'Delete "' + label + '" from 3d-assets/? This cannot be undone.';
    }
    if (deleteModalEl) {
      deleteModalEl.classList.add('open');
    }
    if (btnDeleteCancelEl) {
      btnDeleteCancelEl.focus();
    }
  }

  function closeDeleteModal() {
    pendingDeletePath = '';
    pendingDeleteLabel = '';
    if (deleteModalEl) {
      deleteModalEl.classList.remove('open');
    }
  }

  function executePendingDelete(exportFirst) {
    var relPath = pendingDeletePath;
    var label = pendingDeleteLabel;
    if (!relPath) {
      closeDeleteModal();
      return;
    }
    closeDeleteModal();
    if (exportFirst) {
      openExportModal({ relPath: relPath, label: label });
      return;
    }
    if (isStandaloneWeb) {
      var group = document.getElementById('tfAssetsOptGroup');
      if (group) {
        var opts = group.querySelectorAll('option');
        for (var i = 0; i < opts.length; i++) {
          if (opts[i].value === 'asset:' + relPath) {
            opts[i].remove();
          }
        }
        group.label = '3d-assets (' + group.children.length + ')';
        if (group.children.length === 0) group.remove();
      }
      if (modelSel) modelSel.value = '';
      if (btnDeleteEl) btnDeleteEl.disabled = true;
      if (currentObject) {
        scene.remove(currentObject);
        currentObject = null;
        if (typeof refreshSceneTree === 'function') refreshSceneTree();
      }
      if (typeof clearPartSelection === 'function') clearPartSelection();
      statsEl.textContent = '[OK] Removed ' + label;
      return;
    }
    statsEl.textContent = '[INFO] Deleting ' + label + '...';
    if (typeof window.__tfRequestTool === 'function') {
      window.__tfRequestTool('tesselforge_delete_asset', { filePath: relPath });
    }
  }

  if (btnDeleteEl) {
    btnDeleteEl.addEventListener('click', function () {
      var val = modelSel.value || '';
      if (val.indexOf('asset:') !== 0) return;
      var relPath = val.slice(6);
      var label = relPath.split('/').pop() || relPath;
      openDeleteModal(relPath, label);
    });
  }
  if (btnDeleteCancelEl) {
    btnDeleteCancelEl.addEventListener('click', closeDeleteModal);
  }
  if (btnDeleteExportEl) {
    btnDeleteExportEl.addEventListener('click', function () {
      executePendingDelete(true);
    });
  }
  if (btnDeleteConfirmEl) {
    btnDeleteConfirmEl.addEventListener('click', function () {
      executePendingDelete(false);
    });
  }
  if (deleteModalEl) {
    deleteModalEl.addEventListener('click', function (ev) {
      if (ev.target === deleteModalEl) closeDeleteModal();
    });
  }
  if (exportFormatSelEl) {
    exportFormatSelEl.addEventListener('change', function () {
      var fmt = exportFormatSelEl.value || 'glb';
      if (!exportPathInputEl) return;
      var cur = exportPathInputEl.value.trim();
      if (!cur) {
        exportPathInputEl.value = buildPresetPath('downloads', getCurrentModelSource().stem, fmt);
        return;
      }
      if (/\.(glb|gltf|obj|stl|ply)$/i.test(cur)) {
        exportPathInputEl.value = cur.replace(/\.(glb|gltf|obj|stl|ply)$/i, '.' + fmt);
      } else {
        exportPathInputEl.value = cur + '.' + fmt;
      }
    });
  }
  document.querySelectorAll('[data-export-preset]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var preset = btn.getAttribute('data-export-preset') || 'downloads';
      var fmt = (exportFormatSelEl && exportFormatSelEl.value) || 'glb';
      if (exportPathInputEl) {
        exportPathInputEl.value = buildPresetPath(preset, getCurrentModelSource().stem, fmt);
        exportPathInputEl.focus();
      }
    });
  });
  if (btnExportCancelEl) {
    btnExportCancelEl.addEventListener('click', function () {
      closeExportModal(true);
    });
  }
  if (exportModalEl) {
    exportModalEl.addEventListener('click', function (ev) {
      if (ev.target === exportModalEl) closeExportModal(true);
    });
  }
  if (btnExportConfirmEl) {
    btnExportConfirmEl.addEventListener('click', function () {
      var fmt = (exportFormatSelEl && exportFormatSelEl.value) || 'glb';
      var outputPath = (exportPathInputEl && exportPathInputEl.value.trim()) || '';
      if (!outputPath) {
        if (exportHintEl) exportHintEl.textContent = '[WARNING] Enter a destination path first.';
        return;
      }
      var src = getCurrentModelSource();
      var payload = { format: fmt, outputPath: outputPath };
      if (pendingDeleteAfterExport && pendingDeleteAfterExport.relPath) {
        payload.inputPath = pendingDeleteAfterExport.relPath;
      } else if (src.inputPath) {
        payload.inputPath = src.inputPath;
      } else {
        var objText = serializeCurrentObjectToObj();
        if (!objText) {
          if (exportHintEl) exportHintEl.textContent = '[WARNING] No mesh geometry available to export.';
          return;
        }
        payload.objContent = objText;
      }
      closeExportModal(false);
      statsEl.textContent = '[INFO] Exporting to ' + outputPath + '...';
      if (typeof window.__tfRequestTool === 'function') {
        window.__tfRequestTool('tesselforge_export_3d', payload);
      }
    });
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      if (exportModalEl && exportModalEl.classList.contains('open')) closeExportModal(true);
      if (deleteModalEl && deleteModalEl.classList.contains('open')) closeDeleteModal();
    }
  });

  modelSel.addEventListener('change', function () {
    closeDeleteModal();
    closeExportModal(true);
    var val = modelSel.value || '';
    if (btnDeleteEl) btnDeleteEl.disabled = val.indexOf('asset:') !== 0;
    if (!val) return;
    if (val.indexOf('asset:') === 0) {
      var relPath = val.slice(6);
      statsEl.textContent = 'Loading ' + relPath + '...';
      if (isStandaloneWeb) {
        fetch('./' + relPath)
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.arrayBuffer();
          })
          .then(function (buf) {
            var fileName = relPath.split('/').pop() || 'model.glb';
            loadModelFile(new File([buf], fileName, { type: 'application/octet-stream' }));
          })
          .catch(function (err) {
            statsEl.textContent = '[ERROR] Failed to load ' + relPath + ': ' + err.message;
          });
        return;
      }
      if (isVsCodeHost) {
        postToVsCodeHost({ type: 'loadWorkspaceAsset', filePath: relPath, relativePath: relPath });
        return;
      }
      if (typeof window.__tfRequestTool === 'function') {
        window.__tfRequestTool('tesselforge_preview_3d', { filePath: relPath });
      }
      return;
    }
    var built = buildSampleModel(val);
    setActiveModel(built.obj, built.label);
  });

  document.querySelectorAll('.preset').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var p = btn.getAttribute('data-preset');
      if (currentObject && p) frameObject(currentObject, p);
      document.querySelectorAll('.preset').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-preset') === p);
      });
    });
  });

  btnGrid.addEventListener('click', function () {
    showGrid = !showGrid;
    grid.visible = showGrid;
    axes.visible = showGrid;
    btnGrid.classList.toggle('active', showGrid);
    btnGrid.setAttribute('title', showGrid ? 'Toggle Grid (ON)' : 'Toggle Grid (OFF)');
  });

  btnBg.addEventListener('click', function () {
    darkBg = !darkBg;
    document.body.classList.toggle('dark', darkBg);
    scene.background = new THREE.Color(darkBg ? 0x121211 : 0xe4e7ec);
    btnBg.setAttribute('title', darkBg ? 'Theme: Dark (switch to Light)' : 'Theme: Light (switch to Dark)');
  });

  btnRotate.addEventListener('click', function () {
    autoRotate = !autoRotate;
    controls.autoRotate = autoRotate;
    btnRotate.classList.toggle('active', autoRotate);
    btnRotate.setAttribute('title', autoRotate ? 'Auto-Rotate (ON)' : 'Auto-Rotate (OFF)');
  });

  btnInspector.addEventListener('click', function () {
    var hidden = inspector.classList.toggle('hidden');
    btnInspector.classList.toggle('active', !hidden);
  });

  rngExposure.addEventListener('input', function () {
    var v = parseFloat(rngExposure.value);
    renderer.toneMappingExposure = v;
    valExposure.textContent = v.toFixed(2);
  });

  rngKey.addEventListener('input', function () {
    var v = parseFloat(rngKey.value);
    keyLight.intensity = v;
    valKey.textContent = v.toFixed(1);
  });

  rngFov.addEventListener('input', function () {
    var v = parseInt(rngFov.value, 10);
    camera.fov = v;
    camera.updateProjectionMatrix();
    valFov.textContent = v + 'deg';
  });

  function serializeCurrentObjectToObj() {
    if (!currentObject) return '';
    var lines = ['# Exported by TesselForge Studio'];
    var vOffset = 1;
    var meshIdx = 0;
    currentObject.updateMatrixWorld(true);
    currentObject.traverse(function (child) {
      if (!child.isMesh || !child.geometry || !child.geometry.attributes.position) return;
      meshIdx += 1;
      lines.push('o ' + (child.name || ('part_' + meshIdx)));
      var pos = child.geometry.attributes.position;
      var v = new THREE.Vector3();
      for (var i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(child.matrixWorld);
        lines.push('v ' + v.x.toFixed(5) + ' ' + v.y.toFixed(5) + ' ' + v.z.toFixed(5));
      }
      var idx = child.geometry.index;
      if (idx) {
        for (var j = 0; j < idx.count; j += 3) {
          lines.push('f ' + (idx.getX(j) + vOffset) + ' ' + (idx.getX(j + 1) + vOffset) + ' ' + (idx.getX(j + 2) + vOffset));
        }
      } else {
        for (var k = 0; k < pos.count; k += 3) {
          lines.push('f ' + (k + vOffset) + ' ' + (k + 1 + vOffset) + ' ' + (k + 2 + vOffset));
        }
      }
      vOffset += pos.count;
    });
    return meshIdx > 0 ? lines.join('\\n') + '\\n' : '';
  }

  btnExport.addEventListener('click', function () {
    openExportModal(null);
  });

  if (btnWireframe) {
    btnWireframe.addEventListener('click', function () {
      setHostWireframe(undefined, true);
    });
  }

  btnReset.addEventListener('click', function () {
    renderer.toneMappingExposure = 1.0;
    keyLight.intensity = 1.8;
    camera.fov = 45;
    camera.updateProjectionMatrix();
    rngExposure.value = '1.0'; valExposure.textContent = '1.0';
    rngKey.value = '1.8'; valKey.textContent = '1.8';
    rngFov.value = '45'; valFov.textContent = '45deg';
    resetExplodedView();
    resetSectionPlane();
    if (currentObject) frameObject(currentObject, 'iso');
    reportViewportOverride('resetCamera');
  });

  var tfDragDepth = 0;
  function handleDragEnter(e) {
    e.preventDefault();
    e.stopPropagation();
    tfDragDepth++;
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    dropEl.style.display = 'flex';
  }
  function handleDragOver(e) {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    dropEl.style.display = 'flex';
  }
  function handleDragLeave(e) {
    e.preventDefault();
    e.stopPropagation();
    tfDragDepth = Math.max(0, tfDragDepth - 1);
    if (tfDragDepth === 0 || e.relatedTarget === null) {
      tfDragDepth = 0;
      dropEl.style.display = 'none';
    }
  }
  function extractDroppedPath(dt) {
    if (!dt) return '';
    var keys = ['text/uri-list', 'application/vnd.code.uri-list', 'text/plain'];
    for (var k = 0; k < keys.length; k++) {
      var raw = '';
      try { raw = dt.getData(keys[k]) || ''; } catch (err) {}
      if (!raw) continue;
      var lines = raw.split(/\\r?\\n/);
      for (var i = 0; i < lines.length; i++) {
        var line = lines[i].trim();
        if (!line || line.charAt(0) === '#') continue;
        if (/\\.(glb|gltf|obj|urdf|stl|ply)(\\?.*)?$/i.test(line)) {
          return line.replace(/\\?.*$/, '');
        }
      }
    }
    return '';
  }
  function handleDrop(e) {
    e.preventDefault();
    e.stopPropagation();
    tfDragDepth = 0;
    dropEl.style.display = 'none';
    var dt = e.dataTransfer;
    var f = dt && dt.files && dt.files[0];
    if (!f && dt && dt.items) {
      for (var i = 0; i < dt.items.length; i++) {
        if (dt.items[i] && dt.items[i].kind === 'file') {
          var asFile = dt.items[i].getAsFile();
          if (asFile) { f = asFile; break; }
        }
      }
    }
    if (f) {
      if (/\\.obj$|\\.gltf$|\\.urdf$/i.test(f.name || '')) {
        try {
          var codeReader = new FileReader();
          codeReader.onload = function () { setCodeContent(String(codeReader.result || '')); };
          codeReader.readAsText(f);
        } catch (err) {}
      } else {
        setCodeContent('// Binary asset: ' + (f.name || 'model') + '\\n// Size: ' + f.size + ' bytes\\n// Loaded via drag-and-drop.');
      }
      loadModelFile(f);
      return;
    }
    var droppedPath = extractDroppedPath(dt);
    if (droppedPath) {
      statsEl.textContent = '[INFO] Loading dropped model...';
      if (typeof window.__tfRequestTool === 'function') {
        window.__tfRequestTool('tesselforge_preview_3d', { filePath: droppedPath });
      }
      return;
    }
    statsEl.textContent = '[WARNING] Drop did not contain a supported 3D file (.glb, .gltf, .obj, .stl, .ply, or .urdf).';
  }
  window.addEventListener('dragenter', handleDragEnter, true);
  window.addEventListener('dragover', handleDragOver, true);
  window.addEventListener('dragleave', handleDragLeave, true);
  window.addEventListener('drop', handleDrop, true);

  var barEl = document.getElementById('bar');
  function syncLayout() {
    var bh = barEl ? Math.ceil(barEl.getBoundingClientRect().height) : 38;
    stage.style.top = bh + 'px';
    dropEl.style.top = bh + 'px';
    if (partDimsCardEl) partDimsCardEl.style.top = (bh + 8) + 'px';
    var cv = document.getElementById('codeView');
    if (cv) cv.style.top = bh + 'px';
    var rm = document.getElementById('renderModal');
    if (rm) rm.style.top = bh + 'px';
    if (window.innerWidth > 560) {
      inspector.style.top = (bh + 8) + 'px';
      inspector.style.maxHeight = 'calc(100vh - ' + (bh + 42) + 'px)';
    } else {
      inspector.style.top = 'auto';
      inspector.style.maxHeight = '45vh';
    }
    if (renderer && camera) {
      var w = stage.clientWidth || window.innerWidth;
      var h = stage.clientHeight || Math.max(100, window.innerHeight - bh);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
  }
  window.addEventListener('resize', syncLayout);
  if (typeof ResizeObserver !== 'undefined' && barEl) {
    new ResizeObserver(syncLayout).observe(barEl);
  }
  syncLayout();

  var btnClayEl = document.getElementById('btnClay');
  var clayMode = false;
  var clayMaterial = new THREE.MeshStandardMaterial({ color: 0xb8bec6, metalness: 0.05, roughness: 0.85 });
  if (btnClayEl) {
    btnClayEl.addEventListener('click', function () {
      clayMode = !clayMode;
      btnClayEl.classList.toggle('active', clayMode);
      if (currentObject) {
        currentObject.traverse(function (ch) {
          if (!ch.isMesh) return;
          if (clayMode) {
            if (!ch.userData.__origMat) ch.userData.__origMat = ch.material;
            ch.material = clayMaterial;
          } else if (ch.userData.__origMat) {
            ch.material = ch.userData.__origMat;
          }
        });
      }
      statsEl.textContent = clayMode ? '[INFO] Clay structure view (materials hidden)' : '[INFO] PBR material view';
    });
  }

  var btnRenderEl = document.getElementById('btnRender');
  var renderModalEl = document.getElementById('renderModal');
  var renderImgEl = document.getElementById('renderImg');
  var renderMetaEl = document.getElementById('renderMeta');
  var renderDownloadEl = document.getElementById('renderDownload');
  var renderCloseEl = document.getElementById('renderClose');
  if (renderCloseEl && renderModalEl) {
    renderCloseEl.addEventListener('click', function () {
      renderModalEl.style.display = 'none';
    });
  }
  if (btnRenderEl) {
    btnRenderEl.addEventListener('click', function () {
      try {
        if (currentObject) {
          currentObject.traverse(function (ch) {
            if (ch.isMesh) { ch.castShadow = true; ch.receiveShadow = true; }
          });
        }
        renderer.render(scene, camera);
        var dataUrl = renderer.domElement.toDataURL('image/png');
        var baseName = (modelSel && modelSel.value ? modelSel.value.replace(/^asset:/, '').split('/').pop().replace(/\.[^.]+$/, '') : 'tesselforge') || 'tesselforge';
        var fileName = baseName + '-render.png';
        if (renderImgEl && renderModalEl) {
          renderImgEl.src = dataUrl;
          if (renderMetaEl) {
            renderMetaEl.textContent = fileName + ' (' + renderer.domElement.width + 'x' + renderer.domElement.height + ')';
          }
          if (renderDownloadEl) {
            renderDownloadEl.href = dataUrl;
            renderDownloadEl.download = fileName;
          }
          renderModalEl.style.display = 'flex';
        } else {
          var a = document.createElement('a');
          a.href = dataUrl;
          a.download = fileName;
          a.click();
        }
        statsEl.textContent = '[OK] Rendered ' + fileName;
      } catch (err) {
        statsEl.textContent = '[ERROR] Render failed: ' + (err && err.message ? err.message : err);
      }
    });
  }

  var codeViewEl = document.getElementById('codeView');
  var btnCodeEl = document.getElementById('btnCode');
  var lastCodeText = '// Load or preview a 3D model (.obj, .gltf, .glb, .urdf) to inspect source / metadata.';
  function setCodeContent(text) {
    lastCodeText = text;
    if (codeViewEl) codeViewEl.textContent = text;
  }
  if (btnCodeEl && codeViewEl) {
    btnCodeEl.addEventListener('click', function () {
      var show = codeViewEl.style.display === 'none';
      codeViewEl.style.display = show ? 'block' : 'none';
      btnCodeEl.classList.toggle('active', show);
      if (show) codeViewEl.textContent = lastCodeText;
    });
  }

  function decodeBase64ToBytes(b64) {
    var bin = atob(b64);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  // Keeps Delete and Attach to Chat from targeting a previously selected asset.
  function resetHostSelection(name) {
    if (!modelSel) return;
    modelSel.value = '';
    if (btnDeleteEl) btnDeleteEl.disabled = true;
    syncDropdownSelection(name);
  }

  function loadHostModelBase64(b64, fileName, fileSize, urdfMeshMap) {
    if (!b64) return;
    var bytes = decodeBase64ToBytes(b64);
    var name = fileName || 'model.glb';
    if (isVsCodeHost) {
      activeUrdfMeshMap = (/\\.urdf$/i.test(name) && urdfMeshMap && typeof urdfMeshMap === 'object') ? urdfMeshMap : null;
      resetHostSelection(name);
    }
    loadModelFile(new File([bytes], name, { type: 'model/gltf-binary' }));
    if (fileSize) {
      statsEl.textContent = '[INFO] Loading ' + name + ' (' + fileSize + ' bytes)';
    }
  }

  function sanitizeHostProceduralCode(code) {
    var text = String(code || '');
    var fence = String.fromCharCode(96) + String.fromCharCode(96) + String.fromCharCode(96);
    var start = text.indexOf(fence);
    if (start !== -1) {
      var after = text.slice(start + 3);
      var nl = after.indexOf('\\n');
      if (nl !== -1) after = after.slice(nl + 1);
      var end = after.indexOf(fence);
      if (end !== -1) after = after.slice(0, end);
      text = after;
    }
    return text.trim();
  }

  function evalHostProceduralCode(code, prompt) {
    var clean = sanitizeHostProceduralCode(code);
    if (!clean) {
      statsEl.textContent = '[ERROR] Procedural code was empty';
      postToVsCodeHost({ type: 'codeError', error: 'Procedural code was empty' });
      return;
    }
    try {
      var factory = new Function(
        'THREE',
        '"use strict";\\n' + clean + '\\n' +
        'if (typeof createModel === "function") return createModel(THREE);\\n' +
        'if (typeof createMesh === "function") return createMesh(THREE);\\n' +
        'if (typeof group !== "undefined" && group && group.isObject3D) return group;\\n' +
        'return null;'
      );
      var result = factory(THREE);
      if (!result || !result.isObject3D) {
        throw new Error('createModel(THREE) did not return a THREE.Object3D');
      }
      if (isVsCodeHost) resetHostSelection(String(prompt || '').replace(/ /g, '_') + '.js');
      setCodeContent(clean);
      setActiveModel(result, prompt || 'Procedural model');
      postToVsCodeHost({ type: 'codeExecuted', success: true });
    } catch (err) {
      var message = err && err.message ? err.message : String(err);
      statsEl.textContent = '[ERROR] Procedural eval failed: ' + message;
      postToVsCodeHost({ type: 'codeError', error: message });
    }
  }

  function handleVsCodeHostMessage(msg) {
    if (!msg || typeof msg.type !== 'string') return false;
    switch (msg.type) {
      case 'loadModel':
      case 'loadOptimizedModel':
        loadHostModelBase64(msg.glbBase64, msg.fileName, msg.fileSize, msg.urdfMeshMap);
        return true;
      case 'attachToChatResult':
        if (isVsCodeHost) handleAttachResult(msg);
        return true;
      case 'loadGlbBinary':
        if (msg.payload) loadHostModelBase64(msg.payload.buffer, msg.payload.filename);
        return true;
      case 'evalProceduralCode':
      case 'loadProceduralCode':
        evalHostProceduralCode(msg.code, msg.prompt);
        return true;
      case 'executeProceduralScript':
        if (msg.payload) evalHostProceduralCode(msg.payload.script, msg.payload.prompt);
        return true;
      case 'refineCompleted':
        if (msg.code) evalHostProceduralCode(msg.code, msg.prompt || msg.modelName);
        return true;
      case 'setWireframe':
        if (msg.payload && typeof msg.payload.enabled === 'boolean') setHostWireframe(msg.payload.enabled);
        else if (typeof msg.enabled === 'boolean') setHostWireframe(msg.enabled);
        else setHostWireframe();
        return true;
      case 'toggleWireframe':
        setHostWireframe();
        return true;
      case 'resetCamera':
        if (currentObject) frameObject(currentObject, 'iso');
        return true;
      case 'setGridVisibility':
        showGrid = msg.payload ? !!msg.payload.visible : !!msg.visible;
        grid.visible = showGrid;
        axes.visible = showGrid;
        if (btnGrid) btnGrid.classList.toggle('active', showGrid);
        return true;
      case 'setAutoRotate':
        autoRotate = msg.payload ? !!msg.payload.enabled : !!msg.enabled;
        controls.autoRotate = autoRotate;
        if (btnRotate) btnRotate.classList.toggle('active', autoRotate);
        return true;
      case 'showLoading':
        statsEl.textContent = '[INFO] ' + (msg.message || (msg.payload && msg.payload.message) || 'Loading...');
        return true;
      case 'hideLoading':
        return true;
      case 'showError':
      case 'reportError':
        statsEl.textContent = '[ERROR] ' + (msg.message || (msg.payload && msg.payload.message) || 'Error');
        return true;
      case 'workspaceAssetsLoaded':
        if (Array.isArray(msg.assets)) handleToolResultPayload({ assets: msg.assets });
        return true;
      case 'exportModel':
        if (typeof openExportModal === 'function') openExportModal(null);
        return true;
      default:
        return false;
    }
  }

  var btnLiveEl = document.getElementById('btnLive');
  var liveSync = true;
  var lastSceneRevision = 0;
  var livePollInFlight = false;
  var livePollTimer = null;
  if (btnLiveEl) {
    btnLiveEl.addEventListener('click', function () {
      liveSync = !liveSync;
      btnLiveEl.classList.toggle('active', liveSync);
      btnLiveEl.setAttribute('title', liveSync ? 'Toggle Live Modeling Sync (ON)' : 'Toggle Live Modeling Sync (OFF)');
      statsEl.textContent = liveSync ? '[INFO] Live modeling sync enabled' : '[INFO] Live modeling sync paused';
    });
  }

  var lastAssetListSig = '';
  var listAssetsInFlight = false;
  var assetsPollTimer = null;
  function requestAssetListRefresh() {
    if (listAssetsInFlight || typeof window.__tfRequestTool !== 'function') return;
    listAssetsInFlight = true;
    window.__tfRequestTool('tesselforge_list_assets', {});
  }
  if (modelSel) {
    modelSel.addEventListener('focus', requestAssetListRefresh);
    modelSel.addEventListener('pointerdown', requestAssetListRefresh);
  }
  window.addEventListener('focus', requestAssetListRefresh);
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) requestAssetListRefresh();
  });

  var pendingClickedPath = '';
  var openedViaFileClick = false;
  var initialDeltaSeen = false;
  var tfPendingResources = {};
  var tfLoadedResourceUri = '';

  function readHostFileResource(fileDesc) {
    if (!fileDesc || typeof fileDesc !== 'object') return false;
    var uri = String(fileDesc.resourceUri || fileDesc.resource_uri || '').trim();
    if (!uri || uri.indexOf('antigravity-file://') !== 0) return false;
    if (uri === tfLoadedResourceUri) return true;
    tfLoadedResourceUri = uri;
    openedViaFileClick = true;
    var fName = fileDesc.name || uri.split('/').pop() || 'model.glb';
    try { fName = decodeURIComponent(fName); } catch (e) {}
    pendingClickedPath = fName;
    statsEl.textContent = '[INFO] Reading ' + fName + '...';
    var id = ++tfRpcId;
    tfPendingResources[id] = {
      uri: uri,
      name: fName,
      mimeType: fileDesc.mimeType || 'application/octet-stream'
    };
    try {
      window.parent.postMessage({
        jsonrpc: '2.0',
        id: id,
        method: 'resources/read',
        params: { uri: uri }
      }, '*');
      return true;
    } catch (e) {
      delete tfPendingResources[id];
      tfLoadedResourceUri = '';
      statsEl.textContent = '[ERROR] resources/read postMessage failed: ' + e.message;
      return false;
    }
  }

  function handleHostResourceReadResult(meta, result) {
    var contents = (result && result.contents) || [];
    if (!contents.length) {
      statsEl.textContent = '[ERROR] Host resources/read returned empty contents';
      return;
    }
    var item = contents[0];
    var fName = meta.name || 'model.glb';
    var mime = item.mimeType || meta.mimeType || 'application/octet-stream';
    var file;
    if (typeof item.blob === 'string' && item.blob.length > 0) {
      var bytes = decodeBase64ToBytes(item.blob);
      file = new File([bytes], fName, { type: mime });
      if (/\\.obj$|\\.gltf$|\\.urdf$/i.test(fName)) {
        try { setCodeContent(new TextDecoder('utf-8').decode(bytes)); } catch (e) {}
      } else {
        setCodeContent('// Binary asset: ' + fName + '\\n// Size: ' + bytes.length + ' bytes\\n// Streamed from host via resources/read (antigravity-file://).');
      }
    } else if (typeof item.text === 'string') {
      file = new File([item.text], fName, { type: mime });
      setCodeContent(item.text);
    } else {
      statsEl.textContent = '[ERROR] Host resources/read item had neither blob nor text';
      return;
    }
    syncDropdownSelection(fName);
    loadModelFile(file);
  }

  function extractPathFromObject(obj) {
    if (!obj || typeof obj !== 'object') return '';
    var keys = ['filePath', 'file_path', 'path', 'uri', 'resolvedPath', 'fileUri'];
    for (var k = 0; k < keys.length; k++) {
      var v = obj[keys[k]];
      if (typeof v === 'string' && v.trim().length > 0) {
        var trimmed = v.trim();
        if (trimmed.indexOf('file://') === 0) {
          try { trimmed = decodeURIComponent(trimmed.replace(/^file:\\/\\//, '')); } catch (e) { trimmed = trimmed.replace(/^file:\\/\\//, ''); }
        }
        return trimmed;
      }
    }
    return '';
  }

  function syncDropdownSelection(fileName) {
    if (!modelSel || !fileName) return;
    for (var i = 0; i < modelSel.options.length; i++) {
      if (modelSel.options[i].textContent === fileName) {
        modelSel.value = modelSel.options[i].value;
        if (btnDeleteEl) btnDeleteEl.disabled = modelSel.value.indexOf('asset:') !== 0;
        return;
      }
    }
  }

  function handleToolResultPayload(payload) {
    if (!payload || typeof payload !== 'object') return;
    if (Array.isArray(payload.viewportCommands) && payload.viewportCommands.length > 0) {
      for (var ci = 0; ci < payload.viewportCommands.length; ci++) {
        var vc = payload.viewportCommands[ci];
        if (!vc || (typeof vc.seq === 'number' && vc.seq <= lastViewportCmdSeq)) continue;
        executeViewportCommand(vc);
        if (typeof vc.seq === 'number' && vc.seq > lastViewportCmdSeq) {
          lastViewportCmdSeq = vc.seq;
        }
      }
    }
    if (typeof payload.latestCmdSeq === 'number' && payload.latestCmdSeq > lastViewportCmdSeq) {
      lastViewportCmdSeq = payload.latestCmdSeq;
    }
    if (typeof payload.revision === 'number') {
      var wasFirstDelta = !initialDeltaSeen;
      initialDeltaSeen = true;
      var prevRev = lastSceneRevision;
      lastSceneRevision = payload.revision;
      if (payload.changed === false) return;
      if (openedViaFileClick && (wasFirstDelta || prevRev === 0)) {
        return;
      }
    }
    if (payload.exported && payload.outputPath) {
      var kb = Math.max(1, Math.round((payload.sizeBytes || 0) / 1024));
      statsEl.textContent = '[OK] Exported ' + payload.outputPath + ' (' + kb + ' KB)';
      lastAssetListSig = '';
      requestAssetListRefresh();
      if (pendingDeleteAfterExport) {
        var delTarget = pendingDeleteAfterExport;
        pendingDeleteAfterExport = null;
        statsEl.textContent = '[OK] Exported ' + payload.outputPath + ' - deleting ' + delTarget.label + '...';
        if (typeof window.__tfRequestTool === 'function') {
          window.__tfRequestTool('tesselforge_delete_asset', { filePath: delTarget.relPath });
        }
      }
      return;
    }
    if (payload.deletedFile) {
      closeDeleteModal();
      statsEl.textContent = '[OK] Deleted ' + payload.deletedFile;
      if (modelSel) modelSel.value = '';
      if (btnDeleteEl) btnDeleteEl.disabled = true;
      if (currentObject) {
        scene.remove(currentObject);
        currentObject = null;
        if (typeof refreshSceneTree === 'function') refreshSceneTree();
      }
      if (typeof clearPartSelection === 'function') clearPartSelection();
      lastAssetListSig = '';
      requestAssetListRefresh();
      return;
    }
    if (Array.isArray(payload.assets) && modelSel) {
      var sigParts = [];
      for (var s = 0; s < payload.assets.length; s++) {
        var it = payload.assets[s];
        if (it && it.relativePath) {
          sigParts.push(it.relativePath + ':' + (it.modifiedTimeMs || 0));
        }
      }
      var nextSig = sigParts.join('|');
      if (nextSig === lastAssetListSig) return;
      var hadPrevious = lastAssetListSig.length > 0;
      lastAssetListSig = nextSig;
      var prevVal = modelSel.value || '';
      var existing = document.getElementById('tfAssetsOptGroup');
      if (existing) existing.remove();
      var group = document.createElement('optgroup');
      group.id = 'tfAssetsOptGroup';
      group.label = '3d-assets (' + payload.assets.length + ')';
      var stillExists = false;
      for (var a = 0; a < payload.assets.length; a++) {
        var item = payload.assets[a];
        if (!item || !item.relativePath) continue;
        var opt = document.createElement('option');
        opt.value = 'asset:' + item.relativePath;
        opt.textContent = item.fileName || item.name || item.relativePath;
        if (opt.value === prevVal) stillExists = true;
        group.appendChild(opt);
      }
      if (group.children.length > 0) {
        modelSel.appendChild(group);
      }
      if (stillExists) {
        modelSel.value = prevVal;
      } else if (pendingClickedPath) {
        syncDropdownSelection(pendingClickedPath.split('/').pop());
      }
      if (!hadPrevious) {
        statsEl.textContent = '[OK] ' + group.children.length + ' models ready';
      } else {
        statsEl.textContent = '[OK] Asset list synced (' + group.children.length + ')';
      }
      return;
    }
    if (payload.action === 'file_resource' && payload.file && payload.file.resourceUri) {
      readHostFileResource(payload.file);
      return;
    }
    if (payload.file && typeof payload.file === 'object' && typeof payload.file.resourceUri === 'string' && payload.file.resourceUri.indexOf('antigravity-file://') === 0) {
      readHostFileResource(payload.file);
      return;
    }
    if (payload.needsByteFetch && (payload.resolvedPath || payload.fileName) && !payload.inlineBytesBase64) {
      var fetchTarget = payload.resolvedPath || payload.fileName;
      openedViaFileClick = true;
      pendingClickedPath = fetchTarget;
      statsEl.textContent = '[INFO] Loading ' + (payload.fileName || fetchTarget.split('/').pop()) + '...';
      if (typeof window.__tfRequestTool === 'function') {
        window.__tfRequestTool('tesselforge_preview_3d', { filePath: fetchTarget, includeBytes: true });
      }
      return;
    }
    if (payload.inlineBytesBase64 && payload.fileName) {
      var bytes = decodeBase64ToBytes(payload.inlineBytesBase64);
      var file = new File([bytes], payload.fileName, { type: payload.mimeType || 'application/octet-stream' });
      if (/\\.obj$|\\.gltf$|\\.urdf$/i.test(payload.fileName)) {
        try { setCodeContent(new TextDecoder('utf-8').decode(bytes)); } catch (e) {}
      } else {
        setCodeContent('// Binary asset: ' + payload.fileName + '\\n// Size: ' + (payload.sizeBytes || bytes.length) + ' bytes\\n// Loaded directly in memory (zero temp files).');
      }
      activeUrdfMeshMap = (payload.urdfMeshMap && typeof payload.urdfMeshMap === 'object') ? payload.urdfMeshMap : null;
      syncDropdownSelection(payload.fileName);
      loadModelFile(file);
      if (payload.changed === true) {
        lastAssetListSig = '';
        requestAssetListRefresh();
      }
    }
  }

  function extractAndHandleToolResult(params) {
    if (params && params.structuredContent && typeof params.structuredContent === 'object') {
      handleToolResultPayload(params.structuredContent);
      return;
    }
    var content = (params && params.content) || [];
    for (var i = 0; i < content.length; i++) {
      if (content[i] && content[i].type === 'text' && typeof content[i].text === 'string') {
        try {
          handleToolResultPayload(JSON.parse(content[i].text));
        } catch (e) {}
      }
    }
  }

  var tfRpcId = 1;
  var tfInitId = 0;
  var tfPendingTools = {};
  window.__tfRequestTool = function (name, args) {
    if (isVsCodeHost) {
      if (name === 'tesselforge_list_assets') {
        postToVsCodeHost({ type: 'requestWorkspaceAssets' });
        listAssetsInFlight = false;
        return;
      }
      if (name === 'tesselforge_preview_3d' && args && args.filePath) {
        postToVsCodeHost({ type: 'loadWorkspaceAsset', filePath: args.filePath, relativePath: args.filePath });
        return;
      }
      if (name === 'tesselforge_get_scene_delta') {
        livePollInFlight = false;
        return;
      }
      return;
    }
    if (name === 'tesselforge_get_scene_delta') livePollInFlight = true;
    if (name === 'tesselforge_list_assets') listAssetsInFlight = true;
    var id = ++tfRpcId;
    tfPendingTools[id] = name;
    try {
      window.parent.postMessage({
        jsonrpc: '2.0',
        id: id,
        method: 'tools/call',
        params: { name: name, arguments: args || {} }
      }, '*');
    } catch (e) {
      if (name === 'tesselforge_get_scene_delta') livePollInFlight = false;
      if (name === 'tesselforge_list_assets') listAssetsInFlight = false;
      statsEl.textContent = '[ERROR] postMessage failed: ' + e.message;
    }
  };

  window.addEventListener('message', function (event) {
    var msg = event && event.data;
    if (!msg || typeof msg !== 'object') return;
    if (typeof msg.type === 'string' && handleVsCodeHostMessage(msg)) {
      return;
    }
    if (msg.method === 'ping' && msg.id !== undefined) {
      try {
        window.parent.postMessage({ jsonrpc: '2.0', id: msg.id, result: {} }, '*');
      } catch (e) {}
      return;
    }
    if (msg.id && msg.id === tfInitId) {
      if (msg.error) {
        statsEl.textContent = '[ERROR] ui/initialize: ' + (msg.error.message || JSON.stringify(msg.error));
        return;
      }
      if (msg.result) {
        try {
          window.parent.postMessage({ jsonrpc: '2.0', method: 'ui/notifications/initialized' }, '*');
        } catch (e) {}
        var hc = msg.result.hostContext || {};
        var hcPath = extractPathFromObject(hc) || extractPathFromObject(hc.file);
        if (hcPath && /\\.(glb|gltf|obj|stl|ply|urdf)$/i.test(hcPath)) {
          openedViaFileClick = true;
          pendingClickedPath = hcPath;
          statsEl.textContent = '[INFO] Loading ' + hcPath.split('/').pop() + '...';
          window.__tfRequestTool('tesselforge_preview_3d', { filePath: hcPath, includeBytes: true });
        } else {
          statsEl.textContent = '[INFO] Loading 3d-assets...';
        }
        requestAssetListRefresh();
        if (!livePollTimer) {
          livePollTimer = setInterval(function () {
            if (!liveSync || livePollInFlight) return;
            window.__tfRequestTool('tesselforge_get_scene_delta', {
              sinceRevision: lastSceneRevision,
              sinceCmdSeq: lastViewportCmdSeq,
              viewportState: getViewportState()
            });
          }, 1500);
        }
        if (!assetsPollTimer) {
          assetsPollTimer = setInterval(function () {
            if (!liveSync || document.hidden) return;
            requestAssetListRefresh();
          }, 2500);
        }
      }
      return;
    }
    if (msg.id && tfPendingResources[msg.id]) {
      var resMeta = tfPendingResources[msg.id];
      delete tfPendingResources[msg.id];
      if (msg.error) {
        tfLoadedResourceUri = '';
        statsEl.textContent = '[ERROR] resources/read: ' + (msg.error.message || JSON.stringify(msg.error));
        return;
      }
      if (msg.result) {
        handleHostResourceReadResult(resMeta, msg.result);
      }
      return;
    }
    if (msg.id && tfPendingTools[msg.id]) {
      var toolName = tfPendingTools[msg.id];
      delete tfPendingTools[msg.id];
      if (toolName === 'tesselforge_get_scene_delta') livePollInFlight = false;
      if (toolName === 'tesselforge_list_assets') listAssetsInFlight = false;
      if (msg.error) {
        if (toolName === 'tesselforge_export_3d') pendingDeleteAfterExport = null;
        if (toolName !== 'tesselforge_get_scene_delta' && toolName !== 'tesselforge_list_assets') {
          statsEl.textContent = '[ERROR] ' + toolName + ': ' + (msg.error.message || JSON.stringify(msg.error));
        }
        return;
      }
      if (msg.result) extractAndHandleToolResult(msg.result);
      return;
    }
    if (msg.method === 'ui/notifications/tool-input' && msg.params) {
      var inputObj = msg.params.arguments || msg.params;
      if (inputObj && inputObj.file && typeof inputObj.file === 'object' && readHostFileResource(inputObj.file)) {
        return;
      }
      var clickedPath = extractPathFromObject(inputObj);
      if (clickedPath && clickedPath.indexOf('antigravity-file://') === 0) {
        readHostFileResource({ resourceUri: clickedPath });
        return;
      }
      if (clickedPath) {
        openedViaFileClick = true;
        pendingClickedPath = clickedPath;
        statsEl.textContent = '[INFO] Loading ' + clickedPath.split('/').pop() + '...';
        window.__tfRequestTool('tesselforge_preview_3d', { filePath: clickedPath, includeBytes: true });
      }
      return;
    }
    if (msg.method === 'ui/notifications/tool-result' && msg.params) {
      extractAndHandleToolResult(msg.params);
    }
  });

  var isStandaloneWeb = !isVsCodeHost && (!window.parent || window.parent === window);
  if (isVsCodeHost) {
    postToVsCodeHost({ type: 'webviewReady' });
  } else if (!isStandaloneWeb) {
    tfInitId = ++tfRpcId;
    try {
      window.parent.postMessage({
        jsonrpc: '2.0',
        id: tfInitId,
        method: 'ui/initialize',
        params: {
          protocolVersion: '2026-01-26',
          appCapabilities: {},
          appInfo: { name: 'tesselforge-viewport', version: '1.1.0' }
        }
      }, '*');
    } catch (e) {}
  } else {
    fetch('./3d-assets/manifest.json')
      .then(function (r) {
        if (!r.ok) return null;
        return r.json();
      })
      .then(function (data) {
        if (data && Array.isArray(data.assets)) {
          handleToolResultPayload({ assets: data.assets });
        }
      })
      .catch(function () {});
  }

  if (window.__TF_HEADLESS_MODEL__ && window.__TF_HEADLESS_MODEL__.inlineBytesBase64) {
    var hm = window.__TF_HEADLESS_MODEL__;
    window.__TF_HEADLESS_PRESET__ = hm.preset || 'iso';
    autoRotate = false;
    controls.autoRotate = false;
    if (hm.darkBackground) {
      darkBg = true;
      document.body.classList.add('dark');
      scene.background = new THREE.Color(0x121211);
    }
    if (barEl) barEl.style.display = 'none';
    var hudEl = document.getElementById('hud');
    if (hudEl) hudEl.style.display = 'none';
    if (inspector) inspector.style.display = 'none';
    stage.style.top = '0px';
    camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    activeUrdfMeshMap = (hm.urdfMeshMap && typeof hm.urdfMeshMap === 'object') ? hm.urdfMeshMap : null;
    var hmBytes = decodeBase64ToBytes(hm.inlineBytesBase64);
    var hmFile = new File([hmBytes], hm.fileName || 'model.glb', { type: hm.mimeType || 'model/gltf-binary' });
    loadModelFile(hmFile);
  }

  var headlessFramesAfterReady = 0;
  var btnAttachChat = document.getElementById('btnAttachChat');
  var btnClearAttach = document.getElementById('btnClearAttach');
  var pendingAttachName = '';
  function handleAttachResult(msg) {
    if (!msg.ok) {
      statsEl.textContent = '[WARNING] Could not attach context to chat: ' + (msg.error || 'unknown error');
      return;
    }
    if (msg.mode === 'clipboard') {
      statsEl.textContent = '[OK] Copied ' + pendingAttachName + ' context to the clipboard. Paste it into chat.';
      return;
    }
    statsEl.textContent = '[OK] Added ' + pendingAttachName + ' context to chat';
  }
  if (btnAttachChat) {
    btnAttachChat.addEventListener('click', function () {
      var vState = typeof getViewportState === 'function' ? getViewportState() : {};
      var modelLabel = (modelSel && modelSel.value) || (modelMeta && modelMeta.textContent) || 'active_model';
      var shortModel = String(modelLabel).split('/').pop().split(' (')[0].trim() || 'active_model';
      var partName = vState.selectedPartId || null;
      var pillLabel = partName ? ('TesselForge: ' + partName + ' (' + shortModel + ')') : ('TesselForge: ' + shortModel);
      var pillDesc = partName
        ? ('Selected part "' + partName + '" in ' + shortModel + ' with camera, section, explode, and joint state.')
        : ('Active model "' + shortModel + '" with camera, section, explode, and joint state.');
      var payloadText = JSON.stringify({
        source: 'tesselforge_viewport',
        model: shortModel,
        selectedPartId: partName,
        viewportState: vState
      });
      if (isVsCodeHost) {
        pendingAttachName = partName || shortModel;
        statsEl.textContent = '[INFO] Sending context to chat...';
        postToVsCodeHost({ type: 'attachToChat', label: pillLabel, context: payloadText });
        return;
      }
      try {
        window.parent.postMessage({
          jsonrpc: '2.0',
          id: ++tfRpcId,
          method: 'ui/update-model-context',
          params: {
            content: [
              {
                type: 'text',
                text: payloadText,
                _meta: {
                  'com.google.antigravity/ui': {
                    label: pillLabel,
                    description: pillDesc
                  }
                }
              }
            ]
          }
        }, '*');
        btnAttachChat.classList.add('attached');
        btnAttachChat.textContent = 'Attached';
        if (btnClearAttach) btnClearAttach.style.display = 'inline-block';
        statsEl.textContent = '[OK] Attached ' + (partName || shortModel) + ' to chat';
      } catch (e) {
        statsEl.textContent = '[WARNING] Could not attach context to chat: ' + (e && e.message ? e.message : e);
      }
    });
  }
  if (btnClearAttach) {
    btnClearAttach.addEventListener('click', function () {
      try {
        window.parent.postMessage({
          jsonrpc: '2.0',
          id: ++tfRpcId,
          method: 'ui/update-model-context',
          params: { content: [] }
        }, '*');
      } catch (e) {}
      if (btnAttachChat) {
        btnAttachChat.classList.remove('attached');
        btnAttachChat.textContent = 'Attach to Chat';
      }
      btnClearAttach.style.display = 'none';
      statsEl.textContent = '[INFO] Cleared attached chat context';
    });
  }

  function animate() {
    if (window.__TF_HEADLESS_READY__ && headlessFramesAfterReady >= 6) return;
    requestAnimationFrame(animate);
    if (window.__TF_HEADLESS_READY__ && window.__TF_HEADLESS_MODEL__ && Array.isArray(window.__TF_HEADLESS_MODEL__.presets) && window.__TF_HEADLESS_MODEL__.presets.length >= 2) {
      renderContactSheet(window.__TF_HEADLESS_MODEL__.presets);
      headlessFramesAfterReady++;
      return;
    }
    controls.update();
    renderer.render(scene, camera);
    if (window.__TF_HEADLESS_READY__) headlessFramesAfterReady++;
  }
${authoringScript}  animate();
})();
</script>
</body>
</html>`;
}

export const TESSELFORGE_VIEWPORT_HTML = getViewportHtml();
