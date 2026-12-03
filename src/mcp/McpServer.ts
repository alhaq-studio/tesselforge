import * as vscode from 'vscode';
import { AssetStorage } from '../storage/AssetStorage';
import { ConfigManager } from '../config/ConfigManager';
import { ViewportPanel } from '../panels/ViewportPanel';
import { Logger } from '../core/Logger';
import { ProjectContextManager } from '../pipeline/ProjectContextManager';
import { TESSELFORGE_MCP_TOOLS } from './tools';
import {
    McpToolDefinition,
    McpGenerate3dInput,
    McpOptimize3dInput,
    McpPreview3dInput,
    McpListAssetsInput
} from './types';

export class McpServer {
    private isRunning = false;

    constructor(
        private readonly assetStorage: AssetStorage,
        private readonly configManager: ConfigManager,
        private readonly extensionUri?: vscode.Uri
    ) {}

    public async start(): Promise<void> {
        this.isRunning = true;
        Logger.info(
            'TesselForge MCP Server started. Available tools: ' +
            TESSELFORGE_MCP_TOOLS.map(t => t.name).join(', ')
        );
    }

    public stop(): void {
        this.isRunning = false;
        Logger.info('TesselForge MCP Server stopped.');
    }

    public getTools(): McpToolDefinition[] {
        return TESSELFORGE_MCP_TOOLS;
    }

    public async executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
        if (!this.isRunning) {
            throw new Error('TesselForge MCP Server is not running.');
        }

        Logger.info(`MCP executing tool: ${name}`, args);

        switch (name) {
            case 'tesselforge_generate_3d':
                return this.handleGenerate3d(args as unknown as McpGenerate3dInput);
            case 'tesselforge_refine_3d':
                return this.handleRefine3d(args as unknown as import('./types').McpRefine3dInput);
            case 'tesselforge_export_3d':
                return this.handleExport3d(args as unknown as import('./types').McpExport3dInput);
            case 'tesselforge_optimize_3d':
                return this.handleOptimize3d(args as unknown as McpOptimize3dInput);
            case 'tesselforge_preview_3d':
                return this.handlePreview3d(args as unknown as McpPreview3dInput);
            case 'tesselforge_list_assets':
                return this.handleListAssets(args as unknown as McpListAssetsInput);
            case 'tesselforge_project_context':
                return this.handleProjectContext(args);
            default:
                throw new Error(`Unknown TesselForge MCP Tool: "${name}"`);
        }
    }

    private async handleGenerate3d(args: McpGenerate3dInput): Promise<Record<string, unknown>> {
        if (!args.prompt || typeof args.prompt !== 'string' || args.prompt.trim().length === 0) {
            throw new Error('Invalid parameter: "prompt" is required and cannot be empty.');
        }

        const prompt = args.prompt.trim();
        const pipeline = args.pipeline || 'gemini';
        if (pipeline !== 'gemini' && pipeline !== 'huggingface') {
            throw new Error(`Invalid parameter: "pipeline" must be "gemini" or "huggingface", received "${pipeline}".`);
        }
        const filename = args.filename || await this.assetStorage.generateUniqueFilename(prompt, 'glb');

        Logger.info(`MCP [tesselforge_generate_3d]: Pipeline=${pipeline}, Prompt="${prompt}"`);

        // If extensionUri is available, reveal the viewport for the agent
        if (this.extensionUri) {
            const panel = ViewportPanel.render(this.extensionUri, this.assetStorage, this.configManager);
            await panel.triggerGeneration({
                prompt,
                mode: pipeline,
                endpoint: args.model
            });
        }

        return {
            success: true,
            status: 'initiated',
            pipeline,
            filename,
            prompt,
            autoOptimize: args.optimize ?? this.configManager.autoOptimize
        };
    }

    private async handleOptimize3d(args: McpOptimize3dInput): Promise<Record<string, unknown>> {
        if (!args.inputPath || typeof args.inputPath !== 'string') {
            throw new Error('Invalid parameter: "inputPath" is required.');
        }

        const inputUri = this.assetStorage.resolveAssetUri(args.inputPath);
        const rawData = await vscode.workspace.fs.readFile(inputUri);
        const originalBytes = rawData.byteLength;

        let optimizedData = rawData;
        let dracoApplied = false;

        try {
            const optModule = await import('../optimization/OptimizationEngine').catch(() => null);
            if (optModule && typeof optModule.optimizeGlb === 'function') {
                const optResult = await optModule.optimizeGlb(rawData, {
                    enableDraco: args.draco ?? this.configManager.dracoCompression,
                    textureFormat: args.textureFormat ?? this.configManager.textureFormat,
                    maxTextureSize: args.maxTextureSize ?? 1024,
                    maxPayloadMB: this.configManager.maxPayloadMB
                });
                if (optResult.success && optResult.optimizedGlb) {
                    optimizedData = optResult.optimizedGlb;
                    dracoApplied = optResult.stats?.dracoApplied ?? true;
                }
            }
        } catch (err: unknown) {
            Logger.warn('MCP optimization engine invocation warning', err);
        }

        let outputUri = inputUri;
        if (args.outputPath) {
            outputUri = this.assetStorage.resolveAssetUri(args.outputPath);
        }

        await vscode.workspace.fs.writeFile(outputUri, optimizedData);
        const optimizedBytes = optimizedData.byteLength;
        const reductionPercent = originalBytes > 0
            ? Math.max(0, Math.round(((originalBytes - optimizedBytes) / originalBytes) * 100))
            : 0;

        return {
            success: true,
            inputPath: vscode.workspace.asRelativePath(inputUri),
            outputPath: vscode.workspace.asRelativePath(outputUri),
            originalSizeBytes: originalBytes,
            optimizedSizeBytes: optimizedBytes,
            reductionPercent,
            dracoApplied,
            underBudget: optimizedBytes <= (this.configManager.maxPayloadMB * 1024 * 1024)
        };
    }

    private async handleRefine3d(args: import('./types').McpRefine3dInput): Promise<Record<string, unknown>> {
        if (!args.prompt || typeof args.prompt !== 'string' || args.prompt.trim().length === 0) {
            throw new Error('Invalid parameter: "prompt" is required and cannot be empty.');
        }

        let originalCode = args.originalCode || '';
        if (!originalCode && args.assetPath) {
            const assetUri = this.assetStorage.resolveAssetUri(args.assetPath);
            const rawBytes = await vscode.workspace.fs.readFile(assetUri);
            originalCode = new TextDecoder().decode(rawBytes);
        }

        const apiKey = this.configManager.geminiApiKey;
        const modelName = args.model || this.configManager.geminiModel || 'gemini-3.7-flash';

        const { refineWithGemini } = await import('../pipeline/GeminiPipeline');
        const result = await refineWithGemini({
            originalCode,
            refinementPrompt: args.prompt.trim(),
            apiKey,
            modelName
        });

        if (!result.success || !result.code) {
            throw new Error(result.error || 'Failed to refine 3D model with Gemini.');
        }

        if (this.extensionUri && ViewportPanel.currentPanel) {
            await ViewportPanel.currentPanel.postMessage({
                type: 'refineCompleted',
                code: result.code,
                prompt: args.prompt.trim(),
                modelName: 'Refined 3D Asset'
            });
        }

        return {
            success: true,
            status: 'refined',
            prompt: args.prompt.trim(),
            model: modelName,
            refinedCode: result.code
        };
    }

    private async handleExport3d(args: import('./types').McpExport3dInput): Promise<Record<string, unknown>> {
        const validFormats = ['glb', 'gltf', 'obj', 'stl', 'ply', 'usdz', 'html', 'js', 'json'];
        if (!args.format || !validFormats.includes(args.format)) {
            throw new Error(`Invalid parameter: "format" must be one of: ${validFormats.join(', ')}`);
        }

        if (this.extensionUri && ViewportPanel.currentPanel) {
            await ViewportPanel.currentPanel.exportModel(args.format);
        }

        return {
            success: true,
            format: args.format,
            status: 'export_triggered'
        };
    }

    private async handlePreview3d(args: McpPreview3dInput): Promise<Record<string, unknown>> {
        if (!args.filePath || typeof args.filePath !== 'string') {
            throw new Error('Invalid parameter: "filePath" is required.');
        }

        const fileUri = this.assetStorage.resolveAssetUri(args.filePath);
        if (this.extensionUri) {
            const panel = ViewportPanel.render(this.extensionUri, this.assetStorage, this.configManager);
            await panel.loadModelFromUri(fileUri);
        }

        return {
            success: true,
            filePath: vscode.workspace.asRelativePath(fileUri),
            status: 'rendered_in_viewport'
        };
    }

    private async handleListAssets(args: McpListAssetsInput): Promise<Record<string, unknown>> {
        const assets = await this.assetStorage.listAssets(args.directory);
        return {
            success: true,
            count: assets.length,
            assets: assets.map(a => ({
                name: a.name,
                relativePath: a.relativePath,
                sizeBytes: a.sizeBytes,
                sizeFormatted: `${(a.sizeBytes / 1024).toFixed(1)} KB`,
                modifiedTime: new Date(a.modifiedTimeMs).toISOString(),
                extension: a.extension
            }))
        };
    }

    private async handleProjectContext(args: Record<string, unknown>): Promise<Record<string, unknown>> {
        const assetsDir = (await this.assetStorage.getAssetsDirectoryUri()).fsPath;
        const manager = new ProjectContextManager(assetsDir);
        const action = typeof args.action === 'string' ? args.action : 'list';
        const projectId = typeof args.projectId === 'string' ? args.projectId : undefined;

        switch (action) {
            case 'create': {
                const name = typeof args.name === 'string' ? args.name.trim() : '';
                if (!name) {
                    throw new Error('Invalid parameter: "name" is required when action is "create".');
                }
                const created = manager.createProject({
                    name,
                    mode: args.mode === 'world' ? 'world' : 'model',
                    stylePreset: typeof args.stylePreset === 'string' ? args.stylePreset : undefined,
                    description: typeof args.description === 'string' ? args.description : undefined
                });
                return { success: true, project: manager.toSummary(created), ...manager.listProjects() };
            }
            case 'activate': {
                if (!projectId) {
                    throw new Error('Invalid parameter: "projectId" is required when action is "activate".');
                }
                const activated = manager.setActiveProject(projectId);
                if (!activated) {
                    throw new Error(`Project not found: ${projectId}`);
                }
                return { success: true, project: manager.toSummary(activated), ...manager.listProjects() };
            }
            case 'reset': {
                const targetId = projectId || manager.listProjects().activeProjectId;
                const reset = manager.resetProjectContext(targetId);
                if (!reset) {
                    throw new Error(`Project not found: ${targetId}`);
                }
                return { success: true, reset: true, project: manager.toSummary(reset) };
            }
            case 'get': {
                const project = manager.getProject(projectId);
                return {
                    success: true,
                    project: {
                        ...manager.toSummary(project),
                        assets: project.assets,
                        historyCount: project.history.length
                    }
                };
            }
            case 'list':
            default:
                return { success: true, ...manager.listProjects() };
        }
    }
}
