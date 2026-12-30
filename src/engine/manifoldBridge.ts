import * as THREE from "three";

type ManifoldModule = {
  Manifold: {
    cube(size: [number, number, number], center?: boolean): ManifoldShape;
    cylinder(
      height: number,
      radiusLow: number,
      radiusHigh?: number,
      circularSegments?: number,
      center?: boolean,
    ): ManifoldShape;
    sphere(radius: number, circularSegments?: number): ManifoldShape;
    union(a: ManifoldShape, b: ManifoldShape): ManifoldShape;
    difference(a: ManifoldShape, b: ManifoldShape): ManifoldShape;
    intersection(a: ManifoldShape, b: ManifoldShape): ManifoldShape;
  };
};

export interface ManifoldShape {
  getMesh(): {
    numProp: number;
    vertProperties: Float32Array;
    triVerts: Uint32Array;
  };
  delete?(): void;
}

let _modulePromise: Promise<ManifoldModule> | null = null;

/**
 * Lazy-loads the `manifold-3d` WASM kernel once per process.
 */
export async function getManifold(): Promise<ManifoldModule> {
  if (!_modulePromise) {
    _modulePromise = (async () => {
      const dynamicImport = new Function("spec", "return import(spec)") as (spec: string) => Promise<{ default?: unknown }>;
      const mod = await dynamicImport("manifold-3d");
      const factory = (mod.default ?? mod) as unknown as () => Promise<ManifoldModule>;
      const wasm = await factory();
      const setupFn = (wasm as unknown as { setup?: () => void }).setup;
      if (typeof setupFn === "function") {
        setupFn.call(wasm);
      }
      return wasm;
    })();
  }
  return _modulePromise;
}

/**
 * Converts a Manifold watertight mesh into an indexed THREE.BufferGeometry
 * with computed vertex normals.
 */
export function manifoldToBufferGeometry(shape: ManifoldShape): THREE.BufferGeometry {
  const mesh = shape.getMesh();
  const stride = Math.max(3, mesh.numProp || 3);
  const vertCount = Math.floor(mesh.vertProperties.length / stride);
  const positions = new Float32Array(vertCount * 3);

  for (let i = 0; i < vertCount; i++) {
    positions[i * 3] = mesh.vertProperties[i * stride];
    positions[i * 3 + 1] = mesh.vertProperties[i * stride + 1];
    positions[i * 3 + 2] = mesh.vertProperties[i * stride + 2];
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(mesh.triVerts), 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();

  // Generate normalized [0, 1] box-projected UVs so textured GLB parts render cleanly
  const bb = geometry.boundingBox!;
  const sizeX = Math.max(1e-6, bb.max.x - bb.min.x);
  const sizeY = Math.max(1e-6, bb.max.y - bb.min.y);
  const sizeZ = Math.max(1e-6, bb.max.z - bb.min.z);
  const normAttr = geometry.getAttribute("normal");
  const uvs = new Float32Array(vertCount * 2);
  for (let i = 0; i < vertCount; i++) {
    const x = positions[i * 3];
    const y = positions[i * 3 + 1];
    const z = positions[i * 3 + 2];
    const ax = Math.abs(normAttr.getX(i));
    const ay = Math.abs(normAttr.getY(i));
    const az = Math.abs(normAttr.getZ(i));
    if (az >= ax && az >= ay) {
      uvs[i * 2] = (x - bb.min.x) / sizeX;
      uvs[i * 2 + 1] = (y - bb.min.y) / sizeY;
    } else if (ay >= ax && ay >= az) {
      uvs[i * 2] = (x - bb.min.x) / sizeX;
      uvs[i * 2 + 1] = (z - bb.min.z) / sizeZ;
    } else {
      uvs[i * 2] = (z - bb.min.z) / sizeZ;
      uvs[i * 2 + 1] = (y - bb.min.y) / sizeY;
    }
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  return geometry;
}
