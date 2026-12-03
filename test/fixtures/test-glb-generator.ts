/**
 * test/fixtures/test-glb-generator.ts
 * Generates valid and synthetic GLB binary buffers for unit, integration, and E2E testing.
 */

export interface SyntheticGlbOptions {
  triangleCount?: number;
  vertexCount?: number;
  includeNormals?: boolean;
  includeUvs?: boolean;
  includeTexture?: boolean;
  textureWidth?: number;
  textureHeight?: number;
  dracoExtension?: boolean;
  payloadPaddingBytes?: number;
}

/**
 * Creates a valid glTF 2.0 binary (.glb) buffer.
 */
export function createSyntheticGlb(options: SyntheticGlbOptions = {}): Uint8Array {
  const triCount = options.triangleCount ?? 12; // Default cube (12 triangles)
  const vertCount = options.vertexCount ?? 24;

  // Generate synthetic vertex positions (float32 x, y, z)
  const positionBuffer = new Float32Array(vertCount * 3);
  for (let i = 0; i < vertCount * 3; i++) {
    positionBuffer[i] = (Math.sin(i) * 2.0);
  }

  // Generate synthetic indices (uint16)
  const indexCount = triCount * 3;
  const indexBuffer = new Uint16Array(indexCount);
  for (let i = 0; i < indexCount; i++) {
    indexBuffer[i] = i % vertCount;
  }

  // Generate synthetic texture image data if requested (1x1 or custom PNG/RGBA)
  let imageBytes = new Uint8Array(0);
  if (options.includeTexture) {
    const w = options.textureWidth ?? 64;
    const h = options.textureHeight ?? 64;
    imageBytes = new Uint8Array(w * h * 4);
    for (let i = 0; i < imageBytes.length; i += 4) {
      imageBytes[i] = 255;     // R
      imageBytes[i + 1] = 128; // G
      imageBytes[i + 2] = 0;   // B
      imageBytes[i + 3] = 255; // A
    }
  }

  // Optional payload padding for testing >5MB budget gating
  const paddingBytes = options.payloadPaddingBytes ?? 0;
  const paddingData = new Uint8Array(paddingBytes);

  // Pack BIN chunk buffer
  const posByteLength = positionBuffer.byteLength;
  const idxByteLength = indexBuffer.byteLength;
  const imgByteLength = imageBytes.byteLength;
  const totalBinLength = posByteLength + idxByteLength + imgByteLength + paddingBytes;
  
  // Pad BIN chunk to 4-byte boundary
  const binPadding = (4 - (totalBinLength % 4)) % 4;
  const paddedBinLength = totalBinLength + binPadding;

  const binData = new Uint8Array(paddedBinLength);
  binData.set(new Uint8Array(positionBuffer.buffer), 0);
  binData.set(new Uint8Array(indexBuffer.buffer), posByteLength);
  if (imgByteLength > 0) {
    binData.set(imageBytes, posByteLength + idxByteLength);
  }
  if (paddingBytes > 0) {
    binData.set(paddingData, posByteLength + idxByteLength + imgByteLength);
  }

  // Build JSON metadata
  const gltfJson: any = {
    asset: {
      version: '2.0',
      generator: 'TesselForge Test Fixture'
    },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: 'SyntheticMesh' }],
    meshes: [
      {
        name: 'SyntheticMesh',
        primitives: [
          {
            attributes: {
              POSITION: 0
            },
            indices: 1,
            material: 0
          }
        ]
      }
    ],
    materials: [
      {
        name: 'DefaultMaterial',
        pbrMetallicRoughness: {
          baseColorFactor: [0.2, 0.6, 1.0, 1.0],
          metallicFactor: 0.8,
          roughnessFactor: 0.2
        }
      }
    ],
    accessors: [
      {
        bufferView: 0,
        byteOffset: 0,
        componentType: 5126, // FLOAT
        count: vertCount,
        type: 'VEC3',
        max: [2.0, 2.0, 2.0],
        min: [-2.0, -2.0, -2.0]
      },
      {
        bufferView: 1,
        byteOffset: 0,
        componentType: 5123, // UNSIGNED_SHORT
        count: indexCount,
        type: 'SCALAR',
        max: [vertCount - 1],
        min: [0]
      }
    ],
    bufferViews: [
      {
        buffer: 0,
        byteOffset: 0,
        byteLength: posByteLength,
        target: 34962 // ARRAY_BUFFER
      },
      {
        buffer: 0,
        byteOffset: posByteLength,
        byteLength: idxByteLength,
        target: 34963 // ELEMENT_ARRAY_BUFFER
      }
    ],
    buffers: [
      {
        byteLength: paddedBinLength
      }
    ]
  };

  if (options.includeTexture && imgByteLength > 0) {
    gltfJson.bufferViews.push({
      buffer: 0,
      byteOffset: posByteLength + idxByteLength,
      byteLength: imgByteLength
    });
    gltfJson.images = [
      {
        bufferView: 2,
        mimeType: 'image/png'
      }
    ];
    gltfJson.textures = [
      {
        source: 0
      }
    ];
    gltfJson.materials[0].pbrMetallicRoughness.baseColorTexture = {
      index: 0
    };
  }

  if (options.dracoExtension) {
    gltfJson.extensionsUsed = ['KHR_draco_mesh_compression'];
    gltfJson.extensionsRequired = ['KHR_draco_mesh_compression'];
    gltfJson.meshes[0].primitives[0].extensions = {
      KHR_draco_mesh_compression: {
        bufferView: 0,
        attributes: {
          POSITION: 0
        }
      }
    };
  }

  const jsonString = JSON.stringify(gltfJson);
  const jsonBuffer = Buffer.from(jsonString, 'utf8');
  const jsonPadding = (4 - (jsonBuffer.byteLength % 4)) % 4;
  const paddedJsonLength = jsonBuffer.byteLength + jsonPadding;

  const totalGlbLength = 12 + 8 + paddedJsonLength + 8 + paddedBinLength;

  const glbBuffer = new ArrayBuffer(totalGlbLength);
  const dataView = new DataView(glbBuffer);
  const uint8View = new Uint8Array(glbBuffer);

  // 1. GLB Header (12 bytes)
  dataView.setUint32(0, 0x46546C67, true); // Magic: 'glTF'
  dataView.setUint32(4, 2, true);          // Version: 2
  dataView.setUint32(8, totalGlbLength, true); // Total length

  // 2. JSON Chunk (8 bytes header + data)
  let offset = 12;
  dataView.setUint32(offset, paddedJsonLength, true);
  dataView.setUint32(offset + 4, 0x4E4F534A, true); // ChunkType: 'JSON'
  offset += 8;

  uint8View.set(jsonBuffer, offset);
  for (let i = 0; i < jsonPadding; i++) {
    uint8View[offset + jsonBuffer.byteLength + i] = 0x20; // Pad with spaces
  }
  offset += paddedJsonLength;

  // 3. BIN Chunk (8 bytes header + data)
  dataView.setUint32(offset, paddedBinLength, true);
  dataView.setUint32(offset + 4, 0x004E4942, true); // ChunkType: 'BIN\0'
  offset += 8;

  uint8View.set(binData, offset);

  return uint8View;
}

/**
 * Creates an invalid or corrupted GLB binary buffer for error-handling testing.
 */
export function createCorruptedGlb(type: 'bad_magic' | 'truncated' | 'bad_json' | 'zero_length'): Uint8Array {
  switch (type) {
    case 'bad_magic': {
      const valid = createSyntheticGlb();
      const corrupted = new Uint8Array(valid);
      corrupted[0] = 0x00;
      corrupted[1] = 0x00;
      corrupted[2] = 0x00;
      corrupted[3] = 0x00;
      return corrupted;
    }
    case 'truncated': {
      const valid = createSyntheticGlb();
      return valid.slice(0, 16); // Cut off midway through header
    }
    case 'bad_json': {
      const buffer = new Uint8Array(64);
      const view = new DataView(buffer.buffer);
      view.setUint32(0, 0x46546C67, true);
      view.setUint32(4, 2, true);
      view.setUint32(8, 64, true);
      view.setUint32(12, 44, true);
      view.setUint32(16, 0x4E4F534A, true);
      // Fill JSON chunk with non-JSON junk
      buffer.fill(0xFF, 20, 64);
      return buffer;
    }
    case 'zero_length': {
      return new Uint8Array(0);
    }
  }
}
