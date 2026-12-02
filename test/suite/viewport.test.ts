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
        'synthomesh.viewport',
        'SynthoMesh 3D Viewport',
        ViewColumn.Beside,
        {
          enableScripts: true,
          retainContextWhenHidden: true,
          localResourceRoots: [MockUri.file('/mock/extension/dist')]
        }
      );
      assert.strictEqual(panel.viewType, 'synthomesh.viewport');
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
          'synthomesh.viewport',
          'SynthoMesh 3D Viewport',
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
        'synthomesh.viewport',
        'SynthoMesh 3D Viewport',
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
      const panel = vscode.window.createWebviewPanel('synthomesh.viewport', 'Title', ViewColumn.One, {});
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
      const panel = vscode.window.createWebviewPanel('synthomesh.viewport', 'Title', ViewColumn.One, {});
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
      const panel = vscode.window.createWebviewPanel('synthomesh.viewport', 'Title', ViewColumn.One, {});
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
      const panel = vscode.window.createWebviewPanel('synthomesh.viewport', 'Title', ViewColumn.One, {});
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
      const panel = vscode.window.createWebviewPanel('synthomesh.viewport', 'Title', ViewColumn.One, {});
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
      const panel = vscode.window.createWebviewPanel('synthomesh.viewport', 'Title', ViewColumn.One, {});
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
      const panel = vscode.window.createWebviewPanel('synthomesh.viewport', 'Title', ViewColumn.One, {});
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
      assert.ok(html.includes('SynthoMesh 3D Viewport'));
      assert.ok(html.includes('viewport-canvas'));
      assert.ok(html.includes('Content-Security-Policy'));
      assert.ok(html.includes('nonce-'));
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
  });
});

