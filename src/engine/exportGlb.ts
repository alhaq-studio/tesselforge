import * as fs from 'fs';
import * as path from 'path';
import type * as THREE from 'three';

export interface GlbMaterialOptions {
    name?: string;
    /** Hex color integer (e.g. 0xc5a059) */
    color?: number;
    metallic?: number;
    roughness?: number;
    /** Optional RGB emissive factor [r, g, b] in 0..1 */
    emissive?: [number, number, number];
    /** Optional PNG bytes to embed as pbrMetallicRoughness.baseColorTexture */
    baseColorTexturePng?: Buffer;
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

export interface GlbScenePart {
    name: string;
    geometry: THREE.BufferGeometry;
    material?: GlbMaterialOptions;
}

/**
 * Headless, zero-dependency multi-part binary glTF 2.0 (.glb) writer.
 * Combines multiple named meshes into a single scene while preserving each
 * part's individual PBR metallic-roughness material.
 */
export function writeSceneAsGlb(
    parts: GlbScenePart[],
    outputPath: string
): GlbExportResult {
    if (!parts.length) {
        throw new Error('Cannot write empty scene to GLB.');
    }

    const binChunks: Buffer[] = [];
    let byteOffset = 0;
    let totalTriangles = 0;

    const bufferViews: Record<string, unknown>[] = [];
    const accessors: Record<string, unknown>[] = [];
    const images: Record<string, unknown>[] = [];
    const textures: Record<string, unknown>[] = [];
    const pngTextureCache = new Map<Buffer, number>();
    const materialCache = new Map<string, number>();
    const materials: Record<string, unknown>[] = [];
    const meshes: Record<string, unknown>[] = [];
    const nodes: Record<string, unknown>[] = [];
    const rootNodeIndices: number[] = [];

    for (let p = 0; p < parts.length; p++) {
        const part = parts[p];
        const geo = part.geometry;
        const posAttr = geo.getAttribute('position');
        if (!posAttr) continue;

        if (!geo.getAttribute('normal')) {
            geo.computeVertexNormals();
        }
        const normAttr = geo.getAttribute('normal');
        const uvAttr = geo.getAttribute('uv');
        const indexAttr = geo.getIndex();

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

        const posViewIdx = bufferViews.length;
        bufferViews.push({ buffer: 0, byteOffset, byteLength: posBuf.length, target: 34962 });
        binChunks.push(posBuf);
        byteOffset += posBuf.length;

        const normViewIdx = bufferViews.length;
        bufferViews.push({ buffer: 0, byteOffset, byteLength: normBuf.length, target: 34962 });
        binChunks.push(normBuf);
        byteOffset += normBuf.length;

        const idxViewIdx = bufferViews.length;
        bufferViews.push({ buffer: 0, byteOffset, byteLength: idxBuf.length, target: 34963 });
        binChunks.push(idxBuf);
        byteOffset += idxBuf.length;

        const posAccIdx = accessors.length;
        accessors.push({
            bufferView: posViewIdx,
            componentType: 5126,
            count: posAttr.count,
            type: 'VEC3',
            min: [minX, minY, minZ],
            max: [maxX, maxY, maxZ]
        });

        const normAccIdx = accessors.length;
        accessors.push({
            bufferView: normViewIdx,
            componentType: 5126,
            count: normAttr.count,
            type: 'VEC3'
        });

        const idxAccIdx = accessors.length;
        accessors.push({
            bufferView: idxViewIdx,
            componentType: 5125,
            count: idxCount,
            type: 'SCALAR'
        });

        const primAttrs: Record<string, number> = { POSITION: posAccIdx, NORMAL: normAccIdx };
        if (uvAttr) {
            const uvArray = new Float32Array(uvAttr.count * 2);
            for (let i = 0; i < uvAttr.count; i++) {
                uvArray[i * 2] = uvAttr.getX(i);
                uvArray[i * 2 + 1] = 1.0 - uvAttr.getY(i);
            }
            const uvBuf = Buffer.from(uvArray.buffer, uvArray.byteOffset, uvArray.byteLength);
            const uvViewIdx = bufferViews.length;
            bufferViews.push({ buffer: 0, byteOffset, byteLength: uvBuf.length, target: 34962 });
            binChunks.push(uvBuf);
            byteOffset += uvBuf.length;

            const uvAccIdx = accessors.length;
            accessors.push({
                bufferView: uvViewIdx,
                componentType: 5126,
                count: uvAttr.count,
                type: 'VEC2'
            });
            primAttrs.TEXCOORD_0 = uvAccIdx;
        }

        const mat = part.material ?? {};
        const hex = mat.color ?? 0x8d939c;
        const r = ((hex >> 16) & 0xff) / 255;
        const g = ((hex >> 8) & 0xff) / 255;
        const b = (hex & 0xff) / 255;

        const pbr: Record<string, unknown> = {
            baseColorFactor: [
                Number(r.toFixed(4)),
                Number(g.toFixed(4)),
                Number(b.toFixed(4)),
                1.0
            ],
            metallicFactor: mat.metallic ?? 0.5,
            roughnessFactor: mat.roughness ?? 0.4
        };

        if (mat.baseColorTexturePng && mat.baseColorTexturePng.length > 0) {
            let texIdx = pngTextureCache.get(mat.baseColorTexturePng);
            if (texIdx === undefined) {
                const paddedPng = padTo4(mat.baseColorTexturePng, 0x00);
                const imgViewIdx = bufferViews.length;
                bufferViews.push({ buffer: 0, byteOffset, byteLength: mat.baseColorTexturePng.length });
                binChunks.push(paddedPng);
                byteOffset += paddedPng.length;

                const imgIdx = images.length;
                images.push({ bufferView: imgViewIdx, mimeType: 'image/png', name: `${part.name}_tex` });
                texIdx = textures.length;
                textures.push({ sampler: 0, source: imgIdx });
                pngTextureCache.set(mat.baseColorTexturePng, texIdx);
            }
            pbr.baseColorTexture = { index: texIdx };
            pbr.baseColorFactor = [1.0, 1.0, 1.0, 1.0];
        }

        const matKey = JSON.stringify({ pbr, emissive: mat.emissive ?? null });
        let matIdx = materialCache.get(matKey);
        if (matIdx === undefined) {
            const matDef: Record<string, unknown> = {
                name: mat.name ?? `mat_${part.name}`,
                pbrMetallicRoughness: pbr
            };
            if (mat.emissive) {
                matDef.emissiveFactor = mat.emissive;
            }
            matIdx = materials.length;
            materials.push(matDef);
            materialCache.set(matKey, matIdx);
        }

        const meshIdx = meshes.length;
        meshes.push({
            name: part.name,
            primitives: [
                {
                    attributes: primAttrs,
                    indices: idxAccIdx,
                    material: matIdx
                }
            ]
        });

        const nodeIdx = nodes.length;
        nodes.push({ name: part.name, mesh: meshIdx });
        rootNodeIndices.push(nodeIdx);
        totalTriangles += Math.floor(idxCount / 3);
    }

    const binBody = padTo4(Buffer.concat(binChunks), 0x00);
    const gltf: Record<string, unknown> = {
        asset: { version: '2.0', generator: 'TesselForge' },
        scene: 0,
        scenes: [{ nodes: rootNodeIndices }],
        nodes,
        materials,
        meshes,
        buffers: [{ byteLength: binBody.length }],
        bufferViews,
        accessors
    };
    if (images.length > 0) gltf.images = images;
    if (textures.length > 0) {
        gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }];
        gltf.textures = textures;
    }

    const jsonBuf = padTo4(Buffer.from(JSON.stringify(gltf), 'utf8'), 0x20);
    const totalLength = 12 + 8 + jsonBuf.length + 8 + binBody.length;
    const header = Buffer.alloc(12);
    header.writeUInt32LE(0x46546c67, 0); // 'glTF'
    header.writeUInt32LE(2, 4);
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
        triangleCount: totalTriangles
    };
}
