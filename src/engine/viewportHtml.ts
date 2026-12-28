import * as fs from 'fs';
import * as path from 'path';

/**
 * Canonical, zero-CDN, zero-port MCP App 3D Viewport (ui://tesselforge/viewport.html).
 * Powered by the bundled Three.js WebGL engine (three.bundle.js) with:
 * - Real 3D THREE.GridHelper ground plane & THREE.AxesHelper
 * - Direct in-memory GLTFLoader.parse(ArrayBuffer) & OBJLoader.parse(text)
 *   (zero fetch(), blob:, or data: URLs -- works inside strict sandboxed iframes)
 * - Studio 3-point lighting, OrbitControls, camera presets, collapsible Inspector
 */
export const TESSELFORGE_VIEWPORT_URI = 'ui://tesselforge/viewport.html';

function loadThreeBundle(): string {
  const candidates = [
    path.resolve(__dirname, '..', 'media', 'viewport', 'three.bundle.js'),
    path.resolve(__dirname, '..', '..', 'media', 'viewport', 'three.bundle.js'),
    path.resolve(process.cwd(), 'media', 'viewport', 'three.bundle.js')
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf8');
    }
  }
  return '';
}

export function getViewportHtml(): string {
  const threeJs = loadThreeBundle();
  const safeThreeJs = threeJs.replace(/<\/script>/gi, '<\\/script>');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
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
</style>
</head>
<body>
<div id="bar">
  <div id="bar-controls">
    <span class="title">TESSELFORGE STUDIO</span>
    <select id="modelSel" aria-label="Select 3D model">
      <option value="box">Sample Box</option>
      <option value="cylinder">Cylinder</option>
      <option value="chair">Chair Assembly</option>
    </select>
    <label class="btn" for="file" title="Import .GLB, .GLTF, or .OBJ">Import</label>
    <input id="file" type="file" accept=".glb,.gltf,.obj" />
    <button id="btnExport" type="button" title="Export current model as .OBJ">Export</button>
    <span class="sep"></span>
    <button id="btnGrid" type="button" class="active icon-btn" title="Toggle Grid (ON)" aria-label="Toggle 3D Grid">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="1"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="3" x2="9" y2="21"/><line x1="15" y1="3" x2="15" y2="21"/></svg>
    </button>
    <button id="btnRotate" type="button" class="active icon-btn" title="Auto-Rotate (ON)" aria-label="Toggle Auto-Rotate">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><polyline points="21 3 21 8 16 8"/></svg>
    </button>
    <button id="btnBg" type="button" class="icon-btn" title="Theme: Light (switch to Dark)" aria-label="Toggle Light or Dark Background">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
    </button>
    <button id="btnReset" type="button" class="icon-btn" title="Reset Camera &amp; Lighting" aria-label="Reset Camera and Lighting">
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><polyline points="3 3 3 8 8 8"/></svg>
    </button>
  </div>
  <button id="btnInspector" type="button" class="active">Inspector</button>
</div>
<div id="stage"></div>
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
  <span id="stats">Initializing WebGL...</span>
</div>
<div id="drop">DROP .GLB / .GLTF / .OBJ TO INSPECT</div>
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
  var rngExposure = document.getElementById('rngExposure');
  var rngKey = document.getElementById('rngKey');
  var rngFov = document.getElementById('rngFov');
  var valExposure = document.getElementById('valExposure');
  var valKey = document.getElementById('valKey');
  var valFov = document.getElementById('valFov');

  if (window.innerWidth < 600) {
    inspector.classList.add('hidden');
    btnInspector.classList.remove('active');
  }

  var THREE = window.THREE;
  if (!THREE) {
    statsEl.textContent = '[ERROR] three.bundle.js failed to load';
    return;
  }

  var darkBg = false;
  var showGrid = true;
  var autoRotate = true;
  var currentObject = null;

  var scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe4e7ec);

  var width = stage.clientWidth || window.innerWidth;
  var height = stage.clientHeight || Math.max(100, window.innerHeight - 38);

  var camera = new THREE.PerspectiveCamera(45, width / height, 0.01, 1000);
  camera.position.set(4, 3, 5);

  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch (err) {
    statsEl.textContent = '[ERROR] WebGL unavailable: ' + err.message;
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(width, height);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  stage.appendChild(renderer.domElement);

  var controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.autoRotate = autoRotate;
  controls.autoRotateSpeed = 1.2;

  var hemiLight = new THREE.HemisphereLight(0xffffff, 0x6b7280, 1.1);
  scene.add(hemiLight);
  var keyLight = new THREE.DirectionalLight(0xffffff, 1.8);
  keyLight.position.set(6, 10, 7);
  scene.add(keyLight);
  var fillLight = new THREE.DirectionalLight(0xdbeafe, 0.7);
  fillLight.position.set(-6, 4, -5);
  scene.add(fillLight);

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

  function frameObject(obj, preset) {
    var box = new THREE.Box3().setFromObject(obj);
    var size = box.getSize(new THREE.Vector3());
    var center = box.getCenter(new THREE.Vector3());
    var maxDim = Math.max(size.x, size.y, size.z, 0.1);
    var dist = maxDim * 2.2;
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

  renderer.domElement.addEventListener('pointerdown', function (e) {
    if (!currentObject || e.button !== 0) return;
    var rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    var hits = raycaster.intersectObject(currentObject, true);
    if (hits.length > 0 && partInspectEl) {
      var m = hits[0].object;
      var b = new THREE.Box3().setFromObject(m);
      var s = b.getSize(new THREE.Vector3());
      var name = m.name || 'Unnamed Mesh';
      partInspectEl.innerHTML =
        '<strong>Part:</strong> ' + name +
        '<br/>W: ' + s.x.toFixed(2) + ' | H: ' + s.y.toFixed(2) + ' | D: ' + s.z.toFixed(2);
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

  function setActiveModel(obj, label) {
    if (currentObject) {
      scene.remove(currentObject);
    }
    currentObject = obj;
    scene.add(currentObject);
    applyShadingMode(activeShade);
    updateInspection(currentObject);
    frameObject(currentObject, 'iso');
    statsEl.textContent = '[OK] ' + label;
    modelMeta.textContent = label;
    refreshSceneTree();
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
          var loader = new THREE.GLTFLoader();
          loader.parse(reader.result, '', function (gltf) {
            setActiveModel(gltf.scene, name + ' (' + kb + ' KB)');
          }, function (err) {
            statsEl.textContent = '[ERROR] GLTF parse failed: ' + (err && err.message ? err.message : err);
          });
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
    } else {
      statsEl.textContent = '[WARNING] Unsupported format: ' + name + ' (use .glb, .gltf, or .obj)';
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

  modelSel.addEventListener('change', function () {
    var built = buildSampleModel(modelSel.value);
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

  btnExport.addEventListener('click', function () {
    if (!currentObject) {
      statsEl.textContent = '[WARNING] No model to export';
      return;
    }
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
    var blob = new Blob([lines.join('\\n')], { type: 'text/plain' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = (modelSel.value || 'model') + '.obj';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    statsEl.textContent = '[OK] Exported ' + a.download;
  });

  btnReset.addEventListener('click', function () {
    renderer.toneMappingExposure = 1.0;
    keyLight.intensity = 1.8;
    camera.fov = 45;
    camera.updateProjectionMatrix();
    rngExposure.value = '1.0'; valExposure.textContent = '1.0';
    rngKey.value = '1.8'; valKey.textContent = '1.8';
    rngFov.value = '45'; valFov.textContent = '45deg';
    if (currentObject) frameObject(currentObject, 'iso');
  });

  window.addEventListener('dragover', function (e) {
    e.preventDefault();
    dropEl.style.display = 'flex';
  });
  window.addEventListener('dragleave', function (e) {
    if (e.relatedTarget === null) dropEl.style.display = 'none';
  });
  window.addEventListener('drop', function (e) {
    e.preventDefault();
    dropEl.style.display = 'none';
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) loadModelFile(f);
  });

  var barEl = document.getElementById('bar');
  function syncLayout() {
    var bh = barEl ? Math.ceil(barEl.getBoundingClientRect().height) : 38;
    stage.style.top = bh + 'px';
    dropEl.style.top = bh + 'px';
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

  function animate() {
    requestAnimationFrame(animate);
    controls.update();
    renderer.render(scene, camera);
  }
  animate();
})();
</script>
</body>
</html>`;
}

export const TESSELFORGE_VIEWPORT_HTML = getViewportHtml();
