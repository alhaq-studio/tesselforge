import * as THREE from 'three';

export interface ManifoldMeshData {
    numProp: number;
    vertProperties: Float32Array;
    triVerts: Uint32Array;
}

export interface ManifoldLikeModule {
    Manifold: unknown;
    CrossSection?: unknown;
}

let cachedManifoldModule: ManifoldLikeModule | null = null;
let manifoldLoadPromise: Promise<ManifoldLikeModule> | null = null;

/**
 * Lazily loads `manifold-3d` WASM on demand so initial startup stays fast.
 * Throws a descriptive error if `manifold-3d` is not yet installed.
 */
export async function getManifoldModule(): Promise<ManifoldLikeModule> {
    if (cachedManifoldModule) {
        return cachedManifoldModule;
    }

    if (!manifoldLoadPromise) {
        manifoldLoadPromise = (async () => {
            try {
                // Dynamic import keeps `manifold-3d` optional until installed.
                const modName = 'manifold-3d';
                const imported = await import(modName);
                const initFn = imported.default ?? imported;
                const wasm = typeof initFn === 'function' ? await initFn() : initFn;
                if (typeof wasm.setup === 'function') {
                    wasm.setup();
                }
                cachedManifoldModule = wasm as ManifoldLikeModule;
                return cachedManifoldModule;
            } catch (err) {
                manifoldLoadPromise = null;
                const message = err instanceof Error ? err.message : String(err);
                throw new Error(
                    `[TesselForge Engine] manifold-3d WASM is unavailable (${message}). ` +
                    'Install it with: npm install manifold-3d'
                );
            }
        })();
    }

    return manifoldLoadPromise;
}

/**
 * Converts a `manifold.getMesh()` result into an indexed `THREE.BufferGeometry`
 * with computed vertex normals.
 */
export function manifoldMeshToBufferGeometry(mesh: ManifoldMeshData): THREE.BufferGeometry {
    const stride = mesh.numProp || 3;
    const vertCount = Math.floor(mesh.vertProperties.length / stride);
    const positions = new Float32Array(vertCount * 3);

    for (let i = 0; i < vertCount; i++) {
        const src = i * stride;
        const dst = i * 3;
        positions[dst] = mesh.vertProperties[src];
        positions[dst + 1] = mesh.vertProperties[src + 1];
        positions[dst + 2] = mesh.vertProperties[src + 2];
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.triVerts), 1));
    geometry.computeVertexNormals();
    return geometry;
}
