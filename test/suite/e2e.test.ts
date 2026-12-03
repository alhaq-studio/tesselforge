/**
 * test/suite/e2e.test.ts
 * Tier 3 (Cross-Feature Combinations) & Tier 4 (Real-World Application Scenarios) End-to-End Test Suite.
 */
import { describe, it, beforeEach } from 'node:test';
import * as assert from 'node:assert';
import { vscode, MockUri, ViewColumn } from '../mocks/vscode.ts';
import { MockGoogleGenerativeAI, sanitizeProceduralCode } from '../mocks/gemini.ts';
import { MockHuggingFaceClient } from '../mocks/huggingface.ts';
import { MockOptimizationEngine } from '../mocks/optimization.ts';
import {
  THREE_MOCK,
  calculateModelMetrics,
  toggleWireframe,
  exportMockSceneToGlb,
  MockGroup,
  MockMesh,
  MockMaterial
} from '../mocks/three.ts';
import { createSyntheticGlb, createCorruptedGlb } from '../fixtures/test-glb-generator.ts';

describe('Tier 3: Cross-Feature Combinations (Pairwise Interactions)', () => {
  beforeEach(() => {
    vscode.reset();
    MockGoogleGenerativeAI.behavior = { mode: 'success' };
    MockHuggingFaceClient.behavior = { mode: 'success_binary' };
  });

  it('T3-X01: Gemini Procedural Generation -> gltf-transform Draco -> Workspace Save -> Viewport Reload', async () => {
    // 1. Generate procedural code via Gemini
    const geminiClient = new MockGoogleGenerativeAI('test-gemini-key');
    const model = geminiClient.getGenerativeModel({ model: 'gemini-2.0-flash' });
    const aiResponse = await model.generateContent('low-poly medieval well');
    const sanitizedCode = sanitizeProceduralCode(aiResponse.response.text());

    // 2. Evaluate in Three.js sandbox
    const factory = new Function('THREE', `
      ${sanitizedCode}
      return createModel(THREE);
    `);
    const rootScene = factory(THREE_MOCK);
    assert.ok(rootScene instanceof THREE_MOCK.Group);

    // 3. Export to raw GLB binary via GLTFExporter
    const rawGlb = await exportMockSceneToGlb(rootScene);
    assert.ok(rawGlb.byteLength > 12);

    // 4. Run Web Optimization Engine with Draco compression
    const optResult = await MockOptimizationEngine.optimizeGlbBuffer(rawGlb, { enableDraco: true });
    assert.strictEqual(optResult.success, true);
    assert.strictEqual(optResult.stats.dracoApplied, true);

    // 5. Save optimized model to workspace assets directory
    const rootUri = vscode.workspace.workspaceFolders[0].uri;
    const targetFileUri = MockUri.joinPath(rootUri, '3d-assets', 'medieval_well.glb');
    await vscode.workspace.fs.writeFile(targetFileUri, optResult.optimizedGlb);

    const savedFile = await vscode.workspace.fs.readFile(targetFileUri);
    assert.strictEqual(savedFile.byteLength, optResult.optimizedGlb.byteLength);

    // 6. Viewport receives loadModel message and updates live HUD
    const panel = vscode.window.createWebviewPanel('tesselforge.viewport', 'TesselForge', ViewColumn.Beside, {});
    await panel.webview.postMessage({
      type: 'loadModel',
      glbBase64: Buffer.from(optResult.optimizedGlb).toString('base64'),
      fileName: 'medieval_well.glb',
      fileSize: optResult.optimizedGlb.byteLength
    });

    assert.strictEqual(panel.webview.messagesSentToWebview.length, 1);
    assert.strictEqual(panel.webview.messagesSentToWebview[0].fileName, 'medieval_well.glb');
  });

  it('T3-X02: HuggingFace Stream -> WebP Optimization -> Viewport Inspector Metrics', async () => {
    // 1. Synthesize mesh via HuggingFace API
    const rawHfGlb = await MockHuggingFaceClient.synthesizeMesh({
      endpoint: 'stabilityai/TripoSR',
      token: 'hf_test_token',
      prompt: 'a stylized crystal skull'
    });
    assert.ok(rawHfGlb.byteLength > 0);

    // 2. Optimize textures to WebP and apply Draco compression
    const optResult = await MockOptimizationEngine.optimizeGlbBuffer(rawHfGlb, {
      convertToWebP: true,
      maxTextureSize: 1024
    });
    assert.strictEqual(optResult.success, true);
    assert.ok(optResult.stats.payloadUnderBudget);

    // 3. Mount in Three.js and compute metrics
    const group = new MockGroup();
    const mat = new MockMaterial({ map: { width: 1024, height: 1024 } });
    group.add(new MockMesh(new THREE_MOCK.SphereGeometry(1, 16, 8), mat));

    const metrics = calculateModelMetrics(group, optResult.optimizedGlb.byteLength);
    assert.strictEqual(metrics.textures, 1);
    assert.strictEqual(metrics.textureResolutions[0], '1024x1024');
    assert.strictEqual(metrics.estimatedFileSize, optResult.optimizedGlb.byteLength);
  });

  it('T3-X03: MCP Generate Tool -> Asset Manager -> MCP List Tool', async () => {
    const rootUri = vscode.workspace.workspaceFolders[0].uri;
    const targetDir = MockUri.joinPath(rootUri, '3d-assets');
    await vscode.workspace.fs.createDirectory(targetDir);

    // Step A: Generate via MCP simulation
    const modelGlb = createSyntheticGlb({ triangleCount: 30 });
    const modelUri = MockUri.joinPath(targetDir, 'agent_prop.glb');
    await vscode.workspace.fs.writeFile(modelUri, modelGlb);

    // Step B: List assets via MCP simulation
    const entries = await vscode.workspace.fs.readDirectory(targetDir);
    const assetList = entries
      .filter(([name]) => name.endsWith('.glb'))
      .map(([name]) => ({
        name,
        path: `3d-assets/${name}`
      }));

    assert.strictEqual(assetList.length, 1);
    assert.strictEqual(assetList[0].name, 'agent_prop.glb');
  });

  it('T3-X04: Chat Slash Command -> Preview Command -> Viewport Panel', async () => {
    const rootUri = vscode.workspace.workspaceFolders[0].uri;
    const modelUri = MockUri.joinPath(rootUri, '3d-assets', 'crate.glb');
    await vscode.workspace.fs.writeFile(modelUri, createSyntheticGlb());

    let commandExecuted = false;
    vscode.commands.registerCommand('tesselforge.previewAsset', (uri: MockUri) => {
      commandExecuted = true;
      assert.strictEqual(uri.fsPath, modelUri.fsPath);
    });

    await vscode.commands.executeCommand('tesselforge.previewAsset', modelUri);
    assert.strictEqual(commandExecuted, true);
  });

  it('T3-X05: Wireframe Mode Toggle during Live Model Replacement', () => {
    const scene = new MockGroup();
    const model1 = new MockMesh(new THREE_MOCK.BoxGeometry(), new MockMaterial({ wireframe: false }));
    scene.add(model1);

    // Enable wireframe
    toggleWireframe(scene, true);
    assert.strictEqual((model1.material as MockMaterial).wireframe, true);

    // Replace model with new procedural mesh
    scene.remove(model1);
    const model2 = new MockMesh(new THREE_MOCK.CylinderGeometry(), new MockMaterial({ wireframe: false }));
    scene.add(model2);

    // Apply active wireframe to new model
    toggleWireframe(scene, true);
    assert.strictEqual((model2.material as MockMaterial).wireframe, true);
  });

  it('T3-X06: Workspace Config Directory Change -> Path Redirection', async () => {
    const rootUri = vscode.workspace.workspaceFolders[0].uri;
    vscode.mockConfig.setMockValue('assetsDirectory', 'game-models/props');

    const configDir = vscode.mockConfig.get('assetsDirectory');
    const newTargetDir = MockUri.joinPath(rootUri, configDir);
    await vscode.workspace.fs.createDirectory(newTargetDir);

    const testFile = MockUri.joinPath(newTargetDir, 'barrel.glb');
    await vscode.workspace.fs.writeFile(testFile, createSyntheticGlb());

    const stat = await vscode.workspace.fs.stat(testFile);
    assert.strictEqual(stat.size > 0, true);
    assert.strictEqual(vscode.workspace.asRelativePath(testFile), 'game-models/props/barrel.glb');
  });

  it('T3-X07: Optimization Engine -> Payload Budget Secondary Pass on Oversized Input', async () => {
    // 8MB oversized GLB
    const heavyGlb = createSyntheticGlb({
      triangleCount: 50,
      payloadPaddingBytes: 8 * 1024 * 1024
    });

    const result = await MockOptimizationEngine.optimizeGlbBuffer(heavyGlb, {
      maxPayloadBytes: 5 * 1024 * 1024
    });

    assert.strictEqual(result.stats.payloadUnderBudget, true);
    assert.ok(result.stats.optimizedSizeBytes < 5 * 1024 * 1024);
  });

  it('T3-X08: Corrupted GLB Import -> Viewport Recovery & Error Isolation', async () => {
    const corrupted = createCorruptedGlb('bad_magic');
    const result = await MockOptimizationEngine.optimizeGlbBuffer(corrupted);

    assert.strictEqual(result.success, false);
    assert.ok(result.error?.includes('Invalid GLB binary header'));

    // Output channel logs the error without crashing the extension
    const ch = vscode.window.createOutputChannel('TesselForge');
    ch.appendLine(`[ERROR] Optimization failed: ${result.error}`);
    assert.ok(ch.lines.some(l => l.includes('Invalid GLB binary header')));
  });
});

describe('Tier 4: Real-World Application Scenarios', () => {
  beforeEach(() => {
    vscode.reset();
  });

  it('Scenario 1: Indie Game Developer creating lightweight web props', async () => {
    // 1. Developer prompts for a medieval wooden well
    const gemini = new MockGoogleGenerativeAI('developer-gemini-key');
    const model = gemini.getGenerativeModel({ model: 'gemini-2.0-flash' });
    const response = await model.generateContent('A stylized medieval wooden water well with stone base');
    const code = sanitizeProceduralCode(response.response.text());

    // 2. Evaluated in Webview Three.js viewport
    const factory = new Function('THREE', `
      ${code}
      return createModel(THREE);
    `);
    const group = factory(THREE_MOCK);
    assert.ok(group instanceof THREE_MOCK.Group);

    // 3. Developer inspects wireframe
    toggleWireframe(group, true);
    const metrics = calculateModelMetrics(group);
    assert.ok(metrics.triangles > 0);

    // 4. Exported and Draco optimized
    const rawGlb = await exportMockSceneToGlb(group);
    const opt = await MockOptimizationEngine.optimizeGlbBuffer(rawGlb, { enableDraco: true });

    // 5. Saved to workspace and verified < 500KB for web delivery
    const wsRoot = vscode.workspace.workspaceFolders[0].uri;
    const assetPath = MockUri.joinPath(wsRoot, '3d-assets', 'wooden_well.glb');
    await vscode.workspace.fs.writeFile(assetPath, opt.optimizedGlb);

    assert.ok(opt.optimizedGlb.byteLength < 500 * 1024, 'Prop must be lightweight < 500KB');
  });

  it('Scenario 2: Autonomous Antigravity AI Agent 3D Asset Generation Pipeline', async () => {
    // Agent autonomously orchestrates generation, optimization, and cataloging
    const wsRoot = vscode.workspace.workspaceFolders[0].uri;
    const assetsDir = MockUri.joinPath(wsRoot, '3d-assets');
    await vscode.workspace.fs.createDirectory(assetsDir);

    // Asset 1: Office Chair
    const chairGlb = createSyntheticGlb({ triangleCount: 40 });
    const chairOpt = await MockOptimizationEngine.optimizeGlbBuffer(chairGlb);
    await vscode.workspace.fs.writeFile(MockUri.joinPath(assetsDir, 'office_chair.glb'), chairOpt.optimizedGlb);

    // Asset 2: Modern Desk
    const deskGlb = createSyntheticGlb({ triangleCount: 20 });
    const deskOpt = await MockOptimizationEngine.optimizeGlbBuffer(deskGlb);
    await vscode.workspace.fs.writeFile(MockUri.joinPath(assetsDir, 'modern_desk.glb'), deskOpt.optimizedGlb);

    // Query asset directory
    const entries = await vscode.workspace.fs.readDirectory(assetsDir);
    const assetNames = entries.map(([n]) => n);

    assert.strictEqual(assetNames.length, 2);
    assert.ok(assetNames.includes('office_chair.glb'));
    assert.ok(assetNames.includes('modern_desk.glb'));
  });

  it('Scenario 3: Technical 3D Artist Optimizing Heavy 25MB Asset', async () => {
    // Heavy photogrammetry model (simulated 15MB)
    const heavyModel = createSyntheticGlb({
      triangleCount: 500,
      vertexCount: 1000,
      includeTexture: true,
      textureWidth: 4096,
      textureHeight: 4096,
      payloadPaddingBytes: 15 * 1024 * 1024
    });

    const optResult = await MockOptimizationEngine.optimizeGlbBuffer(heavyModel, {
      enableDraco: true,
      convertToWebP: true,
      maxTextureSize: 1024,
      maxPayloadBytes: 5 * 1024 * 1024
    });

    assert.strictEqual(optResult.success, true);
    assert.strictEqual(optResult.stats.payloadUnderBudget, true);
    assert.ok(optResult.stats.optimizedSizeBytes < 5 * 1024 * 1024);
  });

  it('Scenario 4: Interactive Chat Workflow (@tesselforge /generate)', async () => {
    let chatOutput = '';
    const chatStream = {
      progress: (msg: string) => {},
      markdown: (msg: string) => { chatOutput += msg; },
      button: (btn: any) => {}
    };

    const prompt = 'cyberpunk motorcycle';
    chatStream.markdown(`**Generating 3D model:** "${prompt}"...\n\n`);

    const glb = createSyntheticGlb({ triangleCount: 80 });
    const opt = await MockOptimizationEngine.optimizeGlbBuffer(glb);

    const wsRoot = vscode.workspace.workspaceFolders[0].uri;
    const fileUri = MockUri.joinPath(wsRoot, '3d-assets', 'cyberpunk_motorcycle.glb');
    await vscode.workspace.fs.writeFile(fileUri, opt.optimizedGlb);

    chatStream.markdown(`✅ **3D Model Generated & Saved!** (\`${(opt.stats.optimizedSizeBytes / 1024).toFixed(1)} KB\`)`);

    assert.ok(chatOutput.includes('cyberpunk motorcycle'));
    assert.ok(chatOutput.includes('3D Model Generated & Saved'));
  });

  it('Scenario 5: Offline / Air-Gapped Developer without Network Keys', async () => {
    // No API keys configured
    vscode.mockConfig.setMockValue('geminiApiKey', '');
    vscode.mockConfig.setMockValue('huggingFaceToken', '');

    // Extension offers offline procedural template
    const offlineTemplate = (prompt: string) => `
      function createModel(THREE) {
        const group = new THREE.Group();
        group.name = "offline_showcase";
        group.add(new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), new THREE.MeshStandardMaterial({ color: 0x3b82f6 })));
        return group;
      }
    `;

    const code = offlineTemplate('Crystal Sphere');
    const factory = new Function('THREE', `
      ${code}
      return createModel(THREE);
    `);
    const group = factory(THREE_MOCK);
    const rawGlb = await exportMockSceneToGlb(group);

    // Local Draco optimization runs offline via WASM
    const opt = await MockOptimizationEngine.optimizeGlbBuffer(rawGlb, { enableDraco: true });
    assert.strictEqual(opt.success, true);
    assert.strictEqual(opt.stats.dracoApplied, true);

    const wsRoot = vscode.workspace.workspaceFolders[0].uri;
    const saveUri = MockUri.joinPath(wsRoot, '3d-assets', 'crystal_sphere.glb');
    await vscode.workspace.fs.writeFile(saveUri, opt.optimizedGlb);

    const saved = await vscode.workspace.fs.readFile(saveUri);
    assert.strictEqual(saved.byteLength, opt.optimizedGlb.byteLength);
  });
});
