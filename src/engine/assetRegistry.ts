/**
 * Host-agnostic 3D Asset Registry contract for the model selector dropdown.
 * Zero host SDK imports (no vscode, fs, Electron, or Tauri).
 *
 * Host adapters implement AssetRegistryAdapter:
 * - Antigravity Plugin: reads ${PLUGIN_DATA}/3d-assets/ via MCP
 * - Web App (apps/web): reads uploaded Files / IndexedDB
 * - Desktop App (Tauri v2): reads local OS folder via @tauri-apps/plugin-fs
 */
export interface AssetEntry {
    id: string;
    name: string;
    format: 'glb' | 'gltf' | 'obj' | 'usdz' | 'procedural';
    sizeBytes?: number;
    source: 'builtin' | 'plugin-data' | 'browser' | 'filesystem';
}

export interface AssetRegistryAdapter {
    listAssets(): Promise<AssetEntry[]>;
    loadAssetBuffer(id: string): Promise<ArrayBuffer>;
}

export const BUILTIN_SAMPLE_ASSETS: AssetEntry[] = [
    { id: 'box', name: 'Sample Box', format: 'procedural', source: 'builtin' },
    { id: 'cylinder', name: 'Cylinder', format: 'procedural', source: 'builtin' },
    { id: 'chair', name: 'Chair Assembly', format: 'procedural', source: 'builtin' }
];

/**
 * In-memory registry used by Web and Desktop shells to register
 * user-loaded files alongside built-in procedural samples.
 */
export class InMemoryAssetRegistry implements AssetRegistryAdapter {
    private readonly entries = new Map<string, AssetEntry>();
    private readonly buffers = new Map<string, ArrayBuffer>();

    constructor(includeBuiltins = true) {
        if (includeBuiltins) {
            for (const entry of BUILTIN_SAMPLE_ASSETS) {
                this.entries.set(entry.id, entry);
            }
        }
    }

    register(entry: AssetEntry, buffer?: ArrayBuffer): void {
        this.entries.set(entry.id, entry);
        if (buffer) {
            this.buffers.set(entry.id, buffer);
        }
    }

    remove(id: string): void {
        this.entries.delete(id);
        this.buffers.delete(id);
    }

    async listAssets(): Promise<AssetEntry[]> {
        return Array.from(this.entries.values());
    }

    async loadAssetBuffer(id: string): Promise<ArrayBuffer> {
        const buf = this.buffers.get(id);
        if (!buf) {
            throw new Error(`Asset buffer not found for id: "${id}"`);
        }
        return buf;
    }
}
