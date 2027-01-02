import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { getUserAssetsDir } from '../mcp/assetsLocation';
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
        const pluginAssetsDir = process.env['TESSELFORGE_ASSETS_DIR']?.trim() || getUserAssetsDir();
        const selected = await vscode.window.showOpenDialog({
            canSelectFiles: true,
            canSelectFolders: false,
            canSelectMany: false,
            filters: { '3D Assets': ['glb', 'gltf', 'obj', 'stl', 'ply', 'urdf', 'js'] },
            ...(fs.existsSync(pluginAssetsDir) ? { defaultUri: vscode.Uri.file(path.resolve(pluginAssetsDir)) } : {}),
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
        if (/\.js$/i.test(targetUri.fsPath)) {
            const data = await vscode.workspace.fs.readFile(targetUri);
            const name = path.basename(targetUri.fsPath, path.extname(targetUri.fsPath)).replace(/_/g, ' ');
            await panel.evalProceduralCode(Buffer.from(data).toString('utf8'), name);
        } else {
            await panel.loadModelFromUri(targetUri);
        }
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        Logger.error(`Failed to preview 3D asset: ${errorMsg}`);
        vscode.window.showErrorMessage(`Failed to preview 3D asset: ${errorMsg}`);
    }
}
