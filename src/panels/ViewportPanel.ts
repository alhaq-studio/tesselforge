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
    public static currentPanel: ViewportPanel | undefined;
    public static readonly viewType = 'synthomesh.viewport';

    private readonly panel: vscode.WebviewPanel;
    private readonly extensionUri: vscode.Uri;
    private disposables: vscode.Disposable[] = [];
    public assetStorage?: AssetStorage;
    public configManager?: ConfigManager;

    private constructor(
        panel: vscode.WebviewPanel,
        extensionUri: vscode.Uri,
        assetStorage?: AssetStorage,
        configManager?: ConfigManager
    ) {
        this.panel = panel;
        this.extensionUri = extensionUri;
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
     * Renders or reveals the singleton ViewportPanel instance
     */
    public static render(
        extensionUri: vscode.Uri,
        assetStorage?: AssetStorage,
        configManager?: ConfigManager
    ): ViewportPanel {
        const column = vscode.window.activeTextEditor
            ? vscode.ViewColumn.Beside
            : vscode.ViewColumn.One;

        if (ViewportPanel.currentPanel) {
            ViewportPanel.currentPanel.panel.reveal(column);
            if (assetStorage) ViewportPanel.currentPanel.assetStorage = assetStorage;
            if (configManager) ViewportPanel.currentPanel.configManager = configManager;
            return ViewportPanel.currentPanel;
        }

        const panel = vscode.window.createWebviewPanel(
            ViewportPanel.viewType,
            'SynthoMesh 3D Viewport',
            column,
            {
                enableScripts: true,
                retainContextWhenHidden: true,
                localResourceRoots: [
                    vscode.Uri.joinPath(extensionUri, 'media'),
                    vscode.Uri.joinPath(extensionUri, 'dist')
                ]
            }
        );

        ViewportPanel.currentPanel = new ViewportPanel(panel, extensionUri, assetStorage, configManager);
        return ViewportPanel.currentPanel;
    }

    /**
     * Alias for render method for standardized creation
     */
    public static createOrShow(
        extensionUri: vscode.Uri,
        assetStorage?: AssetStorage,
        configManager?: ConfigManager
    ): ViewportPanel {
        return ViewportPanel.render(extensionUri, assetStorage, configManager);
    }

    /**
     * Revives a deserialized webview panel
     */
    public static revive(
        panel: vscode.WebviewPanel,
        extensionUri: vscode.Uri,
        _state?: unknown,
        assetStorage?: AssetStorage,
        configManager?: ConfigManager
    ): ViewportPanel {
        ViewportPanel.currentPanel = new ViewportPanel(panel, extensionUri, assetStorage, configManager);
        return ViewportPanel.currentPanel;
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
    public async exportModel(format: 'glb' | 'gltf' = 'glb'): Promise<void> {
        await this.postMessage({ type: 'exportModel', format });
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
    }): Promise<void> {
        Logger.info(`Triggering 3D generation: mode=${params.mode}, prompt="${params.prompt}"`);

        if (!this.configManager) {
            await this.showError('Configuration manager not available.');
            return;
        }

        await this.showLoading(
            `Generating 3D model with ${params.mode === 'gemini' ? 'Gemini AI' : 'HuggingFace'}...`
        );

        try {
            if (params.mode === 'gemini') {
                // ─── Mode A: Procedural Code via Gemini ───
                const result = await generateWithGemini({
                    prompt: params.prompt,
                    apiKey: this.configManager.geminiApiKey,
                    modelName: this.configManager.geminiModel,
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
                const result = await generateWithHuggingFace({
                    prompt: params.prompt,
                    token: this.configManager.huggingFaceToken,
                    endpoint: params.endpoint || this.configManager.huggingFaceEndpoint,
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
                break;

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
                const glbBase64 = (message as any).glbBase64 || ((message as any).payload && (message as any).payload.glbBase64);
                if (glbBase64 && this.assetStorage) {
                    try {
                        const buffer = new Uint8Array(Buffer.from(glbBase64, 'base64'));
                        const suggestedName = (message as any).fileName || (message as any).suggestedName || 'exported_model.glb';
                        const result = await this.assetStorage.saveAsset(buffer, suggestedName);
                        vscode.window.showInformationMessage(`Exported 3D asset saved: ${result.fileUri.fsPath}`);
                    } catch (e: unknown) {
                        const msg = e instanceof Error ? e.message : String(e);
                        Logger.error(`Failed to save exported asset: ${msg}`);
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

                await this.triggerGeneration({
                    prompt: prompt || '3D asset',
                    mode: resolvedMode,
                    endpoint
                });
                break;
            }

            case 'requestOptimize': {
                if (message.glbBase64 && message.fileName) {
                    await vscode.commands.executeCommand('synthomesh.optimizeModel', {
                        glbBase64: message.glbBase64,
                        fileName: message.fileName
                    });
                }
                break;
            }
        }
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
        const jsUri = webview.asWebviewUri(
            vscode.Uri.joinPath(this.extensionUri, 'media', 'viewport', 'viewport.js')
        );

        // Strict CSP Policy
        const cspPolicy = [
            `default-src 'none'`,
            `img-src ${webview.cspSource} blob: data: https:`,
            `style-src ${webview.cspSource} 'unsafe-inline'`,
            `script-src 'nonce-${nonce}' ${webview.cspSource} 'unsafe-eval'`,
            `connect-src ${webview.cspSource} blob: data: https:`,
            `font-src ${webview.cspSource}`
        ].join('; ');

        // Try reading external index.html template
        const htmlTemplatePath = path.join(this.extensionUri.fsPath, 'media', 'viewport', 'index.html');
        if (fs.existsSync(htmlTemplatePath)) {
            try {
                let html = fs.readFileSync(htmlTemplatePath, 'utf8');
                html = html.replace(/\{\{CSP_POLICY\}\}/g, cspPolicy);
                html = html.replace(/\{\{CSS_URI\}\}/g, cssUri.toString());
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
    <title>SynthoMesh 3D Viewport</title>
    <link rel="stylesheet" href="${cssUri}">
</head>
<body>
    <div id="viewport-root" class="viewport-container">
        <canvas id="viewport-canvas"></canvas>
        <header id="viewport-toolbar" class="glass-panel toolbar">
            <div class="brand-group">
                <div class="brand-logo">🔷</div>
                <div class="brand-text">
                    <span class="brand-name">SynthoMesh</span>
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
    <script nonce="${nonce}" src="${jsUri}"></script>
</body>
</html>`;
    }

    /**
     * Disposes panel resources and clears the singleton instance
     */
    public dispose(): void {
        ViewportPanel.currentPanel = undefined;
        this.panel.dispose();
        while (this.disposables.length) {
            const disposable = this.disposables.pop();
            if (disposable) {
                disposable.dispose();
            }
        }
    }
}
