import * as fs from 'fs';
import * as path from 'path';

export interface UrdfMeshMapEntry {
    mimeType: string;
    base64: string;
}

export function collectUrdfLocalMeshMap(
    urdfPath: string,
    allowedRootDir: string,
    maxTotalBytes = 4 * 1024 * 1024
): { meshMap: Record<string, UrdfMeshMapEntry>; skippedMeshes: string[] } {
    const meshMap: Record<string, UrdfMeshMapEntry> = {};
    const skippedMeshes: string[] = [];
    const urdfDir = path.resolve(path.dirname(urdfPath));
    const rootDir = path.resolve(allowedRootDir);
    const mimeByExt: Record<string, string> = {
        '.stl': 'application/octet-stream',
        '.glb': 'model/gltf-binary',
        '.gltf': 'model/gltf+json',
        '.obj': 'text/plain; charset=utf-8'
    };

    let xmlText = '';
    try {
        xmlText = fs.readFileSync(urdfPath, 'utf8');
    } catch {
        return { meshMap, skippedMeshes };
    }

    const seen = new Set<string>();
    const meshRe = /<mesh\b[^>]*\bfilename\s*=\s*["']([^"']+)["']/gi;
    let totalBytes = 0;
    let match: RegExpExecArray | null;
    while ((match = meshRe.exec(xmlText)) !== null) {
        const rawRef = match[1].trim();
        if (!rawRef || seen.has(rawRef)) continue;
        seen.add(rawRef);

        if (/^(https?|ftp|data|package):/i.test(rawRef)) {
            skippedMeshes.push(rawRef);
            continue;
        }
        const cleaned = rawRef.startsWith('file://')
            ? decodeURIComponent(rawRef.replace(/^file:\/\//i, ''))
            : rawRef;
        const candidate = path.isAbsolute(cleaned)
            ? path.resolve(cleaned)
            : path.resolve(urdfDir, cleaned);

        const insideUrdfDir = candidate === urdfDir || candidate.startsWith(urdfDir + path.sep);
        const insideRootDir = candidate === rootDir || candidate.startsWith(rootDir + path.sep);
        if (!insideUrdfDir && !insideRootDir) {
            skippedMeshes.push(rawRef);
            continue;
        }

        const ext = path.extname(candidate).toLowerCase();
        if (!mimeByExt[ext] || !fs.existsSync(candidate)) {
            skippedMeshes.push(rawRef);
            continue;
        }

        try {
            const realUrdfDir = fs.realpathSync(urdfDir);
            const realRootDir = fs.existsSync(rootDir) ? fs.realpathSync(rootDir) : rootDir;
            const realCandidate = fs.realpathSync(candidate);
            const realInsideUrdf = realCandidate === realUrdfDir || realCandidate.startsWith(realUrdfDir + path.sep);
            const realInsideRoot = realCandidate === realRootDir || realCandidate.startsWith(realRootDir + path.sep);
            if (!realInsideUrdf && !realInsideRoot) {
                skippedMeshes.push(rawRef);
                continue;
            }
            const stat = fs.statSync(realCandidate);
            if (!stat.isFile() || totalBytes + stat.size > maxTotalBytes) {
                skippedMeshes.push(rawRef);
                continue;
            }
            const bytes = fs.readFileSync(realCandidate);
            totalBytes += bytes.length;
            meshMap[rawRef] = {
                mimeType: mimeByExt[ext],
                base64: bytes.toString('base64')
            };
        } catch {
            skippedMeshes.push(rawRef);
        }
    }

    return { meshMap, skippedMeshes };
}
