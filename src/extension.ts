import * as vscode from 'vscode';
import { Logger } from './core/Logger';
import { ConfigManager } from './config/ConfigManager';
import { AssetStorage } from './storage/AssetStorage';
import { ViewportPanel } from './panels/ViewportPanel';
import { registerCommands } from './commands';
import { registerChatParticipant } from './chat/ChatParticipant';
import { McpServer } from './mcp/McpServer';

let mcpServerInstance: McpServer | undefined;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
    // 1. Initialize Structured Output Channel Logger
    const outputChannel = vscode.window.createOutputChannel('TesselForge');
    Logger.initialize(outputChannel);
    context.subscriptions.push(outputChannel);
    Logger.info('Activating TesselForge 3D Studio extension...');

    // 2. Initialize Subsystems (Config and Sandboxed Asset Storage)
    const configManager = new ConfigManager();
    const assetStorage = new AssetStorage(configManager);
    context.subscriptions.push(configManager);

    // 3. Register Extension Commands
    registerCommands(context, assetStorage, configManager);

    // 4. Register Webview Panel Serializer for session restore
    if (vscode.window.registerWebviewPanelSerializer) {
        context.subscriptions.push(
            vscode.window.registerWebviewPanelSerializer(ViewportPanel.viewType, {
                async deserializeWebviewPanel(webviewPanel: vscode.WebviewPanel, state: unknown) {
                    Logger.info('Deserializing TesselForge 3D Viewport Panel...');
                    ViewportPanel.revive(webviewPanel, context.extensionUri, state, assetStorage, configManager);
                }
            })
        );
    }

    // 5. Register Antigravity Chat Participant (@tesselforge)
    registerChatParticipant(context, assetStorage, configManager);

    // 6. Initialize and Start MCP Server
    try {
        mcpServerInstance = new McpServer(assetStorage, configManager, context.extensionUri);
        await mcpServerInstance.start();
        context.subscriptions.push({
            dispose: () => {
                mcpServerInstance?.stop();
            }
        });
        Logger.info('TesselForge MCP Server registered successfully.');
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        Logger.warn(`TesselForge MCP Server initialization notice: ${errorMsg}`);
    }

    // 7. Register Live Document Sync for real-time hot-reloading as files are edited
    registerLiveDocumentSync(context);

    Logger.info('TesselForge 3D Studio activated successfully.');
}

/**
 * Automatically syncs active editor code changes to the 3D Viewport in real-time
 */
function registerLiveDocumentSync(context: vscode.ExtensionContext): void {
    let debounceTimer: NodeJS.Timeout | null = null;

    const syncDocument = (document: vscode.TextDocument) => {
        const panel = ViewportPanel.currentPanel;
        if (!panel) return;

        const fileName = document.fileName.toLowerCase();
        const isSupportedExt = fileName.endsWith('.js') || fileName.endsWith('.ts') || fileName.endsWith('.html');
        if (!isSupportedExt) return;

        const text = document.getText();
        if (text.includes('THREE') || text.includes('createModel') || text.includes('createMesh') || text.includes('createScene') || text.includes('BufferGeometry')) {
            const baseName = document.fileName.split(/[/\\]/).pop() || 'live_edit.js';
            panel.postMessage({
                type: 'evalProceduralCode',
                code: text,
                prompt: baseName
            });
            Logger.debug(`[Live Sync] Dispatched live procedural update from: ${baseName}`);
        }
    };

    // Live sync as user types in VS Code editor (debounced 350ms)
    if (typeof vscode.workspace.onDidChangeTextDocument === 'function') {
        context.subscriptions.push(
            vscode.workspace.onDidChangeTextDocument((e) => {
                if (debounceTimer) clearTimeout(debounceTimer);
                debounceTimer = setTimeout(() => {
                    syncDocument(e.document);
                }, 350);
            })
        );
    }

    // Immediate sync on document save
    if (typeof vscode.workspace.onDidSaveTextDocument === 'function') {
        context.subscriptions.push(
            vscode.workspace.onDidSaveTextDocument((document) => {
                syncDocument(document);
            })
        );
    }
}

export function deactivate(): void {
    Logger.info('Deactivating TesselForge 3D Studio extension...');
    if (mcpServerInstance) {
        mcpServerInstance.stop();
        mcpServerInstance = undefined;
    }
    ViewportPanel.currentPanel?.dispose();
}
