/**
 * Shared-engine authoring tools: gizmos, TransformControls, physics, and undo.
 * Injected into viewport HTML only when studioAuthoringTools is enabled.
 * Scripts stay inside the viewport IIFE and avoid template literals so they
 * can be interpolated into getViewportHtml() safely.
 */

export function getViewportAuthoringToolsCss(): string {
    return [
        '  #authoringTools { display:inline-flex; align-items:center; gap:4px; }',
        '  #authoringTools button.active { background:#c5a059; border-color:#a6823b; color:#121211; }'
    ].join('\n');
}

export function getViewportAuthoringToolbarHtml(): string {
    return [
        '    <span class="sep"></span>',
        '    <span id="authoringTools" role="group" aria-label="Studio authoring tools">',
        '      <button id="btnUndo" type="button" class="icon-btn" title="Undo (Ctrl+Z)" aria-label="Undo" disabled>Undo</button>',
        '      <button id="btnRedo" type="button" class="icon-btn" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled>Redo</button>',
        '      <button id="btnGizmoTranslate" type="button" class="icon-btn active" title="Translate Mode [W]" aria-label="Translate gizmo">Move</button>',
        '      <button id="btnGizmoRotate" type="button" class="icon-btn" title="Rotate Mode [E]" aria-label="Rotate gizmo">Rotate</button>',
        '      <button id="btnGizmoScale" type="button" class="icon-btn" title="Scale Mode [R]" aria-label="Scale gizmo">Scale</button>',
        '      <button id="btnGizmoSnap" type="button" class="icon-btn" title="Toggle Grid Snapping [S] (0.25m / 15 deg)" aria-label="Toggle snapping">Snap</button>',
        '      <button id="btnPhysics" type="button" class="icon-btn" title="Toggle Physics Simulation" aria-label="Toggle physics">Physics</button>',
        '      <button id="btnPhysicsReset" type="button" class="icon-btn" title="Reset Physics Simulation" aria-label="Reset physics">Phys Reset</button>',
        '    </span>'
    ].join('\n');
}

export function getViewportAuthoringToolsScript(): string {
    return `
  window.__TF_VIEWPORT_FEATURES__ = { studioAuthoringTools: true };
  (function initStudioAuthoringTools() {
    if (!THREE.TransformControls) return;

    var historyMax = 30;
    var undoStack = [];
    var redoStack = [];
    var restoringHistory = false;
    var gizmoMode = 'translate';
    var gizmoSnap = false;
    var selectedAuthoringMesh = null;
    var physicsRunning = false;
    var physicsVelocities = [];
    var physicsInitial = [];
    var authoringGizmoDragging = false;
    var transformControls = new THREE.TransformControls(camera, renderer.domElement);
    transformControls.size = 1.25;
    if (typeof transformControls.setTranslationSnap === 'function') transformControls.setTranslationSnap(null);
    if (typeof transformControls.setRotationSnap === 'function') transformControls.setRotationSnap(null);
    if (typeof transformControls.setScaleSnap === 'function') transformControls.setScaleSnap(null);
    enableGizmoXRay(transformControls);
    var transformHelper = (typeof transformControls.getHelper === 'function') ? transformControls.getHelper() : transformControls;
    scene.add(transformHelper);

    var btnUndo = document.getElementById('btnUndo');
    var btnRedo = document.getElementById('btnRedo');
    var btnGizmoTranslate = document.getElementById('btnGizmoTranslate');
    var btnGizmoRotate = document.getElementById('btnGizmoRotate');
    var btnGizmoScale = document.getElementById('btnGizmoScale');
    var btnGizmoSnap = document.getElementById('btnGizmoSnap');
    var btnPhysics = document.getElementById('btnPhysics');
    var btnPhysicsReset = document.getElementById('btnPhysicsReset');

    function enableGizmoXRay(tc) {
      if (!tc) return;
      tc.size = 1.25;
      var obj3d = (typeof tc.getHelper === 'function') ? tc.getHelper() : (tc._root || tc._gizmo || tc);
      if (obj3d && typeof obj3d.traverse === 'function') {
        obj3d.traverse(function (child) {
          if (child.material) {
            var mats = Array.isArray(child.material) ? child.material : [child.material];
            for (var mi = 0; mi < mats.length; mi++) {
              mats[mi].depthTest = false;
              mats[mi].depthWrite = false;
              mats[mi].transparent = true;
            }
          }
          child.renderOrder = 9999;
        });
      }
    }

    function sanitizeObjectTransforms(obj) {
      if (!obj) return;
      if (obj.position) {
        if (!Number.isFinite(obj.position.x)) obj.position.x = 0;
        if (!Number.isFinite(obj.position.y)) obj.position.y = 0;
        if (!Number.isFinite(obj.position.z)) obj.position.z = 0;
      }
      if (obj.rotation) {
        if (!Number.isFinite(obj.rotation.x)) obj.rotation.x = 0;
        if (!Number.isFinite(obj.rotation.y)) obj.rotation.y = 0;
        if (!Number.isFinite(obj.rotation.z)) obj.rotation.z = 0;
      }
      if (obj.scale) {
        if (!Number.isFinite(obj.scale.x) || obj.scale.x <= 0) obj.scale.x = 1;
        if (!Number.isFinite(obj.scale.y) || obj.scale.y <= 0) obj.scale.y = 1;
        if (!Number.isFinite(obj.scale.z) || obj.scale.z <= 0) obj.scale.z = 1;
      }
    }

    function captureHistoryState() {
      if (!currentObject) return null;
      var nodes = [];
      currentObject.traverse(function (node) {
        nodes.push({
          uuid: node.uuid,
          px: node.position.x, py: node.position.y, pz: node.position.z,
          qx: node.quaternion.x, qy: node.quaternion.y, qz: node.quaternion.z, qw: node.quaternion.w,
          sx: node.scale.x, sy: node.scale.y, sz: node.scale.z
        });
      });
      return nodes;
    }

    function historyEquals(a, b) {
      if (!a || !b || a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) {
        var left = a[i];
        var right = b[i];
        if (left.uuid !== right.uuid) return false;
        if (left.px !== right.px || left.py !== right.py || left.pz !== right.pz) return false;
        if (left.qx !== right.qx || left.qy !== right.qy || left.qz !== right.qz || left.qw !== right.qw) return false;
        if (left.sx !== right.sx || left.sy !== right.sy || left.sz !== right.sz) return false;
      }
      return true;
    }

    function updateHistoryButtons() {
      if (btnUndo) btnUndo.disabled = undoStack.length <= 1;
      if (btnRedo) btnRedo.disabled = redoStack.length === 0;
    }

    function pushHistoryState() {
      if (restoringHistory) return;
      var next = captureHistoryState();
      if (!next) return;
      if (undoStack.length > 0 && historyEquals(undoStack[undoStack.length - 1], next)) return;
      undoStack.push(next);
      if (undoStack.length > historyMax) undoStack.shift();
      redoStack = [];
      updateHistoryButtons();
    }

    function applyHistoryState(state) {
      if (!currentObject || !state) return;
      restoringHistory = true;
      try {
        var byId = {};
        currentObject.traverse(function (node) { byId[node.uuid] = node; });
        for (var i = 0; i < state.length; i++) {
          var snap = state[i];
          var node = byId[snap.uuid];
          if (!node) continue;
          node.position.set(snap.px, snap.py, snap.pz);
          node.quaternion.set(snap.qx, snap.qy, snap.qz, snap.qw);
          node.scale.set(snap.sx, snap.sy, snap.sz);
          sanitizeObjectTransforms(node);
          node.updateMatrixWorld(true);
        }
        if (selectedAuthoringMesh) attachAuthoringGizmo(selectedAuthoringMesh);
      } finally {
        restoringHistory = false;
      }
    }

    function undoHistory() {
      if (undoStack.length <= 1) return;
      var current = undoStack.pop();
      redoStack.push(current);
      applyHistoryState(undoStack[undoStack.length - 1]);
      updateHistoryButtons();
    }

    function redoHistory() {
      if (redoStack.length === 0) return;
      var next = redoStack.pop();
      undoStack.push(next);
      applyHistoryState(next);
      updateHistoryButtons();
    }

    function setGizmoMode(mode) {
      gizmoMode = mode;
      if (typeof transformControls.setMode === 'function') transformControls.setMode(mode);
      if (btnGizmoTranslate) btnGizmoTranslate.classList.toggle('active', mode === 'translate');
      if (btnGizmoRotate) btnGizmoRotate.classList.toggle('active', mode === 'rotate');
      if (btnGizmoScale) btnGizmoScale.classList.toggle('active', mode === 'scale');
    }

    function applyGizmoSnap() {
      if (gizmoSnap) {
        if (typeof transformControls.setTranslationSnap === 'function') transformControls.setTranslationSnap(0.25);
        if (typeof transformControls.setRotationSnap === 'function') {
          var deg = (THREE.MathUtils && typeof THREE.MathUtils.degToRad === 'function') ? THREE.MathUtils.degToRad(15) : (15 * Math.PI / 180);
          transformControls.setRotationSnap(deg);
        }
        if (typeof transformControls.setScaleSnap === 'function') transformControls.setScaleSnap(0.25);
      } else {
        if (typeof transformControls.setTranslationSnap === 'function') transformControls.setTranslationSnap(null);
        if (typeof transformControls.setRotationSnap === 'function') transformControls.setRotationSnap(null);
        if (typeof transformControls.setScaleSnap === 'function') transformControls.setScaleSnap(null);
      }
      if (btnGizmoSnap) btnGizmoSnap.classList.toggle('active', gizmoSnap);
    }

    function detachAuthoringGizmo() {
      selectedAuthoringMesh = null;
      if (typeof transformControls.detach === 'function') transformControls.detach();
    }

    function attachAuthoringGizmo(mesh) {
      if (!mesh || !mesh.isMesh) {
        detachAuthoringGizmo();
        return;
      }
      selectedAuthoringMesh = mesh;
      transformControls.attach(mesh);
      enableGizmoXRay(transformControls);
    }

    function meshHasMeshDescendant(mesh) {
      var found = false;
      if (!mesh || typeof mesh.traverse !== 'function') return false;
      mesh.traverse(function (child) {
        if (child !== mesh && child.isMesh) found = true;
      });
      return found;
    }

    function collectPhysicsMeshes() {
      var meshes = [];
      if (!currentObject) return meshes;
      currentObject.traverse(function (child) {
        if (child.isMesh && !meshHasMeshDescendant(child)) meshes.push(child);
      });
      return meshes;
    }

    function getMeshWorldPosition(mesh) {
      mesh.updateMatrixWorld(true);
      return mesh.getWorldPosition(new THREE.Vector3());
    }

    function setMeshWorldPosition(mesh, worldPos) {
      if (mesh.parent) {
        mesh.parent.updateMatrixWorld(true);
        var localPos = worldPos.clone();
        mesh.parent.worldToLocal(localPos);
        mesh.position.copy(localPos);
      } else {
        mesh.position.copy(worldPos);
      }
      mesh.updateMatrixWorld(true);
    }

    function moveMeshWorld(mesh, dx, dy, dz) {
      var worldPos = getMeshWorldPosition(mesh);
      worldPos.x += dx;
      worldPos.y += dy;
      worldPos.z += dz;
      setMeshWorldPosition(mesh, worldPos);
    }

    function ensurePhysicsUserData(mesh) {
      if (!mesh.userData) mesh.userData = {};
      if (!mesh.userData.physics) {
        mesh.userData.physics = { bodyType: 'dynamic', restitution: 0.3, friction: 0.5, mass: 1 };
      }
      return mesh.userData.physics;
    }

    function snapshotPhysics() {
      physicsVelocities = [];
      physicsInitial = [];
      var meshes = collectPhysicsMeshes();
      for (var i = 0; i < meshes.length; i++) {
        var mesh = meshes[i];
        ensurePhysicsUserData(mesh);
        physicsInitial.push({
          mesh: mesh,
          px: mesh.position.x, py: mesh.position.y, pz: mesh.position.z,
          rx: mesh.rotation.x, ry: mesh.rotation.y, rz: mesh.rotation.z
        });
        physicsVelocities.push({ mesh: mesh, vx: 0, vy: 0, vz: 0 });
      }
    }

    function velocityFor(mesh) {
      for (var i = 0; i < physicsVelocities.length; i++) {
        if (physicsVelocities[i].mesh === mesh) return physicsVelocities[i];
      }
      var created = { mesh: mesh, vx: 0, vy: 0, vz: 0 };
      physicsVelocities.push(created);
      return created;
    }

    function tickPhysicsSimulation() {
      if (!physicsRunning || !currentObject) return;
      var dt = 1 / 60;
      var gravity = -9.81;
      var meshes = collectPhysicsMeshes();
      for (var i = 0; i < meshes.length; i++) {
        var mesh = meshes[i];
        var phys = ensurePhysicsUserData(mesh);
        if (phys.bodyType !== 'dynamic') continue;
        var vel = velocityFor(mesh);
        vel.vy += gravity * dt;
        moveMeshWorld(mesh, vel.vx * dt, vel.vy * dt, vel.vz * dt);
        var box = new THREE.Box3().setFromObject(mesh);
        if (box.min.y <= 0) {
          moveMeshWorld(mesh, 0, -box.min.y, 0);
          var restitution = phys.restitution !== undefined ? phys.restitution : 0.3;
          vel.vy = -vel.vy * restitution;
          var friction = phys.friction !== undefined ? phys.friction : 0.5;
          vel.vx *= Math.max(0, 1 - friction * dt * 2);
          vel.vz *= Math.max(0, 1 - friction * dt * 2);
          if (Math.abs(vel.vy) < 0.15) vel.vy = 0;
        }
        sanitizeObjectTransforms(mesh);
      }
      for (var a = 0; a < meshes.length; a++) {
        for (var b = a + 1; b < meshes.length; b++) {
          var meshA = meshes[a];
          var meshB = meshes[b];
          var physA = ensurePhysicsUserData(meshA);
          var physB = ensurePhysicsUserData(meshB);
          var dynA = physA.bodyType === 'dynamic';
          var dynB = physB.bodyType === 'dynamic';
          if (!dynA && !dynB) continue;
          var boxA = new THREE.Box3().setFromObject(meshA);
          var boxB = new THREE.Box3().setFromObject(meshB);
          if (!boxA.intersectsBox(boxB)) continue;
          var centerA = boxA.getCenter(new THREE.Vector3());
          var centerB = boxB.getCenter(new THREE.Vector3());
          var delta = new THREE.Vector3().subVectors(centerA, centerB);
          var dist = delta.length();
          var normal = dist > 0.001 ? delta.normalize() : new THREE.Vector3(0, 1, 0);
          var sizeA = boxA.getSize(new THREE.Vector3());
          var sizeB = boxB.getSize(new THREE.Vector3());
          var overlapY = ((sizeA.y + sizeB.y) / 2) - Math.abs(centerA.y - centerB.y);
          var velA = velocityFor(meshA);
          var velB = velocityFor(meshB);
          var separation = Math.max(0.01, overlapY * 0.5);
          if (dynA && dynB) {
            moveMeshWorld(meshA, normal.x * separation, normal.y * separation, normal.z * separation);
            moveMeshWorld(meshB, -normal.x * separation, -normal.y * separation, -normal.z * separation);
            velA.vy = -velA.vy * 0.3;
            velB.vy = -velB.vy * 0.3;
          } else if (dynA) {
            moveMeshWorld(meshA, normal.x * separation * 2, normal.y * separation * 2, normal.z * separation * 2);
            velA.vy = -velA.vy * 0.3;
          } else {
            moveMeshWorld(meshB, -normal.x * separation * 2, -normal.y * separation * 2, -normal.z * separation * 2);
            velB.vy = -velB.vy * 0.3;
          }
        }
      }
    }

    function setPhysicsRunning(next) {
      physicsRunning = !!next;
      if (physicsRunning) {
        snapshotPhysics();
        detachAuthoringGizmo();
      }
      if (btnPhysics) {
        btnPhysics.classList.toggle('active', physicsRunning);
        btnPhysics.textContent = physicsRunning ? 'Pause' : 'Physics';
      }
    }

    function resetPhysicsSimulation() {
      physicsRunning = false;
      for (var i = 0; i < physicsInitial.length; i++) {
        var snap = physicsInitial[i];
        if (!snap.mesh) continue;
        snap.mesh.position.set(snap.px, snap.py, snap.pz);
        snap.mesh.rotation.set(snap.rx, snap.ry, snap.rz);
      }
      physicsVelocities = [];
      if (btnPhysics) {
        btnPhysics.classList.remove('active');
        btnPhysics.textContent = 'Physics';
      }
    }

    transformControls.addEventListener('dragging-changed', function (event) {
      authoringGizmoDragging = !!event.value;
      if (controls) controls.enabled = !event.value;
      if (!event.value) {
        if (selectedAuthoringMesh) sanitizeObjectTransforms(selectedAuthoringMesh);
        pushHistoryState();
      }
    });
    transformControls.addEventListener('change', function () {
      if (selectedAuthoringMesh) sanitizeObjectTransforms(selectedAuthoringMesh);
    });

    renderer.domElement.addEventListener('pointerup', function (ev) {
      if (physicsRunning || !currentObject || ev.button !== 0) return;
      if (authoringGizmoDragging) return;
      var dragged = Math.hypot(ev.clientX - ptrDownX, ev.clientY - ptrDownY) > 5;
      if (dragged) {
        detachAuthoringGizmo();
        return;
      }
      var hit = (typeof getHitInfo === 'function') ? getHitInfo(ev) : null;
      if (!hit || !hit.object || !hit.object.isMesh) {
        detachAuthoringGizmo();
        return;
      }
      attachAuthoringGizmo(hit.object);
    });

    if (controls && typeof controls.addEventListener === 'function') {
      controls.addEventListener('start', function () {
        if (!authoringGizmoDragging) detachAuthoringGizmo();
      });
    }

    var originalSetActiveModel = setActiveModel;
    setActiveModel = function (obj, label) {
      detachAuthoringGizmo();
      resetPhysicsSimulation();
      originalSetActiveModel(obj, label);
      undoStack = [];
      redoStack = [];
      pushHistoryState();
    };

    var originalClearPartSelection = clearPartSelection;
    clearPartSelection = function () {
      originalClearPartSelection();
      detachAuthoringGizmo();
    };
    var partDimsCloseEl = document.getElementById('partDimsClose');
    if (partDimsCloseEl) {
      partDimsCloseEl.removeEventListener('click', originalClearPartSelection);
      partDimsCloseEl.addEventListener('click', clearPartSelection);
    }

    if (btnUndo) btnUndo.addEventListener('click', undoHistory);
    if (btnRedo) btnRedo.addEventListener('click', redoHistory);
    if (btnGizmoTranslate) btnGizmoTranslate.addEventListener('click', function () { setGizmoMode('translate'); });
    if (btnGizmoRotate) btnGizmoRotate.addEventListener('click', function () { setGizmoMode('rotate'); });
    if (btnGizmoScale) btnGizmoScale.addEventListener('click', function () { setGizmoMode('scale'); });
    if (btnGizmoSnap) btnGizmoSnap.addEventListener('click', function () { gizmoSnap = !gizmoSnap; applyGizmoSnap(); });
    if (btnPhysics) btnPhysics.addEventListener('click', function () { setPhysicsRunning(!physicsRunning); });
    if (btnPhysicsReset) btnPhysicsReset.addEventListener('click', resetPhysicsSimulation);

    document.addEventListener('keydown', function (ev) {
      var tag = (ev.target && ev.target.tagName) ? ev.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (ev.target && ev.target.isContentEditable)) return;
      if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'z' || ev.key === 'Z')) {
        ev.preventDefault();
        if (ev.shiftKey) redoHistory();
        else undoHistory();
        return;
      }
      if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'y' || ev.key === 'Y')) {
        ev.preventDefault();
        redoHistory();
        return;
      }
      if (ev.ctrlKey || ev.metaKey) return;
      if (ev.key === 'w' || ev.key === 'W') { ev.preventDefault(); setGizmoMode('translate'); }
      else if (ev.key === 'e' || ev.key === 'E') { ev.preventDefault(); setGizmoMode('rotate'); }
      else if (ev.key === 'r' || ev.key === 'R') { ev.preventDefault(); setGizmoMode('scale'); }
      else if (ev.key === 's' || ev.key === 'S') { ev.preventDefault(); gizmoSnap = !gizmoSnap; applyGizmoSnap(); }
    });

    var originalAnimate = animate;
    animate = function () {
      tickPhysicsSimulation();
      originalAnimate();
    };

    setGizmoMode('translate');
    applyGizmoSnap();
    pushHistoryState();
    updateHistoryButtons();
  })();
`;
}
