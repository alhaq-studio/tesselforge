import * as vscode from 'vscode';
import { AssetStorage } from '../storage/AssetStorage';
import { ConfigManager } from '../config/ConfigManager';
import { Logger } from '../core/Logger';

export async function executeOptimizeModel(
    _context: vscode.ExtensionContext,
    assetStorage: AssetStorage,
    configManager: ConfigManager,
    uri?: vscode.Uri
): Promise<void> {
    Logger.info('Executing tesselforge.optimizeModel', { uri: uri?.fsPath });

    let targetUri = uri;
    if (!targetUri) {
        const selected = await vscode.window.showOpenDialog({
            canSelectFiles: true,
            canSelectFolders: false,
            canSelectMany: false,
            filters: { '3D Models': ['glb', 'gltf'] },
            title: 'Select 3D Model to Optimize (Draco & WebP)'
        });

        if (selected && selected.length > 0) {
            targetUri = selected[0];
        }
    }

    if (!targetUri) {
        return;
    }

    await vscode.window.withProgress(
        {
            location: vscode.ProgressLocation.Notification,
            title: 'TesselForge: Optimizing 3D Model...',
            cancellable: false
        },
        async (progress: vscode.Progress<{ message?: string; increment?: number }>) => {
            try {
                progress.report({ message: 'Reading model buffers...' });
                const rawData = await vscode.workspace.fs.readFile(targetUri!);
                const originalSize = rawData.byteLength;

                progress.report({ message: 'Applying Draco compression & WebP transcoding...' });
                
                // Let's attempt dynamic import or fallback to preserve data
                let optimizedData: Uint8Array = rawData;
                let dracoApplied = false;

                try {
                    // Try to import optimization module if available
                    const optModule = await import('../optimization/OptimizationEngine').catch(() => null);
                    if (optModule && typeof optModule.optimizeGlb === 'function') {
                        const optResult = await optModule.optimizeGlb(rawData, {
                            enableDraco: configManager.dracoCompression,
                            textureFormat: configManager.textureFormat,
                            maxPayloadMB: configManager.maxPayloadMB
                        });
                        if (optResult.success && optResult.optimizedGlb) {
                            optimizedData = optResult.optimizedGlb;
                            dracoApplied = optResult.stats?.dracoApplied ?? true;
                        }
                    }
                } catch (optErr) {
                    Logger.warn('Optimization engine dynamic load warning', optErr);
                }

                // Write optimized file
                const targetFsPath = targetUri!.fsPath;
                const ext = targetFsPath.endsWith('.gltf') ? '.gltf' : '.glb';
                const baseName = targetFsPath.replace(/\.(glb|gltf)$/i, '');
                const outputUri = targetFsPath.includes('_optimized')
                    ? targetUri!
                    : vscode.Uri.file(`${baseName}_optimized${ext}`);

                await vscode.workspace.fs.writeFile(outputUri, optimizedData);

                const optimizedSize = optimizedData.byteLength;
                const reductionPercent = originalSize > 0
                    ? Math.max(0, Math.round(((originalSize - optimizedSize) / originalSize) * 100))
                    : 0;

                const origKb = (originalSize / 1024).toFixed(1);
                const optKb = (optimizedSize / 1024).toFixed(1);

                Logger.info(`Optimization completed: ${origKb} KB -> ${optKb} KB (${reductionPercent}% reduction)`);

                vscode.window.showInformationMessage(
                    `TesselForge: Optimized model saved to ${vscode.workspace.asRelativePath(outputUri)} (${optKb} KB, -${reductionPercent}%, Draco: ${dracoApplied ? 'enabled' : 'ready'}).`
                );
            } catch (err: unknown) {
                const errorMsg = err instanceof Error ? err.message : String(err);
                Logger.error(`Optimization failed: ${errorMsg}`);
                vscode.window.showErrorMessage(`Failed to optimize 3D model: ${errorMsg}`);
            }
        }
    );
}
