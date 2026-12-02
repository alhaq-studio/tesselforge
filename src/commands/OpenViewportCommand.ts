import * as vscode from 'vscode';
import { ViewportPanel } from '../panels/ViewportPanel';
import { AssetStorage } from '../storage/AssetStorage';
import { ConfigManager } from '../config/ConfigManager';
import { Logger } from '../core/Logger';

export async function executeOpenViewport(
    context: vscode.ExtensionContext,
    assetStorage: AssetStorage,
    configManager: ConfigManager
): Promise<void> {
    Logger.info('Executing synthomesh.openViewport');
    try {
        ViewportPanel.render(context.extensionUri, assetStorage, configManager);
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        Logger.error(`Failed to open 3D Viewport: ${errorMsg}`);
        vscode.window.showErrorMessage(`Failed to open SynthoMesh 3D Viewport: ${errorMsg}`);
    }
}
