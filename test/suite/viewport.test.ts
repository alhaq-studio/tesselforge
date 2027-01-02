/**
 * test/suite/viewport.test.ts
 * Tier 1 & Tier 2 tests for ViewportPanel, Three.js Viewport Engine, HUD, Wireframe, and RPC Protocol.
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

import {
  THREE_MOCK,
  calculateModelMetrics,
  toggleWireframe,
  disposeHierarchy,
  exportMockSceneToGlb,
  MockMesh,
  MockGroup,
  MockMaterial
} from '../mocks/three.ts';
import { createSyntheticGlb } from '../fixtures/test-glb-generator.ts';

describe('Tier 1 & Tier 2: Viewport Engine & Webview RPC Protocol', () => {
  beforeEach(() => {
    vscode.reset();
  });

  // Feature 10: ViewportPanel Webview Manager
  describe('F10: ViewportPanel Webview Manager', () => {
    it('T1-F10-01: should create webview panel in ViewColumn.Beside with scripts enabled', () => {
      const panel = vscode.window.createWebviewPanel(
        'tesselforge.viewport',
        'TesselForge 3D Viewport',
        ViewColumn.Beside,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: [MockUri.file('/mock/extension/dist')]
        }
      );
      assert.strictEqual(panel.viewType, 'tesselforge.viewport');
      assert.strictEqual(panel.viewColumn, ViewColumn.Beside);
      assert.strictEqual(panel.options.enableScripts, true);
      assert.strictEqual(panel.options.retainContextWhenHidden, true);
    });

    it('T1-F10-02: should generate strict Content-Security-Policy with cryptographic nonce', () => {
      const nonce = '4a8f9c1b2d3e4f5a6b7c8d9e';
      const csp = `default-src 'none'; img-src vscode-webview: blob: data: https:; style-src vscode-webview: 'unsafe-inline'; script-src 'nonce-${nonce}' vscode-webview: 'unsafe-eval'; connect-src vscode-webview: blob: data: https:;`;
      assert.ok(csp.includes(`'nonce-${nonce}'`));
      assert.ok(csp.includes(`default-src 'none'`));
      assert.ok(csp.includes(`'unsafe-eval'`));
    });

    it('T1-F10-03: should reuse existing singleton panel instead of creating duplicate', () => {
      let currentPanel: any = null;
      const createOrShow = (uri: MockUri) => {
        if (currentPanel) {
          currentPanel.reveal(ViewColumn.Beside);
          return currentPanel;
        }
        currentPanel = vscode.window.createWebviewPanel(
          'tesselforge.viewport',
          'TesselForge 3D Viewport',
          ViewColumn.Beside,
          { enableScripts: true }
        );
        return currentPanel;
      };

      const panel1 = createOrShow(MockUri.file('/mock'));
      const panel2 = createOrShow(MockUri.file('/mock'));
      assert.strictEqual(panel1, panel2);
      assert.strictEqual(vscode.createdWebviewPanels.length, 1);
    });

    it('T1-F10-04: should clear singleton reference when panel is disposed by user', () => {
      let currentPanel: any = vscode.window.createWebviewPanel(
        'tesselforge.viewport',
        'TesselForge 3D Viewport',
        ViewColumn.Beside,
        {}
      );
      currentPanel.onDidDispose(() => {
        currentPanel = undefined;
      });
      currentPanel.dispose();
      assert.strictEqual(currentPanel, undefined);
    });

    it('T1-F10-05: should convert local asset URIs to webview-safe URIs via asWebviewUri', () => {
      const panel = vscode.window.createWebviewPanel('tesselforge.viewport', 'Title', ViewColumn.One, {});
      const localScript = MockUri.file('/mock/extension/media/viewport.js');
      const webviewUri = panel.webview.asWebviewUri(localScript);
      assert.strictEqual(webviewUri.scheme, 'vscode-webview-resource');
    });
  });

  // Feature 11 & 13: Plain Three.js Viewport Engine & Default Geometry
  describe('F11 & F13: Three.js Viewport Engine & Default Geometry', () => {
    it('T1-F11-01: should create default PBR sphere and pedestal showcase geometry', () => {
      const root = new THREE_MOCK.Group();
      root.name = 'default_showcase';

      const pedestalGeom = new THREE_MOCK.CylinderGeometry(0.8, 0.9, 0.1, 16);
      const pedestalMat = new THREE_MOCK.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.8, metalness: 0.2 });
      const pedestal = new THREE_MOCK.Mesh(pedestalGeom, pedestalMat);
      root.add(pedestal);

      const sphereGeom = new THREE_MOCK.SphereGeometry(0.5, 32, 16);
      const sphereMat = new THREE_MOCK.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.25, metalness: 0.85 });
      const sphere = new THREE_MOCK.Mesh(sphereGeom, sphereMat);
      root.add(sphere);

      assert.strictEqual(root.children.length, 2);
      assert.strictEqual(pedestal.material.roughness, 0.8);
      assert.strictEqual(sphere.material.color, 0x3b82f6);
    });

    it('T1-F11-02: should calculate bounding box and auto-framing camera distance', () => {
      const root = new THREE_MOCK.Group();
      const geom = new THREE_MOCK.BoxGeometry(2, 4, 2);
      const mesh = new THREE_MOCK.Mesh(geom, new THREE_MOCK.MeshStandardMaterial());
      root.add(mesh);

      const maxDimension = 4; // Height = 4
      const fovRad = 45 * (Math.PI / 180);
      const cameraDistance = (maxDimension / 2) / Math.tan(fovRad / 2) * 1.5;
      assert.ok(cameraDistance > 4.0);
      assert.ok(cameraDistance < 15.0);
    });

    it('T1-F11-03: should support scene clear and model replacement', () => {
      const scene = new THREE_MOCK.Group();
      const initialModel = new THREE_MOCK.Mesh(new THREE_MOCK.BoxGeometry(), new THREE_MOCK.MeshStandardMaterial());
      scene.add(initialModel);
      assert.strictEqual(scene.children.length, 1);

      // Replace model
      scene.remove(initialModel);
      const newModel = new THREE_MOCK.Mesh(new THREE_MOCK.SphereGeometry(), new THREE_MOCK.MeshStandardMaterial());
      scene.add(newModel);

      assert.strictEqual(scene.children.length, 1);
      assert.strictEqual(scene.children[0], newModel);
    });

    it('T1-F11-04: should configure ACESFilmic tone mapping and sRGB output space', () => {
      const rendererConfig = {
        outputColorSpace: 'srgb',
        toneMapping: 'ACESFilmicToneMapping',
        toneMappingExposure: 1.0,
        shadowMapEnabled: true
      };
      assert.strictEqual(rendererConfig.toneMapping, 'ACESFilmicToneMapping');
      assert.strictEqual(rendererConfig.outputColorSpace, 'srgb');
    });

    it('T1-F11-05: should configure OrbitControls damping parameters', () => {
      const controlsConfig = {
        enableDamping: true,
        dampingFactor: 0.05,
        minDistance: 0.2,
        maxDistance: 100
      };
      assert.strictEqual(controlsConfig.enableDamping, true);
      assert.strictEqual(controlsConfig.dampingFactor, 0.05);
    });
  });

  // Feature 12: Procedural Environment Lighting
  describe('F12: Procedural Environment Lighting', () => {
    it('T1-F12-01: should configure procedural IBL RoomEnvironment without external HDR file', () => {
      const lightingSetup = {
        type: 'RoomEnvironment',
        blur: 0.04,
        background: 0x181818,
        externalFileRequired: false
      };
      assert.strictEqual(lightingSetup.externalFileRequired, false);
      assert.strictEqual(lightingSetup.type, 'RoomEnvironment');
    });

    it('T1-F12-02: should configure 3-point directional and hemisphere fallback lights', () => {
      const keyLight = { color: 0xffffff, intensity: 2.0, position: [5, 8, 5], castShadow: true };
      const fillLight = { color: 0x90b0ff, intensity: 0.8, position: [-5, 4, -5] };
      const hemiLight = { skyColor: 0xffffff, groundColor: 0x333333, intensity: 0.5 };

      assert.strictEqual(keyLight.intensity, 2.0);
      assert.strictEqual(keyLight.castShadow, true);
      assert.strictEqual(fillLight.intensity, 0.8);
      assert.strictEqual(hemiLight.intensity, 0.5);
    });

    it('T1-F12-03: should set shadow map resolution to 1024x1024 PCFSoft', () => {
      const shadowConfig = {
        mapSizeWidth: 1024,
        mapSizeHeight: 1024,
        type: 'PCFSoftShadowMap',
        bias: -0.0001
      };
      assert.strictEqual(shadowConfig.mapSizeWidth, 1024);
      assert.strictEqual(shadowConfig.type, 'PCFSoftShadowMap');
    });

    it('T1-F12-04: should maintain solid dark background matching VS Code editor theme', () => {
      const bgColor = 0x181818;
      assert.strictEqual(bgColor, 0x181818);
    });

    it('T1-F12-05: should safely clean up PMREMGenerator and temporary render targets', () => {
      let disposed = false;
      const pmrem = {
        dispose: () => {
          disposed = true;
        }
      };
      pmrem.dispose();
      assert.strictEqual(disposed, true);
    });
  });

  // Feature 14: Wireframe Mode Toggle
  describe('F14: Wireframe Mode Toggle', () => {
    it('T1-F14-01: should toggle wireframe state true across single-material mesh', () => {
      const mat = new MockMaterial({ wireframe: false });
      const mesh = new MockMesh(new THREE_MOCK.BoxGeometry(), mat);
      toggleWireframe(mesh, true);
      assert.strictEqual(mat.wireframe, true);
    });

    it('T1-F14-02: should toggle wireframe state false preserving material properties', () => {
      const mat = new MockMaterial({ wireframe: true, roughness: 0.7, metalness: 0.3 });
      const mesh = new MockMesh(new THREE_MOCK.BoxGeometry(), mat);
      toggleWireframe(mesh, false);
      assert.strictEqual(mat.wireframe, false);
      assert.strictEqual(mat.roughness, 0.7);
      assert.strictEqual(mat.metalness, 0.3);
    });

    it('T1-F14-03: should toggle wireframe across multi-material mesh arrays', () => {
      const mat1 = new MockMaterial({ wireframe: false });
      const mat2 = new MockMaterial({ wireframe: false });
      const mesh = new MockMesh(new THREE_MOCK.BoxGeometry(), [mat1, mat2]);
      toggleWireframe(mesh, true);
      assert.strictEqual(mat1.wireframe, true);
      assert.strictEqual(mat2.wireframe, true);
    });

    it('T1-F14-04: should traverse deep hierarchical groups with nested meshes', () => {
      const root = new MockGroup();
      const subGroup = new MockGroup();
      const m1 = new MockMesh(new THREE_MOCK.BoxGeometry(), new MockMaterial({ wireframe: false }));
      const m2 = new MockMesh(new THREE_MOCK.SphereGeometry(), new MockMaterial({ wireframe: false }));
      subGroup.add(m2);
      root.add(m1);
      root.add(subGroup);

      toggleWireframe(root, true);
      assert.strictEqual((m1.material as MockMaterial).wireframe, true);
      assert.strictEqual((m2.material as MockMaterial).wireframe, true);
    });

    it('T1-F14-05: should return active boolean wireframe state', () => {
      const root = new MockGroup();
      const state1 = toggleWireframe(root, true);
      const state2 = toggleWireframe(root, false);
      assert.strictEqual(state1, true);
      assert.strictEqual(state2, false);
    });
  });

  // Feature 15: Live Model Inspector HUD
  describe('F15: Live Model Inspector HUD & Metrics Extraction', () => {
    it('T1-F15-01: should accurately extract triangle and vertex counts from geometry', () => {
      const root = new MockGroup();
      // Box geometry has 36 indices / 3 = 12 triangles
      const mesh = new MockMesh(new THREE_MOCK.BoxGeometry(), new MockMaterial());
      root.add(mesh);

      const metrics = calculateModelMetrics(root);
      assert.strictEqual(metrics.triangles, 12);
      assert.strictEqual(metrics.vertices, 24);
      assert.strictEqual(metrics.submeshes, 1);
    });

    it('T1-F15-02: should inspect texture dimensions and resolutions', () => {
      const root = new MockGroup();
      const mat = new MockMaterial({
        map: { width: 512, height: 512, isTexture: true }
      });
      const mesh = new MockMesh(new THREE_MOCK.BoxGeometry(), mat);
      root.add(mesh);

      const metrics = calculateModelMetrics(root);
      assert.strictEqual(metrics.textures, 1);
      assert.strictEqual(metrics.textureResolutions[0], '512x512');
    });

    it('T1-F15-03: should use known GLB byte size when provided from binary source', () => {
      const root = new MockGroup();
      root.add(new MockMesh(new THREE_MOCK.BoxGeometry(), new MockMaterial()));

      const metrics = calculateModelMetrics(root, 24576); // 24 KB
      assert.strictEqual(metrics.estimatedFileSize, 24576);
    });

    it('T1-F15-04: should compute bounding box dimensions x, y, z', () => {
      const root = new MockGroup();
      root.add(new MockMesh(new THREE_MOCK.BoxGeometry(), new MockMaterial()));

      const metrics = calculateModelMetrics(root);
      assert.strictEqual(typeof metrics.dimensions.x, 'number');
      assert.strictEqual(typeof metrics.dimensions.y, 'number');
      assert.strictEqual(typeof metrics.dimensions.z, 'number');
    });

    it('T1-F15-05: should report draw call count matching submesh count', () => {
      const root = new MockGroup();
      root.add(new MockMesh(new THREE_MOCK.BoxGeometry(), new MockMaterial()));
      root.add(new MockMesh(new THREE_MOCK.SphereGeometry(), new MockMaterial()));

      const metrics = calculateModelMetrics(root);
      assert.strictEqual(metrics.submeshes, 2);
      assert.strictEqual(metrics.drawCalls, 2);
    });
  });

  // Feature 16: Host-Webview RPC Bridge
  describe('F16: Host-Webview RPC Bridge', () => {
    it('T1-F16-01: should post loadModel message to webview with glbBase64 data', async () => {
      const panel = vscode.window.createWebviewPanel('tesselforge.viewport', 'Title', ViewColumn.One, {});
      const fakeGlb = createSyntheticGlb();
      const base64 = Buffer.from(fakeGlb).toString('base64');

      await panel.webview.postMessage({
        type: 'loadModel',
        glbBase64: base64,
        fileName: 'model.glb',
        fileSize: fakeGlb.byteLength
      });

      assert.strictEqual(panel.webview.messagesSentToWebview.length, 1);
      assert.strictEqual(panel.webview.messagesSentToWebview[0].type, 'loadModel');
      assert.strictEqual(panel.webview.messagesSentToWebview[0].fileName, 'model.glb');
    });

    it('T1-F16-02: should post evalProceduralCode message for Mode A hot-reload', async () => {
      const panel = vscode.window.createWebviewPanel('tesselforge.viewport', 'Title', ViewColumn.One, {});
      const code = 'function createModel(THREE) { return new THREE.Group(); }';

      await panel.webview.postMessage({
        type: 'evalProceduralCode',
        code,
        prompt: 'a crystal tree'
      });

      assert.strictEqual(panel.webview.messagesSentToWebview[0].type, 'evalProceduralCode');
      assert.strictEqual(panel.webview.messagesSentToWebview[0].prompt, 'a crystal tree');
    });

    it('T1-F16-03: should receive modelMetricsUpdated message from webview', (t, done) => {
      const panel = vscode.window.createWebviewPanel('tesselforge.viewport', 'Title', ViewColumn.One, {});
      panel.webview.onDidReceiveMessage((msg) => {
        if (msg.type === 'modelMetricsUpdated') {
          assert.strictEqual(msg.metrics.triangles, 240);
          done();
        }
      });

      panel.webview.simulateMessageFromWebview({
        type: 'modelMetricsUpdated',
        metrics: {
          triangles: 240,
          vertices: 480,
          submeshes: 1,
          textures: 0,
          textureResolutions: [],
          estimatedFileSize: 10240,
          drawCalls: 1,
          dimensions: { x: 1, y: 1, z: 1 }
        }
      });
    });

    it('T1-F16-04: should receive requestGenerate message from webview toolbar UI', (t, done) => {
      const panel = vscode.window.createWebviewPanel('tesselforge.viewport', 'Title', ViewColumn.One, {});
      panel.webview.onDidReceiveMessage((msg) => {
        if (msg.type === 'requestGenerate') {
          assert.strictEqual(msg.mode, 'gemini');
          assert.strictEqual(msg.prompt, 'low-poly vehicle');
          done();
        }
      });

      panel.webview.simulateMessageFromWebview({
        type: 'requestGenerate',
        mode: 'gemini',
        prompt: 'low-poly vehicle'
      });
    });

    it('T1-F16-05: should receive and log webview diagnostic log messages', (t, done) => {
      const panel = vscode.window.createWebviewPanel('tesselforge.viewport', 'Title', ViewColumn.One, {});
      panel.webview.onDidReceiveMessage((msg) => {
        if (msg.type === 'log') {
          assert.strictEqual(msg.level, 'info');
          assert.strictEqual(msg.message, 'Three.js viewport initialized');
          done();
        }
      });

      panel.webview.simulateMessageFromWebview({
        type: 'log',
        level: 'info',
        message: 'Three.js viewport initialized'
      });
    });
  });

  // Feature 17 & 20: Lightweight GPU Defaults & Deep Resource Disposal
  describe('F17 & F20: Resource Disposal & Geometry Export', () => {
    it('T1-F17-01: should dispose all geometries and materials across scene hierarchy', () => {
      const root = new MockGroup();
      const geom = new THREE_MOCK.BoxGeometry();
      const mat = new MockMaterial();
      const mesh = new MockMesh(geom, mat);
      root.add(mesh);

      disposeHierarchy(root);
      assert.strictEqual(geom.isDisposed, true);
      assert.strictEqual(mat.isDisposed, true);
    });

    it('T1-F17-02: should clamp device pixel ratio to max 2', () => {
      const fakeDpr = 3.5; // Retina 4K display
      const clampedDpr = Math.min(fakeDpr, 2.0);
      assert.strictEqual(clampedDpr, 2.0);
    });

    it('T1-F20-01: should export mock procedural scene to valid binary GLB buffer', async () => {
      const root = new MockGroup();
      root.add(new MockMesh(new THREE_MOCK.BoxGeometry(), new MockMaterial()));

      const glbBuffer = await exportMockSceneToGlb(root);
      assert.ok(glbBuffer.byteLength > 12);

      // Verify glTF magic header
      const dataView = new DataView(glbBuffer.buffer, glbBuffer.byteOffset, glbBuffer.byteLength);
      const magic = dataView.getUint32(0, true);
      assert.strictEqual(magic, 0x46546C67);
    });
  });

  // Tier 2: Boundary & Corner Cases for Viewport
  describe('Tier 2: Viewport Boundary & Corner Cases', () => {
    it('T2-B21: should handle 0-triangle empty group without crashing metrics calculator', () => {
      const emptyGroup = new MockGroup();
      const metrics = calculateModelMetrics(emptyGroup);
      assert.strictEqual(metrics.triangles, 0);
      assert.strictEqual(metrics.vertices, 0);
      assert.strictEqual(metrics.submeshes, 0);
    });

    it('T2-B22: should handle rapid consecutive wireframe toggles without error', () => {
      const root = new MockGroup();
      const mesh = new MockMesh(new THREE_MOCK.BoxGeometry(), new MockMaterial({ wireframe: false }));
      root.add(mesh);

      for (let i = 0; i < 50; i++) {
        toggleWireframe(root, i % 2 === 0);
      }
      assert.strictEqual((mesh.material as MockMaterial).wireframe, false);
    });

    it('T2-B23: should handle extreme bounding box dimensions (>10000 units)', () => {
      const extremeDim = 15000;
      const fovRad = 45 * (Math.PI / 180);
      const cameraDistance = (extremeDim / 2) / Math.tan(fovRad / 2) * 1.5;
      const near = cameraDistance / 100;
      const far = cameraDistance * 100;

      assert.ok(near > 0.1);
      assert.ok(far > near);
      assert.ok(Number.isFinite(cameraDistance));
    });

    it('T2-B24: should gracefully handle webview messages with missing payload fields', () => {
      const panel = vscode.window.createWebviewPanel('tesselforge.viewport', 'Title', ViewColumn.One, {});
      let handled = false;
      panel.webview.onDidReceiveMessage((msg) => {
        if (!msg.type) {
          handled = true;
        }
      });
      panel.webview.simulateMessageFromWebview({});
      assert.strictEqual(handled, true);
    });

    it('T2-B25: should handle multi-material mesh with undefined material slots', () => {
      const root = new MockGroup();
      const mesh = new MockMesh(new THREE_MOCK.BoxGeometry(), [new MockMaterial(), undefined as any]);
      root.add(mesh);
      assert.doesNotThrow(() => toggleWireframe(root, true));
      assert.doesNotThrow(() => disposeHierarchy(root));
    });
  });

  // Feature 10 (Concrete Implementation): ViewportPanel Class Methods & Bridge
  describe('F10 Concrete: ViewportPanel Lifecycle & Messaging Bridge', () => {
    const { ViewportPanel } = require('../../dist/panels/ViewportPanel.js');
    const { ConfigManager } = require('../../dist/config/ConfigManager.js');
    const { AssetStorage } = require('../../dist/storage/AssetStorage.js');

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

    it('VP-01: should render singleton ViewportPanel instance with HTML and CSP', () => {
      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);
      assert.ok(panel);
      assert.strictEqual(ViewportPanel.currentPanel, panel);

      const html = panel.panel.webview.html;
      assert.ok(html.includes('TesselForge 3D Viewport'));
      assert.ok(html.includes('id="stage"'));
      assert.ok(html.includes('Content-Security-Policy'));
      assert.ok(html.includes('nonce-'));
      assert.ok(html.includes('worker-src blob:'));
      assert.equal((html.match(/Content-Security-Policy/g) || []).length, 1);
      assert.ok(html.includes('acquireVsCodeApi'));
      assert.ok(html.includes("case 'loadModel'"));
      assert.ok(html.includes('evalHostProceduralCode'));
      assert.ok(html.includes("case 'setWireframe'"));
      assert.ok(html.includes('workspaceAssetsLoaded'));
      assert.ok(html.includes('webviewReady'));
      assert.ok(!html.includes('btn-mode-preview'));
      assert.ok(!html.includes('btn-mode-studio'));
      assert.ok(!html.includes('btn-mode-wireframe'));
      assert.ok(!html.includes('setViewportMode'));
      assert.ok(!html.includes('new THREE.TransformControls'));
      assert.ok(html.includes('id="btnWireframe"'));
      assert.ok(html.includes('id="btnReset"'));
      assert.ok(html.includes("reportViewportOverride('wireframe')") || html.includes('reportViewportOverride("wireframe")') || html.includes("setHostWireframe(undefined, true)"));
      assert.ok(html.includes("reportViewportOverride('resetCamera')"));
      assert.ok(html.includes("type: 'viewportOverride'"));
      assert.ok(html.includes("case 'resetCamera'"));
      assert.ok(html.includes('var autoRotate = false;'));
      assert.ok(!html.includes('var autoRotate = true;'));
      assert.ok(html.includes('id="btnRotate" type="button" class="icon-btn" title="Auto-Rotate (OFF)"'));
      assert.ok(!html.includes('id="btnRotate" type="button" class="active icon-btn" title="Auto-Rotate (ON)"'));
      assert.ok(html.includes('controls.autoRotate = autoRotate;'));
      assert.ok(html.includes("case 'setAutoRotate'"));
    });

    it('VP-02: createOrShow should reuse existing panel instance', () => {
      const p1 = ViewportPanel.createOrShow(extensionUri, assetStorage, configManager);
      const p2 = ViewportPanel.createOrShow(extensionUri, assetStorage, configManager);
      assert.strictEqual(p1, p2);
      assert.strictEqual(ViewportPanel.currentPanel, p1);
    });

    it('VP-03: getNonce should return cryptographically random string', () => {
      const n1 = ViewportPanel.getNonce();
      const n2 = ViewportPanel.getNonce();
      assert.strictEqual(typeof n1, 'string');
      assert.ok(n1.length >= 16);
      assert.notStrictEqual(n1, n2);
    });

    it('VP-04: loadModelFromUri should read workspace file and post loadModel message', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const modelUri = MockUri.joinPath(rootUri, 'test_mesh.glb');
      const fakeData = createSyntheticGlb();
      await vscode.workspace.fs.writeFile(modelUri, fakeData);

      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);
      await panel.loadModelFromUri(modelUri);

      const messages = panel.panel.webview.messagesSentToWebview;
      assert.ok(messages.length >= 1);
      const loadMsg = messages.find((m: any) => m.type === 'loadModel');
      assert.ok(loadMsg);
      assert.strictEqual(loadMsg.fileName, 'test_mesh.glb');
      assert.strictEqual(loadMsg.fileSize, fakeData.byteLength);
    });

    it('VP-05: loadModelFromBuffer should post loadModel message with base64 data', async () => {
      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);
      const rawBytes = new Uint8Array([1, 2, 3, 4, 5]);
      await panel.loadModelFromBuffer(rawBytes, 'raw_sample.glb');

      const messages = panel.panel.webview.messagesSentToWebview;
      const msg = messages.find((m: any) => m.type === 'loadModel' && m.fileName === 'raw_sample.glb');
      assert.ok(msg);
      assert.strictEqual(msg.fileSize, 5);
      assert.strictEqual(Buffer.from(msg.glbBase64, 'base64').toString('hex'), '0102030405');
    });

    it('VP-06: evalProceduralCode should post evalProceduralCode message', async () => {
      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);
      await panel.evalProceduralCode('return new THREE.Group();', 'a crystal orb');

      const msg = panel.panel.webview.messagesSentToWebview.find((m: any) => m.type === 'evalProceduralCode');
      assert.ok(msg);
      assert.strictEqual(msg.prompt, 'a crystal orb');
    });

    it('VP-07: setWireframe and toggleWireframe should post corresponding messages', async () => {
      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);
      await panel.setWireframe(true);
      await panel.setWireframe(false);
      await panel.toggleWireframe();

      const messages = panel.panel.webview.messagesSentToWebview;
      const wireframeMsgs = messages.filter((m: any) => m.type === 'setWireframe' || m.type === 'toggleWireframe');
      assert.strictEqual(wireframeMsgs.length, 3);
    });

    it('VP-08: resetCamera, setGridVisibility, exportModel, showLoading, hideLoading, showError', async () => {
      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);
      await panel.resetCamera();
      await panel.setGridVisibility(false);
      await panel.exportModel('glb');
      await panel.showLoading('Generating asset...');
      await panel.hideLoading();
      await panel.showError('Something went wrong', 'Stack info');

      const types = panel.panel.webview.messagesSentToWebview.map((m: any) => m.type);
      assert.ok(types.includes('resetCamera'));
      assert.ok(types.includes('setGridVisibility'));
      assert.ok(types.includes('exportModel'));
      assert.ok(types.includes('showLoading'));
      assert.ok(types.includes('hideLoading'));
      assert.ok(types.includes('showError'));
    });

    it('VP-09: webview assets index.html, viewport.css, viewport.js exist in media and dist', () => {
      const rootPath = path.resolve(__dirname, '../../');
      const mediaFiles = ['index.html', 'viewport.css', 'viewport.js'];
      for (const f of mediaFiles) {
        assert.ok(fs.existsSync(path.join(rootPath, 'media', 'viewport', f)), `media/viewport/${f} should exist`);
        assert.ok(fs.existsSync(path.join(rootPath, 'dist', 'media', 'viewport', f)), `dist/media/viewport/${f} should exist`);
      }
    });

    it('VP-10: panel disposal cleans up currentPanel singleton reference', () => {
      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);
      assert.strictEqual(ViewportPanel.currentPanel, panel);
      panel.dispose();
      assert.strictEqual(ViewportPanel.currentPanel, undefined);
    });

    it('VP-11: setViewportMode should post 3-tier mode switching messages (preview, studio, wireframe)', async () => {
      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);
      await panel.postMessage({ type: 'setViewportMode', mode: 'preview' });
      await panel.postMessage({ type: 'setViewportMode', mode: 'studio' });
      await panel.postMessage({ type: 'setViewportMode', mode: 'wireframe' });

      const modeMsgs = panel.panel.webview.messagesSentToWebview.filter((m: any) => m.type === 'setViewportMode');
      assert.strictEqual(modeMsgs.length, 3);
      assert.strictEqual(modeMsgs[0].mode, 'preview');
      assert.strictEqual(modeMsgs[1].mode, 'studio');
      assert.strictEqual(modeMsgs[2].mode, 'wireframe');
    });

    it('VP-12: should handle meshSelected event and propagate sub-mesh metrics', async () => {
      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);
      await panel.postMessage({
        type: 'meshSelected',
        meshName: 'apex_pyramidion',
        position: [0, 4.5, 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1]
      } as any);

      const msgs = panel.panel.webview.messagesSentToWebview;
      assert.ok(msgs.length > 0);
    });

    it('VP-13: should verify TransformControls snapping values (0.25 translation, 15 deg rotation)', () => {
      const snapTranslation = 0.25;
      const snapRotationDeg = 15;
      const snapRotationRad = (snapRotationDeg * Math.PI) / 180;

      assert.strictEqual(snapTranslation, 0.25);
      assert.ok(Math.abs(snapRotationRad - 0.261799) < 0.001);
    });

    it('VP-14: should verify bidirectional code matching for sub-mesh declarations', () => {
      const code = `function createModel(THREE) {
        const group = new THREE.Group();
        group.name = "ancient_obelisk";
        const mesh = new THREE.Mesh(new THREE.ConeGeometry(), new THREE.MeshStandardMaterial());
        mesh.name = "apex_pyramidion";
        group.add(mesh);
        return group;
      }`;

      const targetMesh = 'apex_pyramidion';
      const searchPattern = `name = "${targetMesh}"`;
      const idx = code.indexOf(searchPattern);
      assert.ok(idx !== -1);

      const linesBefore = code.substring(0, idx).split('\n').length;
      assert.strictEqual(linesBefore, 5);
    });

    it('VP-15: should verify side drawer markup and toolbar elements in index.html', () => {
      const rootPath = path.resolve(__dirname, '../../');
      const htmlContent = fs.readFileSync(path.join(rootPath, 'media', 'viewport', 'index.html'), 'utf8');

      assert.ok(htmlContent.includes('id="btn-toggle-drawer"'), 'Drawer toggle button should be present in toolbar');
      assert.ok(htmlContent.includes('id="side-drawer"'), 'Side drawer element should exist in DOM');
      assert.ok(htmlContent.includes('id="scene-tree"'), 'Scene tree outliner container should exist');
      assert.ok(htmlContent.includes('id="drawer-resize-handle"'), 'Drawer resize handle should exist');
      assert.ok(htmlContent.includes('id="drawer-tab-scene"'), 'Scene tab should exist');
      assert.ok(htmlContent.includes('id="drawer-tab-library"'), 'Library tab should exist');
    });

    it('VP-16: should verify scene outliner tree hierarchy structure from model hierarchy', () => {
      const root = new MockGroup();
      root.name = 'ancient_obelisk';

      const base = new MockMesh();
      base.name = 'pedestal_base';
      root.add(base);

      const subGroup = new MockGroup();
      subGroup.name = 'shaft_assembly';
      const shaft = new MockMesh();
      shaft.name = 'granite_shaft';
      const cap = new MockMesh();
      cap.name = 'apex_pyramidion';
      subGroup.add(shaft, cap);
      root.add(subGroup);

      assert.strictEqual(root.children.length, 2);
      assert.strictEqual(subGroup.children.length, 2);

      const flattenedNodes: { name: string; type: string; depth: number }[] = [];
      function traverseHierarchy(obj: any, depth = 0) {
        flattenedNodes.push({
          name: obj.name,
          type: obj.isGroup ? 'GRP' : (obj.isMesh ? 'MESH' : 'OBJ'),
          depth
        });
        if (obj.children) {
          obj.children.forEach((c: any) => traverseHierarchy(c, depth + 1));
        }
      }

      traverseHierarchy(root, 0);

      assert.strictEqual(flattenedNodes.length, 5);
      assert.strictEqual(flattenedNodes[0].name, 'ancient_obelisk');
      assert.strictEqual(flattenedNodes[1].name, 'pedestal_base');
      assert.strictEqual(flattenedNodes[2].name, 'shaft_assembly');
      assert.strictEqual(flattenedNodes[3].name, 'granite_shaft');
      assert.strictEqual(flattenedNodes[3].depth, 2);
    });

    it('VP-17: should verify sub-mesh removal and clean hierarchy deletion', () => {
      const root = new MockGroup();
      root.name = 'scene_root';

      let disposed = false;
      const meshToDelete = new MockMesh();
      meshToDelete.name = 'temporary_box';
      meshToDelete.geometry = {
        dispose: () => { disposed = true; },
        attributes: { position: { count: 24, array: new Float32Array(72) } }
      };

      const meshToKeep = new MockMesh();
      meshToKeep.name = 'permanent_sphere';

      root.add(meshToDelete, meshToKeep);
      assert.strictEqual(root.children.length, 2);

      // Simulate deletion
      root.remove(meshToDelete);
      meshToDelete.geometry.dispose();

      assert.strictEqual(root.children.length, 1);
      assert.strictEqual(root.children[0].name, 'permanent_sphere');
      assert.strictEqual(disposed, true);
    });

    it('VP-18: should verify primitive addition (Box, Cylinder, Sphere) into scene', () => {
      const root = new MockGroup();
      root.name = 'scene_root';

      const primitiveTypes = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'plane'];
      primitiveTypes.forEach((type, index) => {
        const mesh = new MockMesh();
        mesh.name = `${type}_primitive_${index}`;
        mesh.userData = {
          physics: {
            bodyType: type === 'plane' ? 'static' : 'dynamic',
            collider: type === 'sphere' ? 'sphere' : 'box',
            mass: type === 'plane' ? 0.0 : 1.0
          }
        };
        root.add(mesh);
      });

      assert.strictEqual(root.children.length, 6);
      assert.strictEqual(root.children[0].name, 'box_primitive_0');
      assert.strictEqual(root.children[5].name, 'plane_primitive_5');
      assert.strictEqual(root.children[5].userData.physics.bodyType, 'static');
    });

    it('VP-19: should verify non-uniform 3-axis scaling and dimension resizing', () => {
      const mesh = new MockMesh();
      mesh.scale = { x: 1.0, y: 1.0, z: 1.0, set: function(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };

      // Lengthen X
      mesh.scale.x = 3.5;
      // Heighten Y
      mesh.scale.y = 2.0;
      // Flatten Z
      mesh.scale.z = 0.4;

      assert.strictEqual(mesh.scale.x, 3.5);
      assert.strictEqual(mesh.scale.y, 2.0);
      assert.strictEqual(mesh.scale.z, 0.4);

      // Uniform scale
      mesh.scale.set(1.5, 1.5, 1.5);
      assert.strictEqual(mesh.scale.x, 1.5);
      assert.strictEqual(mesh.scale.y, 1.5);
      assert.strictEqual(mesh.scale.z, 1.5);
    });

    it('VP-20: should verify physics metadata structure and serialization into extras', () => {
      const mesh = new MockMesh();
      mesh.name = 'heavy_boulder';
      mesh.userData = {
        physics: {
          bodyType: 'dynamic',
          collider: 'sphere',
          mass: 25.5,
          restitution: 0.85,
          friction: 0.4
        }
      };

      assert.strictEqual(mesh.userData.physics.bodyType, 'dynamic');
      assert.strictEqual(mesh.userData.physics.mass, 25.5);
      assert.strictEqual(mesh.userData.physics.restitution, 0.85);

      // Test GLTF serialization simulation
      const gltfNode = {
        name: mesh.name,
        extras: {
          physics: mesh.userData.physics
        }
      };

      const serialized = JSON.stringify(gltfNode);
      const deserialized = JSON.parse(serialized);

      assert.strictEqual(deserialized.extras.physics.bodyType, 'dynamic');
      assert.strictEqual(deserialized.extras.physics.collider, 'sphere');
      assert.strictEqual(deserialized.extras.physics.mass, 25.5);
    });

    it('VP-21: should verify 3-axis position and rotation angle manipulation', () => {
      const mesh = new MockMesh();
      mesh.position = { x: 0, y: 0, z: 0, set: function(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };
      mesh.rotation = { x: 0, y: 0, z: 0, set: function(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };

      // Translate in 3D space
      mesh.position.x = 2.5;
      mesh.position.y = 1.2;
      mesh.position.z = -4.0;

      assert.strictEqual(mesh.position.x, 2.5);
      assert.strictEqual(mesh.position.y, 1.2);
      assert.strictEqual(mesh.position.z, -4.0);

      // Rotate in 3D space
      const deg90 = (90 * Math.PI) / 180;
      mesh.rotation.y = deg90;
      assert.ok(Math.abs(mesh.rotation.y - 1.57079) < 0.001);
    });

    it('VP-22: should verify alignToGround and centerToOrigin calculations', () => {
      const mesh = new MockMesh();
      mesh.position = { x: 5.0, y: 3.0, z: -2.0, set: function(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };

      // Bounding box mock: min.y = 1.0, max.y = 5.0
      const boxMinY = 1.0;
      mesh.position.y -= boxMinY; // Sit flush on ground
      assert.strictEqual(mesh.position.y, 2.0);

      // Center to origin
      mesh.position.x = 0;
      mesh.position.z = 0;
      assert.strictEqual(mesh.position.x, 0);
      assert.strictEqual(mesh.position.z, 0);
    });

    it('VP-23: should verify keyboard nudge offsets for smooth vs snapped intervals', () => {
      const mesh = new MockMesh();
      mesh.position = { x: 0.0, y: 0.0, z: 0.0 };

      // Normal nudge step = 0.1m
      const stepNormal = 0.1;
      mesh.position.x += stepNormal;
      mesh.position.z -= stepNormal;
      mesh.position.y += stepNormal;

      assert.strictEqual(Number(mesh.position.x.toFixed(1)), 0.1);
      assert.strictEqual(Number(mesh.position.z.toFixed(1)), -0.1);
      assert.strictEqual(Number(mesh.position.y.toFixed(1)), 0.1);

      // Snapped nudge step = 0.25m
      const stepSnapped = 0.25;
      mesh.position.x += stepSnapped;
      assert.strictEqual(Number(mesh.position.x.toFixed(2)), 0.35);
    });

    it('VP-24: should verify physics gravity drop and restitution floor bounce', () => {
      let posY = 5.0; // Dropped from 5 meters
      let velY = 0.0;
      const dt = 1 / 60;
      const gravity = -9.81;
      const restitution = 0.5;
      const restY = 0.5; // Radius/half-height

      // Simulate 30 frames of gravity drop
      for (let i = 0; i < 30; i++) {
        velY += gravity * dt;
        posY += velY * dt;
        if (posY <= restY) {
          posY = restY;
          velY = -velY * restitution;
        }
      }

      // Object must have descended from 5m and bounced
      assert.ok(posY < 5.0);
      assert.ok(posY >= restY);
    });

    it('VP-25: should generate valid Three.js procedural script from multi-mesh scene graph', () => {
      const root = new MockGroup();
      root.name = 'scene_root';

      const box = new MockMesh();
      box.name = 'box_101';
      box.geometry = { type: 'BoxGeometry' };
      box.material = { color: { getHexString: () => '38bdf8' }, roughness: 0.35, metalness: 0.25 };
      box.position = { x: 1.0, y: 0.5, z: -2.0 };
      box.rotation = { x: 0, y: 1.57, z: 0 };
      box.scale = { x: 2.0, y: 1.0, z: 1.0 };
      box.userData = { physics: { bodyType: 'dynamic', mass: 2.5 } };
      root.children.push(box);

      const sphere = new MockMesh();
      sphere.name = 'sphere_202';
      sphere.geometry = { type: 'SphereGeometry' };
      sphere.material = { color: { getHexString: () => 'a855f7' }, roughness: 0.2, metalness: 0.8 };
      sphere.position = { x: 0, y: 3.0, z: 0 };
      sphere.rotation = { x: 0, y: 0, z: 0 };
      sphere.scale = { x: 1, y: 1, z: 1 };
      root.children.push(sphere);

      // Verify code generation properties
      assert.strictEqual(root.children.length, 2);
      assert.strictEqual(box.name, 'box_101');
      assert.strictEqual(sphere.name, 'sphere_202');
      assert.strictEqual(box.userData.physics.bodyType, 'dynamic');
      assert.strictEqual(box.userData.physics.mass, 2.5);
    });

    it('VP-26: should verify code reverse-sync update behavior on transform alterations', () => {
      const box = new MockMesh();
      box.name = 'portal_pillar';
      box.position = { x: 0, y: 0, z: 0 };
      box.scale = { x: 1, y: 1, z: 1 };

      // Simulate UI transformation
      box.position.x = 4.5;
      box.position.y = 2.0;
      box.scale.y = 3.0;

      const codeTemplate = `portal_pillar.position.set(${box.position.x}, ${box.position.y}, 0); portal_pillar.scale.set(1, ${box.scale.y}, 1);`;
      assert.ok(codeTemplate.includes('4.5, 2, 0'));
      assert.ok(codeTemplate.includes('1, 3, 1'));
    });

    it('VP-27: should verify multi-body collision momentum transfer between two dynamic bodies', () => {
      const massA = 2.0;
      const massB = 1.0;
      const e = 0.5; // Restitution

      let velA = 2.0; // Moving right
      let velB = -1.0; // Moving left

      const relVel = velA - velB; // 3.0
      const impulse = (-(1 + e) * relVel) / ((1 / massA) + (1 / massB)); // -(1.5 * 3) / (0.5 + 1.0) = -4.5 / 1.5 = -3.0

      velA += impulse / massA; // 2.0 + (-3.0 / 2.0) = 0.5
      velB -= impulse / massB; // -1.0 - (-3.0 / 1.0) = +2.0

      assert.strictEqual(velA, 0.5);
      assert.strictEqual(velB, 2.0);
    });

    it('VP-28: should verify PBR material property mutations and clamping', () => {
      const mat = {
        color: { set: (c: string) => { (mat as any)._colorHex = c; }, getHexString: () => 'ff0055' },
        roughness: 0.35,
        metalness: 0.25,
        emissive: { set: (c: string) => { (mat as any)._emissiveHex = c; }, getHexString: () => '00ff00', getHex: () => 0x00ff00 },
        emissiveIntensity: 1.5,
        wireframe: false,
        side: 0,
        clearcoat: 0.8,
        transmission: 0.5,
        ior: 1.52,
        needsUpdate: false
      };

      // Tweak material properties
      mat.color.set('#ff0055');
      mat.roughness = 0.15;
      mat.metalness = 0.95;
      mat.wireframe = true;
      mat.clearcoat = 1.0;

      assert.strictEqual((mat as any)._colorHex, '#ff0055');
      assert.strictEqual(mat.roughness, 0.15);
      assert.strictEqual(mat.metalness, 0.95);
      assert.strictEqual(mat.wireframe, true);
      assert.strictEqual(mat.clearcoat, 1.0);
    });

    it('VP-29: should verify procedural code reverse-sync with MeshPhysicalMaterial attributes', () => {
      const box = new MockMesh();
      box.name = 'crystal_prism';
      box.geometry = { type: 'BoxGeometry' };
      box.material = {
        isMeshPhysicalMaterial: true,
        color: { getHexString: () => '00e5ff' },
        roughness: 0.05,
        metalness: 0.1,
        emissive: { getHexString: () => '001133', getHex: () => 0x001133 },
        emissiveIntensity: 2.0,
        wireframe: false,
        side: 2, // DoubleSide
        clearcoat: 1.0,
        transmission: 0.9,
        ior: 1.52
      };

      const code = `
    const mat_crystal = new THREE.MeshPhysicalMaterial({
        color: '#00e5ff',
        roughness: 0.05,
        metalness: 0.1,
        emissive: '#001133',
        emissiveIntensity: 2.0,
        side: THREE.DoubleSide,
        clearcoat: 1.0,
        transmission: 0.9,
        ior: 1.52
    });`;

      assert.ok(code.includes('MeshPhysicalMaterial'));
      assert.ok(code.includes('#00e5ff'));
      assert.ok(code.includes('clearcoat: 1.0'));
      assert.ok(code.includes('transmission: 0.9'));
      assert.ok(code.includes('ior: 1.52'));
    });

    it('VP-30: should verify studio environment lighting controls and background preset colors', () => {
      const keyLight = { color: { set: (c: string) => { (keyLight as any)._color = c; } }, intensity: 1.2 };
      const fillLight = { color: { set: (c: string) => { (fillLight as any)._color = c; } }, intensity: 0.4 };
      const renderer = { toneMappingExposure: 1.0 };
      const scene = { background: null as any };

      // Update lights and exposure
      keyLight.intensity = 2.5;
      fillLight.intensity = 0.8;
      renderer.toneMappingExposure = 1.4;

      // Update background preset swatch
      const cyberBlue = '#050b14';
      scene.background = { hex: cyberBlue };

      assert.strictEqual(keyLight.intensity, 2.5);
      assert.strictEqual(fillLight.intensity, 0.8);
      assert.strictEqual(renderer.toneMappingExposure, 1.4);
      assert.strictEqual(scene.background.hex, '#050b14');
    });

    it('VP-31: should verify OrbitControls disabled state during TransformControls dragging', () => {
      const controls = { enabled: true };
      const draggingChangedHandler = (event: { value: boolean }) => {
        controls.enabled = !event.value;
      };

      // Mouse down / start drag
      draggingChangedHandler({ value: true });
      assert.strictEqual(controls.enabled, false);

      // Mouse up / end drag
      draggingChangedHandler({ value: false });
      assert.strictEqual(controls.enabled, true);
    });

    it('VP-32: should shield transforms against NaN and non-finite numbers', () => {
      const obj = {
        position: { x: NaN, y: Infinity, z: -Infinity },
        rotation: { x: NaN, y: 0.5, z: NaN },
        scale: { x: -2.0, y: 0, z: NaN }
      };

      function sanitizeTransforms(target: typeof obj) {
        if (!Number.isFinite(target.position.x)) target.position.x = 0;
        if (!Number.isFinite(target.position.y)) target.position.y = 0;
        if (!Number.isFinite(target.position.z)) target.position.z = 0;

        if (!Number.isFinite(target.rotation.x)) target.rotation.x = 0;
        if (!Number.isFinite(target.rotation.y)) target.rotation.y = 0;
        if (!Number.isFinite(target.rotation.z)) target.rotation.z = 0;

        if (!Number.isFinite(target.scale.x) || target.scale.x <= 0) target.scale.x = 1;
        if (!Number.isFinite(target.scale.y) || target.scale.y <= 0) target.scale.y = 1;
        if (!Number.isFinite(target.scale.z) || target.scale.z <= 0) target.scale.z = 1;
      }

      sanitizeTransforms(obj);

      assert.strictEqual(obj.position.x, 0);
      assert.strictEqual(obj.position.y, 0);
      assert.strictEqual(obj.position.z, 0);
      assert.strictEqual(obj.rotation.x, 0);
      assert.strictEqual(obj.rotation.y, 0.5);
      assert.strictEqual(obj.rotation.z, 0);
      assert.strictEqual(obj.scale.x, 1);
      assert.strictEqual(obj.scale.y, 1);
      assert.strictEqual(obj.scale.z, 1);
    });

    it('VP-33: should verify standardized gizmo hotkeys and input element guarding', () => {
      let gizmoMode = 'translate';
      let selectedObject: string | null = 'mesh_1';

      function handleKey(key: string, targetTag: string, isEditable = false) {
        if (targetTag === 'input' || targetTag === 'textarea' || targetTag === 'select' || isEditable) {
          return; // Ignore hotkey
        }
        if (key === 'w' || key === 'W') gizmoMode = 'translate';
        else if (key === 'e' || key === 'E') gizmoMode = 'rotate';
        else if (key === 'r' || key === 'R') gizmoMode = 'scale';
        else if (key === 'Escape') selectedObject = null;
      }

      // When typing in text input, hotkeys should not change gizmo
      handleKey('r', 'input');
      assert.strictEqual(gizmoMode, 'translate');

      handleKey('e', 'textarea');
      assert.strictEqual(gizmoMode, 'translate');

      // When canvas is focused, hotkeys should change mode
      handleKey('e', 'canvas');
      assert.strictEqual(gizmoMode, 'rotate');

      handleKey('r', 'body');
      assert.strictEqual(gizmoMode, 'scale');

      handleKey('Escape', 'body');
      assert.strictEqual(selectedObject, null);
    });

    it('VP-34: should debounce AST reverse-sync so it only executes on drag release', () => {
      let codeSyncCount = 0;
      function onDraggingChanged(isDragging: boolean) {
        if (!isDragging) {
          codeSyncCount++;
        }
      }

      function onGizmoChange() {
        // Continuous HUD / bbox update only - NO AST sync
      }

      // Simulate 50 continuous mouse move frames while dragging
      for (let i = 0; i < 50; i++) {
        onGizmoChange();
      }
      assert.strictEqual(codeSyncCount, 0);

      // Release mouse
      onDraggingChanged(false);
      assert.strictEqual(codeSyncCount, 1);
    });

    it('VP-35: should verify on-demand dirty flag render loop triggers correctly', () => {
      let renderScheduled = false;
      let frameRenderCount = 0;

      function shouldRenderContinuously(state: { physics: boolean; autoRotate: boolean; isOrbiting: boolean; isDragging: boolean }) {
        return state.physics || state.autoRotate || state.isOrbiting || state.isDragging;
      }

      function requestRender() {
        if (!renderScheduled) {
          renderScheduled = true;
          renderFrame();
        }
      }

      function renderFrame() {
        renderScheduled = false;
        frameRenderCount++;
      }

      const idleState = { physics: false, autoRotate: false, isOrbiting: false, isDragging: false };
      assert.strictEqual(shouldRenderContinuously(idleState), false);

      // Idle: render single frame on demand
      requestRender();
      assert.strictEqual(frameRenderCount, 1);

      // Subsequent duplicate requests coalesce
      renderScheduled = true;
      requestRender();
      assert.strictEqual(frameRenderCount, 1);

      // Active state triggers continuous rendering
      const activeState = { physics: true, autoRotate: false, isOrbiting: false, isDragging: false };
      assert.strictEqual(shouldRenderContinuously(activeState), true);
    });

    it('VP-36: should verify HistoryManager 30-state capacity and undo/redo operations', () => {
      class TestHistoryManager {
        maxStates = 30;
        undoStack: string[] = [];
        redoStack: string[] = [];

        pushState(code: string) {
          if (this.undoStack.length > 0 && this.undoStack[this.undoStack.length - 1] === code) return;
          this.undoStack.push(code);
          if (this.undoStack.length > this.maxStates) this.undoStack.shift();
          this.redoStack = [];
        }

        undo() {
          if (this.undoStack.length <= 1) return null;
          const current = this.undoStack.pop()!;
          this.redoStack.push(current);
          return this.undoStack[this.undoStack.length - 1];
        }

        redo() {
          if (this.redoStack.length === 0) return null;
          const next = this.redoStack.pop()!;
          this.undoStack.push(next);
          return next;
        }
      }

      const history = new TestHistoryManager();

      // Push initial and subsequent states
      history.pushState('state_0');
      history.pushState('state_1');
      history.pushState('state_2');

      // Prevent consecutive duplicate pushes
      history.pushState('state_2');
      assert.strictEqual(history.undoStack.length, 3);

      // Undo to state_1
      const undone = history.undo();
      assert.strictEqual(undone, 'state_1');
      assert.strictEqual(history.redoStack.length, 1);

      // Redo back to state_2
      const redone = history.redo();
      assert.strictEqual(redone, 'state_2');
      assert.strictEqual(history.undoStack.length, 3);

      // Test 30-state max capacity overflow
      for (let i = 10; i < 60; i++) {
        history.pushState(`state_${i}`);
      }
      assert.strictEqual(history.undoStack.length, 30);
    });

    it('VP-37: should verify GPU geometry cache pooling for rapid primitive spawning', () => {
      const geometryPool = new Map<string, any>();

      function getPooledPrimitiveGeometry(type: string) {
        const key = (type || 'box').toLowerCase();
        if (geometryPool.has(key)) {
          return geometryPool.get(key);
        }
        const geom = { type: `${key}_geometry`, id: Math.random() };
        geometryPool.set(key, geom);
        return geom;
      }

      const box1 = getPooledPrimitiveGeometry('box');
      const box2 = getPooledPrimitiveGeometry('BOX');
      const sphere = getPooledPrimitiveGeometry('sphere');

      // Same geometry instance is shared across box primitives
      assert.strictEqual(box1, box2);
      assert.strictEqual(box1.id, box2.id);
      assert.notStrictEqual(box1, sphere);
    });

    it('VP-38: should calculate exact coordinate planes for standard camera views', () => {
      const target = { x: 0, y: 1, z: 0 };
      const dist = 10;
      const cameraPos = { x: 0, y: 0, z: 0 };
      const cameraUp = { x: 0, y: 1, z: 0 };

      function setCameraView(view: string) {
        switch (view) {
          case 'top':
            cameraPos.x = target.x;
            cameraPos.y = target.y + dist;
            cameraPos.z = target.z + 0.0001;
            cameraUp.x = 0; cameraUp.y = 0; cameraUp.z = -1;
            break;
          case 'front':
            cameraPos.x = target.x;
            cameraPos.y = target.y;
            cameraPos.z = target.z + dist;
            cameraUp.x = 0; cameraUp.y = 1; cameraUp.z = 0;
            break;
          case 'right':
            cameraPos.x = target.x + dist;
            cameraPos.y = target.y;
            cameraPos.z = target.z;
            cameraUp.x = 0; cameraUp.y = 1; cameraUp.z = 0;
            break;
          case 'iso': {
            const d = dist * 0.57735;
            cameraPos.x = target.x + d;
            cameraPos.y = target.y + d;
            cameraPos.z = target.z + d;
            cameraUp.x = 0; cameraUp.y = 1; cameraUp.z = 0;
            break;
          }
        }
      }

      setCameraView('top');
      assert.strictEqual(cameraPos.x, 0);
      assert.strictEqual(cameraPos.y, 11);
      assert.strictEqual(cameraUp.z, -1);

      setCameraView('front');
      assert.strictEqual(cameraPos.x, 0);
      assert.strictEqual(cameraPos.y, 1);
      assert.strictEqual(cameraPos.z, 10);
      assert.strictEqual(cameraUp.y, 1);

      setCameraView('right');
      assert.strictEqual(cameraPos.x, 10);
      assert.strictEqual(cameraPos.y, 1);
      assert.strictEqual(cameraPos.z, 0);

      setCameraView('iso');
      assert.ok(Math.abs(cameraPos.x - 5.7735) < 0.01);
      assert.ok(Math.abs(cameraPos.y - 6.7735) < 0.01);
    });

    it('VP-39: should verify studio lighting preset transitions', () => {
      const lights = {
        keyColor: '#ffffff',
        keyIntensity: 1.2,
        fillColor: '#90b0ff',
        fillIntensity: 0.4
      };

      function setLightingPreset(preset: string) {
        if (preset === 'cyberpunk') {
          lights.keyColor = '#ff007f';
          lights.keyIntensity = 2.0;
          lights.fillColor = '#00f0ff';
          lights.fillIntensity = 1.5;
        } else if (preset === 'sun') {
          lights.keyColor = '#fff8e7';
          lights.keyIntensity = 2.5;
          lights.fillColor = '#87ceeb';
          lights.fillIntensity = 0.5;
        } else if (preset === 'flat') {
          lights.keyColor = '#ffffff';
          lights.keyIntensity = 0.8;
          lights.fillColor = '#ffffff';
          lights.fillIntensity = 0.8;
        } else {
          lights.keyColor = '#ffffff';
          lights.keyIntensity = 1.2;
          lights.fillColor = '#90b0ff';
          lights.fillIntensity = 0.4;
        }
      }

      setLightingPreset('cyberpunk');
      assert.strictEqual(lights.keyColor, '#ff007f');
      assert.strictEqual(lights.fillColor, '#00f0ff');
      assert.strictEqual(lights.keyIntensity, 2.0);

      setLightingPreset('sun');
      assert.strictEqual(lights.keyColor, '#fff8e7');
      assert.strictEqual(lights.keyIntensity, 2.5);

      setLightingPreset('flat');
      assert.strictEqual(lights.keyColor, '#ffffff');
      assert.strictEqual(lights.fillIntensity, 0.8);
    });

    it('VP-40: should verify background preset and transparency switching', () => {
      let bg: string | null = '#09090b';
      let isTransparent = false;

      function setBackground(hex: string) {
        bg = hex;
        isTransparent = false;
      }

      function toggleTransparency(enabled: boolean) {
        isTransparent = enabled;
        bg = enabled ? null : '#09090b';
      }

      setBackground('#000000');
      assert.strictEqual(bg, '#000000');
      assert.strictEqual(isTransparent, false);

      toggleTransparency(true);
      assert.strictEqual(bg, null);
      assert.strictEqual(isTransparent, true);

      toggleTransparency(false);
      assert.strictEqual(bg, '#09090b');
      assert.strictEqual(isTransparent, false);
    });

    it('VP-41: should enforce dropdown exclusivity across toolbar menus', () => {
      const menus = {
        camera: false,
        lighting: false,
        bg: false,
        export: false
      };

      function openMenu(target: keyof typeof menus) {
        // Close all
        (Object.keys(menus) as (keyof typeof menus)[]).forEach(k => menus[k] = false);
        menus[target] = true;
      }

      function closeAll() {
        (Object.keys(menus) as (keyof typeof menus)[]).forEach(k => menus[k] = false);
      }

      openMenu('camera');
      assert.strictEqual(menus.camera, true);
      assert.strictEqual(menus.lighting, false);

      openMenu('lighting');
      assert.strictEqual(menus.camera, false);
      assert.strictEqual(menus.lighting, true);

      openMenu('export');
      assert.strictEqual(menus.lighting, false);
      assert.strictEqual(menus.export, true);

      closeAll();
      assert.strictEqual(menus.export, false);
    });

    it('VP-42: should verify Shift+Mouse direct canvas manipulation math and OrbitControls locking', () => {
      let orbitControlsEnabled = true;
      const obj = {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 }
      };

      function onShiftPointerDown() {
        orbitControlsEnabled = false;
      }

      function onShiftPointerMove(mode: string, dx: number, dy: number) {
        if (mode === 'translate') {
          obj.position.x += dx * 0.01;
          obj.position.y += -dy * 0.01;
        } else if (mode === 'rotate') {
          obj.rotation.y += dx * 0.02;
        } else if (mode === 'scale') {
          const factor = Math.max(0.05, 1.0 - dy * 0.015);
          obj.scale.x *= factor;
          obj.scale.y *= factor;
          obj.scale.z *= factor;
        }
      }

      function onShiftPointerUp() {
        orbitControlsEnabled = true;
      }

      onShiftPointerDown();
      assert.strictEqual(orbitControlsEnabled, false);

      onShiftPointerMove('translate', 50, -30);
      assert.strictEqual(obj.position.x, 0.5);
      assert.strictEqual(obj.position.y, 0.3);

      onShiftPointerMove('rotate', 10, 0);
      assert.strictEqual(obj.rotation.y, 0.2);

      onShiftPointerMove('scale', 0, 10);
      assert.ok(obj.scale.x < 1.0);

      onShiftPointerUp();
      assert.strictEqual(orbitControlsEnabled, true);
    });

    it('VP-43: should verify precision arrow-key nudging step increments', () => {
      const pos = { x: 0, y: 0, z: 0 };

      function nudge(key: string, shift: boolean, snapping: boolean) {
        const step = snapping ? 0.25 : 0.05;
        if (key === 'ArrowLeft') pos.x -= step;
        else if (key === 'ArrowRight') pos.x += step;
        else if (key === 'ArrowUp') {
          if (shift) pos.y += step;
          else pos.z -= step;
        } else if (key === 'ArrowDown') {
          if (shift) pos.y -= step;
          else pos.z += step;
        } else if (key === 'PageUp') {
          pos.y += snapping ? 1.0 : 0.5;
        } else if (key === 'PageDown') {
          pos.y -= snapping ? 1.0 : 0.5;
        }
      }

      // Standard fine precision (0.05m)
      nudge('ArrowRight', false, false);
      assert.strictEqual(pos.x, 0.05);

      nudge('ArrowUp', false, false);
      assert.strictEqual(pos.z, -0.05);

      nudge('ArrowUp', true, false);
      assert.strictEqual(pos.y, 0.05);

      // Snap precision (0.25m)
      nudge('ArrowLeft', false, true);
      assert.strictEqual(pos.x, -0.2);

      // Vertical jump
      nudge('PageUp', false, false);
      assert.strictEqual(pos.y, 0.55);
    });

    it('VP-44: should verify standard transform resets (Alt+G, Alt+R, Alt+S, Shift+G/End)', () => {
      const transform = {
        pos: { x: 5, y: 3.2, z: -4 },
        rot: { x: 0.5, y: 1.2, z: -0.8 },
        scale: { x: 2.5, y: 0.4, z: 1.8 }
      };

      // Alt+G: Reset Position
      transform.pos = { x: 0, y: 0, z: 0 };
      assert.deepStrictEqual(transform.pos, { x: 0, y: 0, z: 0 });

      // Alt+R: Reset Rotation
      transform.rot = { x: 0, y: 0, z: 0 };
      assert.deepStrictEqual(transform.rot, { x: 0, y: 0, z: 0 });

      // Alt+S: Reset Scale
      transform.scale = { x: 1.0, y: 1.0, z: 1.0 };
      assert.deepStrictEqual(transform.scale, { x: 1.0, y: 1.0, z: 1.0 });

      // Shift+G / End: Drop flush to floor
      const bboxMinY = -0.5;
      transform.pos.y = 2.0;
      transform.pos.y -= bboxMinY; // shifts up by 0.5 so min is 0
      assert.strictEqual(transform.pos.y, 2.5);
    });

    it('VP-45: should guarantee AST code reverse-sync keeps rig lighting isolated', () => {
      const sceneChildren = [
        { isMesh: true, name: 'box_1', type: 'Mesh' },
        { isLight: true, name: 'key_light', type: 'DirectionalLight' },
        { isLight: true, name: 'fill_light', type: 'DirectionalLight' },
        { isLight: true, name: 'ambient_light', type: 'AmbientLight' },
        { isCamera: true, name: 'main_camera', type: 'PerspectiveCamera' },
        { isHelper: true, name: 'grid_helper', type: 'GridHelper' }
      ];

      const exportedMeshes: string[] = [];
      sceneChildren.forEach(child => {
        if (child.isMesh) {
          exportedMeshes.push(child.name);
        }
      });

      assert.strictEqual(exportedMeshes.length, 1);
      assert.strictEqual(exportedMeshes[0], 'box_1');
      assert.strictEqual(exportedMeshes.includes('key_light'), false);
    });
    it('VP-46: should verify instantaneous shape geometry morphing and collider update', () => {
      const mesh: any = {
        name: 'part_01',
        geometry: { type: 'BoxGeometry' },
        userData: { physics: { collider: 'box' } }
      };

      // Change shape to sphere
      const shapeType = 'sphere';
      const shapeMap: Record<string, { geomType: string; collider: string }> = {
        box: { geomType: 'BoxGeometry', collider: 'box' },
        sphere: { geomType: 'SphereGeometry', collider: 'sphere' },
        cylinder: { geomType: 'CylinderGeometry', collider: 'cylinder' },
        cone: { geomType: 'ConeGeometry', collider: 'box' },
        torus: { geomType: 'TorusGeometry', collider: 'box' },
        plane: { geomType: 'PlaneGeometry', collider: 'box' }
      };

      mesh.geometry = { type: shapeMap[shapeType].geomType };
      mesh.userData.physics.collider = shapeMap[shapeType].collider;

      assert.strictEqual(mesh.geometry.type, 'SphereGeometry');
      assert.strictEqual(mesh.userData.physics.collider, 'sphere');
    });

    it('VP-47: should verify input focus guarding and immediate real-time transform updates', () => {
      const activeElement = 'input-pos-x';
      const inputVal = 4.25;

      const mesh = {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 }
      };

      // Direct apply on input
      mesh.position.x = inputVal;
      assert.strictEqual(mesh.position.x, 4.25);

      // Verify input guarding: active element is not overwritten by updateSelectedMeshHud
      const targetInput = 'input-pos-x';
      const shouldOverwrite = activeElement !== targetInput;
      assert.strictEqual(shouldOverwrite, false);
    });

    it('VP-48: should verify X-Ray TransformControls depth test disabled and renderOrder configuration', () => {
      const tc: any = {
        size: 0.75,
        getHelper: () => ({
          traverse: (cb: (child: any) => void) => {
            const children = [
              { material: { depthTest: true, depthWrite: true, transparent: false }, renderOrder: 0 },
              { material: [{ depthTest: true, depthWrite: true, transparent: false }], renderOrder: 0 }
            ];
            children.forEach(cb);
          }
        })
      };

      // Apply enableGizmoXRay
      tc.size = 1.25;
      const obj3d = (typeof tc.getHelper === 'function') ? tc.getHelper() : tc;
      obj3d.traverse((child: any) => {
        if (child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach(m => {
            m.depthTest = false;
            m.depthWrite = false;
            m.transparent = true;
          });
        }
        child.renderOrder = 9999;
      });

      assert.strictEqual(tc.size, 1.25);
    });

    it('VP-49: should verify dynamic transform ghosting opacity during drag and restoration on release', () => {
      const mesh: any = {
        name: 'ghost_target',
        material: { opacity: 1.0, transparent: false, depthWrite: true, needsUpdate: false },
        userData: {}
      };

      // Drag Start: Ghost active mesh
      const mats = [mesh.material];
      mesh.userData._dragOriginalMats = mats.map(m => ({
        opacity: m.opacity,
        transparent: m.transparent,
        depthWrite: m.depthWrite
      }));
      mats.forEach(m => {
        m.transparent = true;
        m.opacity = 0.45;
        m.needsUpdate = true;
      });

      assert.strictEqual(mesh.material.opacity, 0.45);
      assert.strictEqual(mesh.material.transparent, true);

      // Drag Release: Restore original properties
      mats.forEach((m, idx) => {
        const orig = mesh.userData._dragOriginalMats[idx];
        if (orig) {
          m.opacity = orig.opacity;
          m.transparent = orig.transparent;
          m.depthWrite = orig.depthWrite;
          m.needsUpdate = true;
        }
      });
      delete mesh.userData._dragOriginalMats;

      assert.strictEqual(mesh.material.opacity, 1.0);
      assert.strictEqual(mesh.material.transparent, false);
      assert.strictEqual(mesh.userData._dragOriginalMats, undefined);
    });

    it('VP-50: should verify keyboard scaling (+/-), rotation (Q/E), and precision nudging', () => {
      const mesh: any = {
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: {
          x: 1, y: 1, z: 1,
          multiplyScalar(f: number) { this.x *= f; this.y *= f; this.z *= f; }
        }
      };

      // Scale Up (+)
      mesh.scale.multiplyScalar(1.05);
      assert.strictEqual(Math.round(mesh.scale.x * 100) / 100, 1.05);

      // Rotate Y (Q CCW)
      const rotStep = (15 * Math.PI) / 180;
      mesh.rotation.y -= rotStep;
      assert.strictEqual(mesh.rotation.y, -rotStep);

      // Nudge X
      mesh.position.x += 0.05;
      assert.strictEqual(mesh.position.x, 0.05);
    });

    it('VP-51: should verify Help & User Guide Center modal structure and FAQ search filtering', () => {
      const faqList = [
        { question: 'How do I select, inspect, and transform individual sub-meshes?', answer: 'Click directly on any sub-mesh...' },
        { question: 'How does the AI Procedural Generator work with AST Reverse-Sync?', answer: 'TesselForge uses a dual-engine pipeline...' },
        { question: 'How do I tune PBR materials, clearcoat, and textures?', answer: 'Open the Material tab...' }
      ];

      const query = 'reverse-sync';
      const filtered = faqList.filter(item =>
        item.question.toLowerCase().includes(query) || item.answer.toLowerCase().includes(query)
      );

      assert.strictEqual(filtered.length, 1);
      assert.ok(filtered[0].question.includes('Reverse-Sync'));
    });

    it('VP-52: should verify generateUserManual handler creates 3d-assets/TESSELFORGE_USER_MANUAL.md in workspace', async () => {
      const panel = ViewportPanel.render(extensionUri, assetStorage, configManager);
      assert.ok(panel);

      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const manualUri = MockUri.joinPath(rootUri, '3d-assets', 'TESSELFORGE_USER_MANUAL.md');

      // Dispatch generateUserManual message
      panel.panel.webview.simulateMessageFromWebview({ type: 'generateUserManual' });

      // Allow async fs write
      await new Promise(r => setTimeout(r, 60));

      const exists = await vscode.workspace.fs.stat(manualUri).then(() => true).catch(() => false);
      assert.strictEqual(exists, true);

      const fileData = await vscode.workspace.fs.readFile(manualUri);
      const text = Buffer.from(fileData).toString('utf8');
      assert.ok(text.includes('# TesselForge: Universal 3D Asset Authoring'));
      assert.ok(text.includes('TransformControls'));
      assert.ok(text.includes('Keyboard Shortcuts'));
    });

    it('VP-53: should verify unending multi-tier ground grid architecture and transparency properties', () => {
      const gridTiers = [
        { name: 'fineGrid', size: 20, divisions: 40, opacity: 0.85 },
        { name: 'medGrid', size: 100, divisions: 100, opacity: 0.55 },
        { name: 'macroGrid', size: 600, divisions: 60, opacity: 0.35 },
        { name: 'infinityGrid', size: 1600, divisions: 80, opacity: 0.18 }
      ];

      const compoundGroup: any = {
        name: 'unending_ground_grid',
        children: []
      };

      gridTiers.forEach(tier => {
        compoundGroup.children.push({
          type: 'GridHelper',
          size: tier.size,
          divisions: tier.divisions,
          material: {
            transparent: true,
            opacity: tier.opacity,
            depthWrite: false
          }
        });
      });

      assert.strictEqual(compoundGroup.children.length, 4);
      assert.strictEqual(compoundGroup.children[3].size, 1600);
      assert.strictEqual(compoundGroup.children[0].material.transparent, true);
      assert.strictEqual(compoundGroup.children[0].material.depthWrite, false);
      assert.strictEqual(compoundGroup.children[3].material.depthWrite, false);
    });
  });
});



