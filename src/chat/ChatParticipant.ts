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
            'tesselforge',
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
                    case 'refine':
                        await handleChatRefine(userPrompt, response, configManager);
                        break;
                    case 'export':
                        await handleChatExport(userPrompt, response);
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
        Logger.info('Registered @tesselforge chat participant.');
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
        response.markdown('Please specify a description of the 3D model to generate.\n\n*Example*: `@tesselforge /generate a low-poly medieval wooden crate with iron corner brackets`');
        return;
    }

    response.markdown(`$(sparkle) **TesselForge 3D Generation Initiated**\n\nPrompt: _"${prompt}"_\n\nOpening 3D Viewport to render parametric Three.js geometry...`);
    
    try {
        const panel = ViewportPanel.render(context.extensionUri, assetStorage, configManager);
        await panel.triggerGeneration({
            prompt,
            mode: 'gemini'
        });
        response.markdown(`\n\n$(check) 3D Viewport launched! The model will be automatically optimized with Draco & WebP and saved to \`${configManager.assetsDirectory}/\`.`);
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        response.markdown(`\n\n$(error) **Generation Error**: ${errorMsg}`);
    }
}

async function handleChatOptimize(
    filePath: string,
    response: any,
    assetStorage: AssetStorage,
    configManager: ConfigManager,
    _token: vscode.CancellationToken
): Promise<void> {
    response.markdown('$(zap) **TesselForge Web Optimization**\n\nAnalyzing model geometry, applying Draco compression, and transcoding textures to WebP...');
    
    try {
        const assets = await assetStorage.listAssets();
        if (assets.length === 0) {
            response.markdown('\n\n$(warning) No 3D assets found in the workspace assets directory. Generate or import a `.glb` model first.');
            return;
        }

        let targetAsset: AssetInfo | undefined;
        if (filePath) {
            targetAsset = assets.find(a => a.relativePath.includes(filePath) || a.name.includes(filePath));
            if (!targetAsset) {
                response.markdown(`\n\n$(error) Asset **\`${filePath}\`** not found in workspace.`);
                return;
            }
        } else {
            targetAsset = assets[0];
        }

        response.markdown(`\n\nOptimizing **\`${targetAsset.relativePath}\`** (${(targetAsset.sizeBytes / 1024).toFixed(1)} KB)...`);
        
        await vscode.commands.executeCommand('tesselforge.optimizeModel', targetAsset.fileUri);
        response.markdown(`\n\n$(check) Optimization complete! Target web payload budget: **< ${configManager.maxPayloadMB} MB**.`);
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        response.markdown(`\n\n$(error) **Optimization Error**: ${errorMsg}`);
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
            response.markdown('No 3D asset specified and no assets found in workspace. Generate a model with `@tesselforge /generate <prompt>` first.');
            return;
        }

        const panel = ViewportPanel.render(context.extensionUri, assetStorage, configManager);
        await panel.loadModelFromUri(targetUri);
        response.markdown(`$(eye) **Previewing 3D Model**: \`${vscode.workspace.asRelativePath(targetUri)}\` in TesselForge Viewport.`);
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        response.markdown(`$(error) **Preview Error**: ${errorMsg}`);
    }
}

async function handleChatRefine(
    prompt: string,
    response: any,
    configManager: ConfigManager
): Promise<void> {
    if (!prompt) {
        response.markdown('Please specify how you want to refine the 3D model.\n\n*Example*: `@tesselforge /refine Add glowing neon trims`');
        return;
    }

    let originalCode = '';
    const editor = vscode.window.activeTextEditor;
    if (editor && (editor.document.languageId === 'javascript' || editor.document.languageId === 'typescript')) {
        originalCode = editor.document.getText();
    }
    
    if (!originalCode) {
         response.markdown('$(error) **Refinement Error**: Please open the procedural JavaScript file you want to refine in the active editor.');
         return;
    }
    
    response.markdown(`$(sparkle) **TesselForge 3D Refinement**\n\nRefining procedural code with prompt: _"${prompt}"_...`);
    try {
        const { refineWithGemini } = await import('../pipeline/GeminiPipeline');
        const result = await refineWithGemini({
            originalCode,
            refinementPrompt: prompt,
            apiKey: configManager.geminiApiKey,
            modelName: configManager.geminiModel
        });
        
        if (result.success && result.code) {
             response.markdown(`\n\n$(check) Refinement generated! Applying to active editor and viewport.`);
             await editor?.edit(editBuilder => {
                 const fullRange = new vscode.Range(
                     editor!.document.positionAt(0),
                     editor!.document.positionAt(originalCode.length)
                 );
                 editBuilder.replace(fullRange, result.code!);
             });
             
             if (ViewportPanel.currentPanel) {
                 await ViewportPanel.currentPanel.evalProceduralCode(result.code, prompt);
             }
        } else {
             response.markdown(`\n\n$(error) **Refinement Error**: ${result.error}`);
        }
    } catch (err: any) {
        response.markdown(`\n\n$(error) **Refinement Error**: ${err.message}`);
    }
}

async function handleChatExport(
    format: string,
    response: any
): Promise<void> {
    const validFormats = ['glb', 'gltf', 'obj', 'stl', 'ply', 'usdz', 'html', 'js', 'json'];
    const fmt = format || 'glb';
    
    if (!validFormats.includes(fmt)) {
        response.markdown(`$(error) **Export Error**: Invalid format. Supported formats are: ${validFormats.join(', ')}`);
        return;
    }
    
    if (!ViewportPanel.currentPanel) {
        response.markdown('$(error) **Export Error**: No active 3D Viewport found. Open a model to export.');
        return;
    }
    
    response.markdown(`$(package) **Exporting 3D Scene**\n\nTriggering export to \`${fmt.toUpperCase()}\` format from the active Viewport...`);
    await ViewportPanel.currentPanel.exportModel(fmt as any);
}

function handleChatHelp(response: any): void {
    response.markdown(`### $(star-full) TesselForge 3D Studio Assistant

TesselForge empowers you to generate, preview, optimize, and inspect lightweight 3D assets directly inside VS Code and Antigravity IDE.

#### Slash Commands
- **\`/generate <prompt>\`**: Procedurally generate 3D Three.js geometry via Gemini AI or neural mesh synthesis via HuggingFace.
- **\`/refine <prompt>\`**: Apply targeted delta modifications to the procedural JavaScript in the active editor.
- **\`/export [format]\`**: Export the active 3D scene (e.g. glb, obj, stl, html).
- **\`/optimize [path]\`**: Apply Draco geometry compression, prune unused nodes, and transcode textures to WebP (<5MB payload).
- **\`/preview [path]\`**: Open the 3D Three.js interactive Viewport and inspect polygon, vertex, and texture metrics.
- **\`/help\`**: Display this command guide and tips.

In Copilot agent chat, use the TesselForge plugin commands instead, such as \`/tesselforge:generate\` or \`/tesselforge:help\`.

#### Antigravity MCP Tools
Agents can invoke TesselForge programmatically via MCP:
- \`tesselforge_generate_3d\`
- \`tesselforge_refine_3d\`
- \`tesselforge_export_3d\`
- \`tesselforge_optimize_3d\`
- \`tesselforge_preview_3d\`
- \`tesselforge_list_assets\`
`);
}
