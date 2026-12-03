import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as path from 'path';
import {
    ALL_EXPORT_FORMATS,
    categorizeAssetMetadata,
    decodeExportPayload,
    formatFileSize,
    resolveSafeAssetPath,
    sanitizeExportFileName
} from './assetUtils';

describe('assetUtils', () => {
    const baseDir = '/workspace/3d-assets';

    it('resolves valid relative paths inside baseDir', () => {
        const resolved = resolveSafeAssetPath(baseDir, '3d-assets/default_pbr_showcase.glb');
        assert.equal(resolved, path.resolve(baseDir, 'default_pbr_showcase.glb'));

        const direct = resolveSafeAssetPath(baseDir, 'procedural_cyberpunk_energy_core.glb');
        assert.equal(direct, path.resolve(baseDir, 'procedural_cyberpunk_energy_core.glb'));
    });

    it('rejects path traversal, dotfiles, null bytes, and prefix-bypass paths', () => {
        assert.equal(resolveSafeAssetPath(baseDir, '../server.ts'), null);
        assert.equal(resolveSafeAssetPath(baseDir, '../../etc/passwd'), null);
        assert.equal(resolveSafeAssetPath(baseDir, '3d-assets/../../package.json'), null);
        assert.equal(resolveSafeAssetPath(baseDir, '.tesselforge-projects.json'), null);
        assert.equal(resolveSafeAssetPath(baseDir, 'sub/.hidden.glb'), null);
        assert.equal(resolveSafeAssetPath(baseDir, 'model.glb\0.txt'), null);
        assert.equal(resolveSafeAssetPath(baseDir, ''), null);
    });

    it('sanitizes filenames across all 11 supported export formats', () => {
        assert.equal(ALL_EXPORT_FORMATS.length, 11);
        for (const fmt of ALL_EXPORT_FORMATS) {
            const safe = sanitizeExportFileName(`../My Awesome Model.${fmt}`, fmt);
            assert.ok(safe, `expected valid filename for ${fmt}`);
            assert.ok(!safe.includes('..'));
            assert.ok(safe.endsWith(`.${fmt}`), `expected .${fmt} suffix, got ${safe}`);
        }
        assert.equal(sanitizeExportFileName('scene_export.scene.json', 'json'), 'scene_export.scene.json');
        assert.equal(sanitizeExportFileName('evil.exe', 'exe'), null);
        assert.equal(sanitizeExportFileName('.env', 'js'), null);
    });

    it('decodes base64 and text export payloads and rejects empty payloads', () => {
        const binRes = decodeExportPayload({ dataBase64: Buffer.from('glTF').toString('base64') });
        assert.ok('buffer' in binRes);
        assert.equal(binRes.buffer.toString('utf8'), 'glTF');

        const txtRes = decodeExportPayload({ textContent: 'export function createModel() {}' });
        assert.ok('buffer' in txtRes);
        assert.ok(txtRes.buffer.byteLength > 10);

        const emptyRes = decodeExportPayload({ textContent: '' });
        assert.ok('error' in emptyRes);
    });

    it('formats file sizes cleanly in KB and MB', () => {
        assert.equal(formatFileSize(1536), '1.5 KB');
        assert.equal(formatFileSize(2 * 1024 * 1024), '2.00 MB');
    });

    it('categorizes assets across domains and procedural formats', () => {
        const river = categorizeAssetMetadata('photorealistic_world_river_bridge.glb', 250000, Date.now());
        assert.equal(river.category, 'Nature & World');
        assert.equal(river.format, 'glb');

        const cyber = categorizeAssetMetadata('procedural_cyberpunk_energy_core.glb', 180000, Date.now());
        assert.equal(cyber.category, 'Sci-Fi & Tech');

        const r3f = categorizeAssetMetadata('astro_model.tsx', 4096, Date.now(), '3d-assets', 'export default function Astro() {}');
        assert.equal(r3f.category, 'Procedural Code');
        assert.equal(r3f.format, 'tsx');
    });
});
