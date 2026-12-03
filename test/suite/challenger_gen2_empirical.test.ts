/**
 * test/suite/challenger_gen2_empirical.test.ts
 * Challenger 2 (Gen 2 - Iteration 2) Empirical Stress & Adversarial Test Suite
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import * as assert from 'node:assert';
import { createRequire } from 'node:module';
import { vscode, MockUri, FileType } from '../mocks/vscode.ts';
import { createSyntheticGlb } from '../fixtures/test-glb-generator.ts';

const require = createRequire(import.meta.url);
const Module = require('node:module');
const origLoad = Module._load;
Module._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'vscode') {
    return vscode;
  }
  return origLoad.apply(this, arguments);
};

const { McpServer } = require('../../dist/mcp/McpServer.js');
const { TESSELFORGE_MCP_TOOLS } = require('../../dist/mcp/tools.js');
const { ConfigManager } = require('../../dist/config/ConfigManager.js');
const { AssetStorage } = require('../../dist/storage/AssetStorage.js');
const { ViewportPanel } = require('../../dist/panels/ViewportPanel.js');
const { registerCommands } = require('../../dist/commands/index.js');
const { executeOpenViewport } = require('../../dist/commands/OpenViewportCommand.js');
const { executeGenerateModel } = require('../../dist/commands/GenerateModelCommand.js');
const { executeOptimizeModel } = require('../../dist/commands/OptimizeModelCommand.js');
const { executePreviewAsset } = require('../../dist/commands/PreviewAssetCommand.js');
const { registerChatParticipant } = require('../../dist/chat/ChatParticipant.js');

describe('Challenger 2 Gen 2: Empirical Stress & Adversarial Verification Suite', () => {
  let configManager: any;
  let assetStorage: any;
  let mcpServer: any;
  let mockContext: any;

  beforeEach(async () => {
    vscode.reset();
    mockContext = vscode.createExtensionContext();
    configManager = new ConfigManager();
    assetStorage = new AssetStorage(configManager);
    mcpServer = new McpServer(assetStorage, configManager, mockContext.extensionUri);

    const rootUri = vscode.workspace.workspaceFolders[0].uri;
    await vscode.workspace.fs.createDirectory(MockUri.joinPath(rootUri, '3d-assets'));
  });

  afterEach(() => {
    if (mcpServer) {
      mcpServer.stop();
    }
    if (ViewportPanel.currentPanel) {
      ViewportPanel.currentPanel.dispose();
    }
  });

  // -------------------------------------------------------------------------
  // 1. Task 1A: tesselforge_generate_3d with invalid pipeline values
  // -------------------------------------------------------------------------
  describe('Task 1A: tesselforge_generate_3d Pipeline Validation', () => {
    const invalidPipelines = [
      'invalid',
      'dall-e',
      'midjourney',
      'stable-diffusion',
      'GEMINI',
      'HuggingFace',
      'gemini-1.5',
      'random_string_123',
      'null',
      'undefined'
    ];

    for (const badPipeline of invalidPipelines) {
      it(`should reject invalid pipeline value "${badPipeline}" with clear error`, async () => {
        await mcpServer.start();
        await assert.rejects(
          () => mcpServer.executeTool('tesselforge_generate_3d', {
            prompt: 'a stone bridge',
            pipeline: badPipeline
          }),
          {
            name: 'Error',
            message: `Invalid parameter: "pipeline" must be "gemini" or "huggingface", received "${badPipeline}".`
          }
        );
      });
    }

    it('should accept valid pipeline "gemini"', async () => {
      await mcpServer.start();
      const res = await mcpServer.executeTool('tesselforge_generate_3d', {
        prompt: 'a stone bridge',
        pipeline: 'gemini'
      });
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.pipeline, 'gemini');
    });

    it('should accept valid pipeline "huggingface"', async () => {
      await mcpServer.start();
      const res = await mcpServer.executeTool('tesselforge_generate_3d', {
        prompt: 'a stone bridge',
        pipeline: 'huggingface'
      });
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.pipeline, 'huggingface');
    });

    it('should default pipeline to "gemini" when omitted', async () => {
      await mcpServer.start();
      const res = await mcpServer.executeTool('tesselforge_generate_3d', {
        prompt: 'a stone bridge'
      });
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.pipeline, 'gemini');
    });
  });

  // -------------------------------------------------------------------------
  // 2. Task 1B: @tesselforge /optimize <nonexistent-file> handling
  // -------------------------------------------------------------------------
  describe('Task 1B: ChatParticipant /optimize Error Handling vs Silent Fallback', () => {
    let chatHandler: any;

    beforeEach(async () => {
      registerChatParticipant(mockContext, assetStorage, configManager);
      registerCommands(mockContext, assetStorage, configManager);
      const p = vscode.registeredChatParticipants.get('tesselforge');
      assert.ok(p, 'Participant must be registered');
      chatHandler = p.handler;

      // Create an existing asset in workspace
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'existing_asset.glb');
      await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb());
    });

    it('should return error message when optimizing a non-existent file and NOT touch existing asset', async () => {
      let outputMarkdown = '';
      const stream = {
        markdown: (msg: string) => { outputMarkdown += msg; }
      };

      await chatHandler(
        { command: 'optimize', prompt: 'totally_nonexistent_model.glb' },
        {},
        stream,
        { isCancellationRequested: false }
      );

      // Verify the error is clearly reported to the user
      assert.ok(
        outputMarkdown.includes('Asset **`totally_nonexistent_model.glb`** not found in workspace.'),
        `Expected error message in response, got: ${outputMarkdown}`
      );

      // Verify it did NOT optimize the existing asset
      assert.ok(
        !outputMarkdown.includes('existing_asset.glb'),
        `Response must not reference or optimize existing_asset.glb on missing target!`
      );
    });

    it('should optimize existing asset when filename matches', async () => {
      let outputMarkdown = '';
      const stream = {
        markdown: (msg: string) => { outputMarkdown += msg; }
      };

      await chatHandler(
        { command: 'optimize', prompt: 'existing_asset.glb' },
        {},
        stream,
        { isCancellationRequested: false }
      );

      assert.ok(outputMarkdown.includes('Optimizing **`3d-assets/existing_asset.glb`**'));
      assert.ok(outputMarkdown.includes('Optimization complete'));
    });

    it('should optimize first asset (assets[0]) when no filename is specified in /optimize prompt', async () => {
      let outputMarkdown = '';
      const stream = {
        markdown: (msg: string) => { outputMarkdown += msg; }
      };

      await chatHandler(
        { command: 'optimize', prompt: '' },
        {},
        stream,
        { isCancellationRequested: false }
      );

      assert.ok(outputMarkdown.includes('Optimizing **`3d-assets/existing_asset.glb`**'));
      assert.ok(outputMarkdown.includes('Optimization complete'));
    });
  });

  // -------------------------------------------------------------------------
  // 3. Task 1C: All 4 MCP Tools Execution & Edge Cases
  // -------------------------------------------------------------------------
  describe('Task 1C: All 4 MCP Tools Execution & Boundary Testing', () => {
    beforeEach(async () => {
      await mcpServer.start();
    });

    // Tool 1: tesselforge_generate_3d
    it('MCP Tool 1: tesselforge_generate_3d executes with valid arguments and rejects invalid prompts', async () => {
      const res = await mcpServer.executeTool('tesselforge_generate_3d', {
        prompt: 'a glowing sci-fi beacon',
        pipeline: 'huggingface',
        model: 'TencentARC/Hunyuan3D-1',
        filename: 'beacon.glb',
        optimize: true
      });
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.status, 'initiated');
      assert.strictEqual(res.filename, 'beacon.glb');

      // Boundary tests for prompt
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_generate_3d', { prompt: '' }),
        /Invalid parameter: "prompt"/
      );
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_generate_3d', { prompt: '    ' }),
        /Invalid parameter: "prompt"/
      );
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_generate_3d', {}),
        /Invalid parameter: "prompt"/
      );
    });

    // Tool 2: tesselforge_optimize_3d
    it('MCP Tool 2: tesselforge_optimize_3d executes with valid files and blocks traversals', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'hero.glb');
      await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb({ triangleCount: 80 }));

      // Test optimization in-place
      const resInPlace = await mcpServer.executeTool('tesselforge_optimize_3d', {
        inputPath: '3d-assets/hero.glb',
        draco: true,
        textureFormat: 'webp'
      });
      assert.strictEqual(resInPlace.success, true);
      assert.strictEqual(resInPlace.inputPath, '3d-assets/hero.glb');
      assert.strictEqual(resInPlace.outputPath, '3d-assets/hero.glb');
      assert.strictEqual(resInPlace.underBudget, true);

      // Test optimization to custom outputPath
      const resCustomOut = await mcpServer.executeTool('tesselforge_optimize_3d', {
        inputPath: '3d-assets/hero.glb',
        outputPath: '3d-assets/hero_custom.glb'
      });
      assert.strictEqual(resCustomOut.success, true);
      assert.strictEqual(resCustomOut.outputPath, '3d-assets/hero_custom.glb');

      // Boundary: missing inputPath
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_optimize_3d', {}),
        /Invalid parameter: "inputPath"/
      );

      // Boundary: non-existent file
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_optimize_3d', { inputPath: '3d-assets/ghost.glb' }),
        /File not found/
      );

      // Boundary: relative path traversal
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_optimize_3d', { inputPath: '../../etc/passwd' }),
        /Security violation/
      );
    });

    // Tool 3: tesselforge_preview_3d
    it('MCP Tool 3: tesselforge_preview_3d executes cleanly and blocks invalid inputs', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'helmet.glb');
      await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb());

      const res = await mcpServer.executeTool('tesselforge_preview_3d', {
        filePath: '3d-assets/helmet.glb'
      });
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.filePath, '3d-assets/helmet.glb');
      assert.strictEqual(res.status, 'rendered_in_viewport');

      // Boundary: missing filePath
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_preview_3d', {}),
        /Invalid parameter: "filePath"/
      );

      // Boundary: path traversal
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_preview_3d', { filePath: '../../secret.glb' }),
        /Security violation/
      );
    });

    // Tool 4: tesselforge_list_assets
    it('MCP Tool 4: tesselforge_list_assets lists only 3D models and blocks subfolder traversal', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const dirUri = MockUri.joinPath(rootUri, '3d-assets');
      await vscode.workspace.fs.writeFile(MockUri.joinPath(dirUri, 'shield.glb'), createSyntheticGlb());
      await vscode.workspace.fs.writeFile(MockUri.joinPath(dirUri, 'sword.gltf'), createSyntheticGlb());
      await vscode.workspace.fs.writeFile(MockUri.joinPath(dirUri, 'readme.md'), new Uint8Array([1, 2, 3]));

      const res = await mcpServer.executeTool('tesselforge_list_assets', {});
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.count, 2);
      assert.ok(res.assets.some((a: any) => a.name === 'shield.glb'));
      assert.ok(res.assets.some((a: any) => a.name === 'sword.gltf'));
      assert.ok(!res.assets.some((a: any) => a.name === 'readme.md'));

      // Subfolder traversal
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_list_assets', { directory: '../../outside' }),
        /Security violation/
      );
    });
  });

  // -------------------------------------------------------------------------
  // 4. Task 1D: All 5 Commands Execution
  // -------------------------------------------------------------------------
  describe('Task 1D: All 5 VS Code Commands Execution', () => {
    beforeEach(() => {
      registerCommands(mockContext, assetStorage, configManager);
    });

    it('Command 1: tesselforge.openViewport executes and renders viewport', async () => {
      await executeOpenViewport(mockContext, assetStorage, configManager);
      assert.ok(ViewportPanel.currentPanel);
    });

    it('Command 2: tesselforge.generateModel executes wizard flow', async () => {
      vscode.mockConfig.setMockValue('geminiApiKey', 'AIzaValidTestKey');
      vscode.onDidChangeConfigurationEmitter.fire({ affectsConfiguration: (s: string) => s === 'tesselforge' });
      vscode.quickPickAnswer = { mode: 'gemini', label: 'Mode A' };
      vscode.inputBoxAnswer = 'a low-poly sci-fi robot';

      await executeGenerateModel(mockContext, assetStorage, configManager);
      assert.ok(ViewportPanel.currentPanel);
    });

    it('Command 3: tesselforge.optimizeModel executes with explicit file and saves _optimized.glb', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'character_mesh.glb');
      await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb());

      await executeOptimizeModel(mockContext, assetStorage, configManager, fileUri);
      const optUri = MockUri.joinPath(rootUri, '3d-assets', 'character_mesh_optimized.glb');
      const stat = await vscode.workspace.fs.stat(optUri);
      assert.strictEqual(stat.type, FileType.File);
    });

    it('Command 4: tesselforge.previewAsset executes with explicit URI', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'preview_me.glb');
      await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb());

      await executePreviewAsset(mockContext, assetStorage, configManager, fileUri);
      assert.ok(ViewportPanel.currentPanel);
    });

    it('Command 5: tesselforge.openSettings triggers workbench settings', async () => {
      let openedTarget = '';
      vscode.commands.registerCommand('workbench.action.openSettings', (section: string) => {
        openedTarget = section;
      });

      await vscode.commands.executeCommand('tesselforge.openSettings');
      assert.strictEqual(openedTarget, 'tesselforge');
    });
  });

  // -------------------------------------------------------------------------
  // 5. Task 1E: Path Traversal & Security Boundary Tests
  // -------------------------------------------------------------------------
  describe('Task 1E: Path Traversal & Containment Security Edge Cases', () => {
    const maliciousPaths = [
      '../../etc/passwd',
      '../../../root/.ssh/id_rsa',
      'subdir/../../../../etc/shadow',
      './3d-assets/../../secret.txt',
      '/etc/passwd',
      '/var/log/syslog',
      '/mock/workspace_sibling/key.pem',
      '3d-assets/../../../outside.glb'
    ];

    for (const malPath of maliciousPaths) {
      it(`resolveAssetUri strictly rejects malicious path: "${malPath}"`, () => {
        assert.throws(
          () => assetStorage.resolveAssetUri(malPath),
          /Security violation/
        );
      });
    }

    it('resolveAssetUri allows valid workspace relative and absolute paths', () => {
      const validRel = assetStorage.resolveAssetUri('3d-assets/model.glb');
      assert.ok(validRel.fsPath.includes('3d-assets'));

      const rootFs = vscode.workspace.workspaceFolders[0].uri.fsPath;
      const validAbs = assetStorage.resolveAssetUri(`${rootFs}/3d-assets/model.glb`);
      assert.ok(validAbs.fsPath.includes('3d-assets'));
    });
  });
});
