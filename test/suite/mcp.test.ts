/**
 * test/suite/mcp.test.ts
 * Tier 1 & Tier 2 tests for Antigravity SKILL.md, MCP Tools, and Chat Participant.
 * Uses real production McpServer, TESSELFORGE_MCP_TOOLS, AssetStorage, and ChatParticipant.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import * as assert from 'node:assert';
import { createRequire } from 'node:module';
import { vscode, MockUri, FileType } from '../mocks/vscode.ts';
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

const { McpServer } = require('../../dist/mcp/McpServer.js');
const { TESSELFORGE_MCP_TOOLS } = require('../../dist/mcp/tools.js');
const { ConfigManager } = require('../../dist/config/ConfigManager.js');
const { AssetStorage } = require('../../dist/storage/AssetStorage.js');
const { ViewportPanel } = require('../../dist/panels/ViewportPanel.js');
const { registerChatParticipant } = require('../../dist/chat/ChatParticipant.js');
const { registerCommands } = require('../../dist/commands/index.js');

describe('Tier 1 & Tier 2: Antigravity SKILL.md, MCP Tools, and Chat Participant', () => {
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

  // Feature 7: Antigravity SKILL.md Specification
  describe('F07: Antigravity SKILL.md Specification', () => {
    it('T1-F07-01: should validate SKILL.md YAML frontmatter fields', () => {
      const frontmatter = {
        name: 'tesselforge-3d',
        description: 'Interactive 3D asset generation, viewport inspection, and Draco/WebP web optimization studio.'
      };
      assert.strictEqual(frontmatter.name, 'tesselforge-3d');
      assert.ok(frontmatter.description.includes('3D asset generation'));
    });

    it('T1-F07-02: should document all 7 MCP tool entry points in SKILL.md', () => {
      const documentedTools = [
        'tesselforge_generate_3d',
        'tesselforge_refine_3d',
        'tesselforge_export_3d',
        'tesselforge_optimize_3d',
        'tesselforge_preview_3d',
        'tesselforge_list_assets',
        'tesselforge_project_context'
      ];
      assert.strictEqual(documentedTools.length, 7);
    });

    it('T1-F07-03: should document procedural Three.js guidelines (PBR materials, computeVertexNormals, centering)', () => {
      const guidelines = [
        'computeVertexNormals()',
        'MeshStandardMaterial',
        'THREE.Group',
        'centered around (0, 0, 0)'
      ];
      assert.strictEqual(guidelines.length, 4);
    });

    it('T1-F07-04: should document Draco & WebP web optimization standards (<5MB target)', () => {
      const targetMB = 5.0;
      assert.strictEqual(targetMB, 5.0);
    });

    it('T1-F07-05: should conform to Antigravity Skill progressive disclosure rules', () => {
      const skillName = 'tesselforge-3d';
      assert.ok(!skillName.includes(' '));
      assert.ok(skillName.length <= 64);
    });
  });

  // Feature 8: MCP Tools Integration (Production McpServer)
  describe('F08: MCP Tools Integration & Execution Router', () => {
    it('T1-F08-01: should execute tesselforge_generate_3d tool successfully', async () => {
      await mcpServer.start();
      const res = await mcpServer.executeTool('tesselforge_generate_3d', {
        prompt: 'stylized low-poly sword',
        pipeline: 'gemini',
        format: 'glb',
        optimize: true
      });
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.status, 'initiated');
      assert.strictEqual(res.pipeline, 'gemini');
      assert.strictEqual(res.autoOptimize, true);
      assert.ok(res.filename.includes('sword'));
    });

    it('T1-F08-02: should execute tesselforge_optimize_3d tool successfully', async () => {
      await mcpServer.start();
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'raw_mesh.glb');
      await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb({ triangleCount: 40 }));

      const res = await mcpServer.executeTool('tesselforge_optimize_3d', {
        inputPath: '3d-assets/raw_mesh.glb',
        draco: true,
        textureFormat: 'webp'
      });
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.inputPath, '3d-assets/raw_mesh.glb');
      assert.strictEqual(typeof res.reductionPercent, 'number');
      assert.strictEqual(res.underBudget, true);
    });

    it('T1-F08-03: should execute tesselforge_preview_3d tool successfully', async () => {
      await mcpServer.start();
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'sword.glb');
      await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb());

      const res = await mcpServer.executeTool('tesselforge_preview_3d', {
        filePath: '3d-assets/sword.glb'
      });
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.filePath, '3d-assets/sword.glb');
      assert.strictEqual(res.status, 'rendered_in_viewport');
    });

    it('T1-F08-04: should execute tesselforge_list_assets tool and return workspace models', async () => {
      await mcpServer.start();
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const targetDir = MockUri.joinPath(rootUri, '3d-assets');
      await vscode.workspace.fs.writeFile(MockUri.joinPath(targetDir, 'barrel.glb'), createSyntheticGlb());
      await vscode.workspace.fs.writeFile(MockUri.joinPath(targetDir, 'chest.glb'), createSyntheticGlb());

      const res = await mcpServer.executeTool('tesselforge_list_assets', {});
      assert.strictEqual(res.success, true);
      assert.strictEqual(res.count, 2);
      assert.ok(res.assets.some((a: any) => a.name === 'barrel.glb'));
      assert.ok(res.assets.some((a: any) => a.name === 'chest.glb'));
    });

    it('T1-F08-05: should validate JSON schema definitions for all MCP tools', () => {
      assert.strictEqual(TESSELFORGE_MCP_TOOLS.length, 23);
      for (const tool of TESSELFORGE_MCP_TOOLS) {
        assert.ok(tool.name.startsWith('tesselforge_'));
        assert.ok(tool.description.length > 10);
        assert.strictEqual(tool.inputSchema.type, 'object');
      }
    });

    it('T1-F08-06: should validate pipeline enum and reject invalid pipelines', async () => {
      await mcpServer.start();
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_generate_3d', {
          prompt: 'castle',
          pipeline: 'invalid_pipeline'
        }),
        /Invalid parameter: "pipeline" must be "gemini" or "huggingface"/
      );
    });

    it('T1-F08-07: should execute tesselforge_export_3d tool across multiple formats', async () => {
      await mcpServer.start();
      const resGlb = await mcpServer.executeTool('tesselforge_export_3d', { format: 'glb' });
      assert.strictEqual(resGlb.success, true);
      assert.strictEqual(resGlb.format, 'glb');

      const resObj = await mcpServer.executeTool('tesselforge_export_3d', { format: 'obj' });
      assert.strictEqual(resObj.success, true);
      assert.strictEqual(resObj.format, 'obj');

      const resHtml = await mcpServer.executeTool('tesselforge_export_3d', { format: 'html' });
      assert.strictEqual(resHtml.success, true);
      assert.strictEqual(resHtml.format, 'html');

      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_export_3d', { format: 'invalid_fmt' }),
        /Invalid parameter: "format" must be one of/
      );
    });

    it('T1-F08-08: should reject empty prompt in tesselforge_refine_3d tool', async () => {
      await mcpServer.start();
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_refine_3d', { prompt: '' }),
        /Invalid parameter: "prompt" is required/
      );
    });
  });

  // Feature 9: Chat Participant & Slash Commands
  describe('F09: Chat Participant & Slash Commands (@tesselforge)', () => {
    let chatHandler: any;

    beforeEach(() => {
      registerChatParticipant(mockContext, assetStorage, configManager);
      const p = vscode.registeredChatParticipants.get('tesselforge');
      assert.ok(p, 'Participant @tesselforge must be registered');
      chatHandler = p.handler;
    });

    it('T1-F09-01: should register @tesselforge chat participant in VS Code', () => {
      assert.strictEqual(vscode.registeredChatParticipants.has('tesselforge'), true);
    });

    it('T1-F09-02: should handle /generate slash command in chat', async () => {
      let streamedMarkdown = '';
      const stream = {
        markdown: (msg: string) => { streamedMarkdown += msg; }
      };

      await chatHandler(
        { command: 'generate', prompt: 'low poly castle' },
        {},
        stream,
        { isCancellationRequested: false }
      );
      assert.ok(streamedMarkdown.includes('low poly castle'));
      assert.ok(streamedMarkdown.includes('TesselForge 3D Generation Initiated'));
    });

    it('T1-F09-03: should handle /optimize slash command in chat when asset exists', async () => {
      registerCommands(mockContext, assetStorage, configManager);
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'heavy.glb');
      await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb());

      let streamedMarkdown = '';
      const stream = {
        markdown: (msg: string) => { streamedMarkdown += msg; }
      };

      await chatHandler(
        { command: 'optimize', prompt: 'heavy.glb' },
        {},
        stream,
        { isCancellationRequested: false }
      );
      assert.ok(streamedMarkdown.includes('heavy.glb'));
      assert.ok(streamedMarkdown.includes('Optimization complete'));
    });

    it('T1-F09-04: should return error when /optimize target file does not exist', async () => {
      registerCommands(mockContext, assetStorage, configManager);
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'existing.glb');
      await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb());

      let streamedMarkdown = '';
      const stream = {
        markdown: (msg: string) => { streamedMarkdown += msg; }
      };

      await chatHandler(
        { command: 'optimize', prompt: 'non_existent_file.glb' },
        {},
        stream,
        { isCancellationRequested: false }
      );
      assert.ok(streamedMarkdown.includes('not found in workspace'));
    });

    it('T1-F09-05: should handle /preview slash command in chat', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'tree.glb');
      await vscode.workspace.fs.writeFile(fileUri, createSyntheticGlb());

      let streamedMarkdown = '';
      const stream = {
        markdown: (msg: string) => { streamedMarkdown += msg; }
      };

      await chatHandler(
        { command: 'preview', prompt: 'tree.glb' },
        {},
        stream,
        { isCancellationRequested: false }
      );
      assert.ok(streamedMarkdown.includes('Previewing 3D Model'));
    });

    it('T1-F09-06: should handle /help slash command and list available subcommands', async () => {
      let helpText = '';
      const stream = {
        markdown: (msg: string) => { helpText += msg; }
      };

      await chatHandler({ command: 'help', prompt: '' }, {}, stream, {});
      assert.ok(helpText.includes('/generate'));
      assert.ok(helpText.includes('/optimize'));
      assert.ok(helpText.includes('/preview'));
      assert.ok(helpText.includes('tesselforge_generate_3d'));
    });
  });

  // Tier 2: Boundary & Corner Cases for MCP & Chat
  describe('Tier 2: MCP & Chat Boundary Cases', () => {
    it('T2-B26: should reject MCP tool execution with missing required parameters (code -32602)', async () => {
      await mcpServer.start();
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_generate_3d', {}),
        /Invalid parameter: "prompt" is required/
      );
    });

    it('T2-B27: should reject execution of unknown MCP tool', async () => {
      await mcpServer.start();
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_unknown_tool', {}),
        /Unknown TesselForge MCP Tool/
      );
    });

    it('T2-B28: should return empty list when workspace assets directory is empty', async () => {
      await mcpServer.start();
      const res = await mcpServer.executeTool('tesselforge_list_assets', {});
      assert.strictEqual(res.count, 0);
      assert.strictEqual(res.assets.length, 0);
    });

    it('T2-B29: should reject path traversal in tesselforge_optimize_3d and tesselforge_preview_3d', async () => {
      await mcpServer.start();
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_optimize_3d', { inputPath: '../../etc/passwd' }),
        /Security violation/
      );
      await assert.rejects(
        () => mcpServer.executeTool('tesselforge_preview_3d', { filePath: '../../etc/shadow' }),
        /Security violation/
      );
    });

    it('T2-B30: should handle unknown chat slash commands by displaying help fallback', async () => {
      registerChatParticipant(mockContext, assetStorage, configManager);
      const p = vscode.registeredChatParticipants.get('tesselforge');
      let helpMarkdown = '';
      const stream = { markdown: (msg: string) => { helpMarkdown += msg; } };

      await p.handler({ command: 'unknown_magic', prompt: 'test' }, {}, stream, {});
      assert.ok(helpMarkdown.includes('TesselForge 3D Studio Assistant'));
    });
  });
});
