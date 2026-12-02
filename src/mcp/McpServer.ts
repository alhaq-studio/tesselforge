import * as vscode from 'vscode';
import { AssetStorage } from '../storage/AssetStorage';
import { ConfigManager } from '../config/ConfigManager';
import { ViewportPanel } from '../panels/ViewportPanel';
import { Logger } from '../core/Logger';
import { SYNTHOMESH_MCP_TOOLS } from './tools';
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
            'SynthoMesh MCP Server started. Available tools: ' +
            SYNTHOMESH_MCP_TOOLS.map(t => t.name).join(', ')
        );
    }

    public stop(): void {
        this.isRunning = false;
        Logger.info('SynthoMesh MCP Server stopped.');
    }

    public getTools(): McpToolDefinition[] {
        return SYNTHOMESH_MCP_TOOLS;
    }

    public async executeTool(name: string, args: Record<string, unknown>): Promise<unknown> {
        if (!this.isRunning) {
            throw new Error('SynthoMesh MCP Server is not running.');
        }

        Logger.info(`MCP executing tool: ${name}`, args);

        switch (name) {
            case 'synthomesh_generate_3d':
                return this.handleGenerate3d(args as unknown as McpGenerate3dInput);
            case 'synthomesh_optimize_3d':
                return this.handleOptimize3d(args as unknown as McpOptimize3dInput);
            case 'synthomesh_preview_3d':
                return this.handlePreview3d(args as unknown as McpPreview3dInput);
            case 'synthomesh_list_assets':
                return this.handleListAssets(args as unknown as McpListAssetsInput);
            default:
                throw new Error(`Unknown SynthoMesh MCP Tool: "${name}"`);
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

        Logger.info(`MCP [synthomesh_generate_3d]: Pipeline=${pipeline}, Prompt="${prompt}"`);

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
}
