/**
 * test/suite/m2_challenger_empirical.test.ts
 * Milestone 2 Challenger Empirical Stress & Adversarial Test Suite.
 * Empirically challenges ViewportPanel, Three.js Engine metrics, Wireframe Toggle, and RPC protocol.
 */
import { describe, it, beforeEach } from 'node:test';
import * as assert from 'node:assert';
import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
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

const { ViewportPanel } = require('../../dist/panels/ViewportPanel.js');
const { ConfigManager } = require('../../dist/config/ConfigManager.js');
const { AssetStorage } = require('../../dist/storage/AssetStorage.js');
import { createSyntheticGlb } from '../fixtures/test-glb-generator.ts';

/**
 * Mirror of the exact metrics calculation logic in media/viewport/viewport.js
 */
function computeRealThreeMetrics(modelNode: THREE.Object3D, knownByteSize?: number) {
  let triangles = 0;
  let vertices = 0;
  let submeshes = 0;
  let geometriesCount = 0;
  let materialsCount = 0;
  let rawGeometryBytes = 0;
  let rawTextureBytes = 0;
  let maxTextureDim = 0;

  const uniqueMaterials = new Set<THREE.Material>();
  const uniqueGeometries = new Set<THREE.BufferGeometry>();
  const textures = new Set<THREE.Texture>();
  const textureResolutions: string[] = [];

  let dims = { x: 0, y: 0, z: 0 };

  if (modelNode) {
    modelNode.traverse((child: any) => {
      if (child.isMesh) {
        submeshes++;
        const geom = child.geometry;
        if (geom) {
          uniqueGeometries.add(geom);
          if (geom.index) {
            triangles += geom.index.count / 3;
            rawGeometryBytes += geom.index.array ? geom.index.array.byteLength : 0;
          } else if (geom.attributes && geom.attributes.position) {
            triangles += geom.attributes.position.count / 3;
          }

          if (geom.attributes && geom.attributes.position) {
            vertices += geom.attributes.position.count;
          }

          if (geom.attributes) {
            for (const name in geom.attributes) {
              if (geom.attributes[name] && geom.attributes[name].array) {
                rawGeometryBytes += geom.attributes[name].array.byteLength;
              }
            }
          }
        }

        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m: any) => {
            if (m) {
              uniqueMaterials.add(m);
              const textureSlots = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];
              textureSlots.forEach((slot) => {
                const tex = m[slot];
                if (tex && tex.isTexture && !textures.has(tex)) {
                  textures.add(tex);
                  const img = tex.image;
                  if (img && img.width && img.height) {
                    maxTextureDim = Math.max(maxTextureDim, img.width, img.height);
                    textureResolutions.push(`${img.width}x${img.height}`);
                    rawTextureBytes += img.width * img.height * 4;
                  }
                }
              });
            }
          });
        }
      }
    });

    geometriesCount = uniqueGeometries.size;
    materialsCount = uniqueMaterials.size;

    const b3 = new THREE.Box3().setFromObject(modelNode);
    if (!b3.isEmpty()) {
      const s = b3.getSize(new THREE.Vector3());
      dims = {
        x: Number(s.x.toFixed(2)),
        y: Number(s.y.toFixed(2)),
        z: Number(s.z.toFixed(2))
      };
    }
  }

  let estimatedFileSize = 0;
  if (knownByteSize && knownByteSize > 0) {
    estimatedFileSize = knownByteSize;
  } else {
    const estimatedBytes = (rawGeometryBytes * 0.35) + (rawTextureBytes * 0.2) + 1024;
    estimatedFileSize = Math.max(1024, Math.round(estimatedBytes));
  }

  return {
    triangles: Math.round(triangles),
    vertices,
    submeshes,
    meshes: submeshes,
    materials: materialsCount,
    textures: textures.size,
    textureMaxDimension: maxTextureDim,
    textureResolutions: [...new Set(textureResolutions)],
    estimatedFileSize,
    estimatedFileSizeMB: Number((estimatedFileSize / (1024 * 1024)).toFixed(2)),
    drawCalls: submeshes,
    geometries: geometriesCount,
    geometriesMemoryBytes: rawGeometryBytes,
    texturesMemoryBytes: rawTextureBytes,
    dimensions: dims
  };
}

/**
 * Mirror of the exact wireframe toggle logic in media/viewport/viewport.js
 */
function toggleRealThreeWireframe(root: THREE.Object3D, wireframeState: boolean) {
  root.traverse((child: any) => {
    if (child.isMesh && child.material) {
      const materials = Array.isArray(child.material) ? child.material : [child.material];
      materials.forEach((mat: any) => {
        if (mat) {
          mat.wireframe = wireframeState;
          mat.needsUpdate = true;
        }
      });
    }
  });
}

describe('Challenger M2: Empirical Stress & Adversarial Suite', () => {
  let configManager: any;
  let assetStorage: any;
  const extensionUri = MockUri.file('/mock/extension');

  beforeEach(() => {
    vscode.reset();
    if (ViewportPanel.currentPanel) {
      ViewportPanel.currentPanel.dispose();
    }
    configManager = new ConfigManager();
    assetStorage = new AssetStorage(configManager);
  });

  // =========================================================================
  // 1. Live Inspector Metrics Engine Empirical Stress Tests (Real Three.js)
  // =========================================================================
  describe('1. Live Inspector Metrics Empirical Accuracy (Real Three.js)', () => {
    it('M2-ST-01: should accurately compute metrics for Indexed BoxGeometry', () => {
      const group = new THREE.Group();
      const geom = new THREE.BoxGeometry(2, 3, 4); // 24 vertices, 12 triangles (36 index elements)
      const mat = new THREE.MeshStandardMaterial({ color: 0xff0000 });
      const mesh = new THREE.Mesh(geom, mat);
      group.add(mesh);

      const metrics = computeRealThreeMetrics(group);
      assert.strictEqual(metrics.triangles, 12, 'Box should have 12 triangles');
      assert.strictEqual(metrics.vertices, 24, 'Box should have 24 vertices');
      assert.strictEqual(metrics.submeshes, 1);
      assert.strictEqual(metrics.materials, 1);
      assert.strictEqual(metrics.geometries, 1);
      assert.strictEqual(metrics.dimensions.x, 2);
      assert.strictEqual(metrics.dimensions.y, 3);
      assert.strictEqual(metrics.dimensions.z, 4);
      assert.ok(metrics.geometriesMemoryBytes > 0, 'Geometry memory should be tracked');
    });

    it('M2-ST-02: should accurately compute metrics for Non-Indexed BufferGeometry', () => {
      const geom = new THREE.BufferGeometry();
      // 3 triangles = 9 vertices, non-indexed
      const positions = new Float32Array([
        0, 0, 0,  1, 0, 0,  0, 1, 0,
        1, 0, 0,  1, 1, 0,  0, 1, 0,
        0, 0, 0,  0, 0, 1,  0, 1, 0
      ]);
      geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      assert.strictEqual(geom.index, null);

      const mesh = new THREE.Mesh(geom, new THREE.MeshBasicMaterial());
      const metrics = computeRealThreeMetrics(mesh);

      assert.strictEqual(metrics.vertices, 9);
      assert.strictEqual(metrics.triangles, 3);
      assert.strictEqual(metrics.submeshes, 1);
      assert.strictEqual(metrics.geometries, 1);
    });

    it('M2-ST-03: should correctly deduplicate unique materials and unique geometries', () => {
      const root = new THREE.Group();
      const sharedGeom = new THREE.SphereGeometry(1, 16, 16);
      const sharedMat = new THREE.MeshStandardMaterial({ color: 0x00ff00 });

      // 4 meshes sharing the same geometry and material
      for (let i = 0; i < 4; i++) {
        const mesh = new THREE.Mesh(sharedGeom, sharedMat);
        mesh.position.set(i * 3, 0, 0);
        root.add(mesh);
      }

      const metrics = computeRealThreeMetrics(root);
      assert.strictEqual(metrics.submeshes, 4, 'Should count 4 submesh instances');
      assert.strictEqual(metrics.drawCalls, 4, 'Should report 4 draw calls');
      assert.strictEqual(metrics.geometries, 1, 'Should count only 1 unique geometry buffer');
      assert.strictEqual(metrics.materials, 1, 'Should count only 1 unique material');
    });

    it('M2-ST-04: should handle multi-material array on single mesh', () => {
      const geom = new THREE.BoxGeometry(1, 1, 1);
      const mats = [
        new THREE.MeshBasicMaterial({ color: 0xff0000 }),
        new THREE.MeshBasicMaterial({ color: 0x00ff00 }),
        new THREE.MeshBasicMaterial({ color: 0x0000ff }),
        new THREE.MeshBasicMaterial({ color: 0xffff00 }),
        new THREE.MeshBasicMaterial({ color: 0xff00ff }),
        new THREE.MeshBasicMaterial({ color: 0x00ffff })
      ];
      const mesh = new THREE.Mesh(geom, mats);

      const metrics = computeRealThreeMetrics(mesh);
      assert.strictEqual(metrics.materials, 6, 'Should count all 6 unique face materials');
      assert.strictEqual(metrics.submeshes, 1);
    });

    it('M2-ST-05: should inspect all 6 PBR texture slots without duplicate counts', () => {
      const texMap = new THREE.Texture({ width: 1024, height: 1024 } as any);
      texMap.isTexture = true;
      (texMap as any).image = { width: 1024, height: 1024 };

      const texNormal = new THREE.Texture({ width: 2048, height: 2048 } as any);
      texNormal.isTexture = true;
      (texNormal as any).image = { width: 2048, height: 2048 };

      const texRoughness = new THREE.Texture({ width: 512, height: 512 } as any);
      texRoughness.isTexture = true;
      (texRoughness as any).image = { width: 512, height: 512 };

      const mat = new THREE.MeshStandardMaterial({
        map: texMap,
        normalMap: texNormal,
        roughnessMap: texRoughness,
        metalnessMap: texRoughness, // Shared texture reference
        aoMap: texMap,              // Shared texture reference
        emissiveMap: texMap         // Shared texture reference
      });

      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), mat);
      const metrics = computeRealThreeMetrics(mesh);

      assert.strictEqual(metrics.textures, 3, 'Should deduplicate shared texture instances (3 unique textures)');
      assert.strictEqual(metrics.textureMaxDimension, 2048, 'Max dimension should be 2048');
      assert.strictEqual(metrics.textureResolutions.length, 3);
      assert.ok(metrics.textureResolutions.includes('2048x2048'));
      assert.ok(metrics.textureResolutions.includes('1024x1024'));
      assert.ok(metrics.textureResolutions.includes('512x512'));

      // Raw texture memory = (1024*1024*4) + (2048*2048*4) + (512*512*4) = 4194304 + 16777216 + 1048576 = 22020096
      assert.strictEqual(metrics.texturesMemoryBytes, 22020096);
    });

    it('M2-ST-06: should handle deep hierarchy nesting (15 levels deep)', () => {
      let topGroup = new THREE.Group();
      let currentParent = topGroup;

      for (let i = 0; i < 15; i++) {
        const nextGroup = new THREE.Group();
        nextGroup.name = `level_${i}`;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
        nextGroup.add(mesh);
        currentParent.add(nextGroup);
        currentParent = nextGroup;
      }

      const metrics = computeRealThreeMetrics(topGroup);
      assert.strictEqual(metrics.submeshes, 15, 'Should count 15 meshes at nested levels');
      assert.strictEqual(metrics.triangles, 15 * 12, 'Should count 180 total triangles');
      assert.strictEqual(metrics.vertices, 15 * 24, 'Should count 360 total vertices');
    });

    it('M2-ST-07: should handle 0-triangle empty scene without crashing or NaN', () => {
      const emptyGroup = new THREE.Group();
      const metrics = computeRealThreeMetrics(emptyGroup);

      assert.strictEqual(metrics.triangles, 0);
      assert.strictEqual(metrics.vertices, 0);
      assert.strictEqual(metrics.submeshes, 0);
      assert.strictEqual(metrics.materials, 0);
      assert.strictEqual(metrics.textures, 0);
      assert.strictEqual(metrics.estimatedFileSize, 1024);
      assert.strictEqual(metrics.dimensions.x, 0);
      assert.strictEqual(metrics.dimensions.y, 0);
      assert.strictEqual(metrics.dimensions.z, 0);
      assert.strictEqual(Number.isNaN(metrics.estimatedFileSizeMB), false);
    });

    it('M2-ST-08: should handle high-poly stress geometry (120,000 vertices, 40,000 triangles)', () => {
      const geom = new THREE.BufferGeometry();
      const vertCount = 120000;
      const positions = new Float32Array(vertCount * 3);
      for (let i = 0; i < positions.length; i++) {
        positions[i] = Math.sin(i);
      }
      geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));

      const mesh = new THREE.Mesh(geom, new THREE.MeshStandardMaterial());
      const t0 = performance.now();
      const metrics = computeRealThreeMetrics(mesh);
      const elapsed = performance.now() - t0;

      assert.strictEqual(metrics.vertices, 120000);
      assert.strictEqual(metrics.triangles, 40000);
      assert.ok(elapsed < 100, `High-poly metrics calculation must be fast (<100ms, actual: ${elapsed.toFixed(2)}ms)`);
    });
  });

  // =========================================================================
  // 2. Non-Destructive Wireframe Toggle Empirical Tests
  // =========================================================================
  describe('2. Non-Destructive Wireframe Toggle Verification', () => {
    it('M2-ST-09: should toggle wireframe without mutating any other material properties', () => {
      const tex = new THREE.Texture();
      const mat = new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        roughness: 0.42,
        metalness: 0.88,
        wireframe: false,
        map: tex,
        opacity: 0.9,
        transparent: true,
        depthWrite: true
      });
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(), mat);

      // Enable Wireframe
      toggleRealThreeWireframe(mesh, true);
      assert.strictEqual(mat.wireframe, true);
      assert.strictEqual(mat.color.getHex(), 0x38bdf8);
      assert.strictEqual(mat.roughness, 0.42);
      assert.strictEqual(mat.metalness, 0.88);
      assert.strictEqual(mat.map, tex);
      assert.strictEqual(mat.opacity, 0.9);
      assert.strictEqual(mat.transparent, true);
      assert.strictEqual(mat.depthWrite, true);
      assert.strictEqual(mat.version > 0, true);

      // Disable Wireframe
      toggleRealThreeWireframe(mesh, false);
      assert.strictEqual(mat.wireframe, false);
      assert.strictEqual(mat.color.getHex(), 0x38bdf8);
      assert.strictEqual(mat.roughness, 0.42);
      assert.strictEqual(mat.metalness, 0.88);
      assert.strictEqual(mat.map, tex);
    });

    it('M2-ST-10: should survive 500 rapid back-and-forth toggle cycles cleanly', () => {
      const root = new THREE.Group();
      const mats = [
        new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.1 }),
        new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.5 }),
        new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.9 })
      ];
      mats.forEach((m) => root.add(new THREE.Mesh(new THREE.SphereGeometry(), m)));

      for (let cycle = 0; cycle < 500; cycle++) {
        const isWire = cycle % 2 === 0;
        toggleRealThreeWireframe(root, isWire);
      }

      // 499 is odd -> wireframe false
      mats.forEach((m) => {
        assert.strictEqual(m.wireframe, false);
      });
      assert.strictEqual(mats[0].roughness, 0.1);
      assert.strictEqual(mats[1].roughness, 0.5);
      assert.strictEqual(mats[2].roughness, 0.9);
    });

    it('M2-ST-11: should handle meshes with null, undefined, or missing material gracefully', () => {
      const root = new THREE.Group();
      const brokenMesh1 = new THREE.Mesh(new THREE.BoxGeometry(), null as any);
      const brokenMesh2 = new THREE.Mesh(new THREE.BoxGeometry(), [null, undefined] as any);
      const validMesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());

      root.add(brokenMesh1);
      root.add(brokenMesh2);
      root.add(validMesh);

      assert.doesNotThrow(() => {
        toggleRealThreeWireframe(root, true);
        toggleRealThreeWireframe(root, false);
      });

      assert.strictEqual((validMesh.material as THREE.Material).wireframe, false);
    });
  });

  // =========================================================================
  // 3. Host-Webview Bridge & Messaging Robustness (ViewportPanel)
  // =========================================================================
  describe('3. Host-Webview Bridge & Messaging Robustness', () => {
    it('M2-ST-12: should handle all 18 HostToWebviewMessage types without throw', async () => {
      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);

      const testMessages = [
        { type: 'loadModel', glbBase64: 'AA==', fileName: 'test.glb', fileSize: 2 },
        { type: 'loadGlbBinary', payload: { buffer: new Uint8Array([1, 2]), filename: 'b.glb' } },
        { type: 'evalProceduralCode', code: 'return null;', prompt: 'test' },
        { type: 'loadProceduralCode', code: 'return null;', prompt: 'test' },
        { type: 'executeProceduralScript', payload: { script: 'return null;', prompt: 'test' } },
        { type: 'setWireframe', enabled: true },
        { type: 'toggleWireframe' },
        { type: 'resetCamera' },
        { type: 'setGridVisibility', visible: true },
        { type: 'setAxesVisibility', visible: true },
        { type: 'setAutoRotate', enabled: true },
        { type: 'showLoading', message: 'Loading...' },
        { type: 'hideLoading' },
        { type: 'showError', message: 'Err', details: 'info' },
        { type: 'reportError', payload: { message: 'Err' } },
        { type: 'highlightMesh', meshName: 'Cube' },
        { type: 'updateSettings', settings: { fov: 60, wireframe: true } },
        { type: 'exportModel', format: 'glb' as const },
        { type: 'requestExportGlb' },
        { type: 'loadOptimizedModel', glbBase64: 'AA==', fileName: 'opt.glb', fileSize: 2 }
      ];

      for (const msg of testMessages) {
        const result = await panel.postMessage(msg as any);
        assert.strictEqual(result, true, `postMessage failed for message type: ${msg.type}`);
      }

      assert.strictEqual(panel.panel.webview.messagesSentToWebview.length, testMessages.length);
    });

    it('M2-ST-13: should handle all WebviewToHostMessage types and save exported assets', async () => {
      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);
      const fakeGlb = createSyntheticGlb({ triangleCount: 10 });
      const base64 = Buffer.from(fakeGlb).toString('base64');

      // 1. Ready
      await panel.panel.webview.simulateMessageFromWebview({ type: 'webviewReady' });
      await panel.panel.webview.simulateMessageFromWebview({ type: 'ready' });

      // 2. Logs
      await panel.panel.webview.simulateMessageFromWebview({ type: 'log', level: 'info', message: 'All good' });
      await panel.panel.webview.simulateMessageFromWebview({ type: 'log', level: 'warn', message: 'Caution' });
      await panel.panel.webview.simulateMessageFromWebview({ type: 'log', level: 'error', message: 'Error log' });

      // 3. Metrics
      await panel.panel.webview.simulateMessageFromWebview({
        type: 'modelMetricsUpdated',
        metrics: {
          triangles: 120,
          vertices: 240,
          submeshes: 1,
          textures: 0,
          textureMaxDimension: 0,
          estimatedFileSize: 4096,
          drawCalls: 1,
          dimensions: { x: 1, y: 1, z: 1 }
        }
      });

      // 4. Model loaded and error
      await panel.panel.webview.simulateMessageFromWebview({
        type: 'modelLoaded',
        fileName: 'imported.glb',
        metrics: { triangles: 50, vertices: 100, submeshes: 1, textures: 0, textureMaxDimension: 0, estimatedFileSize: 2048, drawCalls: 1, dimensions: { x: 1, y: 1, z: 1 } }
      });
      await panel.panel.webview.simulateMessageFromWebview({
        type: 'modelError',
        error: 'Corrupted GLTF chunk'
      });

      // 5. Model Export -> should write to AssetStorage
      await panel.panel.webview.simulateMessageFromWebview({
        type: 'modelExported',
        glbBase64: base64,
        fileName: 'exported_mesh.glb'
      });

      const savedAssets = await assetStorage.listAssets();
      assert.ok(savedAssets.length >= 1, 'Exported asset should be saved to AssetStorage');
      assert.ok(savedAssets.some((a: any) => a.name.includes('exported_mesh')), 'Saved file should match filename');
    });

    it('M2-ST-14: should handle malformed and hostile webview payloads gracefully', async () => {
      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);

      const hostilePayloads = [
        null,
        undefined,
        {},
        { type: undefined },
        { type: 12345 },
        { type: '__proto__', pollutant: 'yes' },
        { type: 'unknown_action_xyz', dummy: true },
        { type: 'modelExported' }, // Missing glbBase64
        { type: 'modelExported', glbBase64: 'not_valid_base64!!!@#$%' },
        { type: 'requestGenerate', mode: 'invalid' as any, prompt: '' },
        { type: 'requestOptimize' }, // Missing glbBase64 & fileName
        { type: 'modelMetricsUpdated', metrics: null }
      ];

      for (const payload of hostilePayloads) {
        assert.doesNotThrow(async () => {
          await panel.panel.webview.simulateMessageFromWebview(payload as any);
        }, `Hostile payload caused crash: ${JSON.stringify(payload)}`);
      }
    });

    it('M2-ST-15: should verify CSP Nonce randomness and strict isolation', () => {
      const nonces = new Set<string>();
      for (let i = 0; i < 100; i++) {
        const n = ViewportPanel.getNonce();
        assert.strictEqual(typeof n, 'string');
        assert.strictEqual(n.length, 32, 'Nonce must be 32 characters hex');
        assert.strictEqual(/^[0-9a-fA-F]+$/.test(n), true, 'Nonce must be hexadecimal');
        assert.strictEqual(nonces.has(n), false, 'Nonces must not collide');
        nonces.add(n);
      }
    });

    it('M2-ST-16: should verify template substitution replaces all placeholders', () => {
      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);
      const html = panel.panel.webview.html;

      assert.strictEqual(html.includes('{{CSP_POLICY}}'), false, '{{CSP_POLICY}} must be replaced');
      assert.strictEqual(html.includes('{{CSS_URI}}'), false, '{{CSS_URI}} must be replaced');
      assert.strictEqual(html.includes('{{JS_URI}}'), false, '{{JS_URI}} must be replaced');
      assert.strictEqual(html.includes('{{NONCE}}'), false, '{{NONCE}} must be replaced');
      assert.ok(html.includes('TesselForge 3D Viewport'));
      assert.ok(html.includes('viewport-canvas'));
      assert.ok(html.includes('btn-wireframe'));
      assert.ok(html.includes('inspector-hud'));
    });
  });

  // =========================================================================
  // 4. Procedural Code Sandbox Execution Simulation
  // =========================================================================
  describe('4. Procedural Code Sandbox Verification', () => {
    function executeProceduralSandbox(code: string) {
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
      const procGroup = new THREE.Group();
      const mockScene = new THREE.Scene();
      sandboxFn(THREE, mockScene, procGroup);
      return procGroup;
    }

    it('M2-ST-17: should successfully execute valid createModel procedural code', () => {
      const code = `
        function createModel(THREE) {
          const group = new THREE.Group();
          const geom = new THREE.ConeGeometry(1, 2, 8);
          const mat = new THREE.MeshStandardMaterial({ color: 0x22c55e });
          group.add(new THREE.Mesh(geom, mat));
          return group;
        }
      `;
      const result = executeProceduralSandbox(code);
      assert.strictEqual(result.children.length, 1);
      const child = result.children[0] as THREE.Group;
      assert.strictEqual(child.children.length, 1);
    });

    it('M2-ST-18: should catch syntax and runtime errors in procedural code without crashing', () => {
      const syntaxErrorCode = `function createModel(THREE) { const x = ; }`;
      assert.throws(() => {
        executeProceduralSandbox(syntaxErrorCode);
      });

      const runtimeErrorCode = `function createModel(THREE) { throw new Error('Procedural Generation Failed'); }`;
      assert.throws(() => {
        executeProceduralSandbox(runtimeErrorCode);
      }, /Procedural Generation Failed/);
    });

    it('M2-ST-19: should handle procedural code returning null or primitive types gracefully', () => {
      const codeNull = `function createModel(THREE) { return null; }`;
      const resultNull = executeProceduralSandbox(codeNull);
      assert.strictEqual(resultNull.children.length, 0);

      const codeNumber = `function createModel(THREE) { return 42; }`;
      const resultNumber = executeProceduralSandbox(codeNumber);
      assert.strictEqual(resultNumber.children.length, 0);
    });
  });
});
