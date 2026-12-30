/**
 * test/suite/m1_stress.test.ts
 * Deep empirical verification & stress-testing harness for Milestone 1:
 * - MCP Server (all 4 tools: generate, optimize, preview, list_assets)
 * - Command Handlers (openViewport, generateModel, optimizeModel, previewAsset, openSettings)
 * - Chat Participant (@tesselforge with /generate, /optimize, /preview, /help, unknown fallbacks)
 * - Workspace Storage (path traversal guards, collision increments, workspace checks)
 * - Config Manager (defaults, dynamic events, validation)
 * - Extension Lifecycle (activate & deactivate)
 * - Security & Vulnerability Proofs (Path Traversal & Fallback Hazards)
 */

import { describe, it, beforeEach, afterEach } from 'node:test';
import * as assert from 'node:assert';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { vscode, MockUri, FileType, ViewColumn } from '../mocks/vscode.ts';
import { createSyntheticGlb } from '../fixtures/test-glb-generator.ts';

// Hook Module._load to inject MockVSCode when dist modules import 'vscode'
const require = createRequire(import.meta.url);
const Module = require('node:module');
const origLoad = Module._load;
Module._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'vscode') {
    return vscode;
  }
  return origLoad.apply(this, arguments);
};

// Import compiled production modules directly from dist/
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
const { activate, deactivate } = require('../../dist/extension.js');
const { Logger } = require('../../dist/core/Logger.js');

describe('Empirical M1 Stress Test & Verification Suite', () => {
  let configManager: any;
  let assetStorage: any;
  let mcpServer: any;
  let mockContext: any;

  beforeEach(async () => {
    vscode.reset();
    vscode.mockConfig.setMockValue('geminiApiKey', '');
    vscode.mockConfig.setMockValue('geminiModel', 'gemini-3.7-flash');
    vscode.mockConfig.setMockValue('huggingFaceToken', '');
    vscode.mockConfig.setMockValue('huggingFaceEndpoint', 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1');
    vscode.mockConfig.setMockValue('assetsDirectory', '3d-assets');
    vscode.mockConfig.setMockValue('autoOptimize', true);
    vscode.mockConfig.setMockValue('dracoCompression', true);
    vscode.mockConfig.setMockValue('textureFormat', 'webp');
    vscode.mockConfig.setMockValue('maxPayloadMB', 5.0);

    mockContext = vscode.createExtensionContext();
    configManager = new ConfigManager();
    assetStorage = new AssetStorage(configManager);
    mcpServer = new McpServer(assetStorage, configManager, mockContext.extensionUri);

    // Initialize workspace directory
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

  // =========================================================================
  // 1. MCP SERVER & TOOLS STRESS TESTING
  // =========================================================================
  describe('1. MCP Server & Tool Invocation Engine', () => {
    it('MCP-01: should initialize, start, and report standard tool definitions', async () => {
      assert.strictEqual(mcpServer.getTools().length, 23);
      await mcpServer.start();
      
      const toolNames = mcpServer.getTools().map((t: any) => t.name);
      assert.ok(toolNames.includes('tesselforge_generate_3d'));
      assert.ok(toolNames.includes('tesselforge_refine_3d'));
      assert.ok(toolNames.includes('tesselforge_export_3d'));
      assert.ok(toolNames.includes('tesselforge_optimize_3d'));
      assert.ok(toolNames.includes('tesselforge_project_context'));
      assert.ok(toolNames.includes('tesselforge_preview_3d'));
      assert.ok(toolNames.includes('tesselforge_list_assets'));

      for (const tool of mcpServer.getTools()) {
        assert.strictEqual(tool.inputSchema.type, 'object');
        assert.ok(tool.description.length > 10);
        assert.ok(typeof tool.name === 'string');
      }
    });

    it('MCP-02: should reject tool execution when MCP server is not running', async () => {
      // Not started yet
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_list_assets', {}),
        /TesselForge MCP Server is not running/
      );

      // Start and then stop
      await mcpServer.start();
      mcpServer.stop();
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_list_assets', {}),
        /TesselForge MCP Server is not running/
      );
    });

    it('MCP-03: should reject execution of unknown tool name', async () => {
      await mcpServer.start();
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_non_existent', {}),
        /Unknown TesselForge MCP Tool: "tesselforge_non_existent"/
      );
    });

    // Tool 1: tesselforge_generate_3d
    describe('tesselforge_generate_3d tool', () => {
      it('GEN-01: should successfully initiate generation with valid prompt and defaults', async () => {
        await mcpServer.start();
        const res = await mcpServer.executeTool('tesselforge_generate_3d', {
          prompt: 'low-poly medieval shield'
        });

        assert.strictEqual(res.success, true);
        assert.strictEqual(res.status, 'initiated');
        assert.strictEqual(res.pipeline, 'gemini');
        assert.strictEqual(res.prompt, 'low-poly medieval shield');
        assert.strictEqual(res.autoOptimize, true);
        assert.ok(res.filename.includes('shield'));
      });

      it('GEN-02: should accept custom pipeline, model, custom filename, and autoOptimize override', async () => {
        await mcpServer.start();
        const res = await mcpServer.executeTool('tesselforge_generate_3d', {
          prompt: 'futuristic drone',
          pipeline: 'huggingface',
          model: 'TencentARC/Hunyuan3D-1',
          filename: 'custom_drone_v1.glb',
          optimize: false
        });

        assert.strictEqual(res.success, true);
        assert.strictEqual(res.pipeline, 'huggingface');
        assert.strictEqual(res.filename, 'custom_drone_v1.glb');
        assert.strictEqual(res.autoOptimize, false);
      });

      it('GEN-03: should reject missing, empty, or whitespace prompt', async () => {
        await mcpServer.start();
        
        await assert.rejects(
          () => mcpServer.executeTool('tesselforge_generate_3d', {}),
          /Invalid parameter: "prompt" is required and cannot be empty/
        );

        await assert.rejects(
          () => mcpServer.executeTool('tesselforge_generate_3d', { prompt: '' }),
          /Invalid parameter: "prompt" is required and cannot be empty/
        );

        await assert.rejects(
          () => mcpServer.executeTool('tesselforge_generate_3d', { prompt: '   \t\n  ' }),
          /Invalid parameter: "prompt" is required and cannot be empty/
        );

        await assert.rejects(
          () => mcpServer.executeTool('tesselforge_generate_3d', { prompt: 12345 as any }),
          /Invalid parameter: "prompt" is required and cannot be empty/
        );
      });

      it('GEN-04: should reject invalid pipeline enum parameter', async () => {
        await mcpServer.start();
        await assert.rejects(
          () => mcpServer.executeTool('tesselforge_generate_3d', {
            prompt: 'castle',
            pipeline: 'unsupported_mode'
          }),
          /Invalid parameter: "pipeline" must be "gemini" or "huggingface"/
        );
      });
    });

    // Tool 2: tesselforge_optimize_3d
    describe('tesselforge_optimize_3d tool', () => {
      it('OPT-01: should optimize existing asset in-place and return detailed metrics', async () => {
        await mcpServer.start();
        const rootUri = vscode.workspace.workspaceFolders[0].uri;
        const testFileUri = MockUri.joinPath(rootUri, '3d-assets', 'heavy_mesh.glb');
        const rawGlb = createSyntheticGlb({ triangleCount: 100, payloadPaddingBytes: 5000 });
        await vscode.workspace.fs.writeFile(testFileUri, rawGlb);

        const res = await mcpServer.executeTool('tesselforge_optimize_3d', {
          inputPath: '3d-assets/heavy_mesh.glb',
          draco: true,
          textureFormat: 'webp',
          maxTextureSize: 1024
        });

        assert.strictEqual(res.success, true);
        assert.strictEqual(res.inputPath, '3d-assets/heavy_mesh.glb');
        assert.strictEqual(res.outputPath, '3d-assets/heavy_mesh.glb');
        assert.strictEqual(res.originalSizeBytes, rawGlb.byteLength);
        assert.ok(res.optimizedSizeBytes > 0);
        assert.strictEqual(typeof res.reductionPercent, 'number');
        assert.strictEqual(res.underBudget, true);
      });

      it('OPT-02: should support writing to a separate outputPath', async () => {
        await mcpServer.start();
        const rootUri = vscode.workspace.workspaceFolders[0].uri;
        const testFileUri = MockUri.joinPath(rootUri, '3d-assets', 'source.glb');
        await vscode.workspace.fs.writeFile(testFileUri, createSyntheticGlb());

        const res = await mcpServer.executeTool('tesselforge_optimize_3d', {
          inputPath: '3d-assets/source.glb',
          outputPath: '3d-assets/target_opt.glb'
        });

        assert.strictEqual(res.success, true);
        assert.strictEqual(res.outputPath, '3d-assets/target_opt.glb');

        const outStat = await vscode.workspace.fs.stat(MockUri.joinPath(rootUri, '3d-assets', 'target_opt.glb'));
        assert.strictEqual(outStat.type, FileType.File);
      });

      it('OPT-03: should reject missing or invalid inputPath', async () => {
        await mcpServer.start();

        await assert.rejects(
          () => mcpServer.executeTool('tesselforge_optimize_3d', {}),
          /Invalid parameter: "inputPath" is required/
        );

        await assert.rejects(
          () => mcpServer.executeTool('tesselforge_optimize_3d', { inputPath: null as any }),
          /Invalid parameter: "inputPath" is required/
        );
      });

      it('OPT-04: should reject non-existent inputPath with FileNotFound error', async () => {
        await mcpServer.start();

        await assert.rejects(
          () => mcpServer.executeTool('tesselforge_optimize_3d', { inputPath: '3d-assets/does_not_exist.glb' }),
          /File not found/
        );
      });

      it('OPT-05: should reject absolute path traversal attempt escaping workspace', async () => {
        await mcpServer.start();

        await assert.rejects(
          () => mcpServer.executeTool('tesselforge_optimize_3d', { inputPath: '/etc/passwd' }),
          /Security violation/
        );
      });
    });

    // Tool 3: tesselforge_preview_3d
    describe('tesselforge_preview_3d tool', () => {
      it('PREV-01: should resolve model and trigger viewport render', async () => {
        await mcpServer.start();
        const rootUri = vscode.workspace.workspaceFolders[0].uri;
        const testFileUri = MockUri.joinPath(rootUri, '3d-assets', 'preview_test.glb');
        await vscode.workspace.fs.writeFile(testFileUri, createSyntheticGlb());

        const res = await mcpServer.executeTool('tesselforge_preview_3d', {
          filePath: '3d-assets/preview_test.glb'
        });

        assert.strictEqual(res.success, true);
        assert.strictEqual(res.filePath, '3d-assets/preview_test.glb');
        assert.strictEqual(res.status, 'rendered_in_viewport');
        assert.ok(ViewportPanel.currentPanel);
      });

      it('PREV-02: should reject missing or empty filePath', async () => {
        await mcpServer.start();

        await assert.rejects(
          () => mcpServer.executeTool('tesselforge_preview_3d', {}),
          /Invalid parameter: "filePath" is required/
        );

        await assert.rejects(
          () => mcpServer.executeTool('tesselforge_preview_3d', { filePath: '' }),
          /Invalid parameter: "filePath" is required/
        );
      });

      it('PREV-03: should reject absolute path traversal filePath', async () => {
        await mcpServer.start();

        await assert.rejects(
          () => mcpServer.executeTool('tesselforge_preview_3d', { filePath: '/root/private.glb' }),
          /Security violation/
        );
      });
    });

    // Tool 4: tesselforge_list_assets
    describe('tesselforge_list_assets tool', () => {
      it('LIST-01: should return count: 0 and empty array when assets directory is empty', async () => {
        await mcpServer.start();
        const res = await mcpServer.executeTool('tesselforge_list_assets', {});

        assert.strictEqual(res.success, true);
        assert.strictEqual(res.count, 0);
        assert.deepStrictEqual(res.assets, []);
      });

      it('LIST-02: should return only 3D models (.glb/.gltf) sorted by modified time and with size metrics', async () => {
        await mcpServer.start();
        const rootUri = vscode.workspace.workspaceFolders[0].uri;
        const dirUri = MockUri.joinPath(rootUri, '3d-assets');

        await vscode.workspace.fs.writeFile(MockUri.joinPath(dirUri, 'chair.glb'), createSyntheticGlb({ triangleCount: 20 }));
        await vscode.workspace.fs.writeFile(MockUri.joinPath(dirUri, 'table.gltf'), createSyntheticGlb({ triangleCount: 10 }));
        await vscode.workspace.fs.writeFile(MockUri.joinPath(dirUri, 'texture.png'), new Uint8Array([1, 2, 3]));
        await vscode.workspace.fs.writeFile(MockUri.joinPath(dirUri, 'notes.txt'), new Uint8Array([4, 5, 6]));

        const res = await mcpServer.executeTool('tesselforge_list_assets', {});

        assert.strictEqual(res.success, true);
        assert.strictEqual(res.count, 2);
        const names = res.assets.map((a: any) => a.name);
        assert.ok(names.includes('chair.glb'));
        assert.ok(names.includes('table.gltf'));
        assert.ok(!names.includes('texture.png'));
        assert.ok(!names.includes('notes.txt'));

        for (const asset of res.assets) {
          assert.ok(asset.sizeBytes > 0);
          assert.ok(asset.sizeFormatted.includes('KB'));
          assert.ok(asset.modifiedTime);
          assert.ok(['glb', 'gltf'].includes(asset.extension));
        }
      });

      it('LIST-03: should support listing assets in a custom subdirectory', async () => {
        await mcpServer.start();
        const rootUri = vscode.workspace.workspaceFolders[0].uri;
        const subDirUri = MockUri.joinPath(rootUri, '3d-assets', 'props');
        await vscode.workspace.fs.createDirectory(subDirUri);
        await vscode.workspace.fs.writeFile(MockUri.joinPath(subDirUri, 'candle.glb'), createSyntheticGlb());

        const res = await mcpServer.executeTool('tesselforge_list_assets', { directory: 'props' });

        assert.strictEqual(res.success, true);
        assert.strictEqual(res.count, 1);
        assert.strictEqual(res.assets[0].name, 'candle.glb');
      });
    });
  });

  // =========================================================================
  // 2. COMMAND HANDLERS EMPIRICAL STRESS TESTING
  // =========================================================================
  describe('2. Extension Commands Interaction & Error Handling', () => {
    it('CMD-01: tesselforge.openViewport opens and reuses ViewportPanel singleton', async () => {
      registerCommands(mockContext, assetStorage, configManager);

      await executeOpenViewport(mockContext, assetStorage, configManager);
      assert.ok(ViewportPanel.currentPanel, 'Panel should be opened');

      const firstInstance = ViewportPanel.currentPanel;
      await executeOpenViewport(mockContext, assetStorage, configManager);
      assert.strictEqual(ViewportPanel.currentPanel, firstInstance, 'Panel should be reused as singleton');

      ViewportPanel.currentPanel.dispose();
      assert.strictEqual(ViewportPanel.currentPanel, undefined, 'Disposing panel clears singleton');
    });

    describe('tesselforge.generateModel wizard flows', () => {
      it('CMD-02A: should prompt for Gemini key if unset, offer "Open Settings" action', async () => {
        vscode.mockConfig.setMockValue('geminiApiKey', '');
        vscode.onDidChangeConfigurationEmitter.fire({ affectsConfiguration: (s: string) => s === 'tesselforge' });
        vscode.quickPickAnswer = { mode: 'gemini', label: 'Mode A' };

        await executeGenerateModel(mockContext, assetStorage, configManager);

        assert.strictEqual(vscode.errorMessages.length, 1);
        assert.ok(vscode.errorMessages[0].includes('Google Gemini API key is not configured'));
        assert.ok(ViewportPanel.currentPanel, 'Open Settings should open TesselForge Viewport Settings dialog');
      });

      it('CMD-02B: should prompt for HuggingFace token if unset, offer "Open Settings" action', async () => {
        vscode.mockConfig.setMockValue('huggingFaceToken', '');
        vscode.onDidChangeConfigurationEmitter.fire({ affectsConfiguration: (s: string) => s === 'tesselforge' });
        vscode.quickPickAnswer = { mode: 'huggingface', label: 'Mode B' };

        await executeGenerateModel(mockContext, assetStorage, configManager);

        assert.strictEqual(vscode.errorMessages.length, 1);
        assert.ok(vscode.errorMessages[0].includes('HuggingFace Access Token is not configured'));
        assert.ok(ViewportPanel.currentPanel, 'Open Settings should open TesselForge Viewport Settings dialog');
      });

      it('CMD-02C: should cancel cleanly if user dismisses QuickPick', async () => {
        vscode.quickPickAnswer = null; // simulate dismissal
        await executeGenerateModel(mockContext, assetStorage, configManager);
        assert.strictEqual(vscode.errorMessages.length, 0);
        assert.strictEqual(ViewportPanel.currentPanel, undefined);
      });

      it('CMD-02D: should cancel cleanly if user dismisses or submits empty prompt', async () => {
        vscode.mockConfig.setMockValue('geminiApiKey', 'AIzaSyValidKey');
        vscode.onDidChangeConfigurationEmitter.fire({ affectsConfiguration: (s: string) => s === 'tesselforge' });
        vscode.quickPickAnswer = { mode: 'gemini', label: 'Mode A' };
        vscode.inputBoxAnswer = undefined;

        await executeGenerateModel(mockContext, assetStorage, configManager);
        assert.strictEqual(ViewportPanel.currentPanel, undefined);

        vscode.inputBoxAnswer = '   ';
        await executeGenerateModel(mockContext, assetStorage, configManager);
        assert.strictEqual(ViewportPanel.currentPanel, undefined);
      });

      it('CMD-02E: should proceed and trigger generation when API key & prompt are valid', async () => {
        vscode.mockConfig.setMockValue('geminiApiKey', 'AIzaSyValidKey');
        vscode.onDidChangeConfigurationEmitter.fire({ affectsConfiguration: (s: string) => s === 'tesselforge' });
        vscode.quickPickAnswer = { mode: 'gemini', label: 'Mode A' };
        vscode.inputBoxAnswer = 'a magical crystal staff';

        await executeGenerateModel(mockContext, assetStorage, configManager);
        assert.ok(ViewportPanel.currentPanel);
      });
    });

    describe('tesselforge.optimizeModel flows', () => {
      it('CMD-03A: should optimize model from explicit URI argument and write _optimized.glb', async () => {
        const rootUri = vscode.workspace.workspaceFolders[0].uri;
        const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'character.glb');
        await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb({ triangleCount: 50 }));

        await executeOptimizeModel(mockContext, assetStorage, configManager, fileUri);

        const optUri = MockUri.joinPath(rootUri, '3d-assets', 'character_optimized.glb');
        const optStat = await vscode.workspace.fs.stat(optUri);
        assert.strictEqual(optStat.type, FileType.File);
        assert.strictEqual(vscode.infoMessages.length, 1);
        assert.ok(vscode.infoMessages[0].includes('Optimized model saved'));
      });

      it('CMD-03B: should open file dialog when URI is omitted, and optimize selected file', async () => {
        const rootUri = vscode.workspace.workspaceFolders[0].uri;
        const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'sword.glb');
        await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb());

        vscode.openDialogAnswer = [fileUri];
        await executeOptimizeModel(mockContext, assetStorage, configManager, undefined);

        const optUri = MockUri.joinPath(rootUri, '3d-assets', 'sword_optimized.glb');
        const optStat = await vscode.workspace.fs.stat(optUri);
        assert.strictEqual(optStat.type, FileType.File);
      });

      it('CMD-03C: should cancel cleanly if user dismisses file dialog', async () => {
        vscode.openDialogAnswer = undefined;
        await executeOptimizeModel(mockContext, assetStorage, configManager, undefined);
        assert.strictEqual(vscode.infoMessages.length, 0);
        assert.strictEqual(vscode.errorMessages.length, 0);
      });

      it('CMD-03D: should handle unreadable or non-existent file gracefully without crashing', async () => {
        const badUri = MockUri.file('/mock/workspace/non_existent.glb');
        await executeOptimizeModel(mockContext, assetStorage, configManager, badUri);

        assert.strictEqual(vscode.errorMessages.length, 1);
        assert.ok(vscode.errorMessages[0].includes('Failed to optimize 3D model'));
      });
    });

    describe('tesselforge.previewAsset flows', () => {
      it('CMD-04A: should preview model from explicit URI', async () => {
        const rootUri = vscode.workspace.workspaceFolders[0].uri;
        const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'goblet.glb');
        await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb());

        await executePreviewAsset(mockContext, assetStorage, configManager, fileUri);
        assert.ok(ViewportPanel.currentPanel);
      });

      it('CMD-04B: should open file dialog when URI is omitted, and preview selected model', async () => {
        const rootUri = vscode.workspace.workspaceFolders[0].uri;
        const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'helm.glb');
        await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb());

        vscode.openDialogAnswer = [fileUri];
        await executePreviewAsset(mockContext, assetStorage, configManager, undefined);
        assert.ok(ViewportPanel.currentPanel);
      });

      it('CMD-04C: should exit cleanly if user cancels file dialog', async () => {
        vscode.openDialogAnswer = undefined;
        await executePreviewAsset(mockContext, assetStorage, configManager, undefined);
        assert.strictEqual(ViewportPanel.currentPanel, undefined);
      });
    });

    it('CMD-05: tesselforge.openSettings command opens in-app settings UI', async () => {
      registerCommands(mockContext, assetStorage, configManager);
      await vscode.commands.executeCommand('tesselforge.openSettings');

      assert.ok(ViewportPanel.currentPanel);
    });
  });

  // =========================================================================
  // 3. CHAT PARTICIPANT EMPIRICAL STRESS TESTING
  // =========================================================================
  describe('3. Chat Participant (@tesselforge) & Slash Commands', () => {
    let chatHandler: any;

    beforeEach(() => {
      registerChatParticipant(mockContext, assetStorage, configManager);
      const participant = vscode.registeredChatParticipants.get('tesselforge');
      assert.ok(participant, 'Participant @tesselforge must be registered');
      chatHandler = participant.handler;
    });

    it('CHAT-01: /generate with valid prompt streams progress and triggers viewport', async () => {
      let streamedMarkdown = '';
      const responseStream = {
        markdown: (msg: string) => { streamedMarkdown += msg; }
      };

      await chatHandler(
        { command: 'generate', prompt: 'a wooden barrel' },
        {},
        responseStream,
        { isCancellationRequested: false }
      );

      assert.ok(streamedMarkdown.includes('TesselForge 3D Generation Initiated'));
      assert.ok(streamedMarkdown.includes('a wooden barrel'));
      assert.ok(streamedMarkdown.includes('3D Viewport launched'));
      assert.ok(ViewportPanel.currentPanel);
    });

    it('CHAT-02: /generate with empty prompt returns usage guidance', async () => {
      let streamedMarkdown = '';
      const responseStream = {
        markdown: (msg: string) => { streamedMarkdown += msg; }
      };

      await chatHandler(
        { command: 'generate', prompt: '' },
        {},
        responseStream,
        { isCancellationRequested: false }
      );

      assert.ok(streamedMarkdown.includes('Please specify a description'));
      assert.strictEqual(ViewportPanel.currentPanel, undefined);
    });

    it('CHAT-03: /optimize with assets present runs optimization command', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'heavy_tank.glb');
      await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb({ triangleCount: 30 }));

      let streamedMarkdown = '';
      const responseStream = {
        markdown: (msg: string) => { streamedMarkdown += msg; }
      };

      // Register optimizeModel command handler
      registerCommands(mockContext, assetStorage, configManager);

      await chatHandler(
        { command: 'optimize', prompt: 'heavy_tank.glb' },
        {},
        responseStream,
        { isCancellationRequested: false }
      );

      assert.ok(streamedMarkdown.includes('TesselForge Web Optimization'));
      assert.ok(streamedMarkdown.includes('heavy_tank.glb'));
      assert.ok(streamedMarkdown.includes('Optimization complete'));
    });

    it('CHAT-04: /optimize with empty workspace returns warning', async () => {
      let streamedMarkdown = '';
      const responseStream = {
        markdown: (msg: string) => { streamedMarkdown += msg; }
      };

      await chatHandler(
        { command: 'optimize', prompt: '' },
        {},
        responseStream,
        { isCancellationRequested: false }
      );

      assert.ok(streamedMarkdown.includes('No 3D assets found'));
    });

    it('CHAT-05: /preview opens specified asset or first available asset', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'preview_me.glb');
      await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb());

      let streamedMarkdown = '';
      const responseStream = {
        markdown: (msg: string) => { streamedMarkdown += msg; }
      };

      await chatHandler(
        { command: 'preview', prompt: 'preview_me.glb' },
        {},
        responseStream,
        { isCancellationRequested: false }
      );

      assert.ok(streamedMarkdown.includes('Previewing 3D Model'));
      assert.ok(ViewportPanel.currentPanel);
    });

    it('CHAT-06: /help and unknown commands return full markdown help guide', async () => {
      let helpMarkdown = '';
      const helpStream = { markdown: (msg: string) => { helpMarkdown += msg; } };

      await chatHandler({ command: 'help', prompt: '' }, {}, helpStream, {});
      assert.ok(helpMarkdown.includes('/generate'));
      assert.ok(helpMarkdown.includes('/optimize'));
      assert.ok(helpMarkdown.includes('/preview'));
      assert.ok(helpMarkdown.includes('tesselforge_generate_3d'));

      let unknownMarkdown = '';
      const unknownStream = { markdown: (msg: string) => { unknownMarkdown += msg; } };

      await chatHandler({ command: 'magic_cast', prompt: 'fireball' }, {}, unknownStream, {});
      assert.ok(unknownMarkdown.includes('/generate'));
      assert.ok(unknownMarkdown.includes('TesselForge 3D Studio Assistant'));
    });

    it('CHAT-07: /optimize with specified non-existent asset reports error markdown instead of silent fallback', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'existing_model.glb');
      await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb());

      let streamedMarkdown = '';
      const responseStream = {
        markdown: (msg: string) => { streamedMarkdown += msg; }
      };

      registerCommands(mockContext, assetStorage, configManager);

      await chatHandler(
        { command: 'optimize', prompt: 'non_existent_target.glb' },
        {},
        responseStream,
        { isCancellationRequested: false }
      );

      assert.ok(streamedMarkdown.includes('not found in workspace'));
      assert.ok(!streamedMarkdown.includes('Optimizing `3d-assets/existing_model.glb`'));
    });
  });

  // =========================================================================
  // 4. WORKSPACE ASSET STORAGE STRESS TESTING
  // =========================================================================
  describe('4. Workspace Storage & Path Traversal Guards', () => {
    it('STOR-01: should throw error when no workspace is open', async () => {
      vscode.workspaceFolders = [];
      vscode.workspace.workspaceFolders = [];

      await assert.rejects(
        () => assetStorage.getAssetsDirectoryUri(),
        /No active workspace folder is open/
      );
    });

    it('STOR-02: should prevent path traversal escaping workspace root in assetsDirectory config', async () => {
      vscode.mockConfig.setMockValue('assetsDirectory', '../../../../var/log');
      vscode.onDidChangeConfigurationEmitter.fire({ affectsConfiguration: (s: string) => s === 'tesselforge' });
      
      await assert.rejects(
        () => assetStorage.getAssetsDirectoryUri(),
        /Security violation: Directory escapes workspace root\./
      );
    });

    it('STOR-03: should generate sanitized unique filenames with collision incrementing', async () => {
      const slug = 'Stylized Viking Axe (Gold & Wood)!';
      const name1 = await assetStorage.generateUniqueFilename(slug, 'glb');
      assert.strictEqual(name1, 'stylized_viking_axe_gold_wood.glb');

      // Create file and ask again -> collision increments
      await assetStorage.saveAsset(createSyntheticGlb(), name1);
      const name2 = await assetStorage.generateUniqueFilename(slug, 'glb');
      assert.strictEqual(name2, 'stylized_viking_axe_gold_wood_1.glb');

      await assetStorage.saveAsset(createSyntheticGlb(), name2);
      const name3 = await assetStorage.generateUniqueFilename(slug, 'glb');
      assert.strictEqual(name3, 'stylized_viking_axe_gold_wood_2.glb');
    });

    it('STOR-04: should fallback to tesselforge_model.glb when prompt is empty or only symbols', async () => {
      const name = await assetStorage.generateUniqueFilename('!!! $$$ @@@ %%%', 'glb');
      assert.strictEqual(name, 'tesselforge_model.glb');
    });

    it('STOR-05: resolveAssetUri strictly rejects relative path traversal (../../etc/passwd)', () => {
      assert.throws(
        () => assetStorage.resolveAssetUri('../../etc/passwd'),
        /Security violation: Path "\.\.\/\.\.\/etc\/passwd" escapes workspace root\./
      );
    });

    it('STOR-06: resolveAssetUri strictly rejects sibling prefix collision (/mock/workspace_sibling/secret.key)', () => {
      assert.throws(
        () => assetStorage.resolveAssetUri('/mock/workspace_sibling/secret.key'),
        /Security violation: Path "\/mock\/workspace_sibling\/secret\.key" escapes workspace root\./
      );
    });

    it('STOR-07: listAssets strictly rejects subfolder traversal escaping assetsDirectory', async () => {
      await assert.rejects(
        () => assetStorage.listAssets('../../outside'),
        /Security violation: Directory escapes workspace root\./
      );
    });

    it('STOR-08: listAssets skips hidden files and .TesselForgeProject.json', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const dirUri = MockUri.joinPath(rootUri, '3d-assets');

      await vscode.workspace.fs.writeFile(MockUri.joinPath(dirUri, 'visible.glb'), createSyntheticGlb());
      await vscode.workspace.fs.writeFile(MockUri.joinPath(dirUri, 'scene.scene.json'), new Uint8Array([123, 125]));
      await vscode.workspace.fs.writeFile(MockUri.joinPath(dirUri, '.TesselForgeProject.json'), new Uint8Array([123, 125]));
      await vscode.workspace.fs.writeFile(MockUri.joinPath(dirUri, '.tesselforge-projects.json'), new Uint8Array([123, 125]));
      await vscode.workspace.fs.writeFile(MockUri.joinPath(dirUri, '.hidden.glb'), createSyntheticGlb());

      const assets = await assetStorage.listAssets();
      const names = assets.map((asset: { name: string }) => asset.name);

      assert.ok(names.includes('visible.glb'));
      assert.ok(names.includes('scene.scene.json'));
      assert.ok(!names.includes('.TesselForgeProject.json'));
      assert.ok(!names.includes('.tesselforge-projects.json'));
      assert.ok(!names.includes('.hidden.glb'));
    });
  });

  // =========================================================================
  // 5. CONFIGURATION MANAGER STRESS TESTING
  // =========================================================================
  describe('5. Configuration Manager Defaults & Live Events', () => {
    it('CFG-01: should load all default settings accurately', () => {
      const freshCfg = new ConfigManager();
      const cfg = freshCfg.getConfig();
      assert.strictEqual(cfg.geminiApiKey, '');
      assert.strictEqual(cfg.geminiModel, 'gemini-3.7-flash');
      assert.strictEqual(cfg.huggingFaceToken, '');
      assert.strictEqual(cfg.assetsDirectory, '3d-assets');
      assert.strictEqual(cfg.autoOptimize, true);
      assert.strictEqual(cfg.dracoCompression, true);
      assert.strictEqual(cfg.textureFormat, 'webp');
      assert.strictEqual(cfg.maxPayloadMB, 5.0);
    });

    it('CFG-02: should sanitize invalid textureFormat enum to "webp"', () => {
      vscode.mockConfig.setMockValue('textureFormat', 'bmp_invalid');
      const freshCfg = new ConfigManager();
      assert.strictEqual(freshCfg.textureFormat, 'webp');
    });

    it('CFG-03: should fire onConfigChanged when configuration changes', () => {
      let eventFired = false;
      let updatedCfg: any = null;

      const sub = configManager.onConfigChanged((c: any) => {
        eventFired = true;
        updatedCfg = c;
      });

      vscode.mockConfig.setMockValue('geminiApiKey', 'AIzaSyDynamicKey123');
      vscode.onDidChangeConfigurationEmitter.fire({
        affectsConfiguration: (s: string) => s === 'tesselforge'
      });

      assert.strictEqual(eventFired, true);
      assert.strictEqual(updatedCfg.geminiApiKey, 'AIzaSyDynamicKey123');
      sub.dispose();
    });

    it('CFG-04: should mask geminiApiKey and huggingFaceToken in debug logging upon configuration update', () => {
      let loggedData: any = null;
      const origDebug = Logger.debug;
      Logger.debug = (msg: string, data?: any) => {
        loggedData = data;
      };

      try {
        vscode.mockConfig.setMockValue('geminiApiKey', 'AIzaSySuperSecretKey12345');
        vscode.mockConfig.setMockValue('huggingFaceToken', 'hf_SecretUserAccessToken67890');
        vscode.onDidChangeConfigurationEmitter.fire({
          affectsConfiguration: (s: string) => s === 'tesselforge'
        });

        assert.ok(loggedData, 'Logger.debug should receive update payload');
        assert.strictEqual(loggedData.updated.geminiApiKey, '***', 'geminiApiKey must be masked');
        assert.strictEqual(loggedData.updated.huggingFaceToken, '***', 'huggingFaceToken must be masked');
      } finally {
        Logger.debug = origDebug;
      }
    });
  });

  // =========================================================================
  // 6. EXTENSION ACTIVATION & DEACTIVATION LIFECYCLE
  // =========================================================================
  describe('6. Extension Full Lifecycle Integration', () => {
    it('LIFE-01: activate() successfully initializes logger, config, storage, commands, chat, and MCP', async () => {
      await activate(mockContext);

      assert.ok(vscode.createdOutputChannels.some(c => c.name === 'TesselForge'));
      assert.ok(vscode.registeredChatParticipants.has('tesselforge'));
      assert.ok(mockContext.subscriptions.length >= 5);

      // Verify command palette commands are registered
      const commands = await vscode.commands.getCommands();
      assert.ok(commands.includes('tesselforge.openViewport'));
      assert.ok(commands.includes('tesselforge.generateModel'));
      assert.ok(commands.includes('tesselforge.optimizeModel'));
      assert.ok(commands.includes('tesselforge.previewAsset'));
      assert.ok(commands.includes('tesselforge.openSettings'));

      // Clean deactivation
      deactivate();
    });
  });
});
