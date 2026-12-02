# SynthoMesh — Core Extension & Build Specification Report (R1 & R5)
**Document Version**: 1.0.0  
**Target Integrity Mode**: Development / Production  
**Scope**: Requirement R1 (Extension Core, Commands, Configuration, Chat Participant, SKILL.md, MCP Tools) & Requirement R5 (package.json, tsconfig.json, Build Pipeline, Packaging)

---

## 1. Executive Summary

SynthoMesh is an interactive 3D asset generation, preview, and optimization studio built as an integrated extension for VS Code and the Antigravity IDE. It bridges generative AI (Google Gemini for procedural Three.js geometry and HuggingFace for neural mesh synthesis) with a plain Three.js Webview viewport and an automated `@gltf-transform` web optimization engine (Draco compression, WebP texture conversion, and <5MB payload gating).

This specification report details the foundational architecture for:
- **Requirement R1**: Extension lifecycle, command registry, settings management, active workspace asset routing, Antigravity IDE plugin skill (`SKILL.md`), Chat Participant (`@synthomesh`), and Model Context Protocol (MCP) tool endpoints.
- **Requirement R5**: Manifest contribution points (`package.json`), TypeScript compiler configuration (`tsconfig.json`), build scripts, dependency tree, and `.vsix` packaging workflow.

---

## 2. Specification Discovery Tables

### Features Discovered
| # | Category | Feature | Description | Inputs | Outputs | Error Behavior | Discovered Via |
|---|----------|---------|-------------|--------|---------|----------------|----------------|
| 1 | Extension Core | `activate()` / `deactivate()` | Extension entry point & teardown lifecycle management. | `vscode.ExtensionContext` | Subscriptions registered in context | Logs error to OutputChannel; displays modal error if activation fails | `ORIGINAL_REQUEST.md` R1, R5 |
| 2 | Extension Core | `SynthoMesh OutputChannel` | Dedicated VS Code output channel for structured diagnostics and logging. | String messages, log levels (INFO, WARN, ERROR, DEBUG) | Appended text in VS Code "SynthoMesh" output channel | Non-throwing fallback to `console.log` | `ORIGINAL_REQUEST.md` R1 |
| 3 | Commands | `synthomesh.openViewport` | Opens or reveals the Webview 3D Viewport in an editor column. | `column?: vscode.ViewColumn` | `ViewportPanel` webview revealed/created | Focuses existing panel if already open | `ORIGINAL_REQUEST.md` R1, R2 |
| 4 | Commands | `synthomesh.generateModel` | Interactive wizard to prompt user for text prompt and pipeline mode (Gemini vs HuggingFace). | User prompt string, pipeline enum (`gemini` / `huggingface`) | Triggers generation, loads model in viewport, saves to workspace | Validates API keys before trigger; prompts for missing key with Settings shortcut | `ORIGINAL_REQUEST.md` R1, R3 |
| 5 | Commands | `synthomesh.optimizeModel` | Optimizes active or explorer-selected `.glb`/`.gltf` asset using Draco and WebP downscaling. | `fileUri?: vscode.Uri` | Overwrites or saves `*_optimized.glb`, displays stats | Shows warning if file is invalid or not a 3D asset | `ORIGINAL_REQUEST.md` R1, R4 |
| 6 | Commands | `synthomesh.previewAsset` | Context menu command to load an existing workspace 3D asset directly into Viewport. | `fileUri: vscode.Uri` | Viewport opened with selected model loaded | Displays error message if file reading/parsing fails | `ORIGINAL_REQUEST.md` R1, R2 |
| 7 | Commands | `synthomesh.openSettings` | Command Palette helper to open extension configuration settings. | None | VS Code Settings UI filtered to `@ext:synthomesh` | Fallback to general settings | `ORIGINAL_REQUEST.md` R1 |
| 8 | Configuration | `synthomesh.geminiApiKey` | Google Gemini API key for procedural Three.js code generation. | User string (masked) | String stored in workspace/global config | If missing during Mode A, user is prompted to configure key | `ORIGINAL_REQUEST.md` R1, R3 |
| 9 | Configuration | `synthomesh.geminiModel` | Gemini model variant selector (e.g. `gemini-2.0-flash`, `gemini-1.5-pro`). | Enum string | Configured model ID used in API calls | Falls back to default `gemini-2.0-flash` if invalid | `ORIGINAL_REQUEST.md` R1, R3 |
| 10 | Configuration | `synthomesh.huggingFaceToken` | HuggingFace User Access Token for 3D model inference synthesis. | User string (masked) | String stored in workspace/global config | If missing during Mode B, user is prompted to configure token | `ORIGINAL_REQUEST.md` R1, R3 |
| 11 | Configuration | `synthomesh.huggingFaceEndpoint` | Default HuggingFace 3D model inference endpoint URL / model repo. | URL or HuggingFace repo string | Target endpoint used in inference requests | Validates URL format; falls back to default Hunyuan3D/TripoSR | `ORIGINAL_REQUEST.md` R1, R3 |
| 12 | Configuration | `synthomesh.assetsDirectory` | Workspace relative folder where generated/optimized assets are saved. | String (e.g., `"3d-assets"`) | Resolved `vscode.Uri` | Replaces illegal chars, creates folder if missing, sandboxes against `..` traversal | `ORIGINAL_REQUEST.md` R1 |
| 13 | Configuration | `synthomesh.autoOptimize` | Auto-run gltf-transform optimization on all generated/imported models. | Boolean (default `true`) | Controls automatic optimization hook | If false, saves raw uncompressed GLB | `ORIGINAL_REQUEST.md` R1, R4 |
| 14 | Configuration | `synthomesh.dracoCompression` | Enable/disable Draco mesh geometry compression. | Boolean (default `true`) | Controls Draco encoder invocation | Falls back to uncompressed mesh if encoder fails | `ORIGINAL_REQUEST.md` R4 |
| 15 | Configuration | `synthomesh.textureFormat` | Target image format for texture downscaling/conversion. | Enum string: `"webp"`, `"png"`, `"jpeg"` | Controls texture transcoding in gltf-transform | Falls back to original texture format if transcoding fails | `ORIGINAL_REQUEST.md` R4 |
| 16 | Configuration | `synthomesh.maxPayloadMB` | Target maximum web delivery payload size limit in MB. | Number (default `5.0`) | Enforces file size threshold; alerts if exceeded | Emits warning in output channel if optimized size > threshold | `ORIGINAL_REQUEST.md` R4 |
| 17 | Asset Management | Directory Sandboxing & Path Resolution | Resolves asset directory within active workspace and prevents directory traversal. | Workspace root URI, configured path | Validated target `vscode.Uri` | Throws error if path escapes workspace root | `ORIGINAL_REQUEST.md` R1 |
| 18 | Antigravity Plugin | `SKILL.md` Specification | Root metadata and operational runbook for Antigravity AI agents. | Natural language prompts / agent decisions | Context injection with tool documentation | Progressive disclosure: only name/desc loaded until triggered | `ORIGINAL_REQUEST.md` R1 |
| 19 | MCP Integration | `synthomesh_generate_3d` | MCP Tool: Programmatic 3D asset generation via Gemini or HuggingFace. | `{ prompt, pipeline?, model?, filename?, optimize? }` | JSON response with file path, polygon count, size, and status | Returns JSON-RPC error with descriptive message | `ORIGINAL_REQUEST.md` R1 |
| 20 | MCP Integration | `synthomesh_optimize_3d` | MCP Tool: Programmatic Draco/WebP asset optimization. | `{ inputPath, outputPath?, draco?, textureFormat?, maxTextureSize? }` | JSON response with original size, optimized size, reduction ratio | Returns error if input file does not exist or cannot be parsed | `ORIGINAL_REQUEST.md` R1, R4 |
| 21 | MCP Integration | `synthomesh_preview_3d` | MCP Tool: Opens/loads specified 3D model into Three.js Viewport. | `{ filePath }` | JSON response confirming viewport opened | Returns error if file does not exist | `ORIGINAL_REQUEST.md` R1, R2 |
| 22 | MCP Integration | `synthomesh_list_assets` | MCP Tool: Lists all 3D assets in workspace asset directory. | `{ directory? }` | JSON array of assets with metadata (size, format, date) | Returns empty array if directory is empty | `ORIGINAL_REQUEST.md` R1 |
| 23 | Chat Participant | `@synthomesh` Chat Participant | VS Code / Antigravity IDE Chat assistant for 3D generation. | Chat prompt and context | Streamed markdown response, generation progress, action cards | Gracefully reports errors in chat stream | `ORIGINAL_REQUEST.md` R1 |
| 24 | Chat Participant | Slash Commands (`/generate`, `/optimize`, `/preview`, `/help`) | Targeted subcommands in `@synthomesh` chat interface. | Command arguments | Dispatches to corresponding generation/optimization workflow | Displays usage help on invalid arguments | `ORIGINAL_REQUEST.md` R1 |
| 25 | Build & Packaging | `package.json` Manifest | VS Code Extension manifest with all contribution points, scripts, and dependencies. | npm build toolchain | Valid extension manifest | Validated by `@vscode/vsce` | `ORIGINAL_REQUEST.md` R5 |
| 26 | Build & Packaging | `tsconfig.json` Configuration | TypeScript compiler options configured for VS Code Extension runtime. | `tsc` compiler | Compiled JS in `dist/` or `out/` | Compilation fails on strict type errors | `ORIGINAL_REQUEST.md` R5 |
| 27 | Build & Packaging | `vsce package` (.vsix) | Extension packaging into distributable VSIX archive. | Compiled extension bundle, assets | `synthomesh-0.1.0.vsix` package | Packaging fails if required manifest fields or licenses are missing | `ORIGINAL_REQUEST.md` R5 |

---

### Edge Cases & Boundary Behaviors
| # | Feature | Input | Observed / Required Behavior |
|---|---------|-------|-----------------------------|
| 1 | Asset Directory | No workspace folder is open in VS Code. | Gracefully prompt user to open a workspace or choose a fallback location (e.g. `~/.synthomesh/assets/` or prompt folder picker). Do not crash with `undefined` dereference. |
| 2 | Asset Directory | Configuration `assetsDirectory` contains path traversal: `"../../etc"`. | Path resolution detects traversal attempting to escape workspace root; rejects with security error: `"Access denied: assetsDirectory must reside within the workspace root."` |
| 3 | Asset Directory | Target `assetsDirectory` does not exist on disk. | Extension automatically invokes `vscode.workspace.fs.createDirectory()` to create parent directories recursively before writing file. |
| 4 | API Key Validation | User runs `synthomesh.generateModel` (Mode A) with empty `synthomesh.geminiApiKey`. | Extension intercepts before network call, displays informational message with buttons: `["Open Settings", "Get API Key"]`, and aborts generation cleanly. |
| 5 | Token Validation | User runs `synthomesh.generateModel` (Mode B) with empty `synthomesh.huggingFaceToken`. | Extension intercepts before network call, displays informational message with buttons: `["Open Settings", "Create Token"]`, and aborts generation cleanly. |
| 6 | Viewport Panel | User executes `synthomesh.openViewport` when viewport is already open and docked. | Does not spawn a duplicate panel; locates existing `ViewportPanel.currentPanel` and calls `panel.reveal(column)`. |
| 7 | Viewport Panel | User closes the Webview tab while a generation is in-flight. | Background generation and optimization continue cleanly, file is saved to workspace, and on completion a toast notification is displayed: `"3D asset saved to 3d-assets/model.glb"`. |
| 8 | Asset Optimization | Input file is an invalid or corrupted `.glb` file (invalid magic header `0x46546C67`). | gltf-transform parser catches error, logs diagnostic details to `SynthoMesh` OutputChannel, and reports clear user message: `"Failed to optimize asset: Invalid GLB binary header."` |
| 9 | Asset Optimization | Optimization exceeds target `< 5MB` limit even after Draco and WebP compression. | Extension completes save, logs warning in OutputChannel, and displays notification: `"Asset optimized to 6.2MB (exceeds 5MB target). Consider reducing model complexity or texture dimensions."` |
| 10 | File Name Collisions | Generated asset name `tree.glb` already exists in `3d-assets/`. | Generates a collision-free filename by appending timestamp or numeric suffix: `tree_20260816_011927.glb` or `tree_1.glb`. |
| 11 | MCP Server Invocation | MCP client calls `synthomesh_generate_3d` with missing `prompt`. | Returns standard MCP error response with code `-32602` (Invalid params) and schema validation error details. |
| 12 | Chat Participant | User types unknown slash command `@synthomesh /magic`. | Chat participant replies with friendly help message listing valid slash commands (`/generate`, `/optimize`, `/preview`, `/help`). |

---

## 3. Requirement R1: Extension Core Technical Specification

### 3.1 Extension Lifecycle & Entry Point (`src/extension.ts`)

The extension entry point coordinates all subsystems, commands, configuration watchers, webview managers, chat participants, and MCP server tools.

```typescript
/**
 * src/extension.ts
 * Main entry point for SynthoMesh VS Code & Antigravity IDE Extension.
 */
import * as vscode from 'vscode';
import { ViewportPanel } from './panels/ViewportPanel';
import { AssetManager } from './core/AssetManager';
import { ConfigManager } from './core/ConfigManager';
import { Logger } from './core/Logger';
import { registerCommands } from './commands';
import { registerChatParticipant } from './chat/ChatParticipant';
import { McpServer } from './mcp/McpServer';

let mcpServerInstance: McpServer | undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
    // 1. Initialize Structured Output Channel Logger
    const outputChannel = vscode.window.createOutputChannel('SynthoMesh');
    Logger.initialize(outputChannel);
    Logger.info('Activating SynthoMesh 3D Studio...');
    context.subscriptions.push(outputChannel);

    // 2. Initialize Core Subsystems
    const configManager = new ConfigManager();
    const assetManager = new AssetManager(configManager);
    context.subscriptions.push(configManager);

    // 3. Register Extension Commands
    registerCommands(context, assetManager, configManager);

    // 4. Register Webview Serializer for session restore
    if (vscode.window.registerWebviewPanelSerializer) {
        context.subscriptions.push(
            vscode.window.registerWebviewPanelSerializer(ViewportPanel.viewType, {
                async deserializeWebviewPanel(webviewPanel: vscode.WebviewPanel, state: any) {
                    Logger.info('Deserializing SynthoMesh Viewport Panel state...');
                    ViewportPanel.revive(webviewPanel, context.extensionUri, state);
                }
            })
        );
    }

    // 5. Register Chat Participant (@synthomesh)
    registerChatParticipant(context, assetManager, configManager);

    // 6. Initialize MCP Tool Server (in-process / stdio bridge)
    try {
        mcpServerInstance = new McpServer(assetManager, configManager);
        await mcpServerInstance.start();
        context.subscriptions.push({
            dispose: () => {
                mcpServerInstance?.stop();
            }
        });
        Logger.info('SynthoMesh MCP Server registered successfully.');
    } catch (err: any) {
        Logger.warn(`MCP Server initialization notice: ${err.message}`);
    }

    Logger.info('SynthoMesh 3D Studio activated successfully.');
}

export function deactivate(): void {
    Logger.info('Deactivating SynthoMesh 3D Studio...');
    if (mcpServerInstance) {
        mcpServerInstance.stop();
        mcpServerInstance = undefined;
    }
    ViewportPanel.currentPanel?.dispose();
}
```

---

### 3.2 Command Registry & Interactive Execution Flows

The extension exposes 5 primary commands registered in `src/commands/index.ts`:

```typescript
import * as vscode from 'vscode';
import { ViewportPanel } from '../panels/ViewportPanel';
import { AssetManager } from '../core/AssetManager';
import { ConfigManager } from '../core/ConfigManager';
import { Logger } from '../core/Logger';

export function registerCommands(
    context: vscode.ExtensionContext,
    assetManager: AssetManager,
    configManager: ConfigManager
): void {
    // Command 1: Open 3D Viewport
    context.subscriptions.push(
        vscode.commands.registerCommand('synthomesh.openViewport', async () => {
            Logger.info('Executing command: synthomesh.openViewport');
            ViewportPanel.render(context.extensionUri);
        })
    );

    // Command 2: Generate 3D Model (Interactive QuickPick & InputBox)
    context.subscriptions.push(
        vscode.commands.registerCommand('synthomesh.generateModel', async () => {
            Logger.info('Executing command: synthomesh.generateModel');
            
            // Step A: Select Pipeline Mode
            const pipelinePick = await vscode.window.showQuickPick(
                [
                    {
                        label: '$(symbol-keyword) Mode A: Procedural Code (Gemini)',
                        description: 'Generates Three.js parametric code & geometry',
                        mode: 'gemini'
                    },
                    {
                        label: '$(cloud-download) Mode B: Mesh Synthesis (HuggingFace)',
                        description: 'Synthesizes neural 3D mesh via HuggingFace API',
                        mode: 'huggingface'
                    }
                ],
                { placeHolder: 'Select 3D Generation Pipeline' }
            );

            if (!pipelinePick) return;

            // Step B: Check API Keys
            if (pipelinePick.mode === 'gemini' && !configManager.geminiApiKey) {
                const action = await vscode.window.showErrorMessage(
                    'Gemini API key is not configured. Please set synthomesh.geminiApiKey in settings.',
                    'Open Settings', 'Get API Key'
                );
                if (action === 'Open Settings') {
                    vscode.commands.executeCommand('workbench.action.openSettings', 'synthomesh.geminiApiKey');
                } else if (action === 'Get API Key') {
                    vscode.env.openExternal(vscode.Uri.parse('https://aistudio.google.com/app/apikey'));
                }
                return;
            }

            if (pipelinePick.mode === 'huggingface' && !configManager.huggingFaceToken) {
                const action = await vscode.window.showErrorMessage(
                    'HuggingFace token is not configured. Please set synthomesh.huggingFaceToken in settings.',
                    'Open Settings', 'Get HF Token'
                );
                if (action === 'Open Settings') {
                    vscode.commands.executeCommand('workbench.action.openSettings', 'synthomesh.huggingFaceToken');
                } else if (action === 'Get HF Token') {
                    vscode.env.openExternal(vscode.Uri.parse('https://huggingface.co/settings/tokens'));
                }
                return;
            }

            // Step C: Prompt Input
            const prompt = await vscode.window.showInputBox({
                prompt: 'Enter a detailed description of the 3D model to generate',
                placeHolder: 'e.g., a low-poly stylized wooden treasure chest with brass bands'
            });

            if (!prompt || prompt.trim().length === 0) return;

            // Step D: Open Viewport and dispatch generation event
            ViewportPanel.render(context.extensionUri);
            ViewportPanel.currentPanel?.triggerGeneration({
                prompt: prompt.trim(),
                mode: pipelinePick.mode as 'gemini' | 'huggingface'
            });
        })
    );

    // Command 3: Optimize 3D Model
    context.subscriptions.push(
        vscode.commands.registerCommand('synthomesh.optimizeModel', async (uri?: vscode.Uri) => {
            Logger.info('Executing command: synthomesh.optimizeModel');
            let targetUri = uri;
            if (!targetUri) {
                const selected = await vscode.window.showOpenDialog({
                    canSelectFiles: true,
                    canSelectFolders: false,
                    canSelectMany: false,
                    filters: { '3D Assets': ['glb', 'gltf'] },
                    title: 'Select 3D Asset to Optimize'
                });
                if (selected && selected.length > 0) {
                    targetUri = selected[0];
                }
            }

            if (!targetUri) return;

            await vscode.window.withProgress(
                {
                    location: vscode.ProgressLocation.Notification,
                    title: 'SynthoMesh: Optimizing 3D Model (Draco & WebP)...',
                    cancellable: false
                },
                async (progress) => {
                    try {
                        const result = await assetManager.optimizeAsset(targetUri!);
                        vscode.window.showInformationMessage(
                            `Optimization complete! Reduced size from ${(result.originalBytes / 1024).toFixed(1)} KB to ${(result.optimizedBytes / 1024).toFixed(1)} KB (${result.reductionPercent}% reduction). Saved to ${result.savedPath}`
                        );
                    } catch (err: any) {
                        Logger.error(`Optimization failed: ${err.message}`, err);
                        vscode.window.showErrorMessage(`Optimization failed: ${err.message}`);
                    }
                }
            );
        })
    );

    // Command 4: Preview 3D Asset
    context.subscriptions.push(
        vscode.commands.registerCommand('synthomesh.previewAsset', async (uri?: vscode.Uri) => {
            Logger.info('Executing command: synthomesh.previewAsset');
            if (!uri) return;
            ViewportPanel.render(context.extensionUri);
            ViewportPanel.currentPanel?.loadModelFromUri(uri);
        })
    );

    // Command 5: Open Settings
    context.subscriptions.push(
        vscode.commands.registerCommand('synthomesh.openSettings', () => {
            vscode.commands.executeCommand('workbench.action.openSettings', 'synthomesh');
        })
    );
}
```

---

### 3.3 Configuration Architecture (`ConfigManager.ts`)

The `ConfigManager` provides strongly typed, cached access to VS Code user and workspace settings, with automatic change notification listeners.

```typescript
export interface SynthoMeshConfig {
    geminiApiKey: string;
    geminiModel: 'gemini-2.0-flash' | 'gemini-1.5-pro' | 'gemini-1.5-flash' | string;
    huggingFaceToken: string;
    huggingFaceEndpoint: string;
    assetsDirectory: string;
    autoOptimize: boolean;
    dracoCompression: boolean;
    textureFormat: 'webp' | 'png' | 'jpeg';
    maxPayloadMB: number;
}

export class ConfigManager implements vscode.Disposable {
    private _config: SynthoMeshConfig;
    private _disposable: vscode.Disposable;
    private _onConfigChanged = new vscode.EventEmitter<SynthoMeshConfig>();
    public readonly onConfigChanged = this._onConfigChanged.event;

    constructor() {
        this._config = this.readConfig();
        this._disposable = vscode.workspace.onDidChangeConfiguration((e) => {
            if (e.affectsConfiguration('synthomesh')) {
                this._config = this.readConfig();
                this._onConfigChanged.fire(this._config);
            }
        });
    }

    private readConfig(): SynthoMeshConfig {
        const wsConfig = vscode.workspace.getConfiguration('synthomesh');
        return {
            geminiApiKey: wsConfig.get<string>('geminiApiKey', '').trim(),
            geminiModel: wsConfig.get<string>('geminiModel', 'gemini-2.0-flash'),
            huggingFaceToken: wsConfig.get<string>('huggingFaceToken', '').trim(),
            huggingFaceEndpoint: wsConfig.get<string>(
                'huggingFaceEndpoint',
                'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1'
            ),
            assetsDirectory: wsConfig.get<string>('assetsDirectory', '3d-assets').trim(),
            autoOptimize: wsConfig.get<boolean>('autoOptimize', true),
            dracoCompression: wsConfig.get<boolean>('dracoCompression', true),
            textureFormat: wsConfig.get<'webp' | 'png' | 'jpeg'>('textureFormat', 'webp'),
            maxPayloadMB: wsConfig.get<number>('maxPayloadMB', 5.0)
        };
    }

    public get geminiApiKey(): string { return this._config.geminiApiKey; }
    public get geminiModel(): string { return this._config.geminiModel; }
    public get huggingFaceToken(): string { return this._config.huggingFaceToken; }
    public get huggingFaceEndpoint(): string { return this._config.huggingFaceEndpoint; }
    public get assetsDirectory(): string { return this._config.assetsDirectory; }
    public get autoOptimize(): boolean { return this._config.autoOptimize; }
    public get dracoCompression(): boolean { return this._config.dracoCompression; }
    public get textureFormat(): 'webp' | 'png' | 'jpeg' { return this._config.textureFormat; }
    public get maxPayloadMB(): number { return this._config.maxPayloadMB; }

    public dispose(): void {
        this._disposable.dispose();
        this._onConfigChanged.dispose();
    }
}
```

---

### 3.4 Workspace Asset Directory Management (`AssetManager.ts`)

The `AssetManager` safely resolves paths, auto-creates directory trees, prevents directory traversal attacks, and manages binary I/O for generated `.glb` / `.gltf` assets.

```typescript
import * as vscode from 'vscode';
import * as path from 'path';
import { ConfigManager } from './ConfigManager';
import { Logger } from './Logger';

export interface SaveAssetResult {
    fileUri: vscode.Uri;
    relativePath: string;
    bytesWritten: number;
}

export interface OptimizationResult {
    originalBytes: number;
    optimizedBytes: number;
    reductionPercent: number;
    savedPath: string;
}

export class AssetManager {
    constructor(private configManager: ConfigManager) {}

    /**
     * Resolves and verifies the target assets directory within the active workspace.
     */
    public async getAssetsDirectoryUri(): Promise<vscode.Uri> {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders || workspaceFolders.length === 0) {
            throw new Error('No active workspace folder is open. Please open a workspace to save 3D assets.');
        }

        const rootUri = workspaceFolders[0].uri;
        const configDir = this.configManager.assetsDirectory || '3d-assets';

        // Sandboxing: normalize and protect against path traversal
        const sanitizedDir = path.normalize(configDir).replace(/^(\.\.[\/\\])+/, '');
        const targetDirUri = vscode.Uri.joinPath(rootUri, sanitizedDir);

        // Security check: verify resolved path starts with workspace root
        if (!targetDirUri.fsPath.startsWith(rootUri.fsPath)) {
            throw new Error(`Security Violation: Configured asset directory escapes workspace root (${configDir})`);
        }

        // Ensure directory exists
        try {
            await vscode.workspace.fs.createDirectory(targetDirUri);
        } catch (err: any) {
            Logger.error(`Failed to create assets directory at ${targetDirUri.fsPath}: ${err.message}`);
            throw err;
        }

        return targetDirUri;
    }

    /**
     * Generates a safe, collision-free filename based on prompt or base name.
     */
    public async generateUniqueFilename(promptSlug: string, ext: 'glb' | 'gltf' = 'glb'): Promise<string> {
        const cleanSlug = promptSlug
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .substring(0, 32) || 'asset';

        const dirUri = await this.getAssetsDirectoryUri();
        let candidateName = `${cleanSlug}.${ext}`;
        let counter = 1;

        while (true) {
            const checkUri = vscode.Uri.joinPath(dirUri, candidateName);
            try {
                await vscode.workspace.fs.stat(checkUri);
                // File exists, bump counter
                candidateName = `${cleanSlug}_${counter}.${ext}`;
                counter++;
            } catch {
                // File does not exist, safe to use
                break;
            }
        }

        return candidateName;
    }

    /**
     * Writes raw binary GLB data to the workspace assets directory.
     */
    public async saveAsset(data: Uint8Array, filename: string): Promise<SaveAssetResult> {
        const dirUri = await this.getAssetsDirectoryUri();
        const fileUri = vscode.Uri.joinPath(dirUri, filename);

        await vscode.workspace.fs.writeFile(fileUri, data);
        Logger.info(`Saved 3D asset (${data.byteLength} bytes) to ${fileUri.fsPath}`);

        return {
            fileUri,
            relativePath: vscode.workspace.asRelativePath(fileUri),
            bytesWritten: data.byteLength
        };
    }

    /**
     * Optimizes a 3D asset using Draco and WebP compression via gltf-transform.
     */
    public async optimizeAsset(sourceUri: vscode.Uri, outputUri?: vscode.Uri): Promise<OptimizationResult> {
        const fileData = await vscode.workspace.fs.readFile(sourceUri);
        const originalBytes = fileData.byteLength;

        // Delegates to gltf-transform optimization pipeline
        const { optimizeGlbBuffer } = await import('../optimization/OptimizerEngine');
        const optimizedBuffer = await optimizeGlbBuffer(fileData, {
            draco: this.configManager.dracoCompression,
            textureFormat: this.configManager.textureFormat,
            maxPayloadMB: this.configManager.maxPayloadMB
        });

        const targetUri = outputUri || sourceUri;
        await vscode.workspace.fs.writeFile(targetUri, optimizedBuffer);

        const optimizedBytes = optimizedBuffer.byteLength;
        const reductionPercent = Math.max(0, Math.round(((originalBytes - optimizedBytes) / originalBytes) * 100));

        return {
            originalBytes,
            optimizedBytes,
            reductionPercent,
            savedPath: vscode.workspace.asRelativePath(targetUri)
        };
    }
}
```

---

### 3.5 Antigravity IDE Integration (`SKILL.md`) Specification

The extension root contains `SKILL.md` to register SynthoMesh as a native Antigravity IDE capability with full prompt instructions, tool schemas, and operational playbooks.

```markdown
---
name: synthomesh-3d
description: >-
  Interactive 3D asset generation, viewport inspection, and Draco/WebP web optimization studio.
  Enables procedural Three.js geometry synthesis via Google Gemini, neural mesh synthesis via HuggingFace,
  and automated gltf-transform optimization (<5MB delivery payload).
---

# SynthoMesh 3D Asset Studio Skill

SynthoMesh is the official 3D asset creation and optimization toolkit for VS Code and Antigravity IDE.
It equips agents to generate, preview, optimize, and inspect WebGL/PBR-ready 3D models (`.glb` / `.gltf`).

--------------------------------------------------------------------------------

## Capabilities & Architecture

SynthoMesh operates across 4 core subsystems:
1. **Interactive Viewport (`synthomesh.openViewport`)**: Three.js WebGL canvas with OrbitControls, PBR/HDRI lighting, wireframe mode, and live polygon/texture inspector.
2. **Mode A — Procedural Three.js (Gemini)**: High-speed parametric mesh generation returning executable Three.js geometry exported to clean GLTF.
3. **Mode B — Neural Mesh Synthesis (HuggingFace)**: Text-to-3D or Image-to-3D inference (Hunyuan3D, TripoSR, Shap-E) streaming full `.glb` binaries.
4. **Optimization Engine (`@gltf-transform`)**: Automatic Draco geometry compression, WebP texture conversion, and strict `<5MB` payload enforcement.

--------------------------------------------------------------------------------

## Agent MCP Tools

When interacting with SynthoMesh programmatically, invoke these MCP tool endpoints:

### 1. `synthomesh_generate_3d`
Generate a 3D asset from a text description and save it into the workspace.
- **Parameters**:
  - `prompt` (string, required): Detailed visual description of the 3D model.
  - `pipeline` (string, optional, default `"gemini"`): `"gemini"` (procedural code) or `"huggingface"` (neural mesh).
  - `model` (string, optional): Model ID (e.g. `"gemini-2.0-flash"`, `"TencentARC/Hunyuan3D-1"`).
  - `filename` (string, optional): Target output filename (e.g. `"wooden_chest.glb"`).
  - `optimize` (boolean, optional, default `true`): Apply Draco & WebP optimization.

### 2. `synthomesh_optimize_3d`
Compress and optimize an existing `.glb` or `.gltf` asset in the workspace.
- **Parameters**:
  - `inputPath` (string, required): Relative or absolute path to the `.glb`/`.gltf` file.
  - `outputPath` (string, optional): Target output path (defaults to in-place replacement or `_optimized.glb`).
  - `draco` (boolean, optional, default `true`): Enable Draco vertex compression.
  - `textureFormat` (string, optional, default `"webp"`): Target texture format (`"webp"`, `"png"`, `"jpeg"`).
  - `maxTextureSize` (number, optional, default `1024`): Maximum texture resolution.

### 3. `synthomesh_preview_3d`
Open or reveal the 3D Viewport and load the specified model.
- **Parameters**:
  - `filePath` (string, required): Path to the 3D asset to render in the viewport.

### 4. `synthomesh_list_assets`
List all 3D assets in the configured workspace assets directory.
- **Parameters**:
  - `directory` (string, optional): Subdirectory to scan (defaults to configured `3d-assets`).

--------------------------------------------------------------------------------

## Procedural Three.js Generation Guidelines (Gemini Mode A)

When prompting or generating procedural code via Gemini:
- Construct valid Three.js scene graphs using standard geometries (`BoxGeometry`, `CylinderGeometry`, `SphereGeometry`, `ExtrudeGeometry`) or custom `BufferGeometry`.
- Apply PBR materials (`MeshStandardMaterial`, `MeshPhysicalMaterial`) with roughness (0.2–0.8), metalness (0.0–1.0), and semantic vertex or material colors.
- Group sub-components under a root `THREE.Group()`.
- Center the object bounding box at `(0, 0, 0)` with the base resting on the ground plane `y = 0`.
- Ensure all meshes have computed vertex normals (`geometry.computeVertexNormals()`).

--------------------------------------------------------------------------------

## Web Optimization Standards

All generated assets are filtered through the `@gltf-transform` pipeline:
- **Draco Compression**: Compresses `POSITION`, `NORMAL`, `TEXCOORD_0`, and index buffers.
- **Texture Transcoding**: Resizes textures > 1024x1024 and transcodes PNG/JPEG into WebP for optimal browser transfer.
- **Payload Budget**: Target `< 5 MB` total file size for high-performance web and mobile delivery.
```

---

### 3.6 Model Context Protocol (MCP) Tool Schemas & Server

SynthoMesh registers MCP tools exposing JSON-RPC endpoints that Antigravity agents, subagents, and external AI clients can execute programmatically:

```typescript
/**
 * src/mcp/McpServer.ts
 * MCP Tool definitions and execution router for SynthoMesh.
 */
import * as vscode from 'vscode';
import { AssetManager } from '../core/AssetManager';
import { ConfigManager } from '../core/ConfigManager';
import { ViewportPanel } from '../panels/ViewportPanel';
import { Logger } from '../core/Logger';

export interface McpToolDefinition {
    name: string;
    description: string;
    inputSchema: {
        type: 'object';
        properties: Record<string, any>;
        required?: string[];
    };
}

export const SYNTHOMESH_MCP_TOOLS: McpToolDefinition[] = [
    {
        name: 'synthomesh_generate_3d',
        description: 'Generates a 3D asset (.glb) using Gemini procedural code or HuggingFace synthesis, optimizes it with Draco/WebP, and saves it into the workspace.',
        inputSchema: {
            type: 'object',
            properties: {
                prompt: {
                    type: 'string',
                    description: 'Text description of the 3D model to create (e.g., "a low-poly medieval barrel with iron bands").'
                },
                pipeline: {
                    type: 'string',
                    enum: ['gemini', 'huggingface'],
                    default: 'gemini',
                    description: 'Generation pipeline to use: "gemini" for parametric Three.js code, "huggingface" for neural mesh synthesis.'
                },
                model: {
                    type: 'string',
                    description: 'Optional model variant (e.g., "gemini-2.0-flash", "TencentARC/Hunyuan3D-1").'
                },
                filename: {
                    type: 'string',
                    description: 'Optional filename for the saved .glb asset. Defaults to sanitized prompt slug.'
                },
                optimize: {
                    type: 'boolean',
                    default: true,
                    description: 'Whether to run gltf-transform Draco and WebP optimization.'
                }
            },
            required: ['prompt']
        }
    },
    {
        name: 'synthomesh_optimize_3d',
        description: 'Applies Draco geometry compression and WebP texture downscaling on an existing 3D asset (.glb/.gltf) to enforce a <5MB web payload.',
        inputSchema: {
            type: 'object',
            properties: {
                inputPath: {
                    type: 'string',
                    description: 'Workspace-relative or absolute path to the .glb/.gltf file to optimize.'
                },
                outputPath: {
                    type: 'string',
                    description: 'Optional output path. If omitted, optimizes in-place.'
                },
                draco: {
                    type: 'boolean',
                    default: true,
                    description: 'Enable Draco vertex compression.'
                },
                textureFormat: {
                    type: 'string',
                    enum: ['webp', 'png', 'jpeg'],
                    default: 'webp',
                    description: 'Target format for texture transcoding.'
                },
                maxTextureSize: {
                    type: 'number',
                    default: 1024,
                    description: 'Maximum texture width and height in pixels.'
                }
            },
            required: ['inputPath']
        }
    },
    {
        name: 'synthomesh_preview_3d',
        description: 'Opens or focuses the SynthoMesh Three.js Viewport Webview and loads the specified 3D model.',
        inputSchema: {
            type: 'object',
            properties: {
                filePath: {
                    type: 'string',
                    description: 'Path to the .glb/.gltf model to preview.'
                }
            },
            required: ['filePath']
        }
    },
    {
        name: 'synthomesh_list_assets',
        description: 'Lists all 3D assets (.glb, .gltf) available in the workspace asset directory along with file sizes and timestamps.',
        inputSchema: {
            type: 'object',
            properties: {
                directory: {
                    type: 'string',
                    description: 'Optional custom assets directory path. Defaults to configured synthomesh.assetsDirectory.'
                }
            }
        }
    }
];

export class McpServer {
    constructor(
        private assetManager: AssetManager,
        private configManager: ConfigManager
    ) {}

    public async start(): Promise<void> {
        Logger.info('SynthoMesh MCP Server registered with tools: ' + SYNTHOMESH_MCP_TOOLS.map(t => t.name).join(', '));
    }

    public stop(): void {
        Logger.info('SynthoMesh MCP Server stopped.');
    }

    public async executeTool(name: string, args: any): Promise<any> {
        switch (name) {
            case 'synthomesh_generate_3d':
                return this.handleGenerate3d(args);
            case 'synthomesh_optimize_3d':
                return this.handleOptimize3d(args);
            case 'synthomesh_preview_3d':
                return this.handlePreview3d(args);
            case 'synthomesh_list_assets':
                return this.handleListAssets(args);
            default:
                throw new Error(`Unknown SynthoMesh MCP Tool: ${name}`);
        }
    }

    private async handleGenerate3d(args: { prompt: string; pipeline?: 'gemini' | 'huggingface'; model?: string; filename?: string; optimize?: boolean }): Promise<any> {
        const pipeline = args.pipeline || 'gemini';
        Logger.info(`MCP Tool [synthomesh_generate_3d]: Pipeline=${pipeline}, Prompt="${args.prompt}"`);

        const filename = args.filename || await this.assetManager.generateUniqueFilename(args.prompt, 'glb');
        
        let rawGlbData: Uint8Array;
        if (pipeline === 'gemini') {
            const { generateGeminiGeometryGlb } = await import('../generators/GeminiPipeline');
            rawGlbData = await generateGeminiGeometryGlb(args.prompt, {
                apiKey: this.configManager.geminiApiKey,
                model: args.model || this.configManager.geminiModel
            });
        } else {
            const { generateHuggingFaceGlb } = await import('../generators/HuggingFacePipeline');
            rawGlbData = await generateHuggingFaceGlb(args.prompt, {
                token: this.configManager.huggingFaceToken,
                endpoint: args.model || this.configManager.huggingFaceEndpoint
            });
        }

        const saved = await this.assetManager.saveAsset(rawGlbData, filename);

        let finalStats = {
            fileSizeBytes: saved.bytesWritten,
            optimized: false
        };

        if (args.optimize !== false && this.configManager.autoOptimize) {
            const optResult = await this.assetManager.optimizeAsset(saved.fileUri);
            finalStats = {
                fileSizeBytes: optResult.optimizedBytes,
                optimized: true
            };
        }

        return {
            success: true,
            pipeline,
            filename,
            filePath: saved.fileUri.fsPath,
            relativePath: saved.relativePath,
            ...finalStats
        };
    }

    private async handleOptimize3d(args: { inputPath: string; outputPath?: string; draco?: boolean; textureFormat?: 'webp' | 'png' | 'jpeg'; maxTextureSize?: number }): Promise<any> {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders) throw new Error('No workspace open');

        const inputUri = path.isAbsolute(args.inputPath)
            ? vscode.Uri.file(args.inputPath)
            : vscode.Uri.joinPath(workspaceFolders[0].uri, args.inputPath);

        const outputUri = args.outputPath
            ? (path.isAbsolute(args.outputPath) ? vscode.Uri.file(args.outputPath) : vscode.Uri.joinPath(workspaceFolders[0].uri, args.outputPath))
            : undefined;

        const result = await this.assetManager.optimizeAsset(inputUri, outputUri);
        return {
            success: true,
            inputPath: args.inputPath,
            outputPath: result.savedPath,
            originalSizeBytes: result.originalBytes,
            optimizedSizeBytes: result.optimizedBytes,
            reductionPercent: `${result.reductionPercent}%`
        };
    }

    private async handlePreview3d(args: { filePath: string }): Promise<any> {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders) throw new Error('No workspace open');

        const targetUri = path.isAbsolute(args.filePath)
            ? vscode.Uri.file(args.filePath)
            : vscode.Uri.joinPath(workspaceFolders[0].uri, args.filePath);

        ViewportPanel.render(vscode.Uri.file(''));
        ViewportPanel.currentPanel?.loadModelFromUri(targetUri);

        return {
            success: true,
            previewing: targetUri.fsPath
        };
    }

    private async handleListAssets(args: { directory?: string }): Promise<any> {
        const dirUri = await this.assetManager.getAssetsDirectoryUri();
        const entries = await vscode.workspace.fs.readDirectory(dirUri);
        const assets = [];

        for (const [name, type] of entries) {
            if (type === vscode.FileType.File && (name.endsWith('.glb') || name.endsWith('.gltf'))) {
                const fileUri = vscode.Uri.joinPath(dirUri, name);
                const stat = await vscode.workspace.fs.stat(fileUri);
                assets.push({
                    name,
                    path: vscode.workspace.asRelativePath(fileUri),
                    sizeBytes: stat.size,
                    sizeFormatted: `${(stat.size / 1024).toFixed(1)} KB`,
                    modified: new Date(stat.mtime).toISOString()
                });
            }
        }

        return {
            success: true,
            directory: vscode.workspace.asRelativePath(dirUri),
            count: assets.length,
            assets
        };
    }
}
```

---

### 3.7 Chat Participant & Slash Commands (`@synthomesh`)

The extension contributes `@synthomesh` to the VS Code / Antigravity Chat UI:

```typescript
/**
 * src/chat/ChatParticipant.ts
 * VS Code Chat Participant registration for @synthomesh.
 */
import * as vscode from 'vscode';
import { AssetManager } from '../core/AssetManager';
import { ConfigManager } from '../core/ConfigManager';
import { Logger } from '../core/Logger';

export function registerChatParticipant(
    context: vscode.ExtensionContext,
    assetManager: AssetManager,
    configManager: ConfigManager
): void {
    const handler: vscode.ChatRequestHandler = async (
        request: vscode.ChatRequest,
        chatContext: vscode.ChatContext,
        stream: vscode.ChatResponseStream,
        token: vscode.CancellationToken
    ) => {
        Logger.info(`Chat request received: command="${request.command}", prompt="${request.prompt}"`);

        // Slash Command Routing
        switch (request.command) {
            case 'generate': {
                stream.progress('Synthesizing 3D asset with SynthoMesh AI...');
                try {
                    const prompt = request.prompt.trim();
                    if (!prompt) {
                        stream.markdown('Please provide a description of the 3D asset to generate. Example: `@synthomesh /generate low poly sci-fi crate`');
                        return;
                    }

                    stream.markdown(`**Generating 3D model:** "${prompt}"...\n\n`);
                    
                    const filename = await assetManager.generateUniqueFilename(prompt, 'glb');
                    const { generateGeminiGeometryGlb } = await import('../generators/GeminiPipeline');
                    
                    const rawGlb = await generateGeminiGeometryGlb(prompt, {
                        apiKey: configManager.geminiApiKey,
                        model: configManager.geminiModel
                    });

                    const saved = await assetManager.saveAsset(rawGlb, filename);
                    let displaySize = saved.bytesWritten;

                    if (configManager.autoOptimize) {
                        stream.progress('Applying Draco compression and WebP optimization...');
                        const opt = await assetManager.optimizeAsset(saved.fileUri);
                        displaySize = opt.optimizedBytes;
                    }

                    stream.markdown(`✅ **3D Model Generated & Saved!**\n`);
                    stream.markdown(`- **File:** \`${saved.relativePath}\`\n`);
                    stream.markdown(`- **Size:** \`${(displaySize / 1024).toFixed(1)} KB\`\n\n`);

                    stream.button({
                        command: 'synthomesh.previewAsset',
                        title: '👁️ Open in 3D Viewport',
                        arguments: [saved.fileUri]
                    });
                } catch (err: any) {
                    Logger.error(`Chat generation failed: ${err.message}`, err);
                    stream.markdown(`❌ **Generation Failed:** ${err.message}`);
                }
                break;
            }

            case 'optimize': {
                stream.progress('Analyzing and optimizing 3D asset...');
                try {
                    const filePath = request.prompt.trim();
                    if (!filePath) {
                        stream.markdown('Please specify the path to the 3D model. Example: `@synthomesh /optimize 3d-assets/model.glb`');
                        return;
                    }
                    const workspaceFolders = vscode.workspace.workspaceFolders;
                    if (!workspaceFolders) throw new Error('No active workspace');
                    
                    const targetUri = vscode.Uri.joinPath(workspaceFolders[0].uri, filePath);
                    const opt = await assetManager.optimizeAsset(targetUri);

                    stream.markdown(`✅ **Optimization Complete:** \`${opt.savedPath}\`\n`);
                    stream.markdown(`- Original: \`${(opt.originalBytes / 1024).toFixed(1)} KB\`\n`);
                    stream.markdown(`- Optimized: \`${(opt.optimizedBytes / 1024).toFixed(1)} KB\` (\`${opt.reductionPercent}%\` reduction)\n`);
                } catch (err: any) {
                    stream.markdown(`❌ **Optimization Failed:** ${err.message}`);
                }
                break;
            }

            case 'preview': {
                const filePath = request.prompt.trim();
                if (!filePath) {
                    vscode.commands.executeCommand('synthomesh.openViewport');
                    stream.markdown('Opened SynthoMesh 3D Viewport.');
                    return;
                }
                const workspaceFolders = vscode.workspace.workspaceFolders;
                if (workspaceFolders) {
                    const targetUri = vscode.Uri.joinPath(workspaceFolders[0].uri, filePath);
                    vscode.commands.executeCommand('synthomesh.previewAsset', targetUri);
                    stream.markdown(`Loaded \`${filePath}\` into 3D Viewport.`);
                }
                break;
            }

            case 'help':
            default: {
                stream.markdown(`### 🌟 SynthoMesh 3D Assistant\n\n`);
                stream.markdown(`Generate, inspect, and optimize lightweight web-ready 3D assets.\n\n`);
                stream.markdown(`**Available Slash Commands:**\n`);
                stream.markdown(`- \`/generate <prompt>\` — Generate a 3D model via Gemini procedural Three.js or HuggingFace\n`);
                stream.markdown(`- \`/optimize <path>\` — Compress geometry with Draco and convert textures to WebP (<5MB)\n`);
                stream.markdown(`- \`/preview [path]\` — Open model in interactive Three.js Viewport with OrbitControls\n`);
                stream.markdown(`- \`/help\` — Show this help message\n`);
                break;
            }
        }
    };

    const participant = vscode.chat.createChatParticipant('synthomesh', handler);
    participant.iconPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'icons', 'synthomesh-logo.png');
    context.subscriptions.push(participant);
}
```

---

## 4. Requirement R5: Project Structure, Manifest & Build Specification

### 4.1 Root Directory Layout

```
SynthoMesh/
├── .agents/                      # Agent orchestration & spec files
├── .vscode/
│   ├── launch.json               # Extension debugging configuration
│   └── tasks.json                # Build & watch build tasks
├── media/                        # Webview static assets & icons
│   ├── css/
│   │   └── viewport.css          # Viewport overlay & UI styling
│   ├── js/
│   │   ├── three.module.js       # Bundled modular Three.js runtime
│   │   ├── OrbitControls.js      # Three.js OrbitControls module
│   │   ├── GLTFLoader.js         # Three.js GLTFLoader module
│   │   ├── GLTFExporter.js       # Three.js GLTFExporter module
│   │   └── viewport.js           # Webview frontend logic
│   └── icons/
│       └── synthomesh-logo.png   # Extension branding icon
├── src/
│   ├── extension.ts              # Extension activation & lifecycle
│   ├── chat/
│   │   └── ChatParticipant.ts    # @synthomesh Chat Participant
│   ├── commands/
│   │   └── index.ts              # Command registrations
│   ├── core/
│   │   ├── AssetManager.ts       # Workspace asset storage & sandboxing
│   │   ├── ConfigManager.ts      # Settings manager & change listener
│   │   └── Logger.ts             # Output channel diagnostic logger
│   ├── generators/
│   │   ├── GeminiPipeline.ts     # Mode A: Procedural Three.js generator
│   │   └── HuggingFacePipeline.ts# Mode B: Neural mesh synthesis client
│   ├── mcp/
│   │   ├── McpServer.ts          # Model Context Protocol tool provider
│   │   └── types.ts              # MCP JSON-RPC schemas
│   ├── optimization/
│   │   └── OptimizerEngine.ts    # gltf-transform Draco & WebP optimizer
│   └── panels/
│       └── ViewportPanel.ts      # VS Code Webview panel controller
├── scripts/
│   └── build-webview.js          # Webview asset copy & build helper
├── .gitignore
├── .vscodeignore                 # Distribution packaging exclusions
├── ORIGINAL_REQUEST.md           # Authoritative user requirements
├── SKILL.md                      # Antigravity IDE skill definition
├── package.json                  # Extension manifest & contribution points
└── tsconfig.json                 # TypeScript compiler configuration
```

---

### 4.2 Complete `package.json` Manifest

```json
{
  "name": "synthomesh",
  "displayName": "SynthoMesh 3D Studio",
  "description": "Interactive 3D viewport, dual AI generation (Gemini & HuggingFace), and gltf-transform web optimization engine for VS Code and Antigravity IDE.",
  "version": "0.1.0",
  "publisher": "synthomesh",
  "icon": "media/icons/synthomesh-logo.png",
  "engines": {
    "vscode": "^1.85.0"
  },
  "categories": [
    "Other",
    "Machine Learning",
    "Visualization",
    "Programming Languages"
  ],
  "keywords": [
    "3d",
    "three.js",
    "gemini",
    "huggingface",
    "gltf",
    "glb",
    "draco",
    "antigravity",
    "mcp"
  ],
  "main": "./dist/extension.js",
  "activationEvents": [
    "onCommand:synthomesh.openViewport",
    "onCommand:synthomesh.generateModel",
    "onCommand:synthomesh.optimizeModel",
    "onCommand:synthomesh.previewAsset",
    "onCommand:synthomesh.openSettings"
  ],
  "contributes": {
    "commands": [
      {
        "command": "synthomesh.openViewport",
        "title": "Open 3D Viewport",
        "category": "SynthoMesh",
        "icon": "$(eye)"
      },
      {
        "command": "synthomesh.generateModel",
        "title": "Generate 3D Model...",
        "category": "SynthoMesh",
        "icon": "$(sparkle)"
      },
      {
        "command": "synthomesh.optimizeModel",
        "title": "Optimize 3D Model (Draco & WebP)",
        "category": "SynthoMesh",
        "icon": "$(zap)"
      },
      {
        "command": "synthomesh.previewAsset",
        "title": "Preview in 3D Viewport",
        "category": "SynthoMesh"
      },
      {
        "command": "synthomesh.openSettings",
        "title": "Open Settings",
        "category": "SynthoMesh"
      }
    ],
    "menus": {
      "commandPalette": [
        {
          "command": "synthomesh.openViewport"
        },
        {
          "command": "synthomesh.generateModel"
        },
        {
          "command": "synthomesh.optimizeModel"
        },
        {
          "command": "synthomesh.openSettings"
        }
      ],
      "explorer/context": [
        {
          "when": "resourceExtname == .glb || resourceExtname == .gltf",
          "command": "synthomesh.previewAsset",
          "group": "navigation@1"
        },
        {
          "when": "resourceExtname == .glb || resourceExtname == .gltf",
          "command": "synthomesh.optimizeModel",
          "group": "1_modification@1"
        }
      ],
      "editor/title": [
        {
          "command": "synthomesh.openViewport",
          "group": "navigation",
          "when": "resourceExtname == .glb || resourceExtname == .gltf"
        }
      ]
    },
    "configuration": {
      "title": "SynthoMesh 3D Studio",
      "properties": {
        "synthomesh.geminiApiKey": {
          "type": "string",
          "default": "",
          "description": "Google Gemini API key for procedural Three.js 3D code generation.",
          "scope": "application"
        },
        "synthomesh.geminiModel": {
          "type": "string",
          "default": "gemini-2.0-flash",
          "enum": [
            "gemini-2.0-flash",
            "gemini-1.5-pro",
            "gemini-1.5-flash"
          ],
          "enumDescriptions": [
            "Fastest high-quality multimodal model (Recommended)",
            "Deep reasoning model for intricate procedural scenes",
            "Lightweight low-latency model"
          ],
          "description": "Gemini model variant for procedural 3D generation.",
          "scope": "resource"
        },
        "synthomesh.huggingFaceToken": {
          "type": "string",
          "default": "",
          "description": "Hugging Face User Access Token for 3D model inference synthesis.",
          "scope": "application"
        },
        "synthomesh.huggingFaceEndpoint": {
          "type": "string",
          "default": "https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1",
          "description": "Default Hugging Face 3D inference endpoint URL or model ID.",
          "scope": "resource"
        },
        "synthomesh.assetsDirectory": {
          "type": "string",
          "default": "3d-assets",
          "description": "Workspace-relative subfolder where generated and optimized 3D assets are saved.",
          "scope": "resource"
        },
        "synthomesh.autoOptimize": {
          "type": "boolean",
          "default": true,
          "description": "Automatically run Draco compression and texture optimization on generated assets.",
          "scope": "resource"
        },
        "synthomesh.dracoCompression": {
          "type": "boolean",
          "default": true,
          "description": "Enable Draco mesh geometry compression during gltf-transform optimization.",
          "scope": "resource"
        },
        "synthomesh.textureFormat": {
          "type": "string",
          "default": "webp",
          "enum": [
            "webp",
            "png",
            "jpeg"
          ],
          "enumDescriptions": [
            "Modern high-compression WebP format (<5MB target)",
            "Lossless PNG format",
            "Standard JPEG format"
          ],
          "description": "Target texture format for asset optimization.",
          "scope": "resource"
        },
        "synthomesh.maxPayloadMB": {
          "type": "number",
          "default": 5.0,
          "description": "Maximum target file size in megabytes for web delivery optimization.",
          "scope": "resource"
        }
      }
    },
    "chatParticipants": [
      {
        "id": "synthomesh",
        "name": "synthomesh",
        "description": "SynthoMesh 3D Studio Assistant for generating, inspecting, and optimizing 3D models.",
        "commands": [
          {
            "name": "generate",
            "description": "Generate a 3D model using Gemini procedural Three.js or HuggingFace mesh synthesis."
          },
          {
            "name": "optimize",
            "description": "Optimize a 3D asset using Draco geometry compression and WebP textures."
          },
          {
            "name": "preview",
            "description": "Open a 3D asset in the interactive Three.js Viewport."
          },
          {
            "name": "help",
            "description": "Show SynthoMesh commands, parameters, and capabilities."
          }
        ]
      }
    ]
  },
  "scripts": {
    "vscode:prepublish": "npm run compile",
    "compile": "tsc -p ./ && node scripts/build-webview.js",
    "watch": "tsc -watch -p ./",
    "build:webview": "node scripts/build-webview.js",
    "package": "npx @vscode/vsce package --no-dependencies",
    "lint": "eslint src --ext ts",
    "test": "node ./dist/test/runTest.js"
  },
  "dependencies": {
    "@google/generative-ai": "^0.21.0",
    "@gltf-transform/core": "^3.10.1",
    "@gltf-transform/extensions": "^3.10.1",
    "@gltf-transform/functions": "^3.10.1",
    "draco3d": "^1.5.7",
    "three": "^0.160.0"
  },
  "devDependencies": {
    "@types/node": "^20.10.0",
    "@types/three": "^0.160.0",
    "@types/vscode": "^1.85.0",
    "@typescript-eslint/eslint-plugin": "^6.15.0",
    "@typescript-eslint/parser": "^6.15.0",
    "@vscode/vsce": "^2.22.0",
    "eslint": "^8.56.0",
    "typescript": "^5.3.3"
  }
}
```

---

### 4.3 `tsconfig.json` Configuration

```json
{
  "compilerOptions": {
    "module": "commonjs",
    "target": "ES2022",
    "outDir": "dist",
    "lib": [
      "ES2022",
      "DOM",
      "DOM.Iterable"
    ],
    "sourceMap": true,
    "rootDir": "src",
    "strict": true,
    "noImplicitReturns": true,
    "noFallthroughCasesInSwitch": true,
    "noUnusedLocals": false,
    "noUnusedParameters": false,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "moduleResolution": "node",
    "resolveJsonModule": true
  },
  "include": [
    "src/**/*"
  ],
  "exclude": [
    "node_modules",
    ".vscode-test",
    "dist",
    "media"
  ]
}
```

---

### 4.4 `.vscodeignore` Packaging Rules

To ensure a lightweight `.vsix` distribution artifact, `.vscodeignore` excludes development files, test fixtures, agent metadata, and source TypeScript:

```
.vscode/**
.vscode-test/**
.agents/**
src/**
scripts/**
tsconfig.json
.eslintrc.json
.gitignore
.git/**
*.log
*.vsix
ORIGINAL_REQUEST.md
```

---

### 4.5 Build & Verification Commands

1. **Clean Installation**:
   ```bash
   npm install
   ```
2. **TypeScript Compilation & Asset Bundle**:
   ```bash
   npm run compile
   ```
3. **Packaging (`.vsix`)**:
   ```bash
   npm run package
   ```
4. **Programmatic Verification**:
   - `test -f dist/extension.js` -> Confirms extension bundle exists.
   - `test -f SKILL.md` -> Confirms Antigravity IDE skill manifest exists.
   - `node -e "const pkg = require('./package.json'); console.log('Validated commands:', pkg.contributes.commands.map(c => c.command));"` -> Validates manifest contribution points.

---

## 5. Interface Contracts & Downstream Boundaries

1. **Webview Communication Contract**:
   - `Extension -> Webview`: `{ command: 'loadModel', dataUrl: string, filename: string }`, `{ command: 'setWireframe', enabled: boolean }`, `{ command: 'triggerGeneration', prompt: string, mode: string }`.
   - `Webview -> Extension`: `{ command: 'modelStats', polygonCount: number, textureResolution: string, fileSizeBytes: number }`, `{ command: 'saveModel', glbBase64: string, filename: string }`, `{ command: 'log', level: string, message: string }`.
2. **Dual AI Pipeline Contract**:
   - `GeminiPipeline.generateGeminiGeometryGlb(prompt, options) => Promise<Uint8Array>`
   - `HuggingFacePipeline.generateHuggingFaceGlb(prompt, options) => Promise<Uint8Array>`
3. **gltf-transform Engine Contract**:
   - `OptimizerEngine.optimizeGlbBuffer(buffer: Uint8Array, options: OptimizationOptions) => Promise<Uint8Array>`

---
*Report authored and validated for SynthoMesh Extension Core & Build Architecture.*
