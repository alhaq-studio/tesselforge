import * as vscode from 'vscode';
import { AssetStorage } from '../storage/AssetStorage';
import { ConfigManager } from '../config/ConfigManager';
import { executeOpenViewport } from './OpenViewportCommand';
import { executeGenerateModel } from './GenerateModelCommand';
import { executeOptimizeModel } from './OptimizeModelCommand';
import { executePreviewAsset } from './PreviewAssetCommand';
import { Logger } from '../core/Logger';

export function registerCommands(
    context: vscode.ExtensionContext,
    assetStorage: AssetStorage,
    configManager: ConfigManager
): void {
    // 1. synthomesh.openViewport
    context.subscriptions.push(
        vscode.commands.registerCommand('synthomesh.openViewport', () => {
            return executeOpenViewport(context, assetStorage, configManager);
        })
    );

    // 2. synthomesh.generateModel
    context.subscriptions.push(
        vscode.commands.registerCommand('synthomesh.generateModel', () => {
            return executeGenerateModel(context, assetStorage, configManager);
        })
    );

    // 3. synthomesh.optimizeModel
    context.subscriptions.push(
        vscode.commands.registerCommand('synthomesh.optimizeModel', (uri?: vscode.Uri) => {
            return executeOptimizeModel(context, assetStorage, configManager, uri);
        })
    );

    // 4. synthomesh.previewAsset
    context.subscriptions.push(
        vscode.commands.registerCommand('synthomesh.previewAsset', (uri?: vscode.Uri) => {
            return executePreviewAsset(context, assetStorage, configManager, uri);
        })
    );

    // 5. synthomesh.openSettings
    context.subscriptions.push(
        vscode.commands.registerCommand('synthomesh.openSettings', () => {
            Logger.info('Executing synthomesh.openSettings');
            vscode.commands.executeCommand('workbench.action.openSettings', 'synthomesh');
        })
    );

    Logger.info('Registered all SynthoMesh commands.');
}
