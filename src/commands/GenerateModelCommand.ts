import * as vscode from 'vscode';
import { ViewportPanel } from '../panels/ViewportPanel';
import { AssetStorage } from '../storage/AssetStorage';
import { ConfigManager } from '../config/ConfigManager';
import { Logger } from '../core/Logger';

interface PipelineQuickPickItem extends vscode.QuickPickItem {
    mode: 'gemini' | 'huggingface';
}

export async function executeGenerateModel(
    context: vscode.ExtensionContext,
    assetStorage: AssetStorage,
    configManager: ConfigManager
): Promise<void> {
    Logger.info('Executing tesselforge.generateModel');

    // 1. Select Pipeline Mode
    const items: PipelineQuickPickItem[] = [
        {
            label: '$(sparkle) Mode A: Procedural Code (Gemini)',
            description: 'Parametric Three.js 3D geometry generated via Google Gemini AI',
            mode: 'gemini'
        },
        {
            label: '$(cloud-download) Mode B: Mesh Synthesis (HuggingFace)',
            description: 'Neural 3D mesh synthesis streamed via HuggingFace Inference',
            mode: 'huggingface'
        }
    ];

    const selectedPipeline = await vscode.window.showQuickPick(items, {
        placeHolder: 'Select 3D Generation Pipeline'
    });

    if (!selectedPipeline) {
        return;
    }

    // 2. Validate Required Credentials
    if (selectedPipeline.mode === 'gemini') {
        const apiKey = configManager.geminiApiKey;
        if (!apiKey) {
            const action = await vscode.window.showErrorMessage(
                'Google Gemini API key is not configured. Please set "tesselforge.geminiApiKey" in settings.',
                'Open Settings',
                'Get API Key'
            );
            if (action === 'Open Settings') {
                const panel = ViewportPanel.render(context.extensionUri, assetStorage, configManager);
                await panel.openSettings('providers');
            } else if (action === 'Get API Key') {
                vscode.env.openExternal(vscode.Uri.parse('https://aistudio.google.com/app/apikey'));
            }
            return;
        }
    } else if (selectedPipeline.mode === 'huggingface') {
        const token = configManager.huggingFaceToken;
        if (!token) {
            const action = await vscode.window.showErrorMessage(
                'HuggingFace Access Token is not configured. Please set "tesselforge.huggingFaceToken" in settings.',
                'Open Settings',
                'Create Token'
            );
            if (action === 'Open Settings') {
                const panel = ViewportPanel.render(context.extensionUri, assetStorage, configManager);
                await panel.openSettings('providers');
            } else if (action === 'Create Token') {
                vscode.env.openExternal(vscode.Uri.parse('https://huggingface.co/settings/tokens'));
            }
            return;
        }
    }

    // 3. Prompt user for 3D description
    const prompt = await vscode.window.showInputBox({
        title: `TesselForge: Generate 3D Model (${selectedPipeline.mode === 'gemini' ? 'Gemini' : 'HuggingFace'})`,
        prompt: 'Describe the 3D model you want to generate',
        placeHolder: 'e.g. a low-poly stylized wooden treasure chest with brass latches and gems',
        validateInput: (value: string) => {
            if (!value || value.trim().length === 0) {
                return 'Prompt description cannot be empty.';
            }
            return null;
        }
    });

    if (!prompt || prompt.trim().length === 0) {
        return;
    }

    // 4. Open Viewport Panel and trigger generation
    const panel = ViewportPanel.render(context.extensionUri, assetStorage, configManager);
    await panel.triggerGeneration({
        prompt: prompt.trim(),
        mode: selectedPipeline.mode
    });
}
