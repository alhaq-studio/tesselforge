import * as vscode from 'vscode';
import { AssetStorage, AssetInfo } from '../storage/AssetStorage';
import { ConfigManager } from '../config/ConfigManager';
import { ViewportPanel } from '../panels/ViewportPanel';
import { Logger } from '../core/Logger';

export function registerChatParticipant(
    context: vscode.ExtensionContext,
    assetStorage: AssetStorage,
    configManager: ConfigManager
): void {
    if (!('chat' in vscode) || typeof (vscode as any).chat?.createChatParticipant !== 'function') {
        Logger.info('Chat participant API is not available in current host environment.');
        return;
    }

    try {
        const participant = (vscode as any).chat.createChatParticipant(
            'synthomesh',
            async (
                request: any,
                chatContext: any,
                response: any,
                token: vscode.CancellationToken
            ) => {
                Logger.info(`Chat participant received command: "${request.command}", prompt: "${request.prompt}"`);

                const command = request.command;
                const userPrompt = (request.prompt || '').trim();

                switch (command) {
                    case 'generate':
                        await handleChatGenerate(userPrompt, response, context, assetStorage, configManager, token);
                        break;
                    case 'optimize':
                        await handleChatOptimize(userPrompt, response, assetStorage, configManager, token);
                        break;
                    case 'preview':
                        await handleChatPreview(userPrompt, response, context, assetStorage, configManager);
                        break;
                    case 'help':
                    default:
                        handleChatHelp(response);
                        break;
                }
            }
        );

        participant.iconPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'icon.png');
        context.subscriptions.push(participant);
        Logger.info('Registered @synthomesh chat participant.');
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        Logger.warn(`Failed to register chat participant: ${errorMsg}`);
    }
}

async function handleChatGenerate(
    prompt: string,
    response: any,
    context: vscode.ExtensionContext,
    assetStorage: AssetStorage,
    configManager: ConfigManager,
    _token: vscode.CancellationToken
): Promise<void> {
    if (!prompt) {
        response.markdown('Please specify a description of the 3D model to generate.\n\n*Example*: `@synthomesh /generate a low-poly medieval wooden crate with iron corner brackets`');
        return;
    }

    response.markdown(`🎨 **SynthoMesh 3D Generation Initiated**\n\nPrompt: _"${prompt}"_\n\nOpening 3D Viewport to render parametric Three.js geometry...`);
    
    try {
        const panel = ViewportPanel.render(context.extensionUri, assetStorage, configManager);
        await panel.triggerGeneration({
            prompt,
            mode: 'gemini'
        });
        response.markdown(`\n\n✅ 3D Viewport launched! The model will be automatically optimized with Draco & WebP and saved to \`${configManager.assetsDirectory}/\`.`);
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        response.markdown(`\n\n❌ **Generation Error**: ${errorMsg}`);
    }
}

async function handleChatOptimize(
    filePath: string,
    response: any,
    assetStorage: AssetStorage,
    configManager: ConfigManager,
    _token: vscode.CancellationToken
): Promise<void> {
    response.markdown('⚙️ **SynthoMesh Web Optimization**\n\nAnalyzing model geometry, applying Draco compression, and transcoding textures to WebP...');
    
    try {
        const assets = await assetStorage.listAssets();
        if (assets.length === 0) {
            response.markdown('\n\n⚠️ No 3D assets found in the workspace assets directory. Generate or import a `.glb` model first.');
            return;
        }

        let targetAsset: AssetInfo | undefined;
        if (filePath) {
            targetAsset = assets.find(a => a.relativePath.includes(filePath) || a.name.includes(filePath));
            if (!targetAsset) {
                response.markdown(`\n\n❌ Asset **\`${filePath}\`** not found in workspace.`);
                return;
            }
        } else {
            targetAsset = assets[0];
        }

        response.markdown(`\n\nOptimizing **\`${targetAsset.relativePath}\`** (${(targetAsset.sizeBytes / 1024).toFixed(1)} KB)...`);
        
        await vscode.commands.executeCommand('synthomesh.optimizeModel', targetAsset.fileUri);
        response.markdown(`\n\n✅ Optimization complete! Target web payload budget: **< ${configManager.maxPayloadMB} MB**.`);
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        response.markdown(`\n\n❌ **Optimization Error**: ${errorMsg}`);
    }
}

async function handleChatPreview(
    filePath: string,
    response: any,
    context: vscode.ExtensionContext,
    assetStorage: AssetStorage,
    configManager: ConfigManager
): Promise<void> {
    try {
        const assets = await assetStorage.listAssets();
        let targetUri: vscode.Uri | undefined;

        if (filePath) {
            const match = assets.find(a => a.relativePath.includes(filePath) || a.name.includes(filePath));
            if (match) {
                targetUri = match.fileUri;
            } else {
                targetUri = assetStorage.resolveAssetUri(filePath);
            }
        } else if (assets.length > 0) {
            targetUri = assets[0].fileUri;
        }

        if (!targetUri) {
            response.markdown('No 3D asset specified and no assets found in workspace. Generate a model with `@synthomesh /generate <prompt>` first.');
            return;
        }

        const panel = ViewportPanel.render(context.extensionUri, assetStorage, configManager);
        await panel.loadModelFromUri(targetUri);
        response.markdown(`👁️ **Previewing 3D Model**: \`${vscode.workspace.asRelativePath(targetUri)}\` in SynthoMesh Viewport.`);
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        response.markdown(`❌ **Preview Error**: ${errorMsg}`);
    }
}

function handleChatHelp(response: any): void {
    response.markdown(`### 🌟 SynthoMesh 3D Studio Assistant

SynthoMesh empowers you to generate, preview, optimize, and inspect lightweight 3D assets directly inside VS Code and Antigravity IDE.

#### Slash Commands
- **\`/generate <prompt>\`**: Procedurally generate 3D Three.js geometry via Gemini AI or neural mesh synthesis via HuggingFace.
- **\`/optimize [path]\`**: Apply Draco geometry compression, prune unused nodes, and transcode textures to WebP (<5MB payload).
- **\`/preview [path]\`**: Open the 3D Three.js interactive Viewport and inspect polygon, vertex, and texture metrics.
- **\`/help\`**: Display this command guide and tips.

#### Antigravity MCP Tools
Agents can invoke SynthoMesh programmatically via MCP:
- \`synthomesh_generate_3d\`
- \`synthomesh_optimize_3d\`
- \`synthomesh_preview_3d\`
- \`synthomesh_list_assets\`
`);
}
