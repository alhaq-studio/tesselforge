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
    const outputChannel = vscode.window.createOutputChannel('SynthoMesh');
    Logger.initialize(outputChannel);
    context.subscriptions.push(outputChannel);
    Logger.info('Activating SynthoMesh 3D Studio extension...');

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
                    Logger.info('Deserializing SynthoMesh 3D Viewport Panel...');
                    ViewportPanel.revive(webviewPanel, context.extensionUri, state, assetStorage, configManager);
                }
            })
        );
    }

    // 5. Register Antigravity Chat Participant (@synthomesh)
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
        Logger.info('SynthoMesh MCP Server registered successfully.');
    } catch (err: unknown) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        Logger.warn(`SynthoMesh MCP Server initialization notice: ${errorMsg}`);
    }

    Logger.info('SynthoMesh 3D Studio activated successfully.');
}

export function deactivate(): void {
    Logger.info('Deactivating SynthoMesh 3D Studio extension...');
    if (mcpServerInstance) {
        mcpServerInstance.stop();
        mcpServerInstance = undefined;
    }
    ViewportPanel.currentPanel?.dispose();
}
