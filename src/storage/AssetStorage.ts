import * as vscode from 'vscode';
import * as path from 'path';
import { ConfigManager } from '../config/ConfigManager';
import { Logger } from '../core/Logger';

export interface SaveAssetResult {
    fileUri: vscode.Uri;
    relativePath: string;
    bytesWritten: number;
}

export interface AssetInfo {
    name: string;
    relativePath: string;
    fileUri: vscode.Uri;
    sizeBytes: number;
    modifiedTimeMs: number;
    extension: string;
}

export class AssetStorage {
    constructor(private readonly configManager: ConfigManager) {}

    /**
     * Resolves and verifies the target assets directory within the active workspace.
     * Throws an error if no workspace is open or if directory escapes workspace root.
     */
    public async getAssetsDirectoryUri(): Promise<vscode.Uri> {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders || workspaceFolders.length === 0) {
            throw new Error('No active workspace folder is open. Please open a workspace to store and manage 3D assets.');
        }

        const rootUri = workspaceFolders[0].uri;
        const rawConfigDir = this.configManager.assetsDirectory || '3d-assets';

        const rootFsPath = path.resolve(rootUri.fsPath);
        const targetFsPath = path.isAbsolute(rawConfigDir)
            ? path.resolve(rawConfigDir)
            : path.resolve(rootFsPath, rawConfigDir);

        const rel = path.relative(rootFsPath, targetFsPath);
        if (rel.startsWith('..') || path.isAbsolute(rel)) {
            throw new Error('Security violation: Directory escapes workspace root.');
        }

        const targetDirUri = vscode.Uri.file(targetFsPath);

        // Auto-create directory if it doesn't exist
        try {
            await vscode.workspace.fs.createDirectory(targetDirUri);
        } catch (err: unknown) {
            const errorMsg = err instanceof Error ? err.message : String(err);
            Logger.error(`Failed to create assets directory at ${targetFsPath}: ${errorMsg}`);
            throw new Error(`Failed to initialize 3D assets directory: ${errorMsg}`);
        }

        return targetDirUri;
    }

    /**
     * Generates a safe, collision-free filename from a prompt or base name.
     */
    public async generateUniqueFilename(promptSlug: string, ext: 'glb' | 'gltf' = 'glb'): Promise<string> {
        const sanitizedSlug = promptSlug
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '')
            .substring(0, 40) || 'synthomesh_model';

        const dirUri = await this.getAssetsDirectoryUri();
        let candidateName = `${sanitizedSlug}.${ext}`;
        let counter = 1;

        while (counter < 10000) {
            const checkUri = vscode.Uri.joinPath(dirUri, candidateName);
            try {
                await vscode.workspace.fs.stat(checkUri);
                // File exists -> increment counter
                candidateName = `${sanitizedSlug}_${counter}.${ext}`;
                counter++;
            } catch {
                // File does not exist -> available
                break;
            }
        }

        return candidateName;
    }

    /**
     * Writes raw binary 3D model data to the workspace assets directory.
     */
    public async saveAsset(data: Uint8Array, filename: string): Promise<SaveAssetResult> {
        const dirUri = await this.getAssetsDirectoryUri();
        const cleanFilename = path.basename(filename);
        const fileUri = vscode.Uri.joinPath(dirUri, cleanFilename);

        await vscode.workspace.fs.writeFile(fileUri, data);
        Logger.info(`Saved 3D asset (${data.byteLength} bytes) to ${fileUri.fsPath}`);

        return {
            fileUri,
            relativePath: vscode.workspace.asRelativePath(fileUri),
            bytesWritten: data.byteLength
        };
    }

    /**
     * Lists all 3D assets (.glb, .gltf) in the assets directory or subfolder.
     */
    public async listAssets(subfolder?: string): Promise<AssetInfo[]> {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders || workspaceFolders.length === 0) {
            throw new Error('No active workspace folder is open.');
        }

        const rootFsPath = path.resolve(workspaceFolders[0].uri.fsPath);
        const baseDirUri = await this.getAssetsDirectoryUri();
        const baseFsPath = path.resolve(baseDirUri.fsPath);

        const targetFsPath = subfolder
            ? (path.isAbsolute(subfolder) ? path.resolve(subfolder) : path.resolve(baseFsPath, subfolder))
            : baseFsPath;

        const rel = path.relative(rootFsPath, targetFsPath);
        if (rel.startsWith('..') || path.isAbsolute(rel)) {
            throw new Error('Security violation: Directory escapes workspace root.');
        }

        const targetDirUri = vscode.Uri.file(targetFsPath);

        let entries: [string, vscode.FileType][];
        try {
            entries = await vscode.workspace.fs.readDirectory(targetDirUri);
        } catch {
            return [];
        }

        const assets: AssetInfo[] = [];
        for (const [name, type] of entries) {
            if (type === vscode.FileType.File && /\.(glb|gltf)$/i.test(name)) {
                const fileUri = vscode.Uri.joinPath(targetDirUri, name);
                try {
                    const stat = await vscode.workspace.fs.stat(fileUri);
                    assets.push({
                        name,
                        relativePath: vscode.workspace.asRelativePath(fileUri),
                        fileUri,
                        sizeBytes: stat.size,
                        modifiedTimeMs: stat.mtime,
                        extension: path.extname(name).toLowerCase().replace('.', '')
                    });
                } catch {
                    // Skip unreadable files
                }
            }
        }

        return assets.sort((a, b) => b.modifiedTimeMs - a.modifiedTimeMs);
    }

    /**
     * Resolves a relative or absolute file path to a vscode.Uri inside workspace.
     */
    public resolveAssetUri(filePath: string): vscode.Uri {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders || workspaceFolders.length === 0) {
            throw new Error('No active workspace folder is open.');
        }

        const rootFsPath = path.resolve(workspaceFolders[0].uri.fsPath);
        const candidateFsPath = path.isAbsolute(filePath)
            ? path.resolve(filePath)
            : path.resolve(rootFsPath, filePath);

        const rel = path.relative(rootFsPath, candidateFsPath);
        if (rel.startsWith('..') || path.isAbsolute(rel)) {
            throw new Error(`Security violation: Path "${filePath}" escapes workspace root.`);
        }

        return vscode.Uri.file(candidateFsPath);
    }
}
