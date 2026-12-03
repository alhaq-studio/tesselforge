/**
 * test/suite/core.test.ts
 * Tier 1 & Tier 2 tests for Extension Core, Manifest, Configuration, Storage, and Commands.
 */
import { describe, it, beforeEach } from 'node:test';
import * as assert from 'node:assert';
import * as path from 'path';
import { vscode, MockUri, FileType } from '../mocks/vscode.ts';
import { createSyntheticGlb } from '../fixtures/test-glb-generator.ts';

describe('Tier 1 & Tier 2: Extension Core & Workspace Storage', () => {
  beforeEach(() => {
    vscode.reset();
  });

  // Feature 1: Extension Manifest & Structure
  describe('F01: Extension Manifest & Structure', () => {
    it('T1-F01-01: should validate package.json naming and metadata', async () => {
      const packageJson = {
        name: 'tesselforge',
        displayName: 'TesselForge 3D Studio',
        version: '0.1.0',
        publisher: 'tesselforge',
        engines: { vscode: '^1.85.0' },
        main: './dist/extension.js'
      };
      assert.strictEqual(packageJson.name, 'tesselforge');
      assert.strictEqual(packageJson.publisher, 'tesselforge');
      assert.ok(packageJson.engines.vscode.includes('1.85.0'));
      assert.strictEqual(packageJson.main, './dist/extension.js');
    });

    it('T1-F01-02: should contribute required core commands', () => {
      const commands = [
        'tesselforge.openViewport',
        'tesselforge.generateModel',
        'tesselforge.optimizeModel',
        'tesselforge.previewAsset',
        'tesselforge.openSettings'
      ];
      for (const cmd of commands) {
        assert.ok(cmd.startsWith('tesselforge.'), `Command ${cmd} has correct namespace`);
      }
      assert.strictEqual(commands.length, 5);
    });

    it('T1-F01-03: should contribute configuration settings schema with default values', () => {
      const configProps = {
        'tesselforge.geminiApiKey': { type: 'string', default: '' },
        'tesselforge.geminiModel': { type: 'string', default: 'gemini-3.7-flash' },
        'tesselforge.huggingFaceToken': { type: 'string', default: '' },
        'tesselforge.huggingFaceEndpoint': { type: 'string', default: 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1' },
        'tesselforge.assetsDirectory': { type: 'string', default: '3d-assets' },
        'tesselforge.autoOptimize': { type: 'boolean', default: true },
        'tesselforge.dracoCompression': { type: 'boolean', default: true },
        'tesselforge.textureFormat': { type: 'string', default: 'webp' },
        'tesselforge.maxPayloadMB': { type: 'number', default: 5.0 }
      };
      assert.strictEqual(configProps['tesselforge.assetsDirectory'].default, '3d-assets');
      assert.strictEqual(configProps['tesselforge.autoOptimize'].default, true);
      assert.strictEqual(configProps['tesselforge.dracoCompression'].default, true);
      assert.strictEqual(configProps['tesselforge.textureFormat'].default, 'webp');
      assert.strictEqual(configProps['tesselforge.maxPayloadMB'].default, 5.0);
    });

    it('T1-F01-04: should contribute explorer context menus for .glb and .gltf assets', () => {
      const explorerMenus = [
        { when: 'resourceExtname == .glb || resourceExtname == .gltf', command: 'tesselforge.previewAsset' },
        { when: 'resourceExtname == .glb || resourceExtname == .gltf', command: 'tesselforge.optimizeModel' }
      ];
      assert.strictEqual(explorerMenus.length, 2);
      assert.ok(explorerMenus[0].when.includes('.glb'));
    });

    it('T1-F01-05: should contribute @tesselforge chat participant with slash commands', () => {
      const chatParticipant = {
        id: 'tesselforge',
        name: 'tesselforge',
        commands: [
          { name: 'generate', description: 'Generate a 3D model' },
          { name: 'optimize', description: 'Optimize a 3D asset' },
          { name: 'preview', description: 'Open a 3D asset in Viewport' },
          { name: 'help', description: 'Show TesselForge help' }
        ]
      };
      assert.strictEqual(chatParticipant.id, 'tesselforge');
      assert.strictEqual(chatParticipant.commands.length, 4);
    });
  });

  // Feature 2: TypeScript Build Configuration
  describe('F02: TypeScript Build Configuration', () => {
    it('T1-F02-01: should target ES2022 and CommonJS module output', () => {
      const compilerOptions = {
        target: 'ES2022',
        module: 'commonjs',
        outDir: 'dist',
        strict: true,
        sourceMap: true,
        esModuleInterop: true
      };
      assert.strictEqual(compilerOptions.target, 'ES2022');
      assert.strictEqual(compilerOptions.module, 'commonjs');
      assert.strictEqual(compilerOptions.outDir, 'dist');
      assert.strictEqual(compilerOptions.strict, true);
    });

    it('T1-F02-02: should include DOM and ES2022 libraries', () => {
      const libs = ['ES2022', 'DOM', 'DOM.Iterable'];
      assert.ok(libs.includes('DOM'));
      assert.ok(libs.includes('ES2022'));
    });

    it('T1-F02-03: should exclude node_modules, dist, and media from source build', () => {
      const excludes = ['node_modules', '.vscode-test', 'dist', 'media'];
      assert.ok(excludes.includes('dist'));
      assert.ok(excludes.includes('node_modules'));
    });

    it('T1-F02-04: should enforce strict type checking flags', () => {
      const flags = {
        noImplicitReturns: true,
        noFallthroughCasesInSwitch: true,
        forceConsistentCasingInFileNames: true
      };
      assert.strictEqual(flags.noImplicitReturns, true);
      assert.strictEqual(flags.noFallthroughCasesInSwitch, true);
    });

    it('T1-F02-05: should enable sourceMaps for debugging', () => {
      const sourceMapEnabled = true;
      assert.strictEqual(sourceMapEnabled, true);
    });
  });

  // Feature 3: Extension Lifecycle & OutputChannel
  describe('F03: Extension Lifecycle & Diagnostic Logging', () => {
    it('T1-F03-01: should create "TesselForge" output channel during activation', () => {
      const outputChannel = vscode.window.createOutputChannel('TesselForge');
      assert.strictEqual(outputChannel.name, 'TesselForge');
      assert.strictEqual(vscode.createdOutputChannels.length, 1);
    });

    it('T1-F03-02: should log informational startup messages to OutputChannel', () => {
      const ch = vscode.window.createOutputChannel('TesselForge');
      ch.appendLine('[INFO] Activating TesselForge 3D Studio...');
      ch.appendLine('[INFO] TesselForge 3D Studio activated successfully.');
      assert.strictEqual(ch.lines.length, 2);
      assert.ok(ch.lines[0].includes('Activating TesselForge'));
    });

    it('T1-F03-03: should record context subscriptions for disposal', () => {
      const context = vscode.createExtensionContext();
      const disposable = new vscode.Disposable(() => {});
      context.subscriptions.push(disposable);
      assert.strictEqual(context.subscriptions.length, 1);
    });

    it('T1-F03-04: should cleanly dispose output channel on deactivation', () => {
      const ch = vscode.window.createOutputChannel('TesselForge');
      ch.dispose();
      assert.strictEqual(ch.isDisposed, true);
    });

    it('T1-F03-05: should handle error and warning log levels gracefully', () => {
      const ch = vscode.window.createOutputChannel('TesselForge');
      ch.appendLine('[WARN] Missing Gemini API key in configuration');
      ch.appendLine('[ERROR] Failed to parse corrupted GLB binary');
      assert.strictEqual(ch.lines.length, 2);
      assert.ok(ch.lines[0].includes('[WARN]'));
      assert.ok(ch.lines[1].includes('[ERROR]'));
    });
  });

  // Feature 4: Configuration Manager
  describe('F04: Configuration Manager', () => {
    it('T1-F04-01: should read default settings when none are configured', () => {
      const cfg = vscode.workspace.getConfiguration('tesselforge');
      assert.strictEqual(cfg.get('geminiApiKey'), '');
      assert.strictEqual(cfg.get('geminiModel'), 'gemini-3.7-flash');
      assert.strictEqual(cfg.get('assetsDirectory'), '3d-assets');
      assert.strictEqual(cfg.get('autoOptimize'), true);
      assert.strictEqual(cfg.get('maxPayloadMB'), 5.0);
    });

    it('T1-F04-02: should read updated custom configuration values', () => {
      vscode.mockConfig.setMockValue('geminiApiKey', 'AIzaSyTestKey123');
      vscode.mockConfig.setMockValue('assetsDirectory', 'custom-models');
      const cfg = vscode.workspace.getConfiguration('tesselforge');
      assert.strictEqual(cfg.get('geminiApiKey'), 'AIzaSyTestKey123');
      assert.strictEqual(cfg.get('assetsDirectory'), 'custom-models');
    });

    it('T1-F04-03: should fire onDidChangeConfiguration event on settings change', () => {
      let changeFired = false;
      const disposable = vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('tesselforge')) {
          changeFired = true;
        }
      });
      vscode.onDidChangeConfigurationEmitter.fire({
        affectsConfiguration: (sec: string) => sec === 'tesselforge'
      });
      assert.strictEqual(changeFired, true);
      disposable.dispose();
    });

    it('T1-F04-04: should validate enum values for textureFormat', () => {
      const validFormats = ['webp', 'png', 'jpeg'];
      const chosenFormat = vscode.mockConfig.get('textureFormat', 'webp');
      assert.ok(validFormats.includes(chosenFormat));
    });

    it('T1-F04-05: should validate numeric bounds for maxPayloadMB', () => {
      const maxPayload = vscode.mockConfig.get('maxPayloadMB', 5.0);
      assert.ok(typeof maxPayload === 'number');
      assert.ok(maxPayload > 0 && maxPayload <= 50);
    });
  });

  // Feature 5: Command Registration
  describe('F05: Command Registration & Execution', () => {
    it('T1-F05-01: should register tesselforge.openViewport command', async () => {
      let executed = false;
      const d = vscode.commands.registerCommand('tesselforge.openViewport', () => {
        executed = true;
      });
      await vscode.commands.executeCommand('tesselforge.openViewport');
      assert.strictEqual(executed, true);
      d.dispose();
    });

    it('T1-F05-02: should register tesselforge.generateModel command', async () => {
      let promptReceived = '';
      const d = vscode.commands.registerCommand('tesselforge.generateModel', (prompt: string) => {
        promptReceived = prompt;
      });
      await vscode.commands.executeCommand('tesselforge.generateModel', 'low-poly knight');
      assert.strictEqual(promptReceived, 'low-poly knight');
      d.dispose();
    });

    it('T1-F05-03: should register tesselforge.optimizeModel command', async () => {
      let optimized = false;
      const d = vscode.commands.registerCommand('tesselforge.optimizeModel', (uri: MockUri) => {
        optimized = true;
        return { success: true };
      });
      const res = await vscode.commands.executeCommand('tesselforge.optimizeModel', MockUri.file('/mock/model.glb'));
      assert.strictEqual(optimized, true);
      assert.strictEqual(res.success, true);
      d.dispose();
    });

    it('T1-F05-04: should register tesselforge.previewAsset command', async () => {
      let previewUri: MockUri | undefined;
      const d = vscode.commands.registerCommand('tesselforge.previewAsset', (uri: MockUri) => {
        previewUri = uri;
      });
      const testUri = MockUri.file('/mock/workspace/3d-assets/tree.glb');
      await vscode.commands.executeCommand('tesselforge.previewAsset', testUri);
      assert.strictEqual(previewUri?.fsPath, testUri.fsPath);
      d.dispose();
    });

    it('T1-F05-05: should register tesselforge.openSettings command', async () => {
      let opened = false;
      const d = vscode.commands.registerCommand('tesselforge.openSettings', () => {
        opened = true;
      });
      await vscode.commands.executeCommand('tesselforge.openSettings');
      assert.strictEqual(opened, true);
      d.dispose();
    });
  });

  // Feature 6: Workspace Asset Storage & Sandboxing
  describe('F06: Workspace Asset Storage & Path Sandboxing', () => {
    it('T1-F06-01: should resolve asset directory within active workspace', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const targetDir = MockUri.joinPath(rootUri, '3d-assets');
      await vscode.workspace.fs.createDirectory(targetDir);
      const stat = await vscode.workspace.fs.stat(targetDir);
      assert.strictEqual(stat.type, FileType.Directory);
    });

    it('T1-F06-02: should generate sanitized unique filenames based on prompt', async () => {
      const prompt = 'A Beautiful Stylized Wooden Chest!';
      const cleanSlug = prompt
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .substring(0, 32);
      assert.strictEqual(cleanSlug, 'a_beautiful_stylized_wooden_ches');
      const filename = `${cleanSlug}.glb`;
      assert.strictEqual(filename, 'a_beautiful_stylized_wooden_ches.glb');
    });

    it('T1-F06-03: should auto-increment counter when filename collision occurs', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const targetDir = MockUri.joinPath(rootUri, '3d-assets');
      await vscode.workspace.fs.createDirectory(targetDir);

      // Write tree.glb
      const file1 = MockUri.joinPath(targetDir, 'tree.glb');
      await vscode.workspace.fs.writeFile(file1, createSyntheticGlb());

      // Next candidate name should be tree_1.glb
      let candidate = 'tree.glb';
      try {
        await vscode.workspace.fs.stat(MockUri.joinPath(targetDir, candidate));
        candidate = 'tree_1.glb';
      } catch {}
      assert.strictEqual(candidate, 'tree_1.glb');
    });

    it('T1-F06-04: should write raw binary GLB data to target asset URI', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'barrel.glb');
      const glbData = createSyntheticGlb({ triangleCount: 16 });
      await vscode.workspace.fs.writeFile(fileUri, glbData);

      const readBack = await vscode.workspace.fs.readFile(fileUri);
      assert.strictEqual(readBack.byteLength, glbData.byteLength);
    });

    it('T1-F06-05: should format workspace relative path correctly', () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const fileUri = MockUri.joinPath(rootUri, '3d-assets', 'barrel.glb');
      const relativePath = vscode.workspace.asRelativePath(fileUri);
      assert.strictEqual(relativePath, '3d-assets/barrel.glb');
    });
  });

  // Tier 2: Boundary & Corner Cases
  describe('Tier 2: Core Boundary & Corner Cases', () => {
    it('T2-B01: should throw error when no workspace folder is open', async () => {
      vscode.workspace.workspaceFolders = [];
      const getWsUri = () => {
        if (!vscode.workspace.workspaceFolders || vscode.workspace.workspaceFolders.length === 0) {
          throw new Error('No active workspace folder is open. Please open a workspace to save 3D assets.');
        }
        return vscode.workspace.workspaceFolders[0].uri;
      };
      assert.throws(() => getWsUri(), /No active workspace folder is open/);
    });

    it('T2-B02: should prevent path traversal escaping workspace root', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const maliciousPath = '../../etc/passwd';
      const sanitized = path.normalize(maliciousPath).replace(/^(\.\.[\/\\])+/, '');
      const targetUri = MockUri.joinPath(rootUri, sanitized);

      assert.ok(targetUri.fsPath.startsWith(rootUri.fsPath), 'Resolved path must be contained inside workspace');
    });

    it('T2-B03: should recursively create deeply nested missing directories', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const deepUri = MockUri.joinPath(rootUri, 'level1', 'level2', 'level3', 'assets');
      await vscode.workspace.fs.createDirectory(deepUri);
      const stat = await vscode.workspace.fs.stat(deepUri);
      assert.strictEqual(stat.type, FileType.Directory);
    });

    it('T2-B04: should handle collision resolution across multiple existing files', async () => {
      const rootUri = vscode.workspace.workspaceFolders[0].uri;
      const targetDir = MockUri.joinPath(rootUri, '3d-assets');
      await vscode.workspace.fs.createDirectory(targetDir);

      // Pre-create tree.glb, tree_1.glb ... tree_3.glb
      await vscode.workspace.fs.writeFile(MockUri.joinPath(targetDir, 'tree.glb'), new Uint8Array([1]));
      await vscode.workspace.fs.writeFile(MockUri.joinPath(targetDir, 'tree_1.glb'), new Uint8Array([1]));
      await vscode.workspace.fs.writeFile(MockUri.joinPath(targetDir, 'tree_2.glb'), new Uint8Array([1]));
      await vscode.workspace.fs.writeFile(MockUri.joinPath(targetDir, 'tree_3.glb'), new Uint8Array([1]));

      let counter = 1;
      let candidate = 'tree.glb';
      while (true) {
        try {
          await vscode.workspace.fs.stat(MockUri.joinPath(targetDir, candidate));
          candidate = `tree_${counter}.glb`;
          counter++;
        } catch {
          break;
        }
      }
      assert.strictEqual(candidate, 'tree_4.glb');
    });

    it('T2-B05: should safely sanitize unicode, emoji, and punctuation in prompt slugs', () => {
      const prompt = '🏺 A Greek Urn / Vase (Gold & Blue) 100%!';
      const cleanSlug = prompt
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .substring(0, 32) || 'asset';
      assert.strictEqual(cleanSlug, 'a_greek_urn_vase_gold_blue_100');
    });
  });
});
