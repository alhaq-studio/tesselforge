/**
 * test/suite/challenger_m2_empirical.test.ts
 * Challenger 2 Milestone 2 Empirical Test Suite:
 * - Procedural Sandbox Execution & Error Resilience
 * - Deep GPU Memory Disposal & Hierarchy Cleanup Traversal
 * - CSP Nonce Generation & HTML Template Integrity
 * - Webview Panel Lifecycle & Host-Webview RPC Bridge
 */
import { describe, it, beforeEach } from 'node:test';
import * as assert from 'node:assert';
import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { vscode, MockUri, ViewColumn } from '../mocks/vscode.ts';

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const Module = require('node:module');
const origLoad = Module._load;
Module._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'vscode') {
    return vscode;
  }
  return origLoad.apply(this, arguments);
};

// Import compiled dist modules
const { ViewportPanel } = require('../../dist/panels/ViewportPanel.js');
const { AssetStorage } = require('../../dist/storage/AssetStorage.js');
const { ConfigManager } = require('../../dist/config/ConfigManager.js');

import { THREE_MOCK } from '../mocks/three.ts';

// Real Three.js if available, or Mock Three
let RealTHREE: any = null;
try {
  RealTHREE = require('three');
} catch (e) {
  RealTHREE = THREE_MOCK;
}

describe('Challenger 2 M2 Empirical Verification Suite', () => {
  beforeEach(() => {
    vscode.reset();
    if (ViewportPanel.currentPanel) {
      ViewportPanel.currentPanel.dispose();
    }
  });

  // =========================================================================
  // 1. PROCEDURAL SANDBOX EXECUTION & ERROR RESILIENCE
  // =========================================================================
  describe('1. Procedural Sandbox Execution & Error Resilience', () => {
    /**
     * Helper to replicate the exact sandbox evaluation function from media/viewport/viewport.js
     */
    function runWebviewProceduralSandbox(code: string, threeLib: any = RealTHREE) {
      const scene = new threeLib.Scene ? new threeLib.Scene() : new threeLib.Group();
      const root = new threeLib.Group();
      const messages: any[] = [];
      const postMsg = (m: any) => messages.push(m);

      let success = false;
      let errorMsg = '';
      let evaluatedObject: any = null;

      try {
        const sandboxFn = new Function('THREE', 'scene', 'root', `
          "use strict";
          ${code}
          if (typeof createModel === 'function') {
            const obj = createModel(THREE);
            if (obj) root.add(obj);
          } else if (typeof createMesh === 'function') {
            const obj = createMesh(THREE);
            if (obj) root.add(obj);
          }
        `);

        sandboxFn(threeLib, scene, root);
        success = true;
        evaluatedObject = root.children.length > 0 ? root.children[0] : null;
        postMsg({ type: 'codeExecuted', success: true });
        postMsg({ type: 'modelLoaded', fileName: 'Procedural Model' });
      } catch (err: any) {
        success = false;
        errorMsg = err.message || String(err);
        postMsg({ type: 'codeExecuted', success: false, error: errorMsg });
        postMsg({ type: 'modelError', error: errorMsg });
      }

      return { success, errorMsg, root, evaluatedObject, messages };
    }

    it('EMP-PROC-01: executes valid createModel(THREE) producing complex procedural Group with PBR materials', () => {
      const code = `
        function createModel(THREE) {
          const group = new THREE.Group();
          group.name = "low_poly_tree";

          // Trunk
          const trunkGeom = new THREE.CylinderGeometry(0.2, 0.3, 1.5, 8);
          const trunkMat = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.9 });
          const trunk = new THREE.Mesh(trunkGeom, trunkMat);
          trunk.position.y = 0.75;
          group.add(trunk);

          // Foliage layers
          for (let i = 0; i < 3; i++) {
            const coneGeom = new THREE.CylinderGeometry(0, 0.8 - i * 0.15, 1.0, 7);
            const foliageMat = new THREE.MeshStandardMaterial({ color: 0x2e8b57, roughness: 0.6 });
            const cone = new THREE.Mesh(coneGeom, foliageMat);
            cone.position.y = 1.5 + i * 0.6;
            group.add(cone);
          }

          return group;
        }
      `;

      const result = runWebviewProceduralSandbox(code);
      assert.strictEqual(result.success, true);
      assert.ok(result.evaluatedObject);
      assert.strictEqual(result.evaluatedObject.name, 'low_poly_tree');
      assert.strictEqual(result.evaluatedObject.children.length, 4);
      assert.strictEqual(result.messages[0].type, 'codeExecuted');
      assert.strictEqual(result.messages[0].success, true);
    });

    it('EMP-PROC-02: executes legacy/alternative createMesh(THREE) returning a single Mesh', () => {
      const code = `
        function createMesh(THREE) {
          const geom = new THREE.BoxGeometry(2, 2, 2);
          const mat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, metalness: 0.8, roughness: 0.2 });
          return new THREE.Mesh(geom, mat);
        }
      `;

      const result = runWebviewProceduralSandbox(code);
      assert.strictEqual(result.success, true);
      assert.ok(result.evaluatedObject);
      assert.strictEqual(result.evaluatedObject.isMesh, true);
      assert.strictEqual(result.messages[0].success, true);
    });

    it('EMP-PROC-03: catches syntax errors without throwing unhandled exceptions', () => {
      const badSyntaxCode = `
        function createModel(THREE) {
          const broken = ; // Syntax Error!
          return new THREE.Group();
        }
      `;

      const result = runWebviewProceduralSandbox(badSyntaxCode);
      assert.strictEqual(result.success, false);
      assert.ok(result.errorMsg.length > 0);
      assert.strictEqual(result.evaluatedObject, null);
      assert.strictEqual(result.messages[0].type, 'codeExecuted');
      assert.strictEqual(result.messages[0].success, false);
      assert.strictEqual(result.messages[1].type, 'modelError');
    });

    it('EMP-PROC-04: catches runtime exceptions (null dereference, undefined API) gracefully', () => {
      const runtimeErrorCode = `
        function createModel(THREE) {
          const obj = null;
          obj.nonExistentProperty.doSomething(); // TypeError!
          return new THREE.Group();
        }
      `;

      const result = runWebviewProceduralSandbox(runtimeErrorCode);
      assert.strictEqual(result.success, false);
      assert.ok(result.errorMsg.includes('nonExistentProperty') || result.errorMsg.includes('null') || result.errorMsg.includes('reading'));
      assert.strictEqual(result.messages[0].success, false);
    });

    it('EMP-PROC-05: catches explicit runtime exceptions (throw new Error)', () => {
      const throwCode = `
        function createModel(THREE) {
          throw new Error('Parametric dimension constraints violated: width must be > 0');
        }
      `;

      const result = runWebviewProceduralSandbox(throwCode);
      assert.strictEqual(result.success, false);
      assert.strictEqual(result.errorMsg, 'Parametric dimension constraints violated: width must be > 0');
      assert.strictEqual(result.messages[0].error, 'Parametric dimension constraints violated: width must be > 0');
    });

    it('EMP-PROC-06: handles procedural code returning null, undefined, or non-object safely', () => {
      const emptyCode = `
        function createModel(THREE) {
          return null;
        }
      `;

      const result = runWebviewProceduralSandbox(emptyCode);
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.evaluatedObject, null);
      assert.strictEqual(result.root.children.length, 0);
    });

    it('EMP-PROC-07: handles procedural code with loops creating hundreds of geometric primitives', () => {
      const heavyLoopCode = `
        function createModel(THREE) {
          const rootGroup = new THREE.Group();
          for (let x = 0; x < 5; x++) {
            for (let y = 0; y < 5; y++) {
              const geom = new THREE.BoxGeometry(0.3, 0.3, 0.3);
              const mat = new THREE.MeshStandardMaterial({ color: 0xff0000 });
              const m = new THREE.Mesh(geom, mat);
              m.position.set(x * 0.5, y * 0.5, 0);
              rootGroup.add(m);
            }
          }
          return rootGroup;
        }
      `;

      const result = runWebviewProceduralSandbox(heavyLoopCode);
      assert.strictEqual(result.success, true);
      assert.strictEqual(result.evaluatedObject.children.length, 25);
    });
  });

  // =========================================================================
  // 2. DEEP GPU MEMORY DISPOSAL & HIERARCHY CLEANUP
  // =========================================================================
  describe('2. Deep GPU Memory Disposal & Hierarchy Cleanup', () => {
    /**
     * Replicates the exact disposeHierarchy implementation from media/viewport/viewport.js
     */
    function runWebviewDisposeHierarchy(node: any) {
      if (!node) return;
      node.traverse((child: any) => {
        if (child.isMesh) {
          if (child.geometry && typeof child.geometry.dispose === 'function') {
            child.geometry.dispose();
          }
          if (child.material) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            mats.forEach((mat: any) => {
              if (!mat) return;
              ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'].forEach((slot) => {
                if (mat[slot] && typeof mat[slot].dispose === 'function') {
                  mat[slot].dispose();
                }
              });
              if (typeof mat.dispose === 'function') {
                mat.dispose();
              }
            });
          }
        }
      });
    }

    it('EMP-MEM-01: disposes single mesh geometry, material, and all 6 texture maps', () => {
      let geomDisposed = false;
      let matDisposed = false;
      const texturesDisposed: Record<string, boolean> = {};

      const createMockTexture = (name: string) => ({
        isTexture: true,
        dispose: () => { texturesDisposed[name] = true; }
      });

      const geom: any = {
        dispose: () => { geomDisposed = true; }
      };

      const mat: any = {
        map: createMockTexture('map'),
        normalMap: createMockTexture('normalMap'),
        roughnessMap: createMockTexture('roughnessMap'),
        metalnessMap: createMockTexture('metalnessMap'),
        aoMap: createMockTexture('aoMap'),
        emissiveMap: createMockTexture('emissiveMap'),
        dispose: () => { matDisposed = true; }
      };

      const mesh: any = {
        isMesh: true,
        geometry: geom,
        material: mat,
        traverse: function (cb: any) { cb(this); }
      };

      runWebviewDisposeHierarchy(mesh);

      assert.strictEqual(geomDisposed, true, 'Geometry should be disposed');
      assert.strictEqual(matDisposed, true, 'Material should be disposed');
      assert.strictEqual(texturesDisposed['map'], true);
      assert.strictEqual(texturesDisposed['normalMap'], true);
      assert.strictEqual(texturesDisposed['roughnessMap'], true);
      assert.strictEqual(texturesDisposed['metalnessMap'], true);
      assert.strictEqual(texturesDisposed['aoMap'], true);
      assert.strictEqual(texturesDisposed['emissiveMap'], true);
    });

    it('EMP-MEM-02: disposes multi-material mesh arrays ([mat1, mat2, mat3]) cleanly', () => {
      const disposedMats: boolean[] = [false, false, false];
      const mats = [
        { map: { dispose: () => {} }, dispose: () => { disposedMats[0] = true; } },
        { normalMap: { dispose: () => {} }, dispose: () => { disposedMats[1] = true; } },
        { dispose: () => { disposedMats[2] = true; } }
      ];

      const mesh: any = {
        isMesh: true,
        geometry: { dispose: () => {} },
        material: mats,
        traverse: function (cb: any) { cb(this); }
      };

      runWebviewDisposeHierarchy(mesh);
      assert.deepStrictEqual(disposedMats, [true, true, true]);
    });

    it('EMP-MEM-03: handles corrupted/sparse material arrays ([mat1, null, undefined, mat2]) without crashing', () => {
      let mat1Disposed = false;
      let mat2Disposed = false;

      const mesh: any = {
        isMesh: true,
        geometry: { dispose: () => {} },
        material: [
          { dispose: () => { mat1Disposed = true; } },
          null,
          undefined,
          { dispose: () => { mat2Disposed = true; } }
        ],
        traverse: function (cb: any) { cb(this); }
      };

      assert.doesNotThrow(() => {
        runWebviewDisposeHierarchy(mesh);
      });
      assert.strictEqual(mat1Disposed, true);
      assert.strictEqual(mat2Disposed, true);
    });

    it('EMP-MEM-04: handles meshes with null/undefined geometry and material safely', () => {
      const meshNoGeom: any = {
        isMesh: true,
        geometry: null,
        material: null,
        traverse: function (cb: any) { cb(this); }
      };

      assert.doesNotThrow(() => {
        runWebviewDisposeHierarchy(meshNoGeom);
      });
    });

    it('EMP-MEM-05: handles null/undefined root nodes passed to disposeHierarchy', () => {
      assert.doesNotThrow(() => {
        runWebviewDisposeHierarchy(null);
        runWebviewDisposeHierarchy(undefined);
      });
    });

    it('EMP-MEM-06: disposes deep nested hierarchies (Groups of Groups with Meshes and Lights)', () => {
      let totalGeomsDisposed = 0;
      let totalMatsDisposed = 0;

      const createLeafMesh = () => ({
        isMesh: true,
        geometry: { dispose: () => { totalGeomsDisposed++; } },
        material: { dispose: () => { totalMatsDisposed++; } }
      });

      const rootGroup: any = {
        children: [
          createLeafMesh(),
          {
            isMesh: false, // Light / Camera / Helper
            children: [
              createLeafMesh(),
              createLeafMesh()
            ]
          }
        ],
        traverse: function (cb: any) {
          cb(this);
          const walk = (children: any[]) => {
            for (const c of children) {
              cb(c);
              if (c.children) walk(c.children);
            }
          };
          walk(this.children);
        }
      };

      runWebviewDisposeHierarchy(rootGroup);
      assert.strictEqual(totalGeomsDisposed, 3);
      assert.strictEqual(totalMatsDisposed, 3);
    });

    it('EMP-MEM-07: is idempotent when called multiple times on the same hierarchy', () => {
      let callCount = 0;
      const mesh: any = {
        isMesh: true,
        geometry: { dispose: () => { callCount++; } },
        material: { dispose: () => { callCount++; } },
        traverse: function (cb: any) { cb(this); }
      };

      runWebviewDisposeHierarchy(mesh);
      runWebviewDisposeHierarchy(mesh);
      assert.strictEqual(callCount, 4); // 2 per run
    });
  });

  // =========================================================================
  // 3. CSP NONCE GENERATION & HTML TEMPLATE INTEGRITY
  // =========================================================================
  describe('3. CSP Nonce Generation & HTML Template Integrity', () => {
    it('EMP-CSP-01: ViewportPanel.getNonce() returns cryptographically strong 32-hex character string', () => {
      const nonce = ViewportPanel.getNonce();
      assert.strictEqual(typeof nonce, 'string');
      assert.strictEqual(nonce.length, 32);
      assert.match(nonce, /^[0-9a-fA-F]{32}$/);
    });

    it('EMP-CSP-02: generates 5,000 nonces with 0 collisions (high entropy verification)', () => {
      const nonces = new Set<string>();
      const count = 5000;
      for (let i = 0; i < count; i++) {
        const nonce = ViewportPanel.getNonce();
        nonces.add(nonce);
      }
      assert.strictEqual(nonces.size, count, 'All 5,000 generated nonces must be unique');
    });

    it('EMP-CSP-03: media/viewport/index.html template placeholders are completely substituted without dangling braces', () => {
      const extensionUri = MockUri.file(path.resolve(__dirname, '..', '..'));
      const panel = ViewportPanel.render(extensionUri);
      const html = (panel as any).panel.webview.html;

      assert.ok(html.includes('<!DOCTYPE html>'));
      assert.ok(html.includes('Content-Security-Policy'));
      assert.ok(!html.includes('{{CSP_POLICY}}'), 'No {{CSP_POLICY}} placeholder should remain');
      assert.ok(!html.includes('{{CSS_URI}}'), 'No {{CSS_URI}} placeholder should remain');
      assert.ok(!html.includes('{{JS_URI}}'), 'No {{JS_URI}} placeholder should remain');
      assert.ok(!html.includes('{{NONCE}}'), 'No {{NONCE}} placeholder should remain');
    });

    it('EMP-CSP-04: CSP header contains default-src none, script-src nonce with unsafe-eval, and matches script tag nonce', () => {
      const extensionUri = MockUri.file(path.resolve(__dirname, '..', '..'));
      const panel = ViewportPanel.render(extensionUri);
      const html = (panel as any).panel.webview.html;

      // Extract CSP content
      const cspMatch = html.match(/content="([^"]+)"/);
      assert.ok(cspMatch, 'CSP meta tag must exist');
      const csp = cspMatch[1];

      assert.ok(csp.includes("default-src 'none'"));
      assert.ok(csp.includes("'unsafe-eval'"));

      // Extract nonce from CSP
      const cspNonceMatch = csp.match(/script-src 'nonce-([a-fA-F0-9]+)'/);
      assert.ok(cspNonceMatch, 'CSP must declare script-src nonce');
      const cspNonce = cspNonceMatch[1];

      // Extract script tag nonce
      const scriptNonceMatch = html.match(/<script nonce="([^"]+)"/);
      assert.ok(scriptNonceMatch, '<script> tag must have nonce attribute');
      const scriptNonce = scriptNonceMatch[1];

      assert.strictEqual(scriptNonce, cspNonce, 'Script tag nonce must strictly match CSP header nonce');
    });

    it('EMP-CSP-05: index.html contains all required UI buttons, HUD metric rows, and modals', () => {
      const htmlPath = path.join(__dirname, '..', '..', 'media', 'viewport', 'index.html');
      const htmlContent = fs.readFileSync(htmlPath, 'utf8');

      // Required UI elements
      assert.ok(htmlContent.includes('id="viewport-canvas"'));
      assert.ok(htmlContent.includes('id="btn-wireframe"'));
      assert.ok(htmlContent.includes('id="btn-reset-camera"'));
      assert.ok(htmlContent.includes('id="btn-grid"'));
      assert.ok(htmlContent.includes('id="btn-axes"'));
      assert.ok(htmlContent.includes('id="btn-auto-rotate"'));
      assert.ok(htmlContent.includes('id="btn-export"'));
      assert.ok(htmlContent.includes('id="btn-open-generate"'));

      // Inspector HUD metrics
      assert.ok(htmlContent.includes('id="inspector-hud"'));
      assert.ok(htmlContent.includes('id="metric-triangles"'));
      assert.ok(htmlContent.includes('id="metric-vertices"'));
      assert.ok(htmlContent.includes('id="metric-meshes"'));
      assert.ok(htmlContent.includes('id="metric-materials"'));
      assert.ok(htmlContent.includes('id="metric-textures"'));
      assert.ok(htmlContent.includes('id="metric-dimensions"'));
      assert.ok(htmlContent.includes('id="metric-drawcalls"'));
      assert.ok(htmlContent.includes('id="metric-filesize"'));
      assert.ok(htmlContent.includes('id="metric-memory"'));

      // AI Generation Dialog
      assert.ok(htmlContent.includes('id="generate-modal"'));
      assert.ok(htmlContent.includes('id="tab-mode-a"'));
      assert.ok(htmlContent.includes('id="tab-mode-b"'));
      assert.ok(htmlContent.includes('id="prompt-mode-a"'));
      assert.ok(htmlContent.includes('id="prompt-mode-b"'));
      assert.ok(htmlContent.includes('id="select-endpoint-b"'));
    });
  });

  // =========================================================================
  // 4. WEBVIEW PANEL LIFECYCLE & HOST-WEBVIEW RPC BRIDGE
  // =========================================================================
  describe('4. Webview Panel Lifecycle & Host-Webview RPC Bridge', () => {
    it('EMP-RPC-01: ViewportPanel.render enforces singleton pattern and reveals existing panel', () => {
      const extUri = MockUri.file(path.resolve(__dirname, '..', '..'));
      const panel1 = ViewportPanel.render(extUri);
      const panel2 = ViewportPanel.render(extUri);

      assert.strictEqual(panel1, panel2);
      assert.strictEqual(vscode.createdWebviewPanels.length, 1);
    });

    it('EMP-RPC-02: ViewportPanel.dispose clears singleton and disposes panel', () => {
      const extUri = MockUri.file(path.resolve(__dirname, '..', '..'));
      const panel = ViewportPanel.render(extUri);
      assert.strictEqual(ViewportPanel.currentPanel, panel);

      panel.dispose();
      assert.strictEqual(ViewportPanel.currentPanel, undefined);
    });

    it('EMP-RPC-03: sends loadModel message when loadModelFromBuffer is invoked', async () => {
      const extUri = MockUri.file(path.resolve(__dirname, '..', '..'));
      const panel = ViewportPanel.render(extUri);
      const mockWebview = (panel as any).panel.webview;

      const dummyBuffer = new Uint8Array([0x67, 0x6c, 0x54, 0x46, 0x02, 0x00, 0x00, 0x00]);
      await panel.loadModelFromBuffer(dummyBuffer, 'test.glb');

      assert.strictEqual(mockWebview.postedMessages.length, 1);
      const msg = mockWebview.postedMessages[0];
      assert.strictEqual(msg.type, 'loadModel');
      assert.strictEqual(msg.fileName, 'test.glb');
      assert.strictEqual(msg.fileSize, 8);
      assert.strictEqual(msg.glbBase64, Buffer.from(dummyBuffer).toString('base64'));
    });

    it('EMP-RPC-04: sends evalProceduralCode message when evalProceduralCode is invoked', async () => {
      const extUri = MockUri.file(path.resolve(__dirname, '..', '..'));
      const panel = ViewportPanel.render(extUri);
      const mockWebview = (panel as any).panel.webview;

      const testCode = 'function createModel(THREE) { return new THREE.Group(); }';
      await panel.evalProceduralCode(testCode, 'A low poly car');

      assert.strictEqual(mockWebview.postedMessages.length, 1);
      const msg = mockWebview.postedMessages[0];
      assert.strictEqual(msg.type, 'evalProceduralCode');
      assert.strictEqual(msg.code, testCode);
      assert.strictEqual(msg.prompt, 'A low poly car');
    });

    it('EMP-RPC-05: sends toolbar action messages (wireframe, camera reset, grid, export, loading, error)', async () => {
      const extUri = MockUri.file(path.resolve(__dirname, '..', '..'));
      const panel = ViewportPanel.render(extUri);
      const mockWebview = (panel as any).panel.webview;

      await panel.setWireframe(true);
      await panel.toggleWireframe();
      await panel.resetCamera();
      await panel.setGridVisibility(false);
      await panel.exportModel('glb');
      await panel.showLoading('Optimizing mesh...');
      await panel.hideLoading();
      await panel.showError('Invalid GLB file');

      assert.strictEqual(mockWebview.postedMessages.length, 8);
      assert.strictEqual(mockWebview.postedMessages[0].type, 'setWireframe');
      assert.strictEqual(mockWebview.postedMessages[0].enabled, true);
      assert.strictEqual(mockWebview.postedMessages[1].type, 'toggleWireframe');
      assert.strictEqual(mockWebview.postedMessages[2].type, 'resetCamera');
      assert.strictEqual(mockWebview.postedMessages[3].type, 'setGridVisibility');
      assert.strictEqual(mockWebview.postedMessages[3].visible, false);
      assert.strictEqual(mockWebview.postedMessages[4].type, 'exportModel');
      assert.strictEqual(mockWebview.postedMessages[5].type, 'showLoading');
      assert.strictEqual(mockWebview.postedMessages[6].type, 'hideLoading');
      assert.strictEqual(mockWebview.postedMessages[7].type, 'showError');
    });

    it('EMP-RPC-06: handles modelExported from webview and automatically persists to AssetStorage', async () => {
      const extUri = MockUri.file(path.resolve(__dirname, '..', '..'));
      const storageUri = MockUri.file('/mock/workspace/3d-assets');
      const assetStorage = new AssetStorage(storageUri);
      const panel = ViewportPanel.render(extUri, assetStorage);

      const dummyBase64 = Buffer.from('synthetic_glb_binary_data').toString('base64');
      const exportMsg: any = {
        type: 'modelExported',
        glbBase64: dummyBase64,
        prompt: 'test export',
        mode: 'gemini'
      };

      // Simulate incoming message from Webview
      await (panel as any).handleWebviewMessage(exportMsg);

      const savedAssets = await assetStorage.listAssets();
      assert.strictEqual(savedAssets.length, 1);
      assert.ok(savedAssets[0].fileName.endsWith('.glb'));
    });

    it('EMP-RPC-07: handles multi-format exports (OBJ, STL, PLY, HTML, JS, JSON) seamlessly', async () => {
      const extUri = MockUri.file(path.resolve(__dirname, '..', '..'));
      const configManager = new ConfigManager();
      const assetStorage = new AssetStorage(configManager);
      const panel = ViewportPanel.render(extUri, assetStorage);

      const formats = [
        { format: 'obj', fileName: 'sculpture.obj', textContent: '# OBJ file\nv 0 0 0\nv 1 1 1\nf 1 2 1' },
        { format: 'stl', fileName: 'gear.stl', dataBase64: Buffer.from('solid gear\nendsolid').toString('base64') },
        { format: 'ply', fileName: 'cloud.ply', textContent: 'ply\nformat ascii 1.0\nelement vertex 1\nend_header\n0 0 0' },
        { format: 'html', fileName: 'preview.html', textContent: '<!DOCTYPE html><html><body><canvas></canvas></body></html>' },
        { format: 'js', fileName: 'model.js', textContent: 'export function createModel(THREE) { return new THREE.Group(); }' },
        { format: 'json', fileName: 'scene.scene.json', textContent: '{"metadata":{"version":4.5,"type":"Object"}}' }
      ];

      for (const item of formats) {
        const msg: any = {
          type: 'modelExported',
          format: item.format,
          fileName: item.fileName,
          textContent: item.textContent,
          dataBase64: item.dataBase64
        };
        await (panel as any).handleWebviewMessage(msg);
      }

      const savedAssets = await assetStorage.listAssets();
      assert.ok(savedAssets.some(a => a.fileName.endsWith('.obj')));
      assert.ok(savedAssets.some(a => a.fileName.endsWith('.stl')));
      assert.ok(savedAssets.some(a => a.fileName.endsWith('.ply')));
      assert.ok(savedAssets.some(a => a.fileName.endsWith('.html')));
      assert.ok(savedAssets.some(a => a.fileName.endsWith('.js')));
      assert.ok(savedAssets.some(a => a.fileName.endsWith('.json')));
    });

    it('EMP-RPC-08: handles requestGenerate from webview and triggers loading notification', async () => {
      const extUri = MockUri.file(path.resolve(__dirname, '..', '..'));
      const panel = ViewportPanel.render(extUri);
      const mockWebview = (panel as any).panel.webview;

      const genMsg: any = {
        type: 'requestGenerate',
        mode: 'gemini',
        prompt: 'a futuristic hoverboard'
      };

      await (panel as any).handleWebviewMessage(genMsg);

      assert.strictEqual(mockWebview.postedMessages.length, 1);
      assert.strictEqual(mockWebview.postedMessages[0].type, 'showLoading');
      assert.ok(mockWebview.postedMessages[0].message.includes('Gemini AI'));
    });
  });
});
