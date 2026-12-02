/**
 * test/mocks/three.ts
 * In-memory Three.js simulation for Viewport HUD metrics, scene traversal, wireframe toggles, and GLTF export.
 */
import { createSyntheticGlb } from '../fixtures/test-glb-generator.ts';

export interface ViewportMetrics {
  triangles: number;
  vertices: number;
  submeshes: number;
  textures: number;
  textureResolutions: string[];
  estimatedFileSize: number; // bytes
  drawCalls: number;
  dimensions: { x: number; y: number; z: number };
}

export class MockBufferAttribute {
  public array: Float32Array | Uint16Array | Uint32Array;
  public count: number;
  public itemSize: number;

  constructor(array: Float32Array | Uint16Array | Uint32Array, itemSize: number) {
    this.array = array;
    this.itemSize = itemSize;
    this.count = array.length / itemSize;
  }
}

export class MockBufferGeometry {
  public attributes: Record<string, MockBufferAttribute> = {};
  public index: MockBufferAttribute | null = null;
  public isDisposed = false;

  public setAttribute(name: string, attribute: MockBufferAttribute): this {
    this.attributes[name] = attribute;
    return this;
  }

  public setIndex(index: MockBufferAttribute): this {
    this.index = index;
    return this;
  }

  public computeVertexNormals(): void {}
  public dispose(): void {
    this.isDisposed = true;
  }
}

export class MockMaterial {
  public wireframe = false;
  public color = 0xffffff;
  public roughness = 0.5;
  public metalness = 0.5;
  public map?: any;
  public normalMap?: any;
  public needsUpdate = false;
  public isDisposed = false;

  constructor(params: any = {}) {
    Object.assign(this, params);
  }

  public dispose(): void {
    this.isDisposed = true;
    if (this.map && typeof this.map.dispose === 'function') this.map.dispose();
  }
}

export class MockObject3D {
  public name = '';
  public children: MockObject3D[] = [];
  public position = { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };
  public scale = { x: 1, y: 1, z: 1, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } };
  public parent: MockObject3D | null = null;

  public add(...objects: MockObject3D[]): this {
    for (const obj of objects) {
      obj.parent = this;
      this.children.push(obj);
    }
    return this;
  }

  public remove(obj: MockObject3D): this {
    const idx = this.children.indexOf(obj);
    if (idx >= 0) {
      this.children.splice(idx, 1);
      obj.parent = null;
    }
    return this;
  }

  public traverse(callback: (obj: MockObject3D) => void): void {
    callback(this);
    for (const child of this.children) {
      child.traverse(callback);
    }
  }
}

export class MockMesh extends MockObject3D {
  public isMesh = true;
  public geometry: MockBufferGeometry;
  public material: MockMaterial | MockMaterial[];
  public castShadow = true;
  public receiveShadow = true;

  constructor(geometry: MockBufferGeometry, material: MockMaterial | MockMaterial[]) {
    super();
    this.geometry = geometry;
    this.material = material;
  }
}

export class MockGroup extends MockObject3D {}

// Three.js Mock Factory
export const THREE_MOCK = {
  Group: MockGroup,
  Mesh: MockMesh,
  BufferGeometry: MockBufferGeometry,
  BufferAttribute: MockBufferAttribute,
  MeshStandardMaterial: MockMaterial,
  MeshPhysicalMaterial: MockMaterial,
  BoxGeometry: class extends MockBufferGeometry {
    constructor(w = 1, h = 1, d = 1) {
      super();
      const pos = new Float32Array(24 * 3);
      const idx = new Uint16Array(36);
      this.setAttribute('position', new MockBufferAttribute(pos, 3));
      this.setIndex(new MockBufferAttribute(idx, 1));
    }
  },
  SphereGeometry: class extends MockBufferGeometry {
    constructor(r = 1, wSeg = 32, hSeg = 16) {
      super();
      const vertCount = (wSeg + 1) * (hSeg + 1);
      const pos = new Float32Array(vertCount * 3);
      const idx = new Uint16Array(wSeg * hSeg * 6);
      this.setAttribute('position', new MockBufferAttribute(pos, 3));
      this.setIndex(new MockBufferAttribute(idx, 1));
    }
  },
  CylinderGeometry: class extends MockBufferGeometry {
    constructor(rt = 1, rb = 1, h = 1, seg = 16) {
      super();
      const vertCount = (seg + 1) * 2;
      const pos = new Float32Array(vertCount * 3);
      const idx = new Uint16Array(seg * 6);
      this.setAttribute('position', new MockBufferAttribute(pos, 3));
      this.setIndex(new MockBufferAttribute(idx, 1));
    }
  },
  ConeGeometry: class extends MockBufferGeometry {
    constructor(r = 1, h = 1, seg = 16) {
      super();
      const vertCount = seg + 2;
      const pos = new Float32Array(vertCount * 3);
      const idx = new Uint16Array(seg * 3);
      this.setAttribute('position', new MockBufferAttribute(pos, 3));
      this.setIndex(new MockBufferAttribute(idx, 1));
    }
  },
  TorusGeometry: class extends MockBufferGeometry {
    constructor(r = 1, tube = 0.4, radSeg = 8, tubSeg = 16) {
      super();
      const vertCount = (radSeg + 1) * (tubSeg + 1);
      const pos = new Float32Array(vertCount * 3);
      const idx = new Uint16Array(radSeg * tubSeg * 6);
      this.setAttribute('position', new MockBufferAttribute(pos, 3));
      this.setIndex(new MockBufferAttribute(idx, 1));
    }
  }
};

/**
 * Calculates live viewport metrics matching Viewport HUD specification
 */
export function calculateModelMetrics(model: MockObject3D, knownGlbByteSize?: number): ViewportMetrics {
  let triangles = 0;
  let vertices = 0;
  let submeshes = 0;
  let rawGeometryBytes = 0;
  let rawTextureBytes = 0;
  const textures = new Set<any>();
  const textureResolutions: string[] = [];

  model.traverse((child) => {
    if ((child as MockMesh).isMesh) {
      submeshes++;
      const mesh = child as MockMesh;
      const geom = mesh.geometry;

      if (geom) {
        if (geom.index) {
          triangles += geom.index.count / 3;
          rawGeometryBytes += geom.index.array.byteLength;
        } else if (geom.attributes.position) {
          triangles += geom.attributes.position.count / 3;
        }

        if (geom.attributes.position) {
          vertices += geom.attributes.position.count;
        }

        for (const name in geom.attributes) {
          rawGeometryBytes += geom.attributes[name].array.byteLength;
        }
      }

      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((mat) => {
        if (mat?.map) {
          textures.add(mat.map);
          if (mat.map.width && mat.map.height) {
            textureResolutions.push(`${mat.map.width}x${mat.map.height}`);
            rawTextureBytes += mat.map.width * mat.map.height * 4;
          }
        }
      });
    }
  });

  let estimatedFileSize = 0;
  if (knownGlbByteSize) {
    estimatedFileSize = knownGlbByteSize;
  } else {
    estimatedFileSize = Math.round((rawGeometryBytes * 0.35) + (rawTextureBytes * 0.2) + 1024);
  }

  return {
    triangles: Math.round(triangles),
    vertices,
    submeshes,
    textures: textures.size,
    textureResolutions: [...new Set(textureResolutions)],
    estimatedFileSize,
    drawCalls: submeshes,
    dimensions: { x: 2.0, y: 2.0, z: 2.0 }
  };
}

/**
 * Non-destructive wireframe toggle traversal
 */
export function toggleWireframe(root: MockObject3D, enabled: boolean): boolean {
  root.traverse((child) => {
    if ((child as MockMesh).isMesh) {
      const mesh = child as MockMesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        if (m) {
          m.wireframe = enabled;
          m.needsUpdate = true;
        }
      });
    }
  });
  return enabled;
}

/**
 * Deep resource disposal
 */
export function disposeHierarchy(root: MockObject3D): void {
  root.traverse((child) => {
    if ((child as MockMesh).isMesh) {
      const mesh = child as MockMesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => m?.dispose());
    }
  });
}

/**
 * Simulates GLTFExporter converting MockObject3D to binary GLB
 */
export function exportMockSceneToGlb(root: MockObject3D): Promise<Uint8Array> {
  const metrics = calculateModelMetrics(root);
  const glb = createSyntheticGlb({
    triangleCount: Math.max(1, metrics.triangles),
    vertexCount: Math.max(3, metrics.vertices),
    includeTexture: metrics.textures > 0
  });
  return Promise.resolve(glb);
}
