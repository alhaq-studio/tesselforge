/**
 * src/panels/ViewportPanel.ts
 * VS Code WebviewPanel Lifecycle Controller, Strict CSP Nonce Generation, and Host-Webview RPC Bridge.
 */
import * as vscode from 'vscode';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { AssetStorage } from '../storage/AssetStorage';
import { ConfigManager } from '../config/ConfigManager';
import { Logger } from '../core/Logger';
import { HostToWebviewMessage, WebviewToHostMessage } from './types';
import { generateWithGemini } from '../pipeline/GeminiPipeline';
import { generateWithHuggingFace } from '../pipeline/HuggingFacePipeline';
import { optimizeGlb } from '../optimization/OptimizationEngine';

export class ViewportPanel {
    // Map tracking multiple open panels across tabs and editor columns
    public static readonly panels = new Map<string, ViewportPanel>();
    private static _lastActivePanel: ViewportPanel | undefined;

    public static get currentPanel(): ViewportPanel | undefined {
        if (ViewportPanel._lastActivePanel && ViewportPanel.panels.has(ViewportPanel._lastActivePanel.panelId)) {
            return ViewportPanel._lastActivePanel;
        }
        return ViewportPanel.panels.values().next().value;
    }

    public static set currentPanel(panel: ViewportPanel | undefined) {
        ViewportPanel._lastActivePanel = panel;
    }

    public static readonly viewType = 'tesselforge.viewport';

    public readonly panel: vscode.WebviewPanel;
    private readonly extensionUri: vscode.Uri;
    private disposables: vscode.Disposable[] = [];
    public readonly panelId: string;
    public assetStorage?: AssetStorage;
    public configManager?: ConfigManager;

    private constructor(
        panel: vscode.WebviewPanel,
        extensionUri: vscode.Uri,
        panelId: string,
        assetStorage?: AssetStorage,
        configManager?: ConfigManager
    ) {
        this.panel = panel;
        this.extensionUri = extensionUri;
        this.panelId = panelId;
        this.assetStorage = assetStorage;
        this.configManager = configManager;

        // Set the webview's initial html content
        this.panel.webview.html = this.getWebviewHtml(this.panel.webview);

        // Listen for when the panel is disposed
        this.panel.onDidDispose(() => this.dispose(), null, this.disposables);

        // Handle messages from the webview
        this.panel.webview.onDidReceiveMessage(
            async (message: WebviewToHostMessage) => {
                Logger.debug('Received message from webview:', message);
                await this.handleWebviewMessage(message);
            },
            null,
            this.disposables
        );
    }

    /**
     * Renders or reveals a ViewportPanel instance
     */
    public static render(
        extensionUri: vscode.Uri,
        assetStorage?: AssetStorage,
        configManager?: ConfigManager,
        customId?: string,
        title: string = 'TesselForge 3D Viewport'
    ): ViewportPanel {
        const panelId = customId || 'default_viewport';

        // If this specific tab ID is already open, bring it to focus
        if (ViewportPanel.panels.has(panelId)) {
            const existing = ViewportPanel.panels.get(panelId)!;
            const column = vscode.window.activeTextEditor
                ? vscode.ViewColumn.Beside
                : vscode.ViewColumn.One;
            existing.panel.reveal(column);
            if (assetStorage) existing.assetStorage = assetStorage;
            if (configManager) existing.configManager = configManager;
            ViewportPanel._lastActivePanel = existing;
            return existing;
        }

        const column = vscode.window.activeTextEditor
            ? vscode.ViewColumn.Beside
            : vscode.ViewColumn.One;

        const panel = vscode.window.createWebviewPanel(
            ViewportPanel.viewType,
            title,
            column,
            {
                enableScripts: true,
                retainContextWhenHidden: true, // Preserves 3D WebGL context on tab switch
                localResourceRoots: [
                    vscode.Uri.joinPath(extensionUri, 'media'),
                    vscode.Uri.joinPath(extensionUri, 'dist')
                ]
            }
        );

        const instance = new ViewportPanel(panel, extensionUri, panelId, assetStorage, configManager);
        ViewportPanel.panels.set(panelId, instance);
        ViewportPanel._lastActivePanel = instance;
        return instance;
    }

    /**
     * Alias for render method for standardized creation
     */
    public static createOrShow(
        extensionUri: vscode.Uri,
        assetStorage?: AssetStorage,
        configManager?: ConfigManager,
        customId?: string,
        title?: string
    ): ViewportPanel {
        return ViewportPanel.render(extensionUri, assetStorage, configManager, customId, title);
    }

    /**
     * Revives a deserialized webview panel
     */
    public static revive(
        panel: vscode.WebviewPanel,
        extensionUri: vscode.Uri,
        _state?: unknown,
        assetStorage?: AssetStorage,
        configManager?: ConfigManager,
        panelId?: string
    ): ViewportPanel {
        const id = panelId || `viewport_${Date.now()}`;
        const instance = new ViewportPanel(panel, extensionUri, id, assetStorage, configManager);
        ViewportPanel.panels.set(id, instance);
        ViewportPanel._lastActivePanel = instance;
        return instance;
    }

    public dispose(): void {
        ViewportPanel.panels.delete(this.panelId);
        if (ViewportPanel._lastActivePanel === this) {
            ViewportPanel._lastActivePanel = ViewportPanel.panels.values().next().value;
        }
        this.panel.dispose();
        while (this.disposables.length) {
            const item = this.disposables.pop();
            item?.dispose();
        }
    }

    /**
     * Posts a strongly typed message to the Webview
     */
    public async postMessage(message: HostToWebviewMessage): Promise<boolean> {
        if (!this.panel) return false;
        return this.panel.webview.postMessage(message);
    }

    /**
     * Loads a 3D model into the viewport from a workspace file URI
     */
    public async loadModelFromUri(uri: vscode.Uri): Promise<void> {
        try {
            const data = await vscode.workspace.fs.readFile(uri);
            const base64 = Buffer.from(data).toString('base64');
            const fileName = uri.path.split('/').pop() || 'model.glb';

            await this.postMessage({
                type: 'loadModel',
                glbBase64: base64,
                fileName,
                fileSize: data.byteLength
            });
            Logger.info(`Loaded model into viewport: ${fileName} (${data.byteLength} bytes)`);
        } catch (err: unknown) {
            const errorMsg = err instanceof Error ? err.message : String(err);
            Logger.error(`Failed to load model from ${uri.fsPath}: ${errorMsg}`);
            vscode.window.showErrorMessage(`Failed to load 3D model: ${errorMsg}`);
        }
    }

    /**
     * Loads a 3D model into the viewport from a raw Uint8Array buffer
     */
    public async loadModelFromBuffer(buffer: Uint8Array, fileName: string): Promise<void> {
        const base64 = Buffer.from(buffer).toString('base64');
        await this.postMessage({
            type: 'loadModel',
            glbBase64: base64,
            fileName,
            fileSize: buffer.byteLength
        });
    }

    /**
     * Hot-reloads parametric Three.js procedural code in the webview
     */
    public async evalProceduralCode(code: string, prompt: string): Promise<void> {
        await this.postMessage({
            type: 'evalProceduralCode',
            code,
            prompt
        });
    }

    /**
     * Toggles or sets wireframe rendering mode
     */
    public async setWireframe(enabled?: boolean): Promise<void> {
        if (typeof enabled === 'boolean') {
            await this.postMessage({ type: 'setWireframe', enabled });
        } else {
            await this.postMessage({ type: 'toggleWireframe' });
        }
    }

    public async toggleWireframe(): Promise<void> {
        await this.postMessage({ type: 'toggleWireframe' });
    }

    /**
     * Resets viewport camera to fit the current model
     */
    public async resetCamera(): Promise<void> {
        await this.postMessage({ type: 'resetCamera' });
    }

    /**
     * Sets ground grid visibility
     */
    public async setGridVisibility(visible: boolean): Promise<void> {
        await this.postMessage({ type: 'setGridVisibility', visible });
    }

    /**
     * Triggers export of the current scene geometry from webview
     */
    public async exportModel(format: 'glb' | 'gltf' | 'obj' | 'stl' | 'ply' | 'usdz' | 'html' | 'js' | 'json' = 'glb'): Promise<void> {
        await this.postMessage({ type: 'exportModel', format });
    }

    /**
     * Scans and sends categorized workspace assets to the webview
     */
    public async sendWorkspaceAssets(): Promise<void> {
        if (!this.assetStorage) return;
        try {
            const assets = await this.assetStorage.listCategorizedAssets();
            await this.postMessage({
                type: 'workspaceAssetsLoaded',
                assets
            });
            Logger.info(`Sent ${assets.length} categorized workspace assets to webview.`);
        } catch (err: unknown) {
            const msg = err instanceof Error ? err.message : String(err);
            Logger.warn(`Failed to list workspace assets: ${msg}`);
        }
    }

    /**
     * Batch compresses and optimizes all uncompressed GLB models in workspace assets directory
     */
    public async batchOptimizeWorkspaceAssets(): Promise<void> {
        if (!this.assetStorage) {
            vscode.window.showWarningMessage('TesselForge: Workspace asset storage is not available.');
            return;
        }

        try {
            const rawAssets = await this.assetStorage.listAssets();
            const glbAssets = rawAssets.filter(a => a.extension.toLowerCase() === 'glb' || a.extension.toLowerCase() === 'gltf');

            if (glbAssets.length === 0) {
                vscode.window.showInformationMessage('TesselForge: No .glb models found in 3d-assets to optimize.');
                return;
            }

            const { optimizeGlb } = await import('../optimization/OptimizationEngine');

            await this.showLoading(`Batch Draco Optimizer: Preparing ${glbAssets.length} 3D assets...`);

            const results: Array<{
                fileName: string;
                originalSize: number;
                optimizedSize: number;
                savedRatio: number;
                success: boolean;
                error?: string;
            }> = [];

            let totalOriginalBytes = 0;
            let totalOptimizedBytes = 0;

            for (let i = 0; i < glbAssets.length; i++) {
                const asset = glbAssets[i];
                await this.postMessage({
                    type: 'batchOptimizationProgress',
                    current: i + 1,
                    total: glbAssets.length,
                    fileName: asset.name
                });
                await this.showLoading(`Batch Draco Optimizer [${i + 1}/${glbAssets.length}]: Compressing ${asset.name}...`);

                try {
                    const rawData = await vscode.workspace.fs.readFile(asset.fileUri);
                    const optResult = await optimizeGlb(Buffer.from(rawData), {
                        enableDraco: true,
                        dracoCompressionLevel: 7,
                        convertToWebP: true,
                        maxTextureSize: 2048,
                        enableDedup: true,
                        enablePrune: true
                    });

                    if (optResult.success && optResult.optimizedGlb) {
                        await vscode.workspace.fs.writeFile(asset.fileUri, optResult.optimizedGlb);
                        const origSize = optResult.stats ? optResult.stats.originalSizeBytes : asset.sizeBytes;
                        const optSize = optResult.stats ? optResult.stats.optimizedSizeBytes : optResult.optimizedGlb.byteLength;
                        const savedRatio = origSize > 0 ? ((origSize - optSize) / origSize) * 100 : 0;
                        results.push({
                            fileName: asset.name,
                            originalSize: origSize,
                            optimizedSize: optSize,
                            savedRatio: Math.max(0, savedRatio),
                            success: true
                        });
                        totalOriginalBytes += origSize;
                        totalOptimizedBytes += optSize;
                    } else {
                        results.push({
                            fileName: asset.name,
                            originalSize: asset.sizeBytes,
                            optimizedSize: asset.sizeBytes,
                            savedRatio: 0,
                            success: false,
                            error: optResult.error || 'Unknown compression failure'
                        });
                        totalOriginalBytes += asset.sizeBytes;
                        totalOptimizedBytes += asset.sizeBytes;
                    }
                } catch (err: unknown) {
                    const errMsg = err instanceof Error ? err.message : String(err);
                    results.push({
                        fileName: asset.name,
                        originalSize: asset.sizeBytes,
                        optimizedSize: asset.sizeBytes,
                        savedRatio: 0,
                        success: false,
                        error: errMsg
                    });
                    totalOriginalBytes += asset.sizeBytes;
                    totalOptimizedBytes += asset.sizeBytes;
                }
            }

            await this.hideLoading();

            const totalSavedBytes = Math.max(0, totalOriginalBytes - totalOptimizedBytes);
            const totalSavedMB = (totalSavedBytes / (1024 * 1024)).toFixed(2);
            const overallSavedPercent = totalOriginalBytes > 0 ? ((totalSavedBytes / totalOriginalBytes) * 100).toFixed(1) : '0.0';

            await this.postMessage({
                type: 'batchOptimizationCompleted',
                results,
                totalSavedBytes
            });

            // Rescan and send updated assets list to webview
            await this.sendWorkspaceAssets();

            vscode.window.showInformationMessage(
                `TesselForge: Batch Draco Optimization complete! Transcoded ${results.filter(r => r.success).length}/${glbAssets.length} models, saved ${totalSavedMB} MB (${overallSavedPercent}% reduction).`
            );
        } catch (batchErr: unknown) {
            await this.hideLoading();
            const errText = batchErr instanceof Error ? batchErr.message : String(batchErr);
            vscode.window.showErrorMessage(`Batch Optimization Error: ${errText}`);
            await this.showError(`Batch Optimization Error: ${errText}`);
        }
    }

    /**
     * Shows a loading overlay message in the viewport
     */
    public async showLoading(message: string): Promise<void> {
        await this.postMessage({ type: 'showLoading', message });
    }

    /**
     * Hides the loading overlay
     */
    public async hideLoading(): Promise<void> {
        await this.postMessage({ type: 'hideLoading' });
    }

    /**
     * Displays an error banner in the viewport
     */
    public async showError(message: string, details?: string): Promise<void> {
        await this.postMessage({ type: 'showError', message, details });
    }

    /**
     * Triggers 3D generation workflow: calls the appropriate AI pipeline,
     * processes the result, optionally optimizes, saves to workspace, and
     * sends the output to the webview for rendering.
     */
    public async triggerGeneration(params: {
        prompt: string;
        mode: 'gemini' | 'huggingface';
        endpoint?: string;
        provider?: Record<string, unknown>;
    }): Promise<void> {
        Logger.info(`Triggering 3D generation: mode=${params.mode}, prompt="${params.prompt}"`);

        if (!this.configManager) {
            await this.showError('Configuration manager not available.');
            return;
        }

        const provider = params.provider || {};
        const protocol = typeof provider.protocol === 'string'
            ? provider.protocol
            : (params.mode === 'gemini' ? 'gemini' : 'huggingface');

        await this.showLoading(
            `Generating 3D model (${typeof provider.name === 'string' ? provider.name : (params.mode === 'gemini' ? 'Gemini AI' : 'HuggingFace')})...`
        );

        try {
            if (protocol === 'openai-compat') {
                const code = await this.callOpenAiCompat(provider, params.prompt);
                await this.evalProceduralCode(code, params.prompt);
                await this.hideLoading();
                return;
            }

            if (protocol === 'custom-mesh-http') {
                const glbBinary = await this.callCustomMeshHttp(provider, params.prompt);
                const fileName = `mesh_${params.prompt.replace(/[^a-z0-9]+/gi, '_').substring(0, 30)}.glb`;
                await this.loadModelFromBuffer(glbBinary, fileName);
                await this.hideLoading();
                return;
            }

            if (params.mode === 'gemini') {
                // ─── Mode A: Procedural Code via Gemini ───
                const result = await generateWithGemini({
                    prompt: params.prompt,
                    apiKey: (typeof provider.apiKey === 'string' && provider.apiKey) ? provider.apiKey : this.configManager.geminiApiKey,
                    modelName: (typeof provider.model === 'string' && provider.model) ? provider.model : this.configManager.geminiModel,
                    temperature: 0.7
                });

                if (!result.success || !result.code) {
                    await this.hideLoading();
                    await this.showError(
                        result.error || 'Gemini generation failed with no output.',
                        'Check your Gemini API key and try again.'
                    );
                    return;
                }

                // Hot-reload the procedural code into the webview
                await this.evalProceduralCode(result.code, params.prompt);
                await this.hideLoading();
                Logger.info('Gemini procedural code sent to viewport successfully.');

            } else {
                // ─── Mode B: Mesh Synthesis via HuggingFace ───
                const customEndpoint = typeof provider.baseUrl === 'string' && provider.baseUrl
                    ? provider.baseUrl
                    : (typeof provider.model === 'string' && provider.model.includes('/') ? `https://api-inference.huggingface.co/models/${provider.model}` : undefined);
                const result = await generateWithHuggingFace({
                    prompt: params.prompt,
                    token: (typeof provider.apiKey === 'string' && provider.apiKey) ? provider.apiKey : this.configManager.huggingFaceToken,
                    endpoint: customEndpoint || params.endpoint || this.configManager.huggingFaceEndpoint,
                    timeoutMs: 120000
                });

                if (!result.success || !result.glbBinary) {
                    await this.hideLoading();
                    await this.showError(
                        result.error || 'HuggingFace mesh synthesis failed.',
                        'Check your HuggingFace token and endpoint, then try again.'
                    );
                    return;
                }

                let finalGlb = result.glbBinary;
                const fileName = `hf_${params.prompt.replace(/[^a-z0-9]+/gi, '_').substring(0, 30)}.glb`;

                // Auto-optimize if enabled
                if (this.configManager.autoOptimize) {
                    await this.showLoading('Optimizing with Draco compression...');
                    try {
                        const optResult = await optimizeGlb(finalGlb, {
                            enableDraco: this.configManager.dracoCompression,
                            textureFormat: this.configManager.textureFormat,
                            maxPayloadMB: this.configManager.maxPayloadMB
                        });
                        if (optResult.success) {
                            finalGlb = optResult.optimizedGlb;
                            Logger.info(
                                `Auto-optimization: ${optResult.stats.originalSizeBytes} → ${optResult.stats.optimizedSizeBytes} bytes`
                            );
                        }
                    } catch (optErr: unknown) {
                        const msg = optErr instanceof Error ? optErr.message : String(optErr);
                        Logger.warn(`Auto-optimization skipped: ${msg}`);
                    }
                }

                // Load the model into the viewport
                await this.loadModelFromBuffer(finalGlb, fileName);
                await this.hideLoading();

                // Save to workspace
                if (this.assetStorage) {
                    try {
                        const uniqueName = await this.assetStorage.generateUniqueFilename(
                            params.prompt, 'glb'
                        );
                        const saveResult = await this.assetStorage.saveAsset(finalGlb, uniqueName);
                        Logger.info(`Saved generated model: ${saveResult.relativePath} (${saveResult.bytesWritten} bytes)`);
                    } catch (saveErr: unknown) {
                        const msg = saveErr instanceof Error ? saveErr.message : String(saveErr);
                        Logger.warn(`Failed to auto-save generated model: ${msg}`);
                    }
                }
            }
        } catch (err: unknown) {
            await this.hideLoading();
            const errorMsg = err instanceof Error ? err.message : String(err);
            Logger.error(`Generation pipeline error: ${errorMsg}`);
            await this.showError(`Generation failed: ${errorMsg}`);
        }
    }

    /**
     * Handles messages sent from the Webview
     */
    private async handleWebviewMessage(message: WebviewToHostMessage): Promise<void> {
        if (!message || typeof message !== 'object' || typeof (message as any).type !== 'string') {
            return;
        }
        switch (message.type) {
            case 'webviewReady':
            case 'ready':
                Logger.info('Webview 3D Viewport is ready.');
                await this.sendWorkspaceAssets();
                break;

            case 'requestWorkspaceAssets':
                await this.sendWorkspaceAssets();
                break;

            case 'loadWorkspaceAsset': {
                const filePath = (message as any).filePath || (message as any).relativePath;
                if (!filePath || !this.assetStorage) break;
                try {
                    const uri = this.assetStorage.resolveAssetUri(filePath);
                    const ext = (filePath.split('.').pop() || '').toLowerCase();

                    if (ext === 'js' || ext === 'ts') {
                        const data = await vscode.workspace.fs.readFile(uri);
                        const code = Buffer.from(data).toString('utf8');
                        const promptName = path.basename(filePath, path.extname(filePath)).replace(/_/g, ' ');
                        await this.evalProceduralCode(code, promptName);
                    } else if (ext === 'glb' || ext === 'gltf') {
                        await this.loadModelFromUri(uri);
                    }
                } catch (loadErr: unknown) {
                    const errStr = loadErr instanceof Error ? loadErr.message : String(loadErr);
                    await this.showError(`Failed to load asset: ${errStr}`);
                }
                break;
            }

            case 'deleteWorkspaceAsset': {
                const filePath = (message as any).filePath || (message as any).relativePath;
                if (!filePath || !this.assetStorage) break;
                try {
                    const uri = this.assetStorage.resolveAssetUri(filePath);
                    await vscode.workspace.fs.delete(uri);
                    vscode.window.showInformationMessage(`Deleted 3D asset: ${path.basename(filePath)}`);
                    await this.sendWorkspaceAssets();
                } catch (delErr: unknown) {
                    const errStr = delErr instanceof Error ? delErr.message : String(delErr);
                    vscode.window.showErrorMessage(`Failed to delete asset: ${errStr}`);
                }
                break;
            }

            case 'log':
                if (message.level === 'error') {
                    Logger.error(`[Webview] ${message.message}`);
                } else if (message.level === 'warn') {
                    Logger.warn(`[Webview] ${message.message}`);
                } else {
                    Logger.info(`[Webview] ${message.message}`);
                }
                break;

            case 'modelMetricsUpdated':
            case 'metricsUpdated': {
                const metrics = (message as any).metrics || (message as any).payload;
                Logger.debug('Model metrics updated:', metrics);
                break;
            }

            case 'modelLoaded':
                Logger.info(`Model loaded in webview: ${message.fileName}`, message.metrics);
                break;

            case 'modelError':
                Logger.error(`Model error reported by webview: ${message.error}`);
                vscode.window.showErrorMessage(`Viewport Error: ${message.error}`);
                break;

            case 'modelExported':
            case 'exportGlbReady':
            case 'exportReady': {
                const msg = message as any;
                const rawBase64 = msg.dataBase64 || msg.glbBase64 || (msg.payload && (msg.payload.dataBase64 || msg.payload.glbBase64));
                const textContent = msg.textContent || (msg.payload && msg.payload.textContent);
                const rawBuffer = msg.buffer || (msg.payload && msg.payload.buffer);

                if (rawBase64 || textContent || rawBuffer) {
                    try {
                        let buffer: Uint8Array;
                        if (rawBuffer instanceof Uint8Array) {
                            buffer = rawBuffer;
                        } else if (rawBuffer instanceof ArrayBuffer) {
                            buffer = new Uint8Array(rawBuffer);
                        } else if (rawBase64) {
                            buffer = new Uint8Array(Buffer.from(rawBase64, 'base64'));
                        } else {
                            buffer = new Uint8Array(Buffer.from(String(textContent), 'utf8'));
                        }

                        const suggestedName = msg.fileName || msg.suggestedName || (msg.payload && msg.payload.suggestedName) || 'exported_model.glb';
                        const ext = (suggestedName.split('.').pop() || 'glb').toLowerCase();
                        const hasWorkspace = vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders.length > 0;

                        let savedUri: vscode.Uri | null = null;

                        if (this.assetStorage && hasWorkspace) {
                            const result = await this.assetStorage.saveAsset(buffer, suggestedName);
                            savedUri = result.fileUri;
                        } else {
                            // Prompt user with Save Dialog if no workspace folder is open
                            const filterLabel = `${ext.toUpperCase()} 3D File`;
                            const chosenUri = await vscode.window.showSaveDialog({
                                defaultUri: vscode.Uri.file(suggestedName),
                                filters: { [filterLabel]: [ext], 'All Files': ['*'] },
                                saveLabel: `Save ${ext.toUpperCase()} Model`
                            });
                            if (chosenUri) {
                                await vscode.workspace.fs.writeFile(chosenUri, buffer);
                                savedUri = chosenUri;
                            }
                        }

                        if (savedUri) {
                            Logger.info(`Exported 3D asset successfully saved to: ${savedUri.fsPath}`);
                            vscode.window.showInformationMessage(
                                `Exported ${ext.toUpperCase()} asset saved: ${path.basename(savedUri.fsPath)}`,
                                'Reveal in File Explorer'
                            ).then(selection => {
                                if (selection === 'Reveal in File Explorer' && savedUri) {
                                    vscode.commands.executeCommand('revealFileInOS', savedUri);
                                }
                            });

                            await this.postMessage({
                                type: 'exportCompleted',
                                success: true,
                                filePath: savedUri.fsPath,
                                fileName: path.basename(savedUri.fsPath)
                            });
                        }
                    } catch (e: unknown) {
                        const errText = e instanceof Error ? e.message : String(e);
                        Logger.error(`Failed to save exported asset: ${errText}`);
                        vscode.window.showErrorMessage(`Failed to save 3D asset: ${errText}`);
                        await this.showError(`Failed to save 3D asset: ${errText}`);
                    }
                }
                break;
            }

            case 'requestGenerate':
            case 'requestAiGeneration': {
                const rawMode = (message as any).mode || ((message as any).payload && (message as any).payload.mode);
                const resolvedMode: 'gemini' | 'huggingface' = (rawMode === 'gemini' || rawMode === 'modeA') ? 'gemini' : 'huggingface';
                const prompt = (message as any).prompt || ((message as any).payload && (message as any).payload.prompt);
                const endpoint = (message as any).endpoint || ((message as any).payload && (message as any).payload.endpoint);
                const provider = (message as any).provider;

                await this.triggerGeneration({
                    prompt: prompt || '3D asset',
                    mode: resolvedMode,
                    endpoint,
                    provider
                });
                break;
            }

            case 'requestRefine': {
                const prompt = (message as any).prompt;
                const currentScript = (message as any).currentScript || '';
                const modelName = (message as any).modelName || 'Refined Model';
                const targetMeshName = (message as any).targetMeshName;
                const provider = (message as any).provider || {};

                if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
                    await this.showError('Refinement prompt cannot be empty.');
                    break;
                }

                const targetMsg = targetMeshName ? ` on [${targetMeshName}]` : '';
                await this.showLoading(`AI is refining model${targetMsg} with: "${prompt}"...`);

                try {
                    if (provider.protocol === 'openai-compat') {
                        const refinePrompt = [
                            'Modify the existing Three.js createModel(THREE) script below according to the refinement request.',
                            targetMeshName ? `Focus modifications on mesh/group "${targetMeshName}".` : '',
                            `Refinement request: ${prompt}`,
                            '',
                            'Existing code:',
                            currentScript
                        ].join('\n');
                        const code = await this.callOpenAiCompat(provider, refinePrompt);
                        await this.hideLoading();
                        await this.postMessage({ type: 'refineCompleted', code, prompt, modelName });
                        vscode.window.showInformationMessage('TesselForge: 3D model refined successfully!');
                        break;
                    }

                    const apiKey = (typeof provider.apiKey === 'string' && provider.apiKey)
                        ? provider.apiKey
                        : (this.configManager ? this.configManager.geminiApiKey : '');
                    const modelVariant = (typeof provider.model === 'string' && provider.model)
                        ? provider.model
                        : (this.configManager ? this.configManager.geminiModel : 'gemini-3.7-flash');

                    const { refineWithGemini } = await import('../pipeline/GeminiPipeline');
                    const result = await refineWithGemini({
                        originalCode: currentScript,
                        refinementPrompt: prompt,
                        targetMeshName,
                        apiKey: apiKey || '',
                        modelName: modelVariant
                    });

                    await this.hideLoading();

                    if (result.success && result.code) {
                        await this.postMessage({
                            type: 'refineCompleted',
                            code: result.code,
                            prompt,
                            modelName
                        });
                        vscode.window.showInformationMessage(`TesselForge: 3D model refined successfully!`);
                    } else {
                        const err = result.error || 'Failed to refine model with Gemini.';
                        vscode.window.showErrorMessage(`Refinement Error: ${err}`);
                        await this.showError(`Refinement Error: ${err}`);
                    }
                } catch (err: unknown) {
                    await this.hideLoading();
                    const errText = err instanceof Error ? err.message : String(err);
                    vscode.window.showErrorMessage(`Refinement Exception: ${errText}`);
                    await this.showError(`Refinement Exception: ${errText}`);
                }
                break;
            }

            case 'requestOptimize': {
                if (message.glbBase64 && message.fileName) {
                    await vscode.commands.executeCommand('tesselforge.optimizeModel', {
                        glbBase64: message.glbBase64,
                        fileName: message.fileName
                    });
                }
                break;
            }

            case 'requestBatchOptimize': {
                await this.batchOptimizeWorkspaceAssets();
                break;
            }

            case 'generateUserManual': {
                try {
                    const manualContent = `# 🚀 TesselForge: Universal 3D Asset Authoring & Procedural Synthesis Engine
## Comprehensive User Manual & Operational Guide

---

### 📖 Table of Contents
1. [Introduction & Overview](#1-introduction--overview)
2. [Viewport Modes & Navigation](#2-viewport-modes--navigation)
3. [Studio TransformControls & Direct Canvas Manipulation](#3-studio-transformcontrols--direct-canvas-manipulation)
4. [Primitive Spawning & Non-Destructive Lifecycle](#4-primitive-spawning--non-destructive-lifecycle)
5. [Visual PBR Material & Texture Studio](#5-visual-pbr-material--texture-studio)
6. [Rigid Body Physics & Collision Simulation](#6-rigid-body-physics--collision-simulation)
7. [AI Procedural Generation & AST Reverse-Sync](#7-ai-procedural-generation--ast-reverse-sync)
8. [Multi-Format 3D Asset Export Pipeline](#8-multi-format-3d-asset-export-pipeline)
9. [Complete Keyboard Shortcuts & Cheatsheet](#9-complete-keyboard-shortcuts--cheatsheet)

---

### 1. Introduction & Overview
**TesselForge** is an integrated 3D Asset Authoring and Procedural Synthesis Suite designed directly inside VS Code. It bridges real-time WebGL interactive manipulation with AI-assisted procedural JavaScript code and standard binary GLB exports.

---

### 2. Viewport Modes & Navigation
TesselForge provides 3 primary viewport modes:
- **Preview Mode (\`1\`):** Clean inspection mode with solid PBR shading, ground grid, and subtle lighting without manipulator overlays.
- **Studio Mode (\`2\`):** Full authoring suite with high-visibility **X-Ray TransformControls**, sub-mesh raycasting, selection outlines, and instant code synchronization.
- **Wireframe Mode (\`3\`):** Structural topology inspection mode rendering geometry wireframes across all meshes.

#### Camera Navigation:
- **Orbit Camera:** Left Click + Drag
- **Pan Camera:** Right Click + Drag or \`Shift\` + Left Click + Drag
- **Zoom:** Mouse Wheel
- **Frame Object:** Press \`F\` or \`Home\`
- **Preset Camera Views:** Top (\`Numpad 7\`), Front (\`Numpad 1\`), Right (\`Numpad 3\`), or use the **📷 View ▾** toolbar menu.

---

### 3. Studio TransformControls & Direct Canvas Manipulation
- **Translate Mode (\`W\`):** Move meshes along X, Y, and Z axes.
- **Rotate Mode (\`E\`):** Rotate meshes along Euler track rings.
- **Scale Mode (\`R\`):** Scale meshes non-uniformly along individual axes or uniformly via the center handle.
- **Toggle Snapping (\`S\`):** Enable/disable 0.25m grid snapping and 15° rotational snapping.
- **Direct Canvas Transform (\`Shift + Drag\`):** Hold \`Shift\` and drag directly on the 3D canvas for fast screen-space positioning.
- **Precision Nudging:**
  - \`ArrowLeft\` / \`ArrowRight\`: Translate X axis (±0.05m / ±0.25m)
  - \`ArrowUp\` / \`ArrowDown\`: Translate Z axis (±0.05m / ±0.25m)
  - \`Shift + ArrowUp / Down\`: Elevate/Lower Y axis (±0.05m)
  - \`PageUp\` / \`PageDown\`: Fast vertical elevation (±0.5m / ±1.0m)
  - \`+\` / \`-\`: Uniformly scale up / down (±0.05)
  - \`Q\` / \`E\`: Rotate around Y-axis (±15°)
- **Transform Resets:**
  - \`Alt + G\`: Reset Position to \`(0, 0, 0)\`
  - \`Alt + R\`: Reset Rotation to \`(0°, 0°, 0°)\`
  - \`Alt + S\`: Reset Scale to \`(1.0, 1.0, 1.0)\`
  - \`Shift + G\` or \`End\`: Drop object flush to ground (\`Y = 0.0\`)

---

### 4. Primitive Spawning & Non-Destructive Lifecycle
- **Spawn Primitives (\`Shift + A\`):** Instantly inject procedural primitives:
  - 📦 Box
  - 🔮 Sphere
  - 🥫 Cylinder
  - 🔺 Cone
  - 🍩 Torus
  - 📄 Plane
- **Dynamic Shape Morphing:** Switch shapes on-the-fly using the Shape dropdown in the side drawer inspector without losing transform offsets.
- **Duplicate (\`Ctrl + D\`):** Clones the active mesh with an offset.
- **Delete (\`Delete\` / \`Backspace\`):** Recursively frees GPU buffers and removes the mesh from the scene graph.
- **Undo / Redo (\`Ctrl + Z\` / \`Ctrl + Y\`):** Full 30-state historical undo/redo stack for all scene mutations.

---

### 5. Visual PBR Material & Texture Studio
Open the **🎨 Material** tab in the Side Drawer:
- **Base Color:** Real-time color picker and hex input.
- **Roughness & Metalness:** Precision sliders from 0.0 to 1.0.
- **Emissive Glow:** Emissive color and intensity controls.
- **Physical Glass & Transmission:** Clearcoat (0–1), Transmission (0–1), and Index of Refraction (IOR 1.0–2.33).
- **Wireframe & Side:** Toggle wireframe per-material and switch DoubleSide / FrontSide / BackSide.

---

### 6. Rigid Body Physics & Collision Simulation
Under the **Physics & Dynamics** section in the Side Drawer:
- **Body Type:** Dynamic (gravity-affected), Static (immovable floor/wall), Kinematic.
- **Collider Geometry:** Box, Sphere, Cylinder, Hull, or Auto-fit.
- **Properties:** Mass (kg), Restitution (bounciness 0–1), Friction (0–1).
- **Simulation Control:** Click **▶ Play Physics** in the toolbar or drawer to drop bodies and test real-time physics interactions.

---

### 7. AI Procedural Generation & AST Reverse-Sync
- **AI 3D Synthesis (\`✨ AI Generate\`):** Generate procedural 3D models from natural language prompts using Gemini AI.
- **AST Reverse-Sync:** Any transformations, shape changes, or material modifications made in the 3D viewport automatically write back to clean procedural JavaScript code.
- **Floating Code Editor:** Press the code icon in the Outliner or Library to open the floating, draggable, resizable script editor.

---

### 8. Multi-Format 3D Asset Export Pipeline
Click **Export ▾** in the top toolbar to export in:
- **Binary GLB (\`.glb\`):** Standard Khronos glTF 2.0 binary asset.
- **Interactive Webpage (\`.html\`):** Standalone, self-contained HTML page with embedded Three.js viewer.
- **Procedural Script (\`.js\`):** Clean, modular Three.js JavaScript source code.
- **Scene Hierarchy (\`.json\`):** Native Three.js Object3D JSON data.

---

### 9. Complete Keyboard Shortcuts & Cheatsheet
| Shortcut | Action |
|---|---|
| \`F1\` or \`?\` | Open Help & User Guide Center |
| \`1\` / \`2\` / \`3\` | Preview / Studio / Wireframe Mode |
| \`W\` / \`E\` / \`R\` | Translate / Rotate / Scale Gizmo Mode |
| \`S\` | Toggle Grid Snapping |
| \`Escape\` | Deselect Sub-Mesh |
| \`Tab\` | Toggle Side Drawer |
| \`F\` / \`Home\` | Frame Selected Object |
| \`Shift + A\` | Open Primitive Spawner Menu |
| \`Ctrl + D\` | Duplicate Selected Mesh |
| \`Delete\` / \`Backspace\` | Delete Selected Mesh |
| \`Ctrl + Z\` / \`Ctrl + Y\` | Undo / Redo Scene Mutation |
| \`Alt + G\` / \`Alt + R\` / \`Alt + S\` | Reset Position / Rotation / Scale |
| \`Shift + G\` / \`End\` | Drop Flush to Ground Floor |
| \`Arrow Keys\` | Precision Nudge X/Z (±0.05m / ±0.25m) |
| \`Shift + ArrowUp/Down\` | Elevate / Lower Y (±0.05m) |
| \`PageUp\` / \`PageDown\` | Fast Vertical Step (±0.5m / ±1.0m) |
| \`+\` / \`-\` | Uniform Scale Up / Down |
| \`Q\` / \`E\` | Rotate Y-axis CCW / CW |
| \`Numpad 7 / 1 / 3\` | Top / Front / Right Camera View |

---
*Generated automatically by TesselForge 3D Engine for VS Code.*
`;
                    const folders = vscode.workspace.workspaceFolders;
                    if (folders && folders.length > 0) {
                        const rootUri = folders[0].uri;
                        const assetsDirUri = vscode.Uri.joinPath(rootUri, '3d-assets');
                        try {
                            await vscode.workspace.fs.createDirectory(assetsDirUri);
                        } catch { /* ignore */ }
                        const manualUri = vscode.Uri.joinPath(assetsDirUri, 'TESSELFORGE_USER_MANUAL.md');
                        await vscode.workspace.fs.writeFile(manualUri, Buffer.from(manualContent, 'utf8'));

                        vscode.window.showInformationMessage(
                            'TesselForge User Manual created at 3d-assets/TESSELFORGE_USER_MANUAL.md',
                            'Open User Manual'
                        ).then(selection => {
                            if (selection === 'Open User Manual' && typeof vscode.workspace.openTextDocument === 'function') {
                                vscode.workspace.openTextDocument(manualUri).then(doc => {
                                    if (typeof vscode.window.showTextDocument === 'function') {
                                        vscode.window.showTextDocument(doc);
                                    }
                                });
                            }
                        });

                        await this.postMessage({
                            type: 'userManualGenerated',
                            success: true,
                            filePath: manualUri.fsPath
                        });
                    } else {
                        const chosenUri = await vscode.window.showSaveDialog({
                            defaultUri: vscode.Uri.file('TESSELFORGE_USER_MANUAL.md'),
                            filters: { 'Markdown Documents': ['md'] },
                            saveLabel: 'Save User Manual'
                        });
                        if (chosenUri) {
                            await vscode.workspace.fs.writeFile(chosenUri, Buffer.from(manualContent, 'utf8'));
                            vscode.window.showInformationMessage(`User Manual saved: ${path.basename(chosenUri.fsPath)}`);
                            await this.postMessage({
                                type: 'userManualGenerated',
                                success: true,
                                filePath: chosenUri.fsPath
                            });
                        }
                    }
                } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : String(err);
                    Logger.error(`Failed to generate User Manual: ${msg}`);
                    vscode.window.showErrorMessage(`Failed to generate User Manual: ${msg}`);
                    await this.postMessage({
                        type: 'userManualGenerated',
                        success: false,
                        filePath: '',
                        error: msg
                    });
                }
                break;
            }
            case 'codeExecuted': {
                if (!message.success && message.error) {
                    Logger.warn(`Procedural code execution reported error: ${message.error}`);
                } else {
                    Logger.debug('Procedural code executed successfully in viewport.');
                }
                break;
            }
            case 'codeError': {
                const errText = message.error || message.message || 'Unknown procedural code error';
                Logger.warn(`Viewport procedural code error: ${errText}`);
                break;
            }
            case 'meshSelected': {
                Logger.debug(`Viewport mesh selected: ${message.meshName}`);
                break;
            }
            case 'requestSettings': {
                const cfg = this.configManager?.getConfig();
                await this.postMessage({
                    type: 'settingsLoaded',
                    runtime: 'extension',
                    settings: {
                        geminiApiKey: cfg?.geminiApiKey ?? '',
                        geminiModel: cfg?.geminiModel ?? 'gemini-2.5-flash',
                        huggingFaceToken: cfg?.huggingFaceToken ?? '',
                        huggingFaceEndpoint: cfg?.huggingFaceEndpoint ?? 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1',
                        autoOptimize: cfg?.autoOptimize ?? true,
                        dracoCompression: cfg?.dracoCompression ?? true,
                        textureFormat: cfg?.textureFormat ?? 'webp',
                        maxPayloadMB: cfg?.maxPayloadMB ?? 5,
                        customProviders: cfg?.customProviders ?? []
                    }
                });
                break;
            }
            case 'saveSettings': {
                try {
                    if (!this.configManager) {
                        await this.postMessage({ type: 'settingsSaved', success: false, error: 'Configuration manager unavailable.' });
                        break;
                    }
                    const s = message.settings || {};
                    if (typeof s.geminiApiKey === 'string') await this.configManager.updateConfig('geminiApiKey', s.geminiApiKey, vscode.ConfigurationTarget.Global);
                    if (typeof s.geminiModel === 'string') await this.configManager.updateConfig('geminiModel', s.geminiModel, vscode.ConfigurationTarget.Global);
                    if (typeof s.huggingFaceToken === 'string') await this.configManager.updateConfig('huggingFaceToken', s.huggingFaceToken, vscode.ConfigurationTarget.Global);
                    if (typeof s.huggingFaceEndpoint === 'string' && s.huggingFaceEndpoint.trim()) await this.configManager.updateConfig('huggingFaceEndpoint', s.huggingFaceEndpoint.trim(), vscode.ConfigurationTarget.Global);
                    if (typeof s.autoOptimize === 'boolean') await this.configManager.updateConfig('autoOptimize', s.autoOptimize, vscode.ConfigurationTarget.Global);
                    if (typeof s.dracoCompression === 'boolean') await this.configManager.updateConfig('dracoCompression', s.dracoCompression, vscode.ConfigurationTarget.Global);
                    if (s.textureFormat === 'webp' || s.textureFormat === 'png' || s.textureFormat === 'jpeg') {
                        await this.configManager.updateConfig('textureFormat', s.textureFormat, vscode.ConfigurationTarget.Global);
                    }
                    if (typeof s.maxPayloadMB === 'number' && !Number.isNaN(s.maxPayloadMB)) {
                        await this.configManager.updateConfig('maxPayloadMB', s.maxPayloadMB, vscode.ConfigurationTarget.Global);
                    }
                    if (Array.isArray(s.customProviders)) {
                        await this.configManager.updateConfig('customProviders', s.customProviders as any, vscode.ConfigurationTarget.Global);
                    }
                    await this.postMessage({ type: 'settingsSaved', success: true });
                } catch (err: unknown) {
                    const msg = err instanceof Error ? err.message : String(err);
                    await this.postMessage({ type: 'settingsSaved', success: false, error: msg });
                }
                break;
            }
            case 'testProvider': {
                const provider = message.provider || {};
                const start = Date.now();
                const controller = new AbortController();
                const timer = setTimeout(() => controller.abort(), 8000);
                try {
                    const proto = typeof provider.protocol === 'string' ? provider.protocol : 'openai-compat';
                    const headers: Record<string, string> = {};
                    if (typeof provider.apiKey === 'string' && provider.apiKey) {
                        headers['Authorization'] = `Bearer ${provider.apiKey}`;
                    }
                    let url = typeof provider.baseUrl === 'string' ? provider.baseUrl.trim() : '';
                    if (proto === 'gemini') {
                        const key = typeof provider.apiKey === 'string' ? provider.apiKey : '';
                        if (!key) {
                            await this.postMessage({ type: 'providerTestResult', providerId: String(provider.id || ''), ok: false, message: 'Missing Gemini API key.' });
                            break;
                        }
                        url = `${(url || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/$/, '')}/models?key=${encodeURIComponent(key)}`;
                    } else if (proto === 'openai-compat') {
                        if (!url) {
                            await this.postMessage({ type: 'providerTestResult', providerId: String(provider.id || ''), ok: false, message: 'Missing Base URL.' });
                            break;
                        }
                        url = `${url.replace(/\/$/, '')}/models`;
                    } else if (proto === 'huggingface' && !url && typeof provider.model === 'string' && provider.model) {
                        url = `https://api-inference.huggingface.co/models/${provider.model}`;
                    }
                    if (!url) {
                        await this.postMessage({ type: 'providerTestResult', providerId: String(provider.id || ''), ok: false, message: 'Missing endpoint URL.' });
                        break;
                    }
                    const resp = await fetch(url, { method: 'GET', headers, signal: controller.signal });
                    await this.postMessage({
                        type: 'providerTestResult',
                        providerId: String(provider.id || ''),
                        ok: resp.status < 500,
                        status: resp.status,
                        latencyMs: Date.now() - start,
                        message: resp.ok ? 'Connected' : `HTTP ${resp.status}`
                    });
                } catch (err: unknown) {
                    await this.postMessage({
                        type: 'providerTestResult',
                        providerId: String(provider.id || ''),
                        ok: false,
                        latencyMs: Date.now() - start,
                        message: err instanceof Error ? err.message : String(err)
                    });
                } finally {
                    clearTimeout(timer);
                }
                break;
            }
            case 'openExternalSettings': {
                await vscode.commands.executeCommand('workbench.action.openSettings', 'tesselforge');
                break;
            }
        }
    }

    private async callOpenAiCompat(provider: Record<string, unknown>, prompt: string): Promise<string> {
        const baseUrl = (typeof provider.baseUrl === 'string' && provider.baseUrl.trim() ? provider.baseUrl.trim() : 'http://localhost:11434/v1').replace(/\/$/, '');
        const url = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (typeof provider.apiKey === 'string' && provider.apiKey) {
            headers['Authorization'] = `Bearer ${provider.apiKey}`;
        }
        const systemPrompt = [
            'You are an expert 3D artist and Three.js programmer.',
            'Respond with ONLY a ```javascript ... ``` block defining function createModel(THREE) returning a THREE.Group centered at (0,0,0) resting on y=0.'
        ].join('\n');
        const resp = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify({
                model: typeof provider.model === 'string' && provider.model ? provider.model : 'qwen2.5-coder:7b',
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: prompt }
                ],
                temperature: 0.4
            })
        });
        if (!resp.ok) {
            const errBody = await resp.text();
            throw new Error(`OpenAI-Compat HTTP ${resp.status}: ${errBody.slice(0, 240)}`);
        }
        const data = await resp.json() as any;
        const text: string = data?.choices?.[0]?.message?.content || '';
        const fenced = text.match(/```(?:javascript|js)?\s*\n?([\s\S]*?)```/);
        const raw = fenced ? fenced[1].trim() : text.trim();
        if (!raw) throw new Error('Provider returned an empty 3D script.');
        return /function\s+createModel\s*\(/.test(raw)
            ? raw
            : `function createModel(THREE) {\n${raw}\nif (typeof group !== 'undefined') return group;\nreturn null;\n}`;
    }

    private async callCustomMeshHttp(provider: Record<string, unknown>, prompt: string): Promise<Uint8Array> {
        const url = typeof provider.baseUrl === 'string' ? provider.baseUrl.trim() : '';
        if (!url) throw new Error('Custom mesh endpoint URL is empty.');
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (typeof provider.apiKey === 'string' && provider.apiKey) {
            headers['Authorization'] = `Bearer ${provider.apiKey}`;
        }
        const resp = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify({ prompt, model: typeof provider.model === 'string' ? provider.model : '' })
        });
        if (!resp.ok) {
            const errBody = await resp.text();
            throw new Error(`Mesh HTTP ${resp.status}: ${errBody.slice(0, 240)}`);
        }
        const ct = (resp.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json')) {
            const json = await resp.json() as any;
            if (json.glbBase64) return new Uint8Array(Buffer.from(json.glbBase64, 'base64'));
            if (json.url) {
                const glbResp = await fetch(json.url);
                if (!glbResp.ok) throw new Error(`Failed to fetch GLB: ${glbResp.status}`);
                return new Uint8Array(await glbResp.arrayBuffer());
            }
            throw new Error('Custom Mesh JSON response must contain "glbBase64" or "url".');
        }
        return new Uint8Array(await resp.arrayBuffer());
    }

    /**
     * Generates a cryptographically secure random nonce
     */
    public static getNonce(): string {
        try {
            return crypto.randomBytes(16).toString('hex');
        } catch {
            let text = '';
            const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
            for (let i = 0; i < 32; i++) {
                text += possible.charAt(Math.floor(Math.random() * possible.length));
            }
            return text;
        }
    }

    /**
     * Constructs the webview HTML with Content Security Policy and Webview URIs
     */
    private getWebviewHtml(webview: vscode.Webview): string {
        const nonce = ViewportPanel.getNonce();

        // URIs for styles and scripts
        const cssUri = webview.asWebviewUri(
            vscode.Uri.joinPath(this.extensionUri, 'media', 'viewport', 'viewport.css')
        );
        const lucideUri = webview.asWebviewUri(
            vscode.Uri.joinPath(this.extensionUri, 'media', 'viewport', 'lucide.min.js')
        );
        const threeJsUri = webview.asWebviewUri(
            vscode.Uri.joinPath(this.extensionUri, 'media', 'viewport', 'three.bundle.js')
        );
        const jsUri = webview.asWebviewUri(
            vscode.Uri.joinPath(this.extensionUri, 'media', 'viewport', 'viewport.js')
        );

        // Strict CSP Policy
        const cspPolicy = [
            `default-src 'none'`,
            `img-src ${webview.cspSource} blob: data: https:`,
            `style-src ${webview.cspSource} 'unsafe-inline'`,
            `script-src 'nonce-${nonce}' ${webview.cspSource} 'unsafe-eval' https:`,
            `connect-src ${webview.cspSource} blob: data: https:`,
            `font-src ${webview.cspSource} data: https:`
        ].join('; ');

        // Try reading external index.html template
        const htmlTemplatePath = path.join(this.extensionUri.fsPath, 'media', 'viewport', 'index.html');
        if (fs.existsSync(htmlTemplatePath)) {
            try {
                let html = fs.readFileSync(htmlTemplatePath, 'utf8');
                html = html.replace(/\{\{CSP_POLICY\}\}/g, cspPolicy);
                html = html.replace(/\{\{CSS_URI\}\}/g, cssUri.toString());
                html = html.replace(/\{\{LUCIDE_URI\}\}/g, lucideUri.toString());
                html = html.replace(/\{\{THREE_JS_URI\}\}/g, threeJsUri.toString());
                html = html.replace(/\{\{JS_URI\}\}/g, jsUri.toString());
                html = html.replace(/\{\{NONCE\}\}/g, nonce);
                return html;
            } catch (err) {
                Logger.warn('Failed to read index.html template, falling back to embedded HTML:', err);
            }
        }

        // Embedded fallback HTML
        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="${cspPolicy}">
    <title>TesselForge 3D Viewport</title>
    <link rel="stylesheet" href="${cssUri}">
</head>
<body>
    <div id="viewport-root" class="viewport-container">
        <canvas id="viewport-canvas"></canvas>
        <header id="viewport-toolbar" class="glass-panel toolbar">
            <div class="brand-group">
                <div class="brand-logo">🔷</div>
                <div class="brand-text">
                    <span class="brand-name">TesselForge</span>
                    <span class="brand-badge">3D Studio</span>
                </div>
            </div>
            <div class="toolbar-divider"></div>
            <div class="tool-actions">
                <button id="btn-wireframe" class="btn btn-icon" title="Toggle Wireframe Mode">🕸️ Wireframe</button>
                <button id="btn-reset-camera" class="btn btn-icon" title="Reset Camera">🎯 Fit</button>
                <button id="btn-grid" class="btn btn-icon active" title="Toggle Grid">📐 Grid</button>
                <button id="btn-axes" class="btn btn-icon active" title="Toggle Axes">🧭 Axes</button>
                <button id="btn-auto-rotate" class="btn btn-icon" title="Toggle Turntable">🔄 Rotate</button>
                <button id="btn-export" class="btn btn-icon" title="Export GLB">💾 Export</button>
            </div>
            <div class="toolbar-spacer"></div>
            <div class="action-group">
                <button id="btn-open-generate" class="btn btn-primary">✨ AI Generate...</button>
            </div>
        </header>
        <aside id="inspector-hud" class="glass-panel inspector-card">
            <div class="inspector-header">
                <span>📊 Live Inspector</span>
                <button id="btn-toggle-hud" class="btn-minimize">_</button>
            </div>
            <div id="inspector-content" class="inspector-body">
                <div class="metric-row"><span>Triangles:</span><span id="metric-triangles" class="font-mono">0</span></div>
                <div class="metric-row"><span>Vertices:</span><span id="metric-vertices" class="font-mono">0</span></div>
                <div class="metric-row"><span>Meshes:</span><span id="metric-meshes" class="font-mono">0</span></div>
                <div class="metric-row"><span>Textures:</span><span id="metric-textures" class="font-mono">0</span></div>
                <div class="metric-row"><span>Dimensions:</span><span id="metric-dimensions" class="font-mono">0.00 × 0.00 × 0.00 m</span></div>
                <div class="metric-row metric-highlight"><span>Est. Size:</span><span id="metric-filesize" class="metric-badge">0 KB</span></div>
            </div>
        </aside>
    </div>
    <script nonce="${nonce}" src="${lucideUri}"></script>
    <script nonce="${nonce}" src="${threeJsUri}"></script>
    <script nonce="${nonce}" src="${jsUri}"></script>
</body>
</html>`;
    }
}
