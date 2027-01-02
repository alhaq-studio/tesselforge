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

export interface CategorizedAsset {
    id: string;
    name: string;
    relativePath: string;
    fileName: string;
    extension: string;
    format: string;
    type: 'procedural' | 'mesh' | 'scene' | 'model';
    category: 'Nature & World' | 'Sci-Fi & Tech' | 'Architecture & Props' | 'PBR & Materials' | 'Procedural Code' | 'General 3D';
    sizeBytes: number;
    sizeFormatted: string;
    modifiedTimeMs: number;
    modifiedFormatted: string;
    tags: string[];
    code?: string;
    isPreset?: boolean;
}

export class AssetStorage {
    constructor(private readonly configManager: ConfigManager) {}

    /**
     * Resolves and verifies the target assets directory within the active workspace.
     * Throws an error if no workspace is open or if directory escapes workspace root.
     */
    public async getAssetsDirectoryUri(create = true): Promise<vscode.Uri> {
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

        if (!create) return targetDirUri;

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
            .substring(0, 40) || 'tesselforge_model';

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
    public async listAssets(subfolder?: string, createDir = true): Promise<AssetInfo[]> {
        const workspaceFolders = vscode.workspace.workspaceFolders;
        if (!workspaceFolders || workspaceFolders.length === 0) {
            throw new Error('No active workspace folder is open.');
        }

        const rootFsPath = path.resolve(workspaceFolders[0].uri.fsPath);
        const baseDirUri = await this.getAssetsDirectoryUri(createDir);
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
            // Match web/desktop listing: skip hidden dotfiles, including .TesselForgeProject.json
            if (name.startsWith('.')) {
                continue;
            }
            if (type === vscode.FileType.File && /\.(glb|gltf|js|json|obj|stl|ply|usdz|urdf)$/i.test(name) && !/\.(md|txt|map)$/i.test(name)) {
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
     * Lists and enriches all 3D assets in the assets directory with deep categorization,
     * tags, formatted sizes, and procedural script contents for instantaneous loading.
     */
    public async listCategorizedAssets(subfolder?: string, createDir = true): Promise<CategorizedAsset[]> {
        const rawAssets = await this.listAssets(subfolder, createDir);
        const categorized: CategorizedAsset[] = [];

        for (const asset of rawAssets) {
            const ext = asset.extension.toLowerCase();
            const lowerName = asset.name.toLowerCase();

            // Determine Format & Type
            let format = ext;
            let type: CategorizedAsset['type'] = 'mesh';

            if (ext === 'js' || ext === 'ts') {
                type = 'procedural';
                format = 'js';
            } else if (lowerName.endsWith('.scene.json') || ext === 'json') {
                type = 'scene';
                format = 'json';
            } else if (ext === 'glb' || ext === 'gltf') {
                type = 'mesh';
                format = ext;
            }

            // Determine Category
            let category: CategorizedAsset['category'] = 'General 3D';
            const tags: string[] = [format.toUpperCase()];

            if (/river|bridge|land|terrain|water|tree|pine|birch|oak|rock|boulder|mountain|sanctuary|island|forest|meadow|grass/i.test(lowerName)) {
                category = 'Nature & World';
                tags.push('Nature', 'Environment');
            } else if (/cyberpunk|energy|core|beacon|robot|drone|thruster|glow|laser|tech|sci_?fi/i.test(lowerName)) {
                category = 'Sci-Fi & Tech';
                tags.push('Sci-Fi', 'Hologram');
            } else if (/obelisk|crate|column|pedestal|building|arch|house|temple|cart|ruins|prop|structure/i.test(lowerName)) {
                category = 'Architecture & Props';
                tags.push('Architecture', 'Props');
            } else if (/showcase|pbr|material|sphere|palette|shader|preview/i.test(lowerName)) {
                category = 'PBR & Materials';
                tags.push('PBR', 'Materials');
            } else if (type === 'procedural') {
                category = 'Procedural Code';
                tags.push('Parametric', 'Three.js');
            }

            // Human readable size
            const sizeKB = asset.sizeBytes / 1024;
            const sizeFormatted = sizeKB >= 1024
                ? `${(sizeKB / 1024).toFixed(2)} MB`
                : `${sizeKB.toFixed(1)} KB`;

            // Human readable date
            const date = new Date(asset.modifiedTimeMs);
            const modifiedFormatted = date.toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit'
            });

            // Read code content for procedural scripts
            let code: string | undefined;
            if (type === 'procedural') {
                try {
                    const data = await vscode.workspace.fs.readFile(asset.fileUri);
                    code = Buffer.from(data).toString('utf8');
                } catch {
                    // Ignore read errors
                }
            }

            // Clean display title
            const cleanTitle = asset.name
                .replace(/\.(glb|gltf|js|json|obj|stl|ply|urdf)$/i, '')
                .replace(/_/g, ' ')
                .replace(/\b\w/g, c => c.toUpperCase());

            categorized.push({
                id: `asset_${asset.name.replace(/[^a-z0-9_]/gi, '_')}`,
                name: cleanTitle,
                fileName: asset.name,
                relativePath: asset.relativePath,
                extension: ext,
                format,
                type,
                category,
                sizeBytes: asset.sizeBytes,
                sizeFormatted,
                modifiedTimeMs: asset.modifiedTimeMs,
                modifiedFormatted,
                tags,
                code
            });
        }

        return categorized;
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
