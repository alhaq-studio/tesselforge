import * as fs from 'fs';
import * as path from 'path';
import type * as THREE from 'three';

export interface GlbMaterialOptions {
    name?: string;
    /** Hex color integer (e.g. 0xc5a059) */
    color?: number;
    metallic?: number;
    roughness?: number;
}

export interface GlbExportResult {
    outputPath: string;
    bytes: number;
    triangleCount: number;
}

function padTo4(buf: Buffer, padByte: number): Buffer {
    const rem = buf.length % 4;
    if (rem === 0) return buf;
    return Buffer.concat([buf, Buffer.alloc(4 - rem, padByte)]);
}

/**
 * Headless, zero-dependency binary glTF 2.0 (.glb) writer with embedded PBR
 * metallic-roughness material metadata. Works 100% offline in Node stdio.
 */
export function writeGeometryAsGlb(
    geometry: THREE.BufferGeometry,
    outputPath: string,
    nodeName = 'part',
    material: GlbMaterialOptions = {}
): GlbExportResult {
    const posAttr = geometry.getAttribute('position');
    if (!posAttr) {
        throw new Error('BufferGeometry is missing a "position" attribute.');
    }

    if (!geometry.getAttribute('normal')) {
        geometry.computeVertexNormals();
    }
    const normAttr = geometry.getAttribute('normal');
    const indexAttr = geometry.getIndex();

    const posArray = new Float32Array(posAttr.count * 3);
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < posAttr.count; i++) {
        const x = posAttr.getX(i);
        const y = posAttr.getY(i);
        const z = posAttr.getZ(i);
        posArray[i * 3] = x;
        posArray[i * 3 + 1] = y;
        posArray[i * 3 + 2] = z;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;
    }

    const normArray = new Float32Array(normAttr.count * 3);
    for (let i = 0; i < normAttr.count; i++) {
        normArray[i * 3] = normAttr.getX(i);
        normArray[i * 3 + 1] = normAttr.getY(i);
        normArray[i * 3 + 2] = normAttr.getZ(i);
    }

    const idxCount = indexAttr ? indexAttr.count : posAttr.count;
    const idxArray = new Uint32Array(idxCount);
    for (let i = 0; i < idxCount; i++) {
        idxArray[i] = indexAttr ? indexAttr.getX(i) : i;
    }

    const posBuf = Buffer.from(posArray.buffer, posArray.byteOffset, posArray.byteLength);
    const normBuf = Buffer.from(normArray.buffer, normArray.byteOffset, normArray.byteLength);
    const idxBuf = Buffer.from(idxArray.buffer, idxArray.byteOffset, idxArray.byteLength);

    const binBody = padTo4(Buffer.concat([posBuf, normBuf, idxBuf]), 0x00);

    const hex = material.color ?? 0x8d939c;
    const r = ((hex >> 16) & 0xff) / 255;
    const g = ((hex >> 8) & 0xff) / 255;
    const b = (hex & 0xff) / 255;
    const metallic = material.metallic ?? 0.5;
    const roughness = material.roughness ?? 0.4;

    const gltf = {
        asset: { version: '2.0', generator: 'TesselForge' },
        scene: 0,
        scenes: [{ nodes: [0] }],
        nodes: [{ name: nodeName, mesh: 0 }],
        materials: [
            {
                name: material.name ?? 'pbrMaterial',
                pbrMetallicRoughness: {
                    baseColorFactor: [
                        Number(r.toFixed(4)),
                        Number(g.toFixed(4)),
                        Number(b.toFixed(4)),
                        1.0
                    ],
                    metallicFactor: metallic,
                    roughnessFactor: roughness
                }
            }
        ],
        meshes: [
            {
                name: nodeName,
                primitives: [
                    {
                        attributes: { POSITION: 0, NORMAL: 1 },
                        indices: 2,
                        material: 0
                    }
                ]
            }
        ],
        buffers: [{ byteLength: binBody.length }],
        bufferViews: [
            { buffer: 0, byteOffset: 0, byteLength: posBuf.length, target: 34962 },
            { buffer: 0, byteOffset: posBuf.length, byteLength: normBuf.length, target: 34962 },
            { buffer: 0, byteOffset: posBuf.length + normBuf.length, byteLength: idxBuf.length, target: 34963 }
        ],
        accessors: [
            {
                bufferView: 0,
                componentType: 5126,
                count: posAttr.count,
                type: 'VEC3',
                min: [minX, minY, minZ],
                max: [maxX, maxY, maxZ]
            },
            {
                bufferView: 1,
                componentType: 5126,
                count: normAttr.count,
                type: 'VEC3'
            },
            {
                bufferView: 2,
                componentType: 5125,
                count: idxCount,
                type: 'SCALAR'
            }
        ]
    };

    const jsonBuf = padTo4(Buffer.from(JSON.stringify(gltf), 'utf8'), 0x20);

    const totalLength = 12 + 8 + jsonBuf.length + 8 + binBody.length;
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0); // 'glTF'
    header.writeUInt32LE(2, 4); // version 2
    header.writeUInt32LE(totalLength, 8);

    const jsonChunkHeader = Buffer.alloc(8);
    jsonChunkHeader.writeUInt32LE(jsonBuf.length, 0);
    jsonChunkHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

    const binChunkHeader = Buffer.alloc(8);
    binChunkHeader.writeUInt32LE(binBody.length, 0);
    binChunkHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

    const out = Buffer.concat([header, jsonChunkHeader, jsonBuf, binChunkHeader, binBody]);
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    fs.writeFileSync(outputPath, out);

    return {
        outputPath,
        bytes: out.length,
        triangleCount: Math.floor(idxCount / 3)
    };
}
