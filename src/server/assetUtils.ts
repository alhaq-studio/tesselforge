import * as fs from 'fs';
import * as path from 'path';

export interface WebCategorizedAsset {
    id: string;
    name: string;
    relativePath: string;
    fileName: string;
    extension: string;
    format: string;
    type: 'procedural' | 'mesh' | 'scene' | 'model' | 'web';
    category:
        | 'Nature & World'
        | 'Sci-Fi & Tech'
        | 'Architecture & Props'
        | 'PBR & Materials'
        | 'Procedural Code'
        | 'General 3D';
    sizeBytes: number;
    sizeFormatted: string;
    modifiedTimeMs: number;
    modifiedFormatted: string;
    tags: string[];
    code?: string;
    isWorkspaceAsset: boolean;
}

export const ALL_EXPORT_FORMATS = [
    'glb',
    'gltf',
    'obj',
    'stl',
    'ply',
    'usdz',
    'html',
    'js',
    'ts',
    'tsx',
    'json'
] as const;

export type ExportFormat = (typeof ALL_EXPORT_FORMATS)[number];

const ALLOWED_EXPORT_EXTENSION_SET = new Set<string>(ALL_EXPORT_FORMATS);
const SUPPORTED_ASSET_EXT_RE = /\.(glb|gltf|js|ts|tsx|json|obj|stl|ply|usdz|html|urdf)$/i;
const IGNORED_EXT_RE = /\.(md|txt|map)$/i;
export const MAX_EXPORT_PAYLOAD_BYTES = 35 * 1024 * 1024; // 35 MB safety ceiling

/**
 * Resolves a requested relative path inside the workspace assets directory,
 * rejecting any path traversal attempts or symlink escapes outside baseDir.
 */
export function resolveSafeAssetPath(baseDir: string, requestedPath: string): string | null {
    if (!requestedPath || typeof requestedPath !== 'string') {
        return null;
    }

    if (requestedPath.includes('\0')) {
        return null;
    }

    const resolvedBase = path.resolve(baseDir);
    const cleaned = requestedPath.replace(/^[/\\]+/, '').replace(/^3d-assets[/\\]/i, '');
    if (!cleaned || cleaned.startsWith('.')) {
        // Block hidden dotfiles (like .tesselforge-projects.json) and empty paths
        return null;
    }

    const candidate = path.resolve(resolvedBase, cleaned);
    const rel = path.relative(resolvedBase, candidate);

    if (
        !rel ||
        rel.startsWith('..') ||
        path.isAbsolute(rel) ||
        !candidate.startsWith(resolvedBase + path.sep)
    ) {
        return null;
    }

    // Reject dotfiles in nested segments
    const segments = rel.split(path.sep);
    if (segments.some((seg) => seg.startsWith('.'))) {
        return null;
    }

    // Enforce realpath boundary to block symlink escapes outside baseDir
    try {
        const realBase = fs.existsSync(resolvedBase) ? fs.realpathSync(resolvedBase) : resolvedBase;
        if (fs.existsSync(candidate)) {
            const realCandidate = fs.realpathSync(candidate);
            if (realCandidate !== realBase && !realCandidate.startsWith(realBase + path.sep)) {
                return null;
            }
        } else {
            // Writers create missing parents, so check the nearest existing ancestor.
            // lstat also stops at a dangling symlink, which realpath then rejects.
            let ancestor = candidate;
            while (ancestor !== resolvedBase && !fs.lstatSync(ancestor, { throwIfNoEntry: false })) {
                ancestor = path.dirname(ancestor);
            }
            if (ancestor !== resolvedBase) {
                const realAncestor = fs.realpathSync(ancestor);
                if (realAncestor !== realBase && !realAncestor.startsWith(realBase + path.sep)) {
                    return null;
                }
            }
        }
    } catch {
        return null;
    }

    return candidate;
}

/**
 * Resolves an input file for tools that accept either a path inside the assets
 * directory or an absolute path to an existing external file.
 *
 * Absolute paths are resolved as absolute first, so an external file is never
 * replaced by a same-named asset. Absolute paths inside baseDir go through
 * resolveSafeAssetPath. Pass null for externalExtensions to allow any extension.
 */
export function resolveInputAssetPath(
    baseDir: string,
    requestedPath: string,
    externalExtensions: readonly string[] | null
): string | null {
    if (!requestedPath || requestedPath.includes('\0')) {
        return null;
    }
    const existing = (candidate: string | null): string | null =>
        candidate && fs.existsSync(candidate) ? candidate : null;

    if (!path.isAbsolute(requestedPath)) {
        return existing(resolveSafeAssetPath(baseDir, requestedPath));
    }

    const resolved = path.resolve(requestedPath);
    const resolvedBase = path.resolve(baseDir);
    const bases = [resolvedBase];
    try {
        const realBase = fs.realpathSync(resolvedBase);
        if (realBase !== resolvedBase) bases.push(realBase);
    } catch {
        // A missing assets directory has no realpath.
    }
    for (const base of bases) {
        if (resolved.startsWith(base + path.sep)) {
            // The "3d-assets/" prefix keeps a nested "3d-assets" folder from being stripped.
            return existing(resolveSafeAssetPath(resolvedBase, '3d-assets/' + path.relative(base, resolved)));
        }
    }

    if (fs.existsSync(resolved)) {
        if (externalExtensions && !externalExtensions.includes(path.extname(resolved).toLowerCase())) {
            return null;
        }
        return resolved;
    }

    // Legacy form: "/model.glb" used as a path rooted at the assets directory.
    return existing(resolveSafeAssetPath(baseDir, requestedPath));
}

/**
 * Resolves a path that must stay inside baseDir. Accepts relative paths and
 * absolute paths inside baseDir, including files that do not exist yet.
 */
export function resolveConfinedAssetPath(baseDir: string, requestedPath: string): string | null {
    if (!requestedPath || typeof requestedPath !== 'string' || requestedPath.includes('\0')) {
        return null;
    }
    if (!path.isAbsolute(requestedPath)) {
        return resolveSafeAssetPath(baseDir, requestedPath);
    }
    const resolved = path.resolve(requestedPath);
    const resolvedBase = path.resolve(baseDir);
    const bases = [resolvedBase];
    try {
        const realBase = fs.realpathSync(resolvedBase);
        if (realBase !== resolvedBase) bases.push(realBase);
    } catch {
        // A missing assets directory has no realpath.
    }
    for (const base of bases) {
        if (resolved.startsWith(base + path.sep)) {
            return resolveSafeAssetPath(resolvedBase, '3d-assets/' + path.relative(base, resolved));
        }
    }
    return null;
}

/**
 * Sanitizes an export filename and validates its extension against the 11 supported formats.
 */
export function sanitizeExportFileName(fileName: string, format?: string): string | null {
    if (!fileName || typeof fileName !== 'string') {
        return null;
    }

    const base = path.basename(fileName.trim());
    if (!base || base.startsWith('.') || base.includes('\0')) {
        return null;
    }

    const normalizedFormat = typeof format === 'string' ? format.trim().toLowerCase() : '';
    const isSceneJson = /\.scene\.json$/i.test(base);
    const ext = path.extname(base).toLowerCase().replace('.', '');

    const targetExt = ext && ALLOWED_EXPORT_EXTENSION_SET.has(ext)
        ? ext
        : ALLOWED_EXPORT_EXTENSION_SET.has(normalizedFormat)
            ? normalizedFormat
            : '';

    if (!targetExt) {
        return null;
    }

    const rawStem = isSceneJson
        ? base.replace(/\.scene\.json$/i, '')
        : ext
            ? base.slice(0, -(ext.length + 1))
            : base;

    const safeStem = rawStem
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 80) || 'tesselforge_export';

    if (isSceneJson || (targetExt === 'json' && rawStem.endsWith('.scene'))) {
        return `${safeStem.replace(/\.scene$/i, '')}.scene.json`;
    }

    return `${safeStem}.${targetExt}`;
}

/**
 * Decodes an incoming save-export payload (base64 binary or UTF-8 text) safely with size enforcement.
 */
export function decodeExportPayload(input: {
    dataBase64?: unknown;
    glbBase64?: unknown;
    textContent?: unknown;
}): { buffer: Buffer } | { error: string } {
    const b64 = typeof input.dataBase64 === 'string'
        ? input.dataBase64
        : typeof input.glbBase64 === 'string'
            ? input.glbBase64
            : null;

    if (b64 !== null) {
        if (b64.length === 0) {
            return { error: 'Export binary payload is empty.' };
        }
        // Quick size estimate before decoding
        const approxBytes = Math.ceil((b64.length * 3) / 4);
        if (approxBytes > MAX_EXPORT_PAYLOAD_BYTES) {
            return { error: 'Export payload exceeds maximum allowed size (35 MB).' };
        }
        const buffer = Buffer.from(b64, 'base64');
        if (buffer.byteLength === 0) {
            return { error: 'Decoded binary export payload is empty.' };
        }
        if (buffer.byteLength > MAX_EXPORT_PAYLOAD_BYTES) {
            return { error: 'Export payload exceeds maximum allowed size (35 MB).' };
        }
        return { buffer };
    }

    if (typeof input.textContent === 'string') {
        const buffer = Buffer.from(input.textContent, 'utf8');
        if (buffer.byteLength === 0) {
            return { error: 'Export text payload is empty.' };
        }
        if (buffer.byteLength > MAX_EXPORT_PAYLOAD_BYTES) {
            return { error: 'Export payload exceeds maximum allowed size (35 MB).' };
        }
        return { buffer };
    }

    return { error: 'Missing export data (expected dataBase64 or textContent).' };
}

export function formatFileSize(sizeBytes: number): string {
    const sizeKB = sizeBytes / 1024;
    return sizeKB >= 1024
        ? `${(sizeKB / 1024).toFixed(2)} MB`
        : `${sizeKB.toFixed(1)} KB`;
}

export function categorizeAssetMetadata(
    fileName: string,
    sizeBytes: number,
    modifiedTimeMs: number,
    relativeDir = '3d-assets',
    code?: string
): WebCategorizedAsset {
    const extension = path.extname(fileName).toLowerCase().replace('.', '');
    const lowerName = fileName.toLowerCase();

    let format = extension;
    let type: WebCategorizedAsset['type'] = 'mesh';

    if (extension === 'js' || extension === 'ts' || extension === 'tsx') {
        type = 'procedural';
        format = extension;
    } else if (lowerName.endsWith('.scene.json') || extension === 'json') {
        type = 'scene';
        format = 'json';
    } else if (extension === 'html') {
        type = 'web';
        format = 'html';
    } else if (extension === 'glb' || extension === 'gltf') {
        type = 'mesh';
        format = extension;
    } else if (extension === 'urdf') {
        type = 'model';
        format = 'urdf';
    }

    let category: WebCategorizedAsset['category'] = 'General 3D';
    const tags: string[] = [format.toUpperCase()];

    if (extension === 'urdf') {
        category = 'Sci-Fi & Tech';
        tags.push('Robotics', 'URDF');
    } else if (/river|bridge|land|terrain|water|tree|pine|birch|oak|rock|boulder|mountain|sanctuary|island|forest|meadow|grass|world|biome|valley/i.test(lowerName)) {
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
    } else if (type === 'procedural' || type === 'web') {
        category = 'Procedural Code';
        tags.push('Parametric', 'Three.js');
    }

    const date = new Date(modifiedTimeMs);
    const modifiedFormatted = date.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });

    const cleanTitle = fileName
        .replace(/\.scene\.json$/i, '')
        .replace(/\.(glb|gltf|js|ts|tsx|json|obj|stl|ply|usdz|html|urdf)$/i, '')
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());

    const relativePath = path.posix.join(relativeDir, fileName);

    return {
        id: `ws_${fileName.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
        name: cleanTitle,
        relativePath,
        fileName,
        extension,
        format,
        type,
        category,
        sizeBytes,
        sizeFormatted: formatFileSize(sizeBytes),
        modifiedTimeMs,
        modifiedFormatted,
        tags,
        code,
        isWorkspaceAsset: true
    };
}

export async function listWorkspaceAssets(assetsDir: string): Promise<WebCategorizedAsset[]> {
    if (!fs.existsSync(assetsDir)) {
        return [];
    }

    const entries = await fs.promises.readdir(assetsDir, { withFileTypes: true });
    const results: WebCategorizedAsset[] = [];

    for (const entry of entries) {
        if (!entry.isFile()) continue;
        if (entry.name.startsWith('.')) continue;
        if (!SUPPORTED_ASSET_EXT_RE.test(entry.name) || IGNORED_EXT_RE.test(entry.name)) {
            continue;
        }

        const fullPath = path.join(assetsDir, entry.name);
        try {
            const stat = await fs.promises.stat(fullPath);
            const ext = path.extname(entry.name).toLowerCase();
            let code: string | undefined;
            if (ext === '.js' || ext === '.ts' || ext === '.tsx') {
                code = await fs.promises.readFile(fullPath, 'utf8');
            }
            results.push(categorizeAssetMetadata(entry.name, stat.size, stat.mtimeMs, '3d-assets', code));
        } catch {
            // Skip unreadable entries
        }
    }

    return results.sort((a, b) => b.modifiedTimeMs - a.modifiedTimeMs);
}
