import * as vscode from 'vscode';
import { AssetStorage } from '../storage/AssetStorage';
import { ConfigManager } from '../config/ConfigManager';
import { executeOpenViewport } from './OpenViewportCommand';
import { executeGenerateModel } from './GenerateModelCommand';
import { executeOptimizeModel } from './OptimizeModelCommand';
import { executePreviewAsset } from './PreviewAssetCommand';
import { ViewportPanel } from '../panels/ViewportPanel';
import { Logger } from '../core/Logger';

export function registerCommands(
    context: vscode.ExtensionContext,
    assetStorage: AssetStorage,
    configManager: ConfigManager
): void {
    // 1. tesselforge.openViewport
    context.subscriptions.push(
        vscode.commands.registerCommand('tesselforge.openViewport', () => {
            return executeOpenViewport(context, assetStorage, configManager);
        })
    );

    // 2. tesselforge.generateModel
    context.subscriptions.push(
        vscode.commands.registerCommand('tesselforge.generateModel', () => {
            return executeGenerateModel(context, assetStorage, configManager);
        })
    );

    // 3. tesselforge.optimizeModel
    context.subscriptions.push(
        vscode.commands.registerCommand('tesselforge.optimizeModel', (uri?: vscode.Uri) => {
            return executeOptimizeModel(context, assetStorage, configManager, uri);
        })
    );

    // 4. tesselforge.previewAsset
    context.subscriptions.push(
        vscode.commands.registerCommand('tesselforge.previewAsset', (uri?: vscode.Uri) => {
            return executePreviewAsset(context, assetStorage, configManager, uri);
        })
    );

    // 5. tesselforge.openSettings
    context.subscriptions.push(
        vscode.commands.registerCommand('tesselforge.openSettings', async () => {
            Logger.info('Executing tesselforge.openSettings');
            const panel = ViewportPanel.render(context.extensionUri, assetStorage, configManager);
            await panel.openSettings('providers');
        })
    );

    Logger.info('Registered all TesselForge commands.');
}
