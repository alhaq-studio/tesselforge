import * as vscode from 'vscode';
import { ViewportPanel } from '../panels/ViewportPanel';
import { AssetStorage } from '../storage/AssetStorage';
import { ConfigManager } from '../config/ConfigManager';
import { Logger } from '../core/Logger';

export async function executePreviewAsset(
    context: vscode.ExtensionContext,
    assetStorage: AssetStorage,
    configManager: ConfigManager,
    uri?: vscode.Uri
): Promise<void> {
    Logger.info('Executing tesselforge.previewAsset', { uri: uri?.fsPath });

    let targetUri = uri;
    if (!targetUri) {
        const selected = await vscode.window.showOpenDialog({
            canSelectFiles: true,
            canSelectFolders: false,
            canSelectMany: false,
            filters: { '3D Assets': ['glb', 'gltf'] },
            title: 'Select 3D Asset to Preview'
        });

        if (selected && selected.length > 0) {
            targetUri = selected[0];
        }
    }

    if (!targetUri) {
        return;
    }

    try {
        const panel = ViewportPanel.render(context.extensionUri, assetStorage, configManager);
        await panel.loadModelFromUri(targetUri);
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        Logger.error(`Failed to preview 3D asset: ${errorMsg}`);
        vscode.window.showErrorMessage(`Failed to preview 3D asset: ${errorMsg}`);
    }
}
