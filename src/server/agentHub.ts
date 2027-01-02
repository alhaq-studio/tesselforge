import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { execFileSync, spawnSync } from 'child_process';
import * as THREE from 'three';
import { TESSELFORGE_MCP_TOOLS, ALL_MCP_EXPORT_FORMATS, MCP_CONVERSION_FORMATS } from '../mcp/tools';
import { ProjectContextManager } from '../pipeline/ProjectContextManager';
import { generateWithGemini, refineWithGemini, DEFAULT_GEMINI_MODEL } from '../pipeline/GeminiPipeline';
import { generateWithHuggingFace } from '../pipeline/HuggingFacePipeline';
import { optimizeGlb } from '../optimization/OptimizationEngine';
import { getDracoMeshDecoder, DracoMeshDecoder, DecodedDracoMesh } from '../engine/dracoDecode';
import { listWorkspaceAssets, resolveConfinedAssetPath, resolveInputAssetPath, resolveSafeAssetPath, sanitizeExportFileName } from './assetUtils';
import { collectUrdfLocalMeshMap } from './urdfMeshMap';
import { logEngine } from '../engine/logger';
import { getManifold, manifoldToBufferGeometry } from '../engine/manifoldBridge';
import { createSharedMaterialPresets } from '../engine/materials';
import { writeGeometryAsObj } from '../engine/exportObj';
import { writeGeometryAsGlb, writeSceneAsGlb, GlbScenePart } from '../engine/exportGlb';
import { runRigidBodySimulation, SimBodyInput, SimBodyShape, SimFrictionCombineRule, SimJointInput, SimJointMotorInput, SimJointType } from '../engine/physicsSim';
import { analyzePrintability, PrintabilityOptions } from '../engine/printability';
import { parseUrdfKinematics, solveUrdfIk, runUrdfRomSweep } from '../engine/ikSolver';
import { generateLocalWorldGlb, WorldBiome } from '../engine/worldGen';
import type { ManifoldShape } from '../engine/manifoldBridge';
import { TESSELFORGE_VIEWPORT_HTML, TESSELFORGE_VIEWPORT_URI } from '../engine/viewportHtml';

const solidRegistry = new Map<string, ManifoldShape>();
const geoRegistry = new Map<string, THREE.BufferGeometry>();
const solidMaterialRegistry = new Map<string, string>();

type SharedMaterialKey = 'satinBlackEnamel' | 'brushedSteel' | 'polishedNickel' | 'agedBrass';
const VALID_MATERIAL_KEYS = new Set<SharedMaterialKey>([
    'satinBlackEnamel',
    'brushedSteel',
    'polishedNickel',
    'agedBrass'
]);

function resolveMaterialKey(val: unknown, fallback = 'brushedSteel'): SharedMaterialKey {
    if (typeof val === 'string' && VALID_MATERIAL_KEYS.has(val as SharedMaterialKey)) {
        return val as SharedMaterialKey;
    }
    if (VALID_MATERIAL_KEYS.has(fallback as SharedMaterialKey)) {
        return fallback as SharedMaterialKey;
    }
    return 'brushedSteel';
}

function storeSolid(id: string, shape: ManifoldShape, materialKey: SharedMaterialKey): void {
    const prevSolid = solidRegistry.get(id);
    if (prevSolid && prevSolid !== shape) {
        prevSolid.delete?.();
    }
    const prevGeo = geoRegistry.get(id);
    if (prevGeo) {
        prevGeo.dispose();
        geoRegistry.delete(id);
    }
    solidRegistry.set(id, shape);
    solidMaterialRegistry.set(id, materialKey);
}

function storeGeometry(id: string, geometry: THREE.BufferGeometry, materialKey: SharedMaterialKey): void {
    const prevSolid = solidRegistry.get(id);
    if (prevSolid) {
        prevSolid.delete?.();
        solidRegistry.delete(id);
    }
    const prevGeo = geoRegistry.get(id);
    if (prevGeo && prevGeo !== geometry) {
        prevGeo.dispose();
    }
    geoRegistry.set(id, geometry);
    solidMaterialRegistry.set(id, materialKey);
}

function getGeometryForId(id: string): THREE.BufferGeometry | null {
    const solid = solidRegistry.get(id);
    if (solid) {
        return manifoldToBufferGeometry(solid);
    }
    const geo = geoRegistry.get(id);
    if (geo) {
        return geo.clone();
    }
    return null;
}

function toVec3(val: unknown, fallback: [number, number, number]): [number, number, number] {
    if (Array.isArray(val) && val.length >= 3) {
        return [Number(val[0]) || 0, Number(val[1]) || 0, Number(val[2]) || 0];
    }
    return fallback;
}

type OpenFace = 'none' | 'top' | 'bottom' | 'front' | 'back' | 'left' | 'right';

function parseOpenFace(raw: unknown): OpenFace {
    if (
        raw === 'top' ||
        raw === 'bottom' ||
        raw === 'front' ||
        raw === 'back' ||
        raw === 'left' ||
        raw === 'right'
    ) {
        return raw;
    }
    return 'none';
}

function bufferGeometryToManifold(
    m: Awaited<ReturnType<typeof getManifold>>,
    geo: THREE.BufferGeometry
): ManifoldShape {
    const posAttr = geo.getAttribute('position');
    if (!posAttr) throw new Error('Geometry is missing position attribute.');
    const indexAttr = geo.getIndex();
    const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);

    const quant = 1e5;
    const vertMap = new Map<string, number>();
    const verts: number[] = [];
    const tris: number[] = [];

    const getWeldedIndex = (vi: number): number => {
        const x = posAttr.getX(vi);
        const y = posAttr.getY(vi);
        const z = posAttr.getZ(vi);
        const key = `${Math.round(x * quant)},${Math.round(y * quant)},${Math.round(z * quant)}`;
        const existing = vertMap.get(key);
        if (existing !== undefined) return existing;
        const idx = verts.length / 3;
        verts.push(x, y, z);
        vertMap.set(key, idx);
        return idx;
    };

    for (let t = 0; t < triCount; t++) {
        const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
        const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
        const a = getWeldedIndex(i0);
        const b = getWeldedIndex(i1);
        const c = getWeldedIndex(i2);
        if (a === b || b === c || a === c) continue;
        tris.push(a, b, c);
    }

    const meshCtor = (m as unknown as {
        Mesh: new (opts: { numProp: number; vertProperties: Float32Array; triVerts: Uint32Array }) => unknown;
    }).Mesh;
    const manifoldCtor = m.Manifold as unknown as new (mesh: unknown) => ManifoldShape;
    const meshObj = new meshCtor({
        numProp: 3,
        vertProperties: new Float32Array(verts),
        triVerts: new Uint32Array(tris)
    });
    return new manifoldCtor(meshObj);
}

function buildHollowBoxSpecs(
    width: number,
    height: number,
    depth: number,
    t: number,
    openFace: OpenFace
): { size: [number, number, number]; offset: [number, number, number] } {
    if (openFace === 'top' || openFace === 'bottom') {
        if (t >= height || t >= Math.min(width, depth) / 2) {
            throw new Error(`Invalid wallThickness (${t}) for open-${openFace} box (${width}x${height}x${depth}). Must satisfy wallThickness < height and wallThickness < min(width, depth) / 2.`);
        }
        return {
            size: [width - 2 * t, height, depth - 2 * t],
            offset: [0, openFace === 'top' ? t : -t, 0]
        };
    }
    if (openFace === 'front' || openFace === 'back') {
        if (t >= depth || t >= Math.min(width, height) / 2) {
            throw new Error(`Invalid wallThickness (${t}) for open-${openFace} box (${width}x${height}x${depth}). Must satisfy wallThickness < depth and wallThickness < min(width, height) / 2.`);
        }
        return {
            size: [width - 2 * t, height - 2 * t, depth],
            offset: [0, 0, openFace === 'front' ? t : -t]
        };
    }
    if (openFace === 'left' || openFace === 'right') {
        if (t >= width || t >= Math.min(height, depth) / 2) {
            throw new Error(`Invalid wallThickness (${t}) for open-${openFace} box (${width}x${height}x${depth}). Must satisfy wallThickness < width and wallThickness < min(height, depth) / 2.`);
        }
        return {
            size: [width, height - 2 * t, depth - 2 * t],
            offset: [openFace === 'right' ? t : -t, 0, 0]
        };
    }
    if (t >= Math.min(width, height, depth) / 2) {
        throw new Error(`Invalid wallThickness (${t}) for closed box (${width}x${height}x${depth}). Must satisfy wallThickness < min(width, height, depth) / 2.`);
    }
    return {
        size: [width - 2 * t, height - 2 * t, depth - 2 * t],
        offset: [0, 0, 0]
    };
}

function buildSpurGearGeometry(
    teeth: number,
    moduleSize: number,
    thickness: number,
    boreRadius: number,
    pressureAngleDeg: number,
    axis: 'x' | 'y' | 'z'
): THREE.BufferGeometry {
    const z = Math.max(6, Math.min(120, Math.round(teeth)));
    const mod = Math.max(1e-4, moduleSize);
    const alpha = THREE.MathUtils.degToRad(Math.max(14.5, Math.min(30, pressureAngleDeg)));
    const pitchR = (z * mod) / 2;
    const baseR = pitchR * Math.cos(alpha);
    const addendum = mod;
    const dedendum = 1.25 * mod;
    const outerR = pitchR + addendum;
    const rootR = Math.max(mod * 0.4, pitchR - dedendum);

    const stepAngle = (Math.PI * 2) / z;
    // True involute angle function: inv(t) = tan(t) - t
    const invAlpha = Math.tan(alpha) - alpha;
    const backlashHalfAngle = (0.04 * mod) / pitchR;
    const halfToothAtBase = stepAngle * 0.25 + invAlpha - backlashHalfAngle;
    const rStart = Math.max(rootR, baseR);
    const flankSamples = 4;

    const invPointAngle = (r: number): number => {
        const clamped = Math.max(baseR, r);
        const phi = Math.acos(Math.min(1, baseR / clamped));
        return Math.tan(phi) - phi;
    };

    const shape = new THREE.Shape();
    for (let i = 0; i < z; i++) {
        const center = i * stepAngle;
        const pts: Array<[number, number]> = [];
        // Leading root corner
        const rootAngLeft = center - halfToothAtBase;
        pts.push([Math.cos(rootAngLeft) * rootR, Math.sin(rootAngLeft) * rootR]);
        // Leading involute flank (root -> tip)
        for (let s = 0; s <= flankSamples; s++) {
            const r = rStart + ((outerR - rStart) * s) / flankSamples;
            const ang = center - (halfToothAtBase - invPointAngle(r));
            pts.push([Math.cos(ang) * r, Math.sin(ang) * r]);
        }
        // Trailing involute flank (tip -> root)
        for (let s = flankSamples; s >= 0; s--) {
            const r = rStart + ((outerR - rStart) * s) / flankSamples;
            const ang = center + (halfToothAtBase - invPointAngle(r));
            pts.push([Math.cos(ang) * r, Math.sin(ang) * r]);
        }
        // Trailing root corner
        const rootAngRight = center + halfToothAtBase;
        pts.push([Math.cos(rootAngRight) * rootR, Math.sin(rootAngRight) * rootR]);

        for (let p = 0; p < pts.length; p++) {
            if (i === 0 && p === 0) {
                shape.moveTo(pts[p][0], pts[p][1]);
            } else {
                shape.lineTo(pts[p][0], pts[p][1]);
            }
        }
    }
    shape.closePath();

    const safeBore = boreRadius > 0 ? Math.min(boreRadius, rootR * 0.85) : 0;
    if (safeBore > 1e-5) {
        const hole = new THREE.Path();
        hole.absarc(0, 0, safeBore, 0, Math.PI * 2, true);
        shape.holes.push(hole);
    }

    const geo = new THREE.ExtrudeGeometry(shape, {
        depth: Math.max(1e-4, thickness),
        bevelEnabled: false,
        curveSegments: 8
    });
    geo.translate(0, 0, -Math.max(1e-4, thickness) * 0.5);
    if (axis === 'y') {
        geo.rotateX(-Math.PI / 2);
    } else if (axis === 'x') {
        geo.rotateY(Math.PI / 2);
    }
    geo.computeVertexNormals();
    return geo;
}

function buildRoundedBoxGeometry(
    width: number,
    height: number,
    depth: number,
    cornerRadius: number,
    bevel: number
): THREE.BufferGeometry {
    const safeB = Math.max(0, Math.min(bevel, Math.min(width, height, depth) * 0.49));
    const innerW = Math.max(1e-4, width - 2 * safeB);
    const innerH = Math.max(1e-4, height - 2 * safeB);
    const extrudeDepth = Math.max(1e-4, depth - 2 * safeB);
    const r = Math.max(0, Math.min(cornerRadius, Math.min(innerW, innerH) * 0.499));

    const shape2d = new THREE.Shape();
    const x = -innerW / 2;
    const y = -innerH / 2;
    shape2d.moveTo(x + r, y);
    shape2d.lineTo(x + innerW - r, y);
    if (r > 0) shape2d.quadraticCurveTo(x + innerW, y, x + innerW, y + r);
    shape2d.lineTo(x + innerW, y + innerH - r);
    if (r > 0) shape2d.quadraticCurveTo(x + innerW, y + innerH, x + innerW - r, y + innerH);
    shape2d.lineTo(x + r, y + innerH);
    if (r > 0) shape2d.quadraticCurveTo(x, y + innerH, x, y + innerH - r);
    shape2d.lineTo(x, y + r);
    if (r > 0) shape2d.quadraticCurveTo(x, y, x + r, y);

    const geo = new THREE.ExtrudeGeometry(shape2d, {
        depth: extrudeDepth,
        curveSegments: 8,
        bevelEnabled: safeB > 0,
        bevelThickness: safeB,
        bevelSize: safeB,
        bevelOffset: 0,
        bevelSegments: 2
    });
    geo.center();
    if (!geo.getAttribute('normal')) {
        geo.computeVertexNormals();
    }
    geo.computeBoundingBox();
    const bb = geo.boundingBox!;
    const posAttr = geo.getAttribute('position');
    const normAttr = geo.getAttribute('normal');
    const sizeX = Math.max(1e-6, bb.max.x - bb.min.x);
    const sizeY = Math.max(1e-6, bb.max.y - bb.min.y);
    const sizeZ = Math.max(1e-6, bb.max.z - bb.min.z);
    const uvs = new Float32Array(posAttr.count * 2);
    for (let i = 0; i < posAttr.count; i++) {
        const px = posAttr.getX(i);
        const py = posAttr.getY(i);
        const pz = posAttr.getZ(i);
        const ax = Math.abs(normAttr.getX(i));
        const ay = Math.abs(normAttr.getY(i));
        const az = Math.abs(normAttr.getZ(i));
        if (az >= ax && az >= ay) {
            uvs[i * 2] = (px - bb.min.x) / sizeX;
            uvs[i * 2 + 1] = (py - bb.min.y) / sizeY;
        } else if (ay >= ax && ay >= az) {
            uvs[i * 2] = (px - bb.min.x) / sizeX;
            uvs[i * 2 + 1] = (pz - bb.min.z) / sizeZ;
        } else {
            uvs[i * 2] = (pz - bb.min.z) / sizeZ;
            uvs[i * 2 + 1] = (py - bb.min.y) / sizeY;
        }
    }
    geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    return geo;
}

function applyGeometryTransform(
    source: THREE.BufferGeometry,
    opts: { scale?: [number, number, number]; rotate?: [number, number, number]; translate?: [number, number, number] }
): THREE.BufferGeometry {
    const next = source.clone();
    if (opts.scale) {
        next.scale(opts.scale[0], opts.scale[1], opts.scale[2]);
    }
    if (opts.rotate) {
        const euler = new THREE.Euler(
            THREE.MathUtils.degToRad(opts.rotate[0]),
            THREE.MathUtils.degToRad(opts.rotate[1]),
            THREE.MathUtils.degToRad(opts.rotate[2]),
            'ZYX'
        );
        next.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(euler));
    }
    if (opts.translate) {
        next.translate(opts.translate[0], opts.translate[1], opts.translate[2]);
    }
    return next;
}

/**
 * Resolves the effective assets directory, honoring an optional
 * TESSELFORGE_ASSETS_DIR environment override so workspaces can write
 * directly into their own 3d-assets/ folder.
 */
export function resolveEffectiveAssetsDir(fallbackAssetsDir: string): string {
    const envOverride = process.env['TESSELFORGE_ASSETS_DIR']?.trim();
    if (envOverride) {
        const resolved = path.resolve(envOverride);
        if (!fs.existsSync(resolved)) {
            fs.mkdirSync(resolved, { recursive: true });
        }
        return resolved;
    }
    return fallbackAssetsDir;
}

/** Saves generated Three.js code as a .js file. Generated names never overwrite existing files. */
async function saveGeneratedScript(
    deps: AgentHubDeps,
    code: string,
    requestedName: unknown,
    fallbackStem: string
): Promise<{ savedFileName: string; resolvedPath: string }> {
    const toStem = (raw: string): string => {
        const base = path.basename(raw.trim()).replace(/^\.+/, '').replace(/\.(js|ts|tsx|glb|gltf|obj|stl|ply|usdz|html|json)$/i, '');
        return (sanitizeExportFileName(base, 'js') || 'model.js').replace(/\.js$/, '');
    };
    deps.prepareAssetsDir?.();
    await fs.promises.mkdir(deps.assetsDir, { recursive: true });

    const explicit = typeof requestedName === 'string' && requestedName.trim() ? toStem(requestedName) : '';
    const stem = explicit || toStem(fallbackStem).slice(0, 48);
    let savedFileName = `${stem}.js`;
    for (let n = 2; !explicit && fs.existsSync(path.join(deps.assetsDir, savedFileName)); n++) {
        savedFileName = `${stem}_${n}.js`;
    }
    const target = resolveSafeAssetPath(deps.assetsDir, savedFileName);
    if (!target) {
        throw new Error(`Cannot save generated script as ${savedFileName}.`);
    }
    await fs.promises.writeFile(target, code, 'utf8');
    return { savedFileName, resolvedPath: target };
}

function stdioPath(deps: AgentHubDeps, target: string | null): { resolvedPath?: string } {
    return deps.stdioMode && target ? { resolvedPath: path.resolve(target) } : {};
}

function previewLink(deps: AgentHubDeps, suffix = ''): { previewUrl?: string } {
    if (deps.stdioMode && !deps.baseUrl) return {};
    return { previewUrl: `${deps.baseUrl}${suffix}` };
}

function resolveExportDestinationPath(
    assetsDir: string,
    requestedOutputPath: string | undefined,
    defaultFileName: string,
    format: string
): string {
    if (!requestedOutputPath || !requestedOutputPath.trim()) {
        return path.join(assetsDir, defaultFileName);
    }
    const trimmed = requestedOutputPath.trim();
    if (trimmed.includes('\0')) {
        throw new Error('Invalid export destination path.');
    }
    const expanded =
        trimmed === '~'
            ? os.homedir()
            : trimmed.startsWith('~/') || trimmed.startsWith('~\\')
                ? path.join(os.homedir(), trimmed.slice(2))
                : trimmed;

    if (path.isAbsolute(expanded)) {
        let target = path.resolve(expanded);
        const endsWithSep = trimmed.endsWith('/') || trimmed.endsWith('\\');
        const isExistingDir = fs.existsSync(target) && fs.statSync(target).isDirectory();
        if (endsWithSep || isExistingDir || path.extname(target) === '') {
            target = path.join(target, defaultFileName);
        } else if (path.extname(target).toLowerCase() !== '.' + format) {
            target = target + '.' + format;
        }
        return target;
    }

    const safe = resolveSafeAssetPath(assetsDir, trimmed);
    if (!safe) {
        throw new Error(`Invalid relative outputPath outside 3d-assets/: ${requestedOutputPath}`);
    }
    return path.extname(safe).toLowerCase() !== '.' + format ? safe + '.' + format : safe;
}

function serializePartsToPly(parts: RawMeshPart[]): string {
    let totalVerts = 0;
    let totalTris = 0;
    for (const p of parts) {
        totalVerts += Math.floor(p.positions.length / 3);
        totalTris += p.indices && p.indices.length >= 3 ? Math.floor(p.indices.length / 3) : Math.floor(p.positions.length / 9);
    }
    const lines: string[] = [
        'ply',
        'format ascii 1.0',
        'comment Exported by TesselForge Studio',
        `element vertex ${totalVerts}`,
        'property float x',
        'property float y',
        'property float z',
        `element face ${totalTris}`,
        'property list uchar int vertex_indices',
        'end_header'
    ];
    for (const p of parts) {
        const pos = p.positions;
        for (let i = 0; i + 2 < pos.length; i += 3) {
            lines.push(`${pos[i].toFixed(6)} ${pos[i + 1].toFixed(6)} ${pos[i + 2].toFixed(6)}`);
        }
    }
    let vBase = 0;
    for (const p of parts) {
        if (p.indices && p.indices.length >= 3) {
            for (let i = 0; i + 2 < p.indices.length; i += 3) {
                lines.push(`3 ${vBase + p.indices[i]} ${vBase + p.indices[i + 1]} ${vBase + p.indices[i + 2]}`);
            }
        } else {
            const count = Math.floor(p.positions.length / 3);
            for (let i = 0; i + 2 < count; i += 3) {
                lines.push(`3 ${vBase + i} ${vBase + i + 1} ${vBase + i + 2}`);
            }
        }
        vBase += Math.floor(p.positions.length / 3);
    }
    return lines.join('\n') + '\n';
}

function serializePartsToGltf(parts: RawMeshPart[]): string {
    const binChunks: Buffer[] = [];
    let byteOffset = 0;
    const bufferViews: Record<string, unknown>[] = [];
    const accessors: Record<string, unknown>[] = [];
    const meshes: Record<string, unknown>[] = [];
    const nodes: Record<string, unknown>[] = [];
    const rootNodes: number[] = [];

    for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        const posBuf = Buffer.from(p.positions.buffer, p.positions.byteOffset, p.positions.byteLength);
        const vertCount = Math.floor(p.positions.length / 3);
        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
        for (let k = 0; k < vertCount; k++) {
            const x = p.positions[k * 3];
            const y = p.positions[k * 3 + 1];
            const z = p.positions[k * 3 + 2];
            if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z;
            if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
        }
        const posView = bufferViews.length;
        bufferViews.push({ buffer: 0, byteOffset, byteLength: posBuf.length, target: 34962 });
        binChunks.push(posBuf);
        byteOffset += posBuf.length;

        const posAcc = accessors.length;
        accessors.push({
            bufferView: posView,
            componentType: 5126,
            count: vertCount,
            type: 'VEC3',
            min: [minX, minY, minZ],
            max: [maxX, maxY, maxZ]
        });

        const idxArr =
            p.indices && p.indices.length >= 3
                ? new Uint32Array(p.indices)
                : Uint32Array.from({ length: vertCount }, (_, idx) => idx);
        const idxBuf = Buffer.from(idxArr.buffer, idxArr.byteOffset, idxArr.byteLength);
        const idxView = bufferViews.length;
        bufferViews.push({ buffer: 0, byteOffset, byteLength: idxBuf.length, target: 34963 });
        binChunks.push(idxBuf);
        byteOffset += idxBuf.length;

        const idxAcc = accessors.length;
        accessors.push({ bufferView: idxView, componentType: 5125, count: idxArr.length, type: 'SCALAR' });

        const meshIdx = meshes.length;
        meshes.push({
            name: p.name || `part_${i + 1}`,
            primitives: [{ attributes: { POSITION: posAcc }, indices: idxAcc }]
        });
        rootNodes.push(nodes.length);
        nodes.push({ name: p.name || `part_${i + 1}`, mesh: meshIdx });
    }

    const binBuf = Buffer.concat(binChunks);
    const gltf = {
        asset: { version: '2.0', generator: 'TesselForge Studio' },
        scene: 0,
        scenes: [{ nodes: rootNodes }],
        nodes,
        meshes,
        bufferViews,
        accessors,
        buffers: [
            {
                byteLength: binBuf.length,
                uri: `data:application/octet-stream;base64,${binBuf.toString('base64')}`
            }
        ]
    };
    return JSON.stringify(gltf, null, 2);
}

function serializePartsToObj(parts: RawMeshPart[]): string {
    const lines: string[] = ['# Exported by TesselForge Studio'];
    let vOffset = 1;
    for (let p = 0; p < parts.length; p++) {
        const part = parts[p];
        const pos = part.positions;
        const idx = part.indices;
        const vCount = Math.floor(pos.length / 3);
        if (vCount === 0) continue;
        lines.push(`o ${part.name || `part_${p + 1}`}`);
        for (let i = 0; i < pos.length; i += 3) {
            lines.push(`v ${pos[i].toFixed(5)} ${pos[i + 1].toFixed(5)} ${pos[i + 2].toFixed(5)}`);
        }
        if (idx && idx.length >= 3) {
            for (let j = 0; j + 2 < idx.length; j += 3) {
                lines.push(`f ${idx[j] + vOffset} ${idx[j + 1] + vOffset} ${idx[j + 2] + vOffset}`);
            }
        } else {
            for (let k = 0; k + 2 < vCount; k += 3) {
                lines.push(`f ${k + vOffset} ${k + 1 + vOffset} ${k + 2 + vOffset}`);
            }
        }
        vOffset += vCount;
    }
    return lines.join('\n') + '\n';
}

function serializePartsToBinaryStl(parts: RawMeshPart[]): Buffer {
    let totalTris = 0;
    for (const part of parts) {
        const triCount =
            part.indices && part.indices.length >= 3
                ? Math.floor(part.indices.length / 3)
                : Math.floor(part.positions.length / 9);
        totalTris += triCount;
    }
    const buf = Buffer.alloc(84 + totalTris * 50);
    buf.write('TesselForge Studio Binary STL', 0, 'ascii');
    buf.writeUInt32LE(totalTris, 80);
    let offset = 84;
    for (const part of parts) {
        const pos = part.positions;
        const idx = part.indices;
        const hasIndex = idx && idx.length >= 3;
        const triCount = hasIndex ? Math.floor(idx.length / 3) : Math.floor(pos.length / 9);
        for (let t = 0; t < triCount; t++) {
            const i0 = (hasIndex ? idx[t * 3] : t * 3) * 3;
            const i1 = (hasIndex ? idx[t * 3 + 1] : t * 3 + 1) * 3;
            const i2 = (hasIndex ? idx[t * 3 + 2] : t * 3 + 2) * 3;
            const ax = pos[i0], ay = pos[i0 + 1], az = pos[i0 + 2];
            const bx = pos[i1], by = pos[i1 + 1], bz = pos[i1 + 2];
            const cx = pos[i2], cy = pos[i2 + 1], cz = pos[i2 + 2];
            const ux = bx - ax, uy = by - ay, uz = bz - az;
            const vx = cx - ax, vy = cy - ay, vz = cz - az;
            let nx = uy * vz - uz * vy;
            let ny = uz * vx - ux * vz;
            let nz = ux * vy - uy * vx;
            const len = Math.hypot(nx, ny, nz);
            if (len > 1e-12) {
                nx /= len;
                ny /= len;
                nz /= len;
            } else {
                nx = 0;
                ny = 0;
                nz = 0;
            }
            buf.writeFloatLE(nx, offset); offset += 4;
            buf.writeFloatLE(ny, offset); offset += 4;
            buf.writeFloatLE(nz, offset); offset += 4;
            buf.writeFloatLE(ax, offset); offset += 4;
            buf.writeFloatLE(ay, offset); offset += 4;
            buf.writeFloatLE(az, offset); offset += 4;
            buf.writeFloatLE(bx, offset); offset += 4;
            buf.writeFloatLE(by, offset); offset += 4;
            buf.writeFloatLE(bz, offset); offset += 4;
            buf.writeFloatLE(cx, offset); offset += 4;
            buf.writeFloatLE(cy, offset); offset += 4;
            buf.writeFloatLE(cz, offset); offset += 4;
            buf.writeUInt16LE(0, offset); offset += 2;
        }
    }
    return buf;
}

interface RawMeshPart {
    name: string;
    positions: Float32Array;
    indices: Uint32Array;
}

interface MeasuredPart {
    name: string;
    triangleCount: number;
    bounds: {
        min: [number, number, number];
        max: [number, number, number];
        size: [number, number, number];
    };
    surfaceArea: number;
    volume: number;
    signedVolume: number;
    centerOfMass: [number, number, number];
    openEdges: number;
    nonManifoldEdges: number;
    isWatertight: boolean;
}

interface ClearanceCheck {
    a: string;
    b: string;
    clearance: number;
    intersects: boolean;
    status: 'overlap' | 'aabb_only' | 'touching' | 'separated';
    narrowPhaseHit?: boolean;
}

const MAX_PAIRWISE_PARTS = 160;
const MAX_NARROW_PHASE_TRI_PAIRS = 50000;

type Vec3 = [number, number, number];

function sub3(a: Vec3, b: Vec3): Vec3 {
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function cross3(a: Vec3, b: Vec3): Vec3 {
    return [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0]
    ];
}
function dot3(a: Vec3, b: Vec3): number {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function orient2d(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
    return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
}

function segIntersect2d(
    ax: number, ay: number, bx: number, by: number,
    cx: number, cy: number, dx: number, dy: number
): boolean {
    const o1 = orient2d(ax, ay, bx, by, cx, cy);
    const o2 = orient2d(ax, ay, bx, by, dx, dy);
    const o3 = orient2d(cx, cy, dx, dy, ax, ay);
    const o4 = orient2d(cx, cy, dx, dy, bx, by);
    if ((o1 > 0 && o2 < 0 || o1 < 0 && o2 > 0) && (o3 > 0 && o4 < 0 || o3 < 0 && o4 > 0)) return true;
    const onSeg = (px: number, py: number, qx: number, qy: number, rx: number, ry: number): boolean =>
        rx >= Math.min(px, qx) - 1e-9 && rx <= Math.max(px, qx) + 1e-9 &&
        ry >= Math.min(py, qy) - 1e-9 && ry <= Math.max(py, qy) + 1e-9;
    if (Math.abs(o1) < 1e-9 && onSeg(ax, ay, bx, by, cx, cy)) return true;
    if (Math.abs(o2) < 1e-9 && onSeg(ax, ay, bx, by, dx, dy)) return true;
    if (Math.abs(o3) < 1e-9 && onSeg(cx, cy, dx, dy, ax, ay)) return true;
    if (Math.abs(o4) < 1e-9 && onSeg(cx, cy, dx, dy, bx, by)) return true;
    return false;
}

function pointInTri2d(px: number, py: number, ax: number, ay: number, bx: number, by: number, cx: number, cy: number): boolean {
    const o1 = orient2d(ax, ay, bx, by, px, py);
    const o2 = orient2d(bx, by, cx, cy, px, py);
    const o3 = orient2d(cx, cy, ax, ay, px, py);
    const hasNeg = o1 < -1e-9 || o2 < -1e-9 || o3 < -1e-9;
    const hasPos = o1 > 1e-9 || o2 > 1e-9 || o3 > 1e-9;
    return !(hasNeg && hasPos);
}

function triTriCoplanar2d(a0: Vec3, a1: Vec3, a2: Vec3, b0: Vec3, b1: Vec3, b2: Vec3, normal: Vec3): boolean {
    const ax = Math.abs(normal[0]), ay = Math.abs(normal[1]), az = Math.abs(normal[2]);
    let u = 0, v = 1;
    if (ax >= ay && ax >= az) { u = 1; v = 2; }
    else if (ay >= ax && ay >= az) { u = 0; v = 2; }
    const aEdges: [Vec3, Vec3][] = [[a0, a1], [a1, a2], [a2, a0]];
    const bEdges: [Vec3, Vec3][] = [[b0, b1], [b1, b2], [b2, b0]];
    for (const [p0, p1] of aEdges) {
        for (const [q0, q1] of bEdges) {
            if (segIntersect2d(p0[u], p0[v], p1[u], p1[v], q0[u], q0[v], q1[u], q1[v])) return true;
        }
    }
    if (pointInTri2d(a0[u], a0[v], b0[u], b0[v], b1[u], b1[v], b2[u], b2[v])) return true;
    if (pointInTri2d(b0[u], b0[v], a0[u], a0[v], a1[u], a1[v], a2[u], a2[v])) return true;
    return false;
}

function triIntervalOnLine(p0: Vec3, p1: Vec3, p2: Vec3, d0: number, d1: number, d2: number, lineDir: Vec3): [number, number] | null {
    const pts: number[] = [];
    const edges: [Vec3, Vec3, number, number][] = [
        [p0, p1, d0, d1],
        [p1, p2, d1, d2],
        [p2, p0, d2, d0]
    ];
    for (const [a, b, da, db] of edges) {
        if ((da >= 0 && db <= 0) || (da <= 0 && db >= 0)) {
            const denom = da - db;
            if (Math.abs(denom) > 1e-12) {
                const t = da / denom;
                const ix = a[0] + (b[0] - a[0]) * t;
                const iy = a[1] + (b[1] - a[1]) * t;
                const iz = a[2] + (b[2] - a[2]) * t;
                pts.push(ix * lineDir[0] + iy * lineDir[1] + iz * lineDir[2]);
            } else {
                pts.push(dot3(a, lineDir), dot3(b, lineDir));
            }
        }
    }
    if (pts.length === 0) return null;
    let mn = Infinity, mx = -Infinity;
    for (const val of pts) {
        if (val < mn) mn = val;
        if (val > mx) mx = val;
    }
    return [mn, mx];
}

function trianglesIntersect(a0: Vec3, a1: Vec3, a2: Vec3, b0: Vec3, b1: Vec3, b2: Vec3): boolean {
    const eps = 1e-7;
    const n1 = cross3(sub3(a1, a0), sub3(a2, a0));
    const n1LenSq = dot3(n1, n1);
    if (n1LenSq < 1e-16) return false;
    const db0 = dot3(n1, sub3(b0, a0));
    const db1 = dot3(n1, sub3(b1, a0));
    const db2 = dot3(n1, sub3(b2, a0));
    const n1Len = Math.sqrt(n1LenSq);
    if ((db0 > eps * n1Len && db1 > eps * n1Len && db2 > eps * n1Len) ||
        (db0 < -eps * n1Len && db1 < -eps * n1Len && db2 < -eps * n1Len)) {
        return false;
    }

    const n2 = cross3(sub3(b1, b0), sub3(b2, b0));
    const n2LenSq = dot3(n2, n2);
    if (n2LenSq < 1e-16) return false;
    const da0 = dot3(n2, sub3(a0, b0));
    const da1 = dot3(n2, sub3(a1, b0));
    const da2 = dot3(n2, sub3(a2, b0));
    const n2Len = Math.sqrt(n2LenSq);
    if ((da0 > eps * n2Len && da1 > eps * n2Len && da2 > eps * n2Len) ||
        (da0 < -eps * n2Len && da1 < -eps * n2Len && da2 < -eps * n2Len)) {
        return false;
    }

    const dir = cross3(n1, n2);
    const dirLenSq = dot3(dir, dir);
    if (dirLenSq < 1e-12 * n1LenSq * n2LenSq) {
        if (Math.abs(db0) <= eps * n1Len * 10) {
            return triTriCoplanar2d(a0, a1, a2, b0, b1, b2, n1);
        }
        return false;
    }
    const dirLen = Math.sqrt(dirLenSq);
    const unitDir: Vec3 = [dir[0] / dirLen, dir[1] / dirLen, dir[2] / dirLen];
    const i1 = triIntervalOnLine(a0, a1, a2, da0, da1, da2, unitDir);
    const i2 = triIntervalOnLine(b0, b1, b2, db0, db1, db2, unitDir);
    if (!i1 || !i2) return false;
    return i1[1] >= i2[0] - eps && i2[1] >= i1[0] - eps;
}

function pointInsideMesh(pt: Vec3, mesh: RawMeshPart): boolean {
    const pos = mesh.positions;
    const idx = mesh.indices;
    const triCount = Math.floor(idx.length / 3);
    // Cast a slightly tilted ray to avoid hitting edges/vertices directly
    const rx = 1.0, ry = 0.01371, rz = 0.02193;
    const rLen = Math.sqrt(rx * rx + ry * ry + rz * rz);
    const d: Vec3 = [rx / rLen, ry / rLen, rz / rLen];
    let hits = 0;
    for (let t = 0; t < triCount; t++) {
        const i0 = idx[t * 3] * 3;
        const i1 = idx[t * 3 + 1] * 3;
        const i2 = idx[t * 3 + 2] * 3;
        const v0: Vec3 = [pos[i0], pos[i0 + 1], pos[i0 + 2]];
        const v1: Vec3 = [pos[i1], pos[i1 + 1], pos[i1 + 2]];
        const v2: Vec3 = [pos[i2], pos[i2 + 1], pos[i2 + 2]];
        const e1 = sub3(v1, v0);
        const e2 = sub3(v2, v0);
        const h = cross3(d, e2);
        const a = dot3(e1, h);
        if (Math.abs(a) < 1e-10) continue;
        const f = 1 / a;
        const s = sub3(pt, v0);
        const u = f * dot3(s, h);
        if (u < 0 || u > 1) continue;
        const q = cross3(s, e1);
        const v = f * dot3(d, q);
        if (v < 0 || u + v > 1) continue;
        const dist = f * dot3(e2, q);
        if (dist > 1e-7) hits++;
    }
    return (hits % 2) === 1;
}

function collectTrisInOverlapBox(
    mesh: RawMeshPart,
    oMin: Vec3,
    oMax: Vec3
): [Vec3, Vec3, Vec3][] {
    const pos = mesh.positions;
    const idx = mesh.indices;
    const triCount = Math.floor(idx.length / 3);
    const out: [Vec3, Vec3, Vec3][] = [];
    for (let t = 0; t < triCount; t++) {
        const i0 = idx[t * 3] * 3;
        const i1 = idx[t * 3 + 1] * 3;
        const i2 = idx[t * 3 + 2] * 3;
        const x0 = pos[i0], y0 = pos[i0 + 1], z0 = pos[i0 + 2];
        const x1 = pos[i1], y1 = pos[i1 + 1], z1 = pos[i1 + 2];
        const x2 = pos[i2], y2 = pos[i2 + 1], z2 = pos[i2 + 2];
        if (Math.max(x0, x1, x2) < oMin[0] || Math.min(x0, x1, x2) > oMax[0]) continue;
        if (Math.max(y0, y1, y2) < oMin[1] || Math.min(y0, y1, y2) > oMax[1]) continue;
        if (Math.max(z0, z1, z2) < oMin[2] || Math.min(z0, z1, z2) > oMax[2]) continue;
        out.push([[x0, y0, z0], [x1, y1, z1], [x2, y2, z2]]);
    }
    return out;
}

function checkMeshesNarrowPhaseIntersect(
    meshA: RawMeshPart,
    boundsA: { min: Vec3; max: Vec3 },
    meshB: RawMeshPart,
    boundsB: { min: Vec3; max: Vec3 }
): boolean {
    const oMin: Vec3 = [
        Math.max(boundsA.min[0], boundsB.min[0]) - 1e-6,
        Math.max(boundsA.min[1], boundsB.min[1]) - 1e-6,
        Math.max(boundsA.min[2], boundsB.min[2]) - 1e-6
    ];
    const oMax: Vec3 = [
        Math.min(boundsA.max[0], boundsB.max[0]) + 1e-6,
        Math.min(boundsA.max[1], boundsB.max[1]) + 1e-6,
        Math.min(boundsA.max[2], boundsB.max[2]) + 1e-6
    ];

    const trisA = collectTrisInOverlapBox(meshA, oMin, oMax);
    const trisB = collectTrisInOverlapBox(meshB, oMin, oMax);
    if (trisA.length > 0 && trisB.length > 0) {
        if (trisA.length * trisB.length > MAX_NARROW_PHASE_TRI_PAIRS) {
            return true;
        }
        for (const ta of trisA) {
            for (const tb of trisB) {
                if (trianglesIntersect(ta[0], ta[1], ta[2], tb[0], tb[1], tb[2])) {
                    return true;
                }
            }
        }
    }

    // Check full containment (handles nested concentric solids with no crossing faces)
    if (meshA.positions.length >= 3) {
        const pA: Vec3 = [meshA.positions[0], meshA.positions[1], meshA.positions[2]];
        if (pA[0] >= boundsB.min[0] && pA[0] <= boundsB.max[0] &&
            pA[1] >= boundsB.min[1] && pA[1] <= boundsB.max[1] &&
            pA[2] >= boundsB.min[2] && pA[2] <= boundsB.max[2]) {
            if (pointInsideMesh(pA, meshB)) return true;
        }
    }
    if (meshB.positions.length >= 3) {
        const pB: Vec3 = [meshB.positions[0], meshB.positions[1], meshB.positions[2]];
        if (pB[0] >= boundsA.min[0] && pB[0] <= boundsA.max[0] &&
            pB[1] >= boundsA.min[1] && pB[1] <= boundsA.max[1] &&
            pB[2] >= boundsA.min[2] && pB[2] <= boundsA.max[2]) {
            if (pointInsideMesh(pB, meshA)) return true;
        }
    }
    return false;
}

function extractRawMeshFromBufferGeometry(name: string, geo: THREE.BufferGeometry): RawMeshPart {
    const posAttr = geo.getAttribute('position');
    if (!posAttr || posAttr.count === 0) {
        return { name, positions: new Float32Array(0), indices: new Uint32Array(0) };
    }
    const positions = new Float32Array(posAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
        positions[i * 3] = posAttr.getX(i);
        positions[i * 3 + 1] = posAttr.getY(i);
        positions[i * 3 + 2] = posAttr.getZ(i);
    }
    const idxAttr = geo.getIndex();
    const idxCount = idxAttr ? idxAttr.count : posAttr.count;
    const indices = new Uint32Array(idxCount);
    for (let i = 0; i < idxCount; i++) {
        indices[i] = idxAttr ? idxAttr.getX(i) : i;
    }
    return { name, positions, indices };
}

function readGltfAccessorRaw(
    gltf: Record<string, unknown>,
    buffers: Buffer[],
    accessorIndex: number
): { data: number[]; count: number; numComponents: number } {
    const accessors = (gltf.accessors as Array<Record<string, unknown>>) || [];
    const bufferViews = (gltf.bufferViews as Array<Record<string, unknown>>) || [];
    const acc = accessors[accessorIndex];
    if (!acc) {
        return { data: [], count: 0, numComponents: 0 };
    }
    const bvIdx = typeof acc.bufferView === 'number' ? acc.bufferView : -1;
    const bv = bufferViews[bvIdx];
    if (!bv) {
        return { data: [], count: 0, numComponents: 0 };
    }
    const bufIdx = typeof bv.buffer === 'number' ? bv.buffer : 0;
    const buf = buffers[bufIdx];
    if (!buf) {
        return { data: [], count: 0, numComponents: 0 };
    }
    const componentType = typeof acc.componentType === 'number' ? acc.componentType : 5126;
    const typeStr = typeof acc.type === 'string' ? acc.type : 'SCALAR';
    const count = typeof acc.count === 'number' ? acc.count : 0;
    const numComponents =
        typeStr === 'VEC2' ? 2
        : typeStr === 'VEC3' ? 3
        : typeStr === 'VEC4' ? 4
        : typeStr === 'MAT4' ? 16
        : 1;
    const compSize =
        componentType === 5126 || componentType === 5125 ? 4
        : componentType === 5123 || componentType === 5122 ? 2
        : 1;
    const bvOffset = typeof bv.byteOffset === 'number' ? bv.byteOffset : 0;
    const accOffset = typeof acc.byteOffset === 'number' ? acc.byteOffset : 0;
    const stride =
        typeof bv.byteStride === 'number' && bv.byteStride > 0
            ? bv.byteStride
            : numComponents * compSize;
    const baseOffset = bvOffset + accOffset;
    const out = new Array<number>(count * numComponents);
    let dst = 0;
    for (let i = 0; i < count; i++) {
        const elemStart = baseOffset + i * stride;
        for (let c = 0; c < numComponents; c++) {
            const off = elemStart + c * compSize;
            if (off + compSize > buf.length) {
                out[dst++] = 0;
                continue;
            }
            if (componentType === 5126) out[dst++] = buf.readFloatLE(off);
            else if (componentType === 5125) out[dst++] = buf.readUInt32LE(off);
            else if (componentType === 5123) out[dst++] = buf.readUInt16LE(off);
            else if (componentType === 5122) out[dst++] = buf.readInt16LE(off);
            else if (componentType === 5120) out[dst++] = buf.readInt8(off);
            else out[dst++] = buf.readUInt8(off);
        }
    }
    return { data: out, count, numComponents };
}

function getGltfNodeLocalMatrix(node: Record<string, unknown>): THREE.Matrix4 {
    const m = new THREE.Matrix4();
    if (Array.isArray(node.matrix) && node.matrix.length === 16) {
        m.fromArray(node.matrix as number[]);
        return m;
    }
    const pos = Array.isArray(node.translation) && node.translation.length === 3
        ? new THREE.Vector3(Number(node.translation[0]), Number(node.translation[1]), Number(node.translation[2]))
        : new THREE.Vector3(0, 0, 0);
    const quat = Array.isArray(node.rotation) && node.rotation.length === 4
        ? new THREE.Quaternion(
            Number(node.rotation[0]),
            Number(node.rotation[1]),
            Number(node.rotation[2]),
            Number(node.rotation[3])
        )
        : new THREE.Quaternion();
    const scale = Array.isArray(node.scale) && node.scale.length === 3
        ? new THREE.Vector3(Number(node.scale[0]), Number(node.scale[1]), Number(node.scale[2]))
        : new THREE.Vector3(1, 1, 1);
    m.compose(pos, quat, scale);
    return m;
}

const DRACO_EXTENSION = 'KHR_draco_mesh_compression';

function getDracoExtension(prim: Record<string, unknown>): Record<string, unknown> | null {
    const extensions = prim.extensions as Record<string, unknown> | undefined;
    const ext = extensions?.[DRACO_EXTENSION];
    return ext && typeof ext === 'object' ? (ext as Record<string, unknown>) : null;
}

async function getDracoDecoderForGltf(gltf: Record<string, unknown>): Promise<DracoMeshDecoder | null> {
    const meshes = (gltf.meshes as Array<Record<string, unknown>>) || [];
    const compressed = meshes.some((mesh) =>
        Array.isArray(mesh?.primitives) && (mesh.primitives as Array<Record<string, unknown>>).some((p) => p && getDracoExtension(p))
    );
    return compressed ? getDracoMeshDecoder() : null;
}

function decodeDracoPrimitive(
    gltf: Record<string, unknown>,
    buffers: Buffer[],
    ext: Record<string, unknown>,
    decode: DracoMeshDecoder | null
): DecodedDracoMesh {
    if (!decode) {
        throw new Error('Cannot read Draco-compressed glTF: decoder unavailable.');
    }
    const bufferViews = (gltf.bufferViews as Array<Record<string, unknown>>) || [];
    const bv = typeof ext.bufferView === 'number' ? bufferViews[ext.bufferView] : undefined;
    const buf = bv ? buffers[typeof bv.buffer === 'number' ? bv.buffer : 0] : undefined;
    const offset = bv && typeof bv.byteOffset === 'number' ? bv.byteOffset : 0;
    const length = bv && typeof bv.byteLength === 'number' ? bv.byteLength : 0;
    if (!buf || offset < 0 || length <= 0 || offset + length > buf.length) {
        throw new Error('Invalid Draco geometry: compressed buffer view is missing or out of range.');
    }
    const attrs = (ext.attributes as Record<string, unknown>) || {};
    if (typeof attrs.POSITION !== 'number') {
        throw new Error('Invalid Draco geometry: POSITION attribute is missing.');
    }
    return decode(buf.subarray(offset, offset + length), attrs.POSITION);
}

function extractPartsFromGltf(
    gltf: Record<string, unknown>,
    buffers: Buffer[],
    decodeDraco: DracoMeshDecoder | null = null
): RawMeshPart[] {
    const nodes = (gltf.nodes as Array<Record<string, unknown>>) || [];
    const meshes = (gltf.meshes as Array<Record<string, unknown>>) || [];
    const scenes = (gltf.scenes as Array<Record<string, unknown>>) || [];
    const parts: RawMeshPart[] = [];
    const tmpVec = new THREE.Vector3();

    const visitNode = (nodeIdx: number, parentWorld: THREE.Matrix4): void => {
        const node = nodes[nodeIdx];
        if (!node) return;
        const local = getGltfNodeLocalMatrix(node);
        const world = new THREE.Matrix4().multiplyMatrices(parentWorld, local);

        if (typeof node.mesh === 'number') {
            const mesh = meshes[node.mesh];
            if (mesh && Array.isArray(mesh.primitives)) {
                const posList: number[] = [];
                const idxList: number[] = [];
                let vertBase = 0;

                for (const rawPrim of mesh.primitives as Array<Record<string, unknown>>) {
                    const mode = typeof rawPrim.mode === 'number' ? rawPrim.mode : 4;
                    if (mode !== 4) continue; // Only TRIANGLES
                    const attrs = (rawPrim.attributes as Record<string, unknown>) || {};
                    if (typeof attrs.POSITION !== 'number') continue;
                    const dracoExt = getDracoExtension(rawPrim);
                    const decoded = dracoExt ? decodeDracoPrimitive(gltf, buffers, dracoExt, decodeDraco) : null;
                    const posAcc = decoded
                        ? {
                            data: decoded.positions,
                            count: decoded.numComponents > 0 ? decoded.positions.length / decoded.numComponents : 0,
                            numComponents: decoded.numComponents
                        }
                        : readGltfAccessorRaw(gltf, buffers, attrs.POSITION);
                    if (posAcc.count === 0 || posAcc.numComponents < 3) continue;

                    for (let i = 0; i < posAcc.count; i++) {
                        tmpVec.set(
                            posAcc.data[i * posAcc.numComponents],
                            posAcc.data[i * posAcc.numComponents + 1],
                            posAcc.data[i * posAcc.numComponents + 2]
                        );
                        tmpVec.applyMatrix4(world);
                        posList.push(tmpVec.x, tmpVec.y, tmpVec.z);
                    }

                    if (decoded) {
                        for (let i = 0; i < decoded.indices.length; i++) {
                            idxList.push(vertBase + decoded.indices[i]);
                        }
                    } else if (typeof rawPrim.indices === 'number') {
                        const idxAcc = readGltfAccessorRaw(gltf, buffers, rawPrim.indices);
                        for (let i = 0; i < idxAcc.data.length; i++) {
                            idxList.push(vertBase + idxAcc.data[i]);
                        }
                    } else {
                        for (let i = 0; i < posAcc.count; i++) {
                            idxList.push(vertBase + i);
                        }
                    }
                    vertBase += posAcc.count;
                }

                if (posList.length > 0 && idxList.length >= 3) {
                    const partName =
                        (typeof node.name === 'string' && node.name.trim())
                        || (typeof mesh.name === 'string' && mesh.name.trim())
                        || `mesh_${nodeIdx}`;
                    parts.push({
                        name: partName,
                        positions: new Float32Array(posList),
                        indices: new Uint32Array(idxList)
                    });
                }
            }
        }

        if (Array.isArray(node.children)) {
            for (const childIdx of node.children) {
                if (typeof childIdx === 'number') {
                    visitNode(childIdx, world);
                }
            }
        }
    };

    const sceneIdx = typeof gltf.scene === 'number' ? gltf.scene : 0;
    const activeScene = scenes[sceneIdx];
    const identity = new THREE.Matrix4();
    if (activeScene && Array.isArray(activeScene.nodes)) {
        for (const rootIdx of activeScene.nodes) {
            if (typeof rootIdx === 'number') {
                visitNode(rootIdx, identity);
            }
        }
    } else if (nodes.length > 0) {
        const childSet = new Set<number>();
        for (const n of nodes) {
            if (Array.isArray(n.children)) {
                for (const c of n.children) {
                    if (typeof c === 'number') childSet.add(c);
                }
            }
        }
        for (let i = 0; i < nodes.length; i++) {
            if (!childSet.has(i)) visitNode(i, identity);
        }
    }
    return parts;
}

async function parseGlbParts(buf: Buffer): Promise<RawMeshPart[]> {
    if (buf.length < 20) {
        throw new Error('Invalid GLB file: buffer too small.');
    }
    const magic = buf.readUInt32LE(0);
    if (magic !== 0x46546c67) {
        throw new Error('Invalid GLB file: missing glTF magic header.');
    }
    const version = buf.readUInt32LE(4);
    if (version !== 2) {
        throw new Error(`Unsupported GLB version: ${version}. Expected glTF 2.0.`);
    }
    let jsonChunk: Record<string, unknown> | null = null;
    let binChunk: Buffer = Buffer.alloc(0);
    let offset = 12;
    while (offset + 8 <= buf.length) {
        const chunkLen = buf.readUInt32LE(offset);
        const chunkType = buf.readUInt32LE(offset + 4);
        offset += 8;
        if (offset + chunkLen > buf.length) break;
        const chunkData = buf.subarray(offset, offset + chunkLen);
        if (chunkType === 0x4e4f534a) {
            jsonChunk = JSON.parse(chunkData.toString('utf8')) as Record<string, unknown>;
        } else if (chunkType === 0x004e4942) {
            binChunk = chunkData;
        }
        offset += chunkLen;
    }
    if (!jsonChunk) {
        throw new Error('Invalid GLB file: missing JSON chunk.');
    }
    return extractPartsFromGltf(jsonChunk, [binChunk], await getDracoDecoderForGltf(jsonChunk));
}

async function parseGltfParts(filePath: string): Promise<RawMeshPart[]> {
    const gltf = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, unknown>;
    const gltfDir = path.dirname(filePath);
    const rawBuffers = (gltf.buffers as Array<Record<string, unknown>>) || [];
    const buffers: Buffer[] = rawBuffers.map((b) => {
        const uri = typeof b.uri === 'string' ? b.uri : '';
        if (uri.startsWith('data:')) {
            const commaIdx = uri.indexOf(',');
            return commaIdx >= 0 ? Buffer.from(uri.slice(commaIdx + 1), 'base64') : Buffer.alloc(0);
        }
        if (uri) {
            const resolved = path.resolve(gltfDir, uri);
            if (resolved.startsWith(gltfDir + path.sep) && fs.existsSync(resolved)) {
                return fs.readFileSync(resolved);
            }
        }
        return Buffer.alloc(0);
    });
    return extractPartsFromGltf(gltf, buffers, await getDracoDecoderForGltf(gltf));
}

function parseObjParts(content: string): RawMeshPart[] {
    const globalVerts: number[] = [];
    const groups = new Map<string, { pos: number[]; idx: number[]; map: Map<number, number> }>();
    let currentName = 'default';

    const getGroup = (name: string) => {
        let g = groups.get(name);
        if (!g) {
            g = { pos: [], idx: [], map: new Map<number, number>() };
            groups.set(name, g);
        }
        return g;
    };

    const lines = content.split(/\r?\n/);
    for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith('#')) continue;
        const parts = line.split(/\s+/);
        const tag = parts[0];
        if (tag === 'v' && parts.length >= 4) {
            globalVerts.push(Number(parts[1]) || 0, Number(parts[2]) || 0, Number(parts[3]) || 0);
        } else if ((tag === 'o' || tag === 'g') && parts.length >= 2) {
            currentName = parts.slice(1).join('_').trim() || 'default';
        } else if (tag === 'f' && parts.length >= 4) {
            const g = getGroup(currentName);
            const vertCount = Math.floor(globalVerts.length / 3);
            const faceVerts: number[] = [];
            for (let i = 1; i < parts.length; i++) {
                const token = parts[i].split('/')[0];
                const rawIdx = parseInt(token, 10);
                if (!Number.isFinite(rawIdx) || rawIdx === 0) continue;
                const gIdx = rawIdx > 0 ? rawIdx - 1 : vertCount + rawIdx;
                if (gIdx < 0 || gIdx >= vertCount) continue;
                let localIdx = g.map.get(gIdx);
                if (localIdx === undefined) {
                    localIdx = g.pos.length / 3;
                    g.map.set(gIdx, localIdx);
                    g.pos.push(globalVerts[gIdx * 3], globalVerts[gIdx * 3 + 1], globalVerts[gIdx * 3 + 2]);
                }
                faceVerts.push(localIdx);
            }
            for (let i = 1; i + 1 < faceVerts.length; i++) {
                g.idx.push(faceVerts[0], faceVerts[i], faceVerts[i + 1]);
            }
        }
    }

    const result: RawMeshPart[] = [];
    for (const [name, g] of groups.entries()) {
        if (g.idx.length >= 3 && g.pos.length > 0) {
            result.push({
                name,
                positions: new Float32Array(g.pos),
                indices: new Uint32Array(g.idx)
            });
        }
    }
    return result;
}

function measureRawMeshPart(part: RawMeshPart): MeasuredPart {
    const pos = part.positions;
    const idx = part.indices;
    const vertCount = Math.floor(pos.length / 3);
    const triCountRaw = Math.floor(idx.length / 3);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let sumX = 0, sumY = 0, sumZ = 0;
    let finiteVerts = 0;

    for (let i = 0; i < vertCount; i++) {
        const x = pos[i * 3];
        const y = pos[i * 3 + 1];
        const z = pos[i * 3 + 2];
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;
        sumX += x;
        sumY += y;
        sumZ += z;
        finiteVerts++;
    }

    if (finiteVerts === 0) {
        minX = 0; minY = 0; minZ = 0;
        maxX = 0; maxY = 0; maxZ = 0;
    }

    // Quantize vertices so non-indexed / duplicated-vertex meshes (e.g. ExtrudeGeometry) still check true watertightness.
    const quantIds = new Int32Array(vertCount);
    const keyToId = new Map<string, number>();
    let nextQId = 0;
    for (let i = 0; i < vertCount; i++) {
        const x = pos[i * 3];
        const y = pos[i * 3 + 1];
        const z = pos[i * 3 + 2];
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
            quantIds[i] = -1;
            continue;
        }
        const qx = Math.round(x * 1e5) || 0;
        const qy = Math.round(y * 1e5) || 0;
        const qz = Math.round(z * 1e5) || 0;
        const key = `${qx},${qy},${qz}`;
        let qid = keyToId.get(key);
        if (qid === undefined) {
            qid = nextQId++;
            keyToId.set(key, qid);
        }
        quantIds[i] = qid;
    }

    const edgeCounts = new Map<string, { total: number; balance: number }>();
    let surfaceArea = 0;
    let signedVolume = 0;
    let volCx = 0, volCy = 0, volCz = 0;
    let areaCx = 0, areaCy = 0, areaCz = 0;
    let validTriangles = 0;

    const recordEdge = (u: number, v: number): void => {
        if (u === v || u < 0 || v < 0) return;
        const lo = u < v ? u : v;
        const hi = u < v ? v : u;
        const key = `${lo}:${hi}`;
        let entry = edgeCounts.get(key);
        if (!entry) {
            entry = { total: 0, balance: 0 };
            edgeCounts.set(key, entry);
        }
        entry.total++;
        entry.balance += u < v ? 1 : -1;
    };

    for (let t = 0; t < triCountRaw; t++) {
        const i0 = idx[t * 3];
        const i1 = idx[t * 3 + 1];
        const i2 = idx[t * 3 + 2];
        if (i0 >= vertCount || i1 >= vertCount || i2 >= vertCount) continue;

        const p0x = pos[i0 * 3], p0y = pos[i0 * 3 + 1], p0z = pos[i0 * 3 + 2];
        const p1x = pos[i1 * 3], p1y = pos[i1 * 3 + 1], p1z = pos[i1 * 3 + 2];
        const p2x = pos[i2 * 3], p2y = pos[i2 * 3 + 1], p2z = pos[i2 * 3 + 2];
        if (
            !Number.isFinite(p0x) || !Number.isFinite(p0y) || !Number.isFinite(p0z) ||
            !Number.isFinite(p1x) || !Number.isFinite(p1y) || !Number.isFinite(p1z) ||
            !Number.isFinite(p2x) || !Number.isFinite(p2y) || !Number.isFinite(p2z)
        ) {
            continue;
        }

        const e1x = p1x - p0x, e1y = p1y - p0y, e1z = p1z - p0z;
        const e2x = p2x - p0x, e2y = p2y - p0y, e2z = p2z - p0z;
        const cx = e1y * e2z - e1z * e2y;
        const cy = e1z * e2x - e1x * e2z;
        const cz = e1x * e2y - e1y * e2x;
        const triArea = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz);
        surfaceArea += triArea;

        const triCx = (p0x + p1x + p2x) / 3.0;
        const triCy = (p0y + p1y + p2y) / 3.0;
        const triCz = (p0z + p1z + p2z) / 3.0;
        areaCx += triArea * triCx;
        areaCy += triArea * triCy;
        areaCz += triArea * triCz;

        const c12x = p1y * p2z - p1z * p2y;
        const c12y = p1z * p2x - p1x * p2z;
        const c12z = p1x * p2y - p1y * p2x;
        const tetVol = (p0x * c12x + p0y * c12y + p0z * c12z) / 6.0;
        signedVolume += tetVol;
        volCx += tetVol * (p0x + p1x + p2x) * 0.25;
        volCy += tetVol * (p0y + p1y + p2y) * 0.25;
        volCz += tetVol * (p0z + p1z + p2z) * 0.25;

        const q0 = quantIds[i0];
        const q1 = quantIds[i1];
        const q2 = quantIds[i2];
        if (q0 !== q1 && q1 !== q2 && q2 !== q0) {
            recordEdge(q0, q1);
            recordEdge(q1, q2);
            recordEdge(q2, q0);
        }
        validTriangles++;
    }

    let openEdges = 0;
    let nonManifoldEdges = 0;
    for (const edge of edgeCounts.values()) {
        if (edge.total === 1) openEdges++;
        else if (edge.total > 2) nonManifoldEdges++;
    }

    let com: [number, number, number];
    if (Math.abs(signedVolume) > 1e-12) {
        com = [volCx / signedVolume, volCy / signedVolume, volCz / signedVolume];
    } else if (surfaceArea > 1e-12) {
        com = [areaCx / surfaceArea, areaCy / surfaceArea, areaCz / surfaceArea];
    } else if (finiteVerts > 0) {
        com = [sumX / finiteVerts, sumY / finiteVerts, sumZ / finiteVerts];
    } else {
        com = [0, 0, 0];
    }

    return {
        name: part.name,
        triangleCount: validTriangles,
        bounds: {
            min: [minX, minY, minZ],
            max: [maxX, maxY, maxZ],
            size: [maxX - minX, maxY - minY, maxZ - minZ]
        },
        surfaceArea,
        volume: Math.abs(signedVolume),
        signedVolume,
        centerOfMass: com,
        openEdges,
        nonManifoldEdges,
        isWatertight: validTriangles > 0 && openEdges === 0 && nonManifoldEdges === 0
    };
}

function computeAabbClearance(
    a: { min: [number, number, number]; max: [number, number, number] },
    b: { min: [number, number, number]; max: [number, number, number] }
): { clearance: number; intersects: boolean; status: 'overlap' | 'touching' | 'separated' } {
    const dx = Math.max(0, Math.max(a.min[0] - b.max[0], b.min[0] - a.max[0]));
    const dy = Math.max(0, Math.max(a.min[1] - b.max[1], b.min[1] - a.max[1]));
    const dz = Math.max(0, Math.max(a.min[2] - b.max[2], b.min[2] - a.max[2]));
    const eps = 1e-6;
    if (dx > 0 || dy > 0 || dz > 0) {
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist <= eps) {
            return { clearance: 0, intersects: true, status: 'touching' };
        }
        return { clearance: dist, intersects: false, status: 'separated' };
    }
    const ox = Math.min(a.max[0], b.max[0]) - Math.max(a.min[0], b.min[0]);
    const oy = Math.min(a.max[1], b.max[1]) - Math.max(a.min[1], b.min[1]);
    const oz = Math.min(a.max[2], b.max[2]) - Math.max(a.min[2], b.min[2]);
    const minOverlap = Math.min(ox, oy, oz);
    if (minOverlap <= eps) {
        return { clearance: 0, intersects: true, status: 'touching' };
    }
    return { clearance: -minOverlap, intersects: true, status: 'overlap' };
}

let liveSceneRevision = 0;
let liveSceneSnapshot: { fileName: string; mimeType: string; inlineBytesBase64: string; partCount: number } | null = null;

interface BaselinePartSnapshot {
    bounds: {
        min: [number, number, number];
        max: [number, number, number];
        size: [number, number, number];
    };
    volume: number;
    surfaceArea: number;
    centerOfMass: [number, number, number];
}

interface BaselineSnapshot {
    name: string;
    revision: number;
    parts: Map<string, BaselinePartSnapshot>;
}

const baselineSnapshots = new Map<string, BaselineSnapshot>();

function assertExpectedRevision(expectedRevision: unknown): void {
    if (typeof expectedRevision === 'number' && Number.isFinite(expectedRevision)) {
        if (expectedRevision !== liveSceneRevision) {
            throw new Error(
                `Revision conflict: expectedRevision=${expectedRevision} but activeSceneRevision=${liveSceneRevision}.`
            );
        }
    }
}

function vec3DiffExceeds(a: [number, number, number], b: [number, number, number], eps = 1e-4): boolean {
    return (
        Math.abs(a[0] - b[0]) > eps ||
        Math.abs(a[1] - b[1]) > eps ||
        Math.abs(a[2] - b[2]) > eps
    );
}

const VIEWPORT_UI_META = {
    ui: {
        prefersBorder: true,
        csp: {
            connectDomains: [] as string[],
            resourceDomains: [] as string[],
            frameDomains: [] as string[],
            baseUriDomains: [] as string[]
        }
    }
};

type ViewportCommandMethod =
    | 'set_camera'
    | 'set_section'
    | 'set_explode'
    | 'set_joint'
    | 'isolate_part'
    | 'reset_view';

const VALID_VIEWPORT_METHODS = new Set<ViewportCommandMethod>([
    'set_camera',
    'set_section',
    'set_explode',
    'set_joint',
    'isolate_part',
    'reset_view'
]);

const MAX_RECORDED_PICKS = 25;
const MAX_VIEWPORT_COMMAND_QUEUE = 100;

interface ViewportCommandEntry {
    seq: number;
    method: ViewportCommandMethod;
    options?: Record<string, unknown>;
    timestamp: number;
}

interface RecordedPickEntry {
    id: string;
    point: [number, number, number];
    normal?: [number, number, number];
    partId: string;
    label?: string;
    timestamp: number;
}

interface LiveViewportState {
    cameraPreset?: string;
    sectionAxis?: string;
    sectionOffset?: number;
    explode?: number;
    selectedPartId?: string | null;
    jointValues?: Record<string, number>;
    updatedAt?: number;
}

let latestCmdSeq = 0;
const viewportCommandQueue: ViewportCommandEntry[] = [];
const recordedPicks: RecordedPickEntry[] = [];
let liveViewportState: LiveViewportState | null = null;

function updateLiveViewportState(raw: unknown): void {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
    const obj = raw as Record<string, unknown>;
    const next: LiveViewportState = { ...(liveViewportState || {}) };
    if (typeof obj.cameraPreset === 'string') next.cameraPreset = obj.cameraPreset;
    if (typeof obj.sectionAxis === 'string') next.sectionAxis = obj.sectionAxis;
    if (typeof obj.sectionOffset === 'number' && Number.isFinite(obj.sectionOffset)) next.sectionOffset = obj.sectionOffset;
    if (typeof obj.explode === 'number' && Number.isFinite(obj.explode)) next.explode = obj.explode;
    if (typeof obj.selectedPartId === 'string' || obj.selectedPartId === null) next.selectedPartId = obj.selectedPartId;
    if (obj.jointValues && typeof obj.jointValues === 'object' && !Array.isArray(obj.jointValues)) {
        const cleaned: Record<string, number> = {};
        for (const [k, v] of Object.entries(obj.jointValues as Record<string, unknown>)) {
            if (typeof v === 'number' && Number.isFinite(v)) {
                cleaned[k] = v;
            }
        }
        next.jointValues = cleaned;
    }
    next.updatedAt = Date.now();
    liveViewportState = next;
}

interface HintsPackEntry {
    id: string;
    failure_class: string;
    failure_stage: string;
    patterns: string[];
    next_action: string;
    hint: string;
}

export interface ToolErrorTriageEnvelope {
    ok: false;
    failure_class: string;
    failure_stage: string;
    evidence: string;
    next_action: string;
    hints: string[];
}

let cachedHintsPack: HintsPackEntry[] | null = null;

function loadHintsPack(): HintsPackEntry[] {
    if (cachedHintsPack) return cachedHintsPack;
    const candidates = [
        path.resolve(__dirname, '..', 'mcp', 'hintsPack.json'),
        path.resolve(__dirname, '..', '..', 'src', 'mcp', 'hintsPack.json')
    ];
    for (const candidate of candidates) {
        try {
            if (fs.existsSync(candidate)) {
                const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
                if (Array.isArray(parsed)) {
                    cachedHintsPack = parsed as HintsPackEntry[];
                    return cachedHintsPack;
                }
            }
        } catch {
            // Fall through to next candidate
        }
    }
    cachedHintsPack = [];
    return cachedHintsPack;
}

export function classifyToolError(toolName: string, err: unknown): ToolErrorTriageEnvelope {
    const rawMessage = err instanceof Error ? err.message : String(err);
    const evidence = rawMessage.length > 500 ? rawMessage.slice(0, 500) + '...' : rawMessage;
    const lower = `${toolName} ${rawMessage}`.toLowerCase();
    const pack = loadHintsPack();
    const matched: HintsPackEntry[] = [];
    let fallback: HintsPackEntry | null = null;

    for (const entry of pack) {
        if (!entry.patterns || entry.patterns.length === 0) {
            if (entry.id === 'generic_internal_error') fallback = entry;
            continue;
        }
        if (entry.patterns.some((p) => p && lower.includes(p.toLowerCase()))) {
            matched.push(entry);
        }
    }

    if (matched.length > 0) {
        const primary = matched[0];
        return {
            ok: false,
            failure_class: primary.failure_class,
            failure_stage: primary.failure_stage,
            evidence,
            next_action: primary.next_action,
            hints: matched.slice(0, 3).map((m) => m.hint)
        };
    }

    return {
        ok: false,
        failure_class: fallback?.failure_class || 'internal_error',
        failure_stage: fallback?.failure_stage || 'execution',
        evidence,
        next_action: fallback?.next_action || 'Inspect the error evidence and retry with valid tool parameters.',
        hints: fallback ? [fallback.hint] : ['Call tesselforge_status to verify runtime readiness.']
    };
}

let cachedManifoldReady: boolean | null = null;
let cachedRapierReady: boolean | null = null;

async function probeManifoldReady(): Promise<boolean> {
    if (cachedManifoldReady === true) return true;
    try {
        await getManifold();
        cachedManifoldReady = true;
        return true;
    } catch {
        cachedManifoldReady = false;
        return false;
    }
}

async function probeRapierReady(): Promise<boolean> {
    if (cachedRapierReady === true) return true;
    try {
        const rapierMod = await import('@dimforge/rapier3d-compat');
        const rapier = (rapierMod as unknown as { default?: { init?: () => Promise<void> }; init?: () => Promise<void> }).default || rapierMod;
        if (typeof rapier.init === 'function') {
            await rapier.init();
        }
        cachedRapierReady = true;
        return true;
    } catch {
        cachedRapierReady = false;
        return false;
    }
}

function recordLiveSceneFromFile(filePath: string, partCount = 1): void {
    try {
        if (!fs.existsSync(filePath)) return;
        const stat = fs.statSync(filePath);
        if (stat.size > 5 * 1024 * 1024) return;
        const ext = path.extname(filePath).toLowerCase();
        const mimeType =
            ext === '.glb'
                ? 'model/gltf-binary'
                : ext === '.gltf'
                  ? 'model/gltf+json'
                  : 'text/plain; charset=utf-8';
        liveSceneRevision++;
        liveSceneSnapshot = {
            fileName: path.basename(filePath),
            mimeType,
            inlineBytesBase64: fs.readFileSync(filePath).toString('base64'),
            partCount
        };
    } catch {
        // Non-fatal: live preview snapshot updates must never break modeling ops
    }
}

/**
 * Exports all currently registered solids/geometries as a single cumulative
 * in-memory live preview GLB snapshot so the open viewport shows the growing
 * assembly rather than only the last part created.
 */
function recordLiveSceneFromRegistry(fallbackFilePath?: string): void {
    const ids = new Set<string>([...solidRegistry.keys(), ...geoRegistry.keys()]);
    if (ids.size === 0) {
        if (fallbackFilePath) recordLiveSceneFromFile(fallbackFilePath, 1);
        return;
    }
    if (ids.size === 1 && fallbackFilePath) {
        recordLiveSceneFromFile(fallbackFilePath, 1);
        return;
    }
    const mats = createSharedMaterialPresets();
    const parts: GlbScenePart[] = [];
    const ownedGeos: THREE.BufferGeometry[] = [];
    const tmpGlb = path.join(os.tmpdir(), `tf-live-scene-${Date.now()}-${Math.random().toString(36).slice(2)}.glb`);
    try {
        for (const id of ids) {
            const g = getGeometryForId(id);
            if (!g) continue;
            ownedGeos.push(g);
            const matKey = resolveMaterialKey(solidMaterialRegistry.get(id), 'brushedSteel');
            const mat = mats[matKey];
            parts.push({
                name: id,
                geometry: g,
                material: {
                    name: matKey,
                    color: mat.color.getHex(),
                    metallic: mat.metalness,
                    roughness: mat.roughness
                }
            });
        }
        if (parts.length === 0) {
            if (fallbackFilePath) recordLiveSceneFromFile(fallbackFilePath, 1);
            return;
        }
        writeSceneAsGlb(parts, tmpGlb);
        const stat = fs.statSync(tmpGlb);
        if (stat.size <= 5 * 1024 * 1024) {
            liveSceneRevision++;
            liveSceneSnapshot = {
                fileName: 'live_scene.glb',
                mimeType: 'model/gltf-binary',
                inlineBytesBase64: fs.readFileSync(tmpGlb).toString('base64'),
                partCount: parts.length
            };
        }
    } catch {
        if (fallbackFilePath) recordLiveSceneFromFile(fallbackFilePath, 1);
    } finally {
        for (const g of ownedGeos) g.dispose();
        try {
            if (fs.existsSync(tmpGlb)) fs.unlinkSync(tmpGlb);
        } catch {
            // ignore temp cleanup error
        }
    }
}

function findChromeBinary(): string | null {
    const fixed = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
    for (const candidate of fixed) {
        if (fs.existsSync(candidate)) return candidate;
    }
    for (const name of ['google-chrome', 'chromium', 'chromium-browser']) {
        try {
            const found = execFileSync('which', [name], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
            if (found && fs.existsSync(found)) return found;
        } catch {
            // Try next candidate
        }
    }
    return null;
}

const ALLOWED_HF_HOSTS = new Set([
    'api-inference.huggingface.co',
    'router.huggingface.co'
]);

export const DEFAULT_HF_ENDPOINT = 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1';

/**
 * Strict SSRF guard: only permits HTTPS requests to official HuggingFace inference hosts.
 */
export function validateHuggingFaceEndpoint(endpoint?: string): { valid: boolean; url?: string; error?: string } {
    if (!endpoint || !endpoint.trim()) {
        return { valid: true, url: DEFAULT_HF_ENDPOINT };
    }

    let parsed: URL;
    try {
        parsed = new URL(endpoint.trim());
    } catch {
        return { valid: false, error: 'Invalid HuggingFace endpoint URL format.' };
    }

    if (parsed.protocol !== 'https:') {
        return { valid: false, error: 'HuggingFace endpoint must use HTTPS.' };
    }

    if (!ALLOWED_HF_HOSTS.has(parsed.hostname.toLowerCase())) {
        return {
            valid: false,
            error: `Endpoint host "${parsed.hostname}" is not permitted. Only official HuggingFace inference endpoints are allowed.`
        };
    }

    if (parsed.username || parsed.password) {
        return { valid: false, error: 'Endpoint URL must not contain embedded credentials.' };
    }

    return { valid: true, url: parsed.toString() };
}

export interface JsonRpcRequest {
    jsonrpc?: string;
    id?: string | number | null;
    method: string;
    params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
    jsonrpc: '2.0';
    id: string | number | null;
    result?: unknown;
    error?: { code: number; message: string; data?: unknown };
}

export interface AgentHubDeps {
    assetsDir: string;
    baseUrl: string;
    projectManager: ProjectContextManager;
    getGeminiKey: () => string;
    getHuggingFaceToken: () => string;
    /** Set by the stdio server, which has no web server behind baseUrl. */
    stdioMode?: boolean;
    /** Creates and seeds the assets folder before the first write. */
    prepareAssetsDir?: () => void;
}

export async function handleMcpJsonRpc(
    request: JsonRpcRequest,
    deps: AgentHubDeps
): Promise<JsonRpcResponse | null> {
    const id = request.id !== undefined ? request.id : null;
    const method = request.method;
    const effectiveAssetsDir = deps.stdioMode ? deps.assetsDir : resolveEffectiveAssetsDir(deps.assetsDir);
    const effectiveDeps: AgentHubDeps =
        effectiveAssetsDir === deps.assetsDir ? deps : { ...deps, assetsDir: effectiveAssetsDir };

    if (!method || typeof method !== 'string') {
        return {
            jsonrpc: '2.0',
            id,
            error: { code: -32600, message: 'Invalid Request: missing method.' }
        };
    }

    try {
        switch (method) {
            case 'initialize': {
                const requestedProtocol = typeof request.params?.protocolVersion === 'string'
                    ? request.params.protocolVersion
                    : '2025-03-26';
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        protocolVersion: requestedProtocol,
                        capabilities: {
                            tools: { listChanged: false },
                            resources: { listChanged: false },
                            prompts: { listChanged: false }
                        },
                        serverInfo: {
                            name: 'tesselforge-3d-studio',
                            version: '0.2.0'
                        }
                    }
                };
            }

            case 'notifications/initialized':
                return null;

            case 'ping':
                return { jsonrpc: '2.0', id, result: {} };

            case 'tools/list':
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        tools: TESSELFORGE_MCP_TOOLS.map((t) => ({
                            name: t.name,
                            description: t.description,
                            inputSchema: t.inputSchema,
                            ...((t as { _meta?: Record<string, unknown> })._meta
                                ? { _meta: (t as { _meta?: Record<string, unknown> })._meta }
                                : {})
                        }))
                    }
                };

            case 'resources/list': {
                const assets = await listWorkspaceAssets(effectiveDeps.assetsDir);
                const projects = effectiveDeps.projectManager.listProjects();
                const resources = [
                    {
                        uri: TESSELFORGE_VIEWPORT_URI,
                        name: 'TesselForge 3D Viewport',
                        description: 'Standalone offline MCP App 3D viewport with drag-and-drop .obj loading.',
                        mimeType: 'text/html;profile=mcp-app',
                        _meta: VIEWPORT_UI_META
                    },
                    {
                        uri: 'tesselforge://projects',
                        name: 'Active 3D Studio Projects',
                        mimeType: 'application/json',
                        description: 'List of persistent TesselForge project contexts and turn counts.'
                    },
                    ...assets.map((asset) => ({
                        uri: `tesselforge://assets/${asset.fileName}`,
                        name: asset.name,
                        mimeType: asset.extension === 'json'
                            ? 'application/json'
                            : asset.extension === 'html'
                                ? 'text/html'
                                : asset.extension === 'js' || asset.extension === 'ts' || asset.extension === 'tsx'
                                    ? 'text/javascript'
                                    : 'application/octet-stream',
                        description: `${asset.category} (${asset.format.toUpperCase()}, ${asset.sizeFormatted})`
                    }))
                ];
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        resources,
                        activeProjectId: projects.activeProjectId
                    }
                };
            }

            case 'resources/read': {
                const uri = typeof request.params?.uri === 'string' ? request.params.uri : '';
                if (uri === TESSELFORGE_VIEWPORT_URI) {
                    return {
                        jsonrpc: '2.0',
                        id,
                        result: {
                            contents: [
                                {
                                    uri: TESSELFORGE_VIEWPORT_URI,
                                    mimeType: 'text/html;profile=mcp-app',
                                    text: TESSELFORGE_VIEWPORT_HTML,
                                    _meta: VIEWPORT_UI_META
                                }
                            ]
                        }
                    };
                }
                if (uri === 'tesselforge://projects') {
                    const data = effectiveDeps.projectManager.listProjects();
                    return {
                        jsonrpc: '2.0',
                        id,
                        result: {
                            contents: [{
                                uri,
                                mimeType: 'application/json',
                                text: JSON.stringify(data, null, 2)
                            }]
                        }
                    };
                }
                if (uri.startsWith('tesselforge://assets/')) {
                    const fileName = uri.slice('tesselforge://assets/'.length);
                    const safePath = resolveSafeAssetPath(effectiveDeps.assetsDir, fileName);
                    if (!safePath || !fs.existsSync(safePath)) {
                        return {
                            jsonrpc: '2.0',
                            id,
                            error: { code: -32002, message: `Asset resource not found: ${fileName}` }
                        };
                    }
                    const ext = path.extname(safePath).toLowerCase().replace('.', '');
                    if (['js', 'ts', 'tsx', 'json', 'gltf', 'obj', 'html'].includes(ext)) {
                        const text = await fs.promises.readFile(safePath, 'utf8');
                        return {
                            jsonrpc: '2.0',
                            id,
                            result: { contents: [{ uri, mimeType: 'text/plain', text }] }
                        };
                    }
                    const bin = await fs.promises.readFile(safePath);
                    return {
                        jsonrpc: '2.0',
                        id,
                        result: {
                            contents: [{
                                uri,
                                mimeType: 'application/octet-stream',
                                blob: bin.toString('base64')
                            }]
                        }
                    };
                }
                return {
                    jsonrpc: '2.0',
                    id,
                    error: { code: -32602, message: `Unsupported resource URI: ${uri}` }
                };
            }

            case 'prompts/list':
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        prompts: [
                            {
                                name: 'create_3d_model',
                                description: 'Synthesize a composite PBR 3D model inside a TesselForge project.',
                                arguments: [{ name: 'subject', description: 'What 3D object to sculpt', required: true }]
                            },
                            {
                                name: 'create_3d_world',
                                description: 'Synthesize a full 3D terrain biome & environment world inside a TesselForge project.',
                                arguments: [{ name: 'biome', description: 'Description of the 3D world/environment', required: true }]
                            }
                        ]
                    }
                };

            case 'prompts/get': {
                const promptName = typeof request.params?.name === 'string' ? request.params.name : '';
                const args = (request.params?.arguments || {}) as Record<string, unknown>;
                if (promptName === 'create_3d_world') {
                    const biome = String(args.biome || 'misty alpine river bridge');
                    return {
                        jsonrpc: '2.0',
                        id,
                        result: {
                            description: '3D World generation prompt',
                            messages: [{
                                role: 'user',
                                content: {
                                    type: 'text',
                                    text: `Call tesselforge_generate_3d with generationType="world" and prompt="${biome}".`
                                }
                            }]
                        }
                    };
                }
                const subject = String(args.subject || 'ornate brass astrolabe');
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        description: '3D Model generation prompt',
                        messages: [{
                            role: 'user',
                            content: {
                                type: 'text',
                                text: `Call tesselforge_generate_3d with generationType="model" and prompt="${subject}".`
                            }
                        }]
                    }
                };
            }

            case 'tools/call': {
                const toolName = typeof request.params?.name === 'string' ? request.params.name : '';
                const toolArgs = (request.params?.arguments || {}) as Record<string, unknown>;
                if (!toolName) {
                    return {
                        jsonrpc: '2.0',
                        id,
                        error: { code: -32602, message: 'Missing params.name for tools/call.' }
                    };
                }
                const output = await executeAgentTool(toolName, toolArgs, effectiveDeps);
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
                        structuredContent: output
                    }
                };
            }

            default:
                return {
                    jsonrpc: '2.0',
                    id,
                    error: { code: -32601, message: `Method not found: ${method}` }
                };
        }
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        const toolName =
            method === 'tools/call' && typeof request.params?.name === 'string'
                ? request.params.name
                : method;
        const triage = classifyToolError(toolName, err);
        return {
            jsonrpc: '2.0',
            id,
            error: { code: -32000, message, data: triage }
        };
    }
}

async function executeAgentTool(
    toolName: string,
    args: Record<string, unknown>,
    deps: AgentHubDeps
): Promise<Record<string, unknown>> {
    switch (toolName) {
        case 'tesselforge_build_part': {
            const partId = typeof args.partId === 'string' && args.partId.trim() ? args.partId.trim() : 'part.unnamed';
            const primitive =
                args.primitive === 'cylinder' ||
                args.primitive === 'sphere' ||
                args.primitive === 'roundedBox' ||
                args.primitive === 'gear'
                    ? args.primitive
                    : 'box';
            const gearTeeth = typeof args.teeth === 'number' && Number.isFinite(args.teeth) ? args.teeth : 16;
            const gearModule = typeof args.module === 'number' && Number.isFinite(args.module) && args.module > 0 ? args.module : 0.01;
            const gearBoreRadius = typeof args.boreRadius === 'number' && Number.isFinite(args.boreRadius) && args.boreRadius >= 0 ? args.boreRadius : 0;
            const gearPressureAngleDeg = typeof args.pressureAngleDeg === 'number' && Number.isFinite(args.pressureAngleDeg) ? args.pressureAngleDeg : 20;
            const width = typeof args.width === 'number' && Number.isFinite(args.width) && args.width > 0 ? args.width : 1.0;
            const height = typeof args.height === 'number' && Number.isFinite(args.height) && args.height > 0 ? args.height : 1.0;
            const depth = typeof args.depth === 'number' && Number.isFinite(args.depth) && args.depth > 0 ? args.depth : 1.0;
            const radius = typeof args.radius === 'number' && Number.isFinite(args.radius) && args.radius > 0 ? args.radius : 0.5;
            const cylinderAxis = args.cylinderAxis === 'x' || args.cylinderAxis === 'y' ? args.cylinderAxis : 'z';
            const cornerRadius = typeof args.cornerRadius === 'number' && Number.isFinite(args.cornerRadius) ? args.cornerRadius : 0.08;
            const bevel = typeof args.bevel === 'number' && Number.isFinite(args.bevel) ? args.bevel : 0.02;
            const wallThickness = args.wallThickness === undefined ? 0 : (typeof args.wallThickness === 'number' && Number.isFinite(args.wallThickness) ? args.wallThickness : -1);
            if (wallThickness < 0) {
                throw new Error(`Invalid wallThickness: must be a non-negative finite number (got ${String(args.wallThickness)}).`);
            }
            const openFace = parseOpenFace(args.openFace);
            const materialKey = resolveMaterialKey(args.material);

            logEngine('info', 'mcp', 'tesselforge_build_part started', { partId, primitive, materialKey, cylinderAxis, wallThickness, openFace });
            let geo: THREE.BufferGeometry;
            if (primitive === 'gear') {
                if (wallThickness > 0 || openFace !== 'none') {
                    throw new Error('wallThickness and openFace are not supported for primitive="gear"; use boreRadius for a center shaft bore.');
                }
                geo = buildSpurGearGeometry(gearTeeth, gearModule, height, gearBoreRadius, gearPressureAngleDeg, cylinderAxis);
                storeGeometry(partId, geo.clone(), materialKey);
            } else if (primitive === 'roundedBox') {
                const outerGeo = buildRoundedBoxGeometry(width, height, depth, cornerRadius, bevel);
                if (wallThickness > 0) {
                    const innerSpec = buildHollowBoxSpecs(width, height, depth, wallThickness, openFace);
                    const m = await getManifold();
                    let outerManifold: ManifoldShape | undefined;
                    let innerCube: ManifoldShape | undefined;
                    let innerShifted: ManifoldShape | undefined;
                    let hollowShape: ManifoldShape | undefined;
                    try {
                        outerManifold = bufferGeometryToManifold(m, outerGeo);
                        innerCube = m.Manifold.cube(innerSpec.size, true);
                        innerShifted = (innerCube as unknown as { translate: (v: [number, number, number]) => ManifoldShape }).translate(innerSpec.offset);
                        hollowShape = m.Manifold.difference(outerManifold, innerShifted);
                        outerManifold.delete?.();
                        innerCube.delete?.();
                        innerShifted.delete?.();
                        geo = manifoldToBufferGeometry(hollowShape);
                        storeSolid(partId, hollowShape, materialKey);
                    } catch (err) {
                        outerManifold?.delete?.();
                        innerCube?.delete?.();
                        innerShifted?.delete?.();
                        hollowShape?.delete?.();
                        throw new Error(`Failed to hollow roundedBox via manifold-3d: ${err instanceof Error ? err.message : String(err)}`);
                    }
                } else {
                    geo = outerGeo;
                    storeGeometry(partId, geo.clone(), materialKey);
                }
            } else {
                const m = await getManifold();
                let shape: ManifoldShape;
                if (primitive === 'cylinder') {
                    if (wallThickness > 0) {
                        if (wallThickness >= radius) {
                            throw new Error(`Invalid wallThickness (${wallThickness}) for cylinder radius (${radius}). Must satisfy wallThickness < radius.`);
                        }
                        if (openFace === 'none' && wallThickness >= height / 2) {
                            throw new Error(`Invalid wallThickness (${wallThickness}) for closed cylinder height (${height}). Must satisfy wallThickness < height / 2.`);
                        }
                        if (openFace !== 'none' && wallThickness >= height) {
                            throw new Error(`Invalid wallThickness (${wallThickness}) for open cylinder height (${height}). Must satisfy wallThickness < height.`);
                        }
                        const outerCyl = m.Manifold.cylinder(height, radius, radius, 24, true);
                        const innerLen = openFace === 'none' ? height - 2 * wallThickness : height;
                        const innerRaw = m.Manifold.cylinder(innerLen, radius - wallThickness, radius - wallThickness, 24, true);
                        const rawShiftZ =
                            openFace === 'none'
                                ? 0
                                : openFace === 'top' || openFace === 'front' || openFace === 'right'
                                  ? wallThickness
                                  : -wallThickness;
                        // rotate([90, 0, 0]) maps local +Z to -Y and -Z to +Y
                        const innerShiftZ = cylinderAxis === 'y' ? -rawShiftZ : rawShiftZ;
                        const innerCyl =
                            innerShiftZ !== 0
                                ? (innerRaw as unknown as { translate: (v: [number, number, number]) => ManifoldShape }).translate([0, 0, innerShiftZ])
                                : innerRaw;
                        const hollowZ = m.Manifold.difference(outerCyl, innerCyl);
                        outerCyl.delete?.();
                        if (innerCyl !== innerRaw) innerCyl.delete?.();
                        innerRaw.delete?.();
                        if (cylinderAxis === 'y') {
                            shape = (hollowZ as unknown as { rotate: (v: [number, number, number]) => ManifoldShape }).rotate([90, 0, 0]);
                            hollowZ.delete?.();
                        } else if (cylinderAxis === 'x') {
                            shape = (hollowZ as unknown as { rotate: (v: [number, number, number]) => ManifoldShape }).rotate([0, 90, 0]);
                            hollowZ.delete?.();
                        } else {
                            shape = hollowZ;
                        }
                    } else {
                        const baseCyl = m.Manifold.cylinder(height, radius, radius, 24, true);
                        if (cylinderAxis === 'y') {
                            shape = (baseCyl as unknown as { rotate: (v: [number, number, number]) => ManifoldShape }).rotate([90, 0, 0]);
                            baseCyl.delete?.();
                        } else if (cylinderAxis === 'x') {
                            shape = (baseCyl as unknown as { rotate: (v: [number, number, number]) => ManifoldShape }).rotate([0, 90, 0]);
                            baseCyl.delete?.();
                        } else {
                            shape = baseCyl;
                        }
                    }
                } else if (primitive === 'sphere') {
                    if (wallThickness > 0) {
                        if (openFace !== 'none') {
                            throw new Error(`openFace="${openFace}" is not supported for primitive="sphere"; use openFace="none".`);
                        }
                        if (wallThickness >= radius) {
                            throw new Error(`Invalid wallThickness (${wallThickness}) for sphere radius (${radius}). Must satisfy wallThickness < radius.`);
                        }
                        const outerSph = m.Manifold.sphere(radius, 24);
                        const innerSph = m.Manifold.sphere(radius - wallThickness, 24);
                        shape = m.Manifold.difference(outerSph, innerSph);
                        outerSph.delete?.();
                        innerSph.delete?.();
                    } else {
                        shape = m.Manifold.sphere(radius, 24);
                    }
                } else {
                    if (wallThickness > 0) {
                        const innerSpec = buildHollowBoxSpecs(width, height, depth, wallThickness, openFace);
                        const outerCube = m.Manifold.cube([width, height, depth], true);
                        const innerRaw = m.Manifold.cube(innerSpec.size, true);
                        const innerShifted = (innerRaw as unknown as { translate: (v: [number, number, number]) => ManifoldShape }).translate(innerSpec.offset);
                        shape = m.Manifold.difference(outerCube, innerShifted);
                        outerCube.delete?.();
                        innerShifted.delete?.();
                        innerRaw.delete?.();
                    } else {
                        shape = m.Manifold.cube([width, height, depth], true);
                    }
                }
                geo = manifoldToBufferGeometry(shape);
                storeSolid(partId, shape, materialKey);
            }

            geo.computeBoundingBox();
            const bb = geo.boundingBox!;
            const mats = createSharedMaterialPresets();
            const mat = mats[materialKey];
            const triCount = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;

            const safeName = partId.replace(/[^a-zA-Z0-9_-]/g, '_');
            deps.prepareAssetsDir?.();
            const outPath = path.join(deps.assetsDir, `${safeName}.obj`);
            const exported = writeGeometryAsObj(geo, outPath, safeName);
            const glbPath = path.join(deps.assetsDir, `${safeName}.glb`);
            writeGeometryAsGlb(geo, glbPath, safeName, {
                name: materialKey,
                color: mat.color.getHex(),
                metallic: mat.metalness,
                roughness: mat.roughness
            });
            recordLiveSceneFromRegistry(glbPath);

            logEngine('info', 'mcp', 'tesselforge_build_part finished', {
                partId,
                triCount,
                outputPath: exported.outputPath,
                bytes: exported.bytes
            });
            return {
                success: true,
                partId,
                primitive,
                ...(primitive === 'cylinder' || primitive === 'gear' ? { cylinderAxis } : {}),
                ...(primitive === 'gear'
                    ? (() => {
                          const z = Math.max(6, Math.min(120, Math.round(gearTeeth)));
                          const pitchR = (z * gearModule) / 2;
                          const rootR = Math.max(gearModule * 0.4, pitchR - 1.25 * gearModule);
                          const clampedBore = gearBoreRadius > 0 ? Math.min(gearBoreRadius, rootR * 0.85) : 0;
                          return {
                              teeth: z,
                              module: gearModule,
                              pitchRadius: pitchR,
                              boreRadius: clampedBore,
                              pressureAngleDeg: Math.max(14.5, Math.min(30, gearPressureAngleDeg))
                          };
                      })()
                    : {}),
                ...(wallThickness > 0 ? { wallThickness, openFace } : {}),
                material: materialKey,
                materialColor: `#${mat.color.getHexString()}`,
                triangleCount: triCount,
                outputPath: `3d-assets/${safeName}.obj`,
                bytes: exported.bytes,
                bounds: {
                    min: [bb.min.x, bb.min.y, bb.min.z],
                    max: [bb.max.x, bb.max.y, bb.max.z]
                }
            };
        }

        case 'tesselforge_transform': {
            assertExpectedRevision(args.expectedRevision);
            const solidId = typeof args.solidId === 'string' ? args.solidId.trim() : '';
            const outId = typeof args.outId === 'string' && args.outId.trim() ? args.outId.trim() : `xf.${Date.now()}`;
            const source = solidRegistry.get(solidId);
            const sourceGeo = source ? undefined : geoRegistry.get(solidId);
            if (!source && !sourceGeo) {
                throw new Error(`Missing solid reference: solidId="${solidId}". Build solids first with tesselforge_build_part.`);
            }
            const materialKey = resolveMaterialKey(args.material, solidMaterialRegistry.get(solidId) || 'brushedSteel');

            let geo: THREE.BufferGeometry;
            if (source) {
                let current: ManifoldShape = source;
                const owned: ManifoldShape[] = [];
                if (Array.isArray(args.scale) && args.scale.length >= 3) {
                    const s = toVec3(args.scale, [1, 1, 1]);
                    const next = (current as unknown as { scale: (v: [number, number, number]) => ManifoldShape }).scale(s);
                    owned.push(next);
                    current = next;
                }
                if (Array.isArray(args.rotate) && args.rotate.length >= 3) {
                    const r = toVec3(args.rotate, [0, 0, 0]);
                    const next = (current as unknown as { rotate: (v: [number, number, number]) => ManifoldShape }).rotate(r);
                    owned.push(next);
                    current = next;
                }
                if (Array.isArray(args.translate) && args.translate.length >= 3) {
                    const t = toVec3(args.translate, [0, 0, 0]);
                    const next = (current as unknown as { translate: (v: [number, number, number]) => ManifoldShape }).translate(t);
                    owned.push(next);
                    current = next;
                }

                // If no transform was passed, clone via identity translate
                if (owned.length === 0) {
                    const next = (current as unknown as { translate: (v: [number, number, number]) => ManifoldShape }).translate([0, 0, 0]);
                    owned.push(next);
                    current = next;
                }

                // Clean up intermediate shapes
                for (let i = 0; i < owned.length - 1; i++) {
                    owned[i].delete?.();
                }

                geo = manifoldToBufferGeometry(current);
                storeSolid(outId, current, materialKey);
            } else {
                const nextGeo = applyGeometryTransform(sourceGeo!, {
                    scale: Array.isArray(args.scale) && args.scale.length >= 3 ? toVec3(args.scale, [1, 1, 1]) : undefined,
                    rotate: Array.isArray(args.rotate) && args.rotate.length >= 3 ? toVec3(args.rotate, [0, 0, 0]) : undefined,
                    translate: Array.isArray(args.translate) && args.translate.length >= 3 ? toVec3(args.translate, [0, 0, 0]) : undefined
                });
                geo = nextGeo.clone();
                storeGeometry(outId, nextGeo, materialKey);
            }

            geo.computeBoundingBox();
            const bb = geo.boundingBox!;
            const mats = createSharedMaterialPresets();
            const mat = mats[materialKey];
            const triCount = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;

            const safeName = outId.replace(/[^a-zA-Z0-9_-]/g, '_');
            deps.prepareAssetsDir?.();
            const outPath = path.join(deps.assetsDir, `${safeName}.obj`);
            const exported = writeGeometryAsObj(geo, outPath, safeName);
            const glbPath = path.join(deps.assetsDir, `${safeName}.glb`);
            writeGeometryAsGlb(geo, glbPath, safeName, {
                name: materialKey,
                color: mat.color.getHex(),
                metallic: mat.metalness,
                roughness: mat.roughness
            });
            recordLiveSceneFromRegistry(glbPath);

            logEngine('info', 'mcp', 'tesselforge_transform finished', {
                solidId,
                outId,
                triCount,
                outputPath: exported.outputPath,
                bytes: exported.bytes
            });
            return {
                success: true,
                solidId,
                outId,
                material: materialKey,
                materialColor: `#${mat.color.getHexString()}`,
                triangleCount: triCount,
                outputPath: `3d-assets/${safeName}.obj`,
                bytes: exported.bytes,
                bounds: {
                    min: [bb.min.x, bb.min.y, bb.min.z],
                    max: [bb.max.x, bb.max.y, bb.max.z]
                }
            };
        }

        case 'tesselforge_pattern': {
            const solidId = typeof args.solidId === 'string' ? args.solidId.trim() : '';
            const outPrefix = typeof args.outPrefix === 'string' ? args.outPrefix.trim() : '';
            const mode = args.mode === 'grid' || args.mode === 'radial' || args.mode === 'linear' ? args.mode : null;
            if (!solidId || !outPrefix || !mode) {
                throw new Error('tesselforge_pattern requires non-empty solidId, outPrefix, and mode ("linear" | "grid" | "radial").');
            }

            const sourceSolid = solidRegistry.get(solidId);
            const sourceGeo = sourceSolid ? undefined : geoRegistry.get(solidId);
            if (!sourceSolid && !sourceGeo) {
                throw new Error(`Missing solid reference: solidId="${solidId}". Build solids first with tesselforge_build_part.`);
            }

            const materialKey = resolveMaterialKey(args.material, solidMaterialRegistry.get(solidId) || 'brushedSteel');
            const exportFiles = args.exportFiles === true;
            const mats = createSharedMaterialPresets();
            const mat = mats[materialKey];

            type PatternPose = { translate: [number, number, number]; rotate?: [number, number, number] };
            const poses: PatternPose[] = [];
            const MAX_PATTERN_CLONES = 1000;

            if (mode === 'linear') {
                const rawCount = typeof args.count === 'number' && Number.isFinite(args.count) ? Math.floor(args.count) : 0;
                if (rawCount < 1) {
                    throw new Error('tesselforge_pattern linear mode requires count >= 1.');
                }
                if (rawCount > MAX_PATTERN_CLONES) {
                    throw new Error(`tesselforge_pattern count (${rawCount}) exceeds maximum (${MAX_PATTERN_CLONES}).`);
                }
                const step = toVec3(args.step, [1, 0, 0]);
                for (let i = 0; i < rawCount; i++) {
                    poses.push({
                        translate: [step[0] * i, step[1] * i, step[2] * i]
                    });
                }
            } else if (mode === 'grid') {
                const cols = typeof args.cols === 'number' && Number.isFinite(args.cols) ? Math.floor(args.cols) : 0;
                const rows = typeof args.rows === 'number' && Number.isFinite(args.rows) ? Math.floor(args.rows) : 0;
                if (cols < 1 || rows < 1) {
                    throw new Error('tesselforge_pattern grid mode requires cols >= 1 and rows >= 1.');
                }
                if (cols * rows > MAX_PATTERN_CLONES) {
                    throw new Error(`tesselforge_pattern grid total (${cols * rows}) exceeds maximum (${MAX_PATTERN_CLONES}).`);
                }
                const stepX = typeof args.stepX === 'number' && Number.isFinite(args.stepX) ? args.stepX : 1.0;
                const stepY = typeof args.stepY === 'number' && Number.isFinite(args.stepY) ? args.stepY : 0;
                const stepZ = typeof args.stepZ === 'number' && Number.isFinite(args.stepZ) ? args.stepZ : 1.0;
                for (let r = 0; r < rows; r++) {
                    for (let c = 0; c < cols; c++) {
                        poses.push({
                            translate: [c * stepX, r * stepY, r * stepZ]
                        });
                    }
                }
            } else {
                const rawCount = typeof args.count === 'number' && Number.isFinite(args.count) ? Math.floor(args.count) : 0;
                if (rawCount < 1) {
                    throw new Error('tesselforge_pattern radial mode requires count >= 1.');
                }
                if (rawCount > MAX_PATTERN_CLONES) {
                    throw new Error(`tesselforge_pattern count (${rawCount}) exceeds maximum (${MAX_PATTERN_CLONES}).`);
                }
                const radius = typeof args.radius === 'number' && Number.isFinite(args.radius) ? args.radius : 1.0;
                const axis = args.axis === 'x' || args.axis === 'z' ? args.axis : 'y';
                const startAngleDeg = typeof args.startAngleDeg === 'number' && Number.isFinite(args.startAngleDeg) ? args.startAngleDeg : 0;
                const endAngleDeg = typeof args.endAngleDeg === 'number' && Number.isFinite(args.endAngleDeg) ? args.endAngleDeg : 360;
                const span = endAngleDeg - startAngleDeg;
                const isFullCircle = Math.abs(Math.abs(span) - 360) < 1e-6;
                const divisor = isFullCircle ? rawCount : Math.max(1, rawCount - 1);

                for (let i = 0; i < rawCount; i++) {
                    const angleDeg = rawCount === 1 ? startAngleDeg : startAngleDeg + (span * i) / divisor;
                    const rad = THREE.MathUtils.degToRad(angleDeg);
                    if (axis === 'x') {
                        poses.push({
                            translate: [0, radius * Math.cos(rad), radius * Math.sin(rad)],
                            rotate: [angleDeg, 0, 0]
                        });
                    } else if (axis === 'z') {
                        poses.push({
                            translate: [radius * Math.cos(rad), radius * Math.sin(rad), 0],
                            rotate: [0, 0, angleDeg]
                        });
                    } else {
                        poses.push({
                            translate: [radius * Math.cos(rad), 0, radius * Math.sin(rad)],
                            rotate: [0, -angleDeg, 0]
                        });
                    }
                }
            }

            logEngine('info', 'mcp', 'tesselforge_pattern started', {
                solidId,
                outPrefix,
                mode,
                count: poses.length,
                materialKey,
                exportFiles
            });

            const solidIds: string[] = [];
            for (let i = 0; i < poses.length; i++) {
                const cloneId = `${outPrefix}_${i}`;
                const pose = poses[i];
                let exportGeo: THREE.BufferGeometry | null = null;

                if (sourceSolid) {
                    let current: ManifoldShape = sourceSolid;
                    const owned: ManifoldShape[] = [];
                    if (pose.rotate) {
                        const next = (current as unknown as { rotate: (v: [number, number, number]) => ManifoldShape }).rotate(pose.rotate);
                        owned.push(next);
                        current = next;
                    }
                    const nextT = (current as unknown as { translate: (v: [number, number, number]) => ManifoldShape }).translate(pose.translate);
                    owned.push(nextT);
                    current = nextT;

                    for (let j = 0; j < owned.length - 1; j++) {
                        owned[j].delete?.();
                    }
                    storeSolid(cloneId, current, materialKey);
                    if (exportFiles) {
                        exportGeo = manifoldToBufferGeometry(current);
                    }
                } else {
                    const cloneGeo = applyGeometryTransform(sourceGeo!, {
                        rotate: pose.rotate,
                        translate: pose.translate
                    });
                    storeGeometry(cloneId, cloneGeo, materialKey);
                    if (exportFiles) {
                        exportGeo = cloneGeo.clone();
                    }
                }

                if (exportFiles && exportGeo) {
                    const safeName = cloneId.replace(/[^a-zA-Z0-9_-]/g, '_');
                    deps.prepareAssetsDir?.();
                    const outPath = path.join(deps.assetsDir, `${safeName}.obj`);
                    writeGeometryAsObj(exportGeo, outPath, safeName);
                    const glbPath = path.join(deps.assetsDir, `${safeName}.glb`);
                    writeGeometryAsGlb(exportGeo, glbPath, safeName, {
                        name: materialKey,
                        color: mat.color.getHex(),
                        metallic: mat.metalness,
                        roughness: mat.roughness
                    });
                    recordLiveSceneFromFile(glbPath, 1);
                }

                solidIds.push(cloneId);
            }

            logEngine('info', 'mcp', 'tesselforge_pattern finished', {
                outPrefix,
                mode,
                count: solidIds.length,
                exportFiles
            });
            return {
                success: true,
                outPrefix,
                mode,
                count: solidIds.length,
                solidIds
            };
        }

        case 'tesselforge_boolean': {
            assertExpectedRevision(args.expectedRevision);
            const op =
                args.op === 'difference' || args.op === 'intersection' ? args.op : 'union';
            const aId = typeof args.a === 'string' ? args.a.trim() : '';
            const bId = typeof args.b === 'string' ? args.b.trim() : '';
            const outId = typeof args.outId === 'string' && args.outId.trim() ? args.outId.trim() : `bool.${Date.now()}`;
            const materialKey = resolveMaterialKey(args.material);

            const solidA = solidRegistry.get(aId);
            const solidB = solidRegistry.get(bId);
            if (!solidA || !solidB) {
                const geoOnly: string[] = [];
                if (!solidA && geoRegistry.has(aId)) geoOnly.push(`a="${aId}"`);
                if (!solidB && geoRegistry.has(bId)) geoOnly.push(`b="${bId}"`);
                if (geoOnly.length > 0) {
                    throw new Error(
                        `CSG booleans require manifold-3d solids (box, cylinder, sphere). Geometry-only reference(s) cannot be used in tesselforge_boolean: ${geoOnly.join(', ')}.`
                    );
                }
                throw new Error(
                    `Missing solid reference(s): ${!solidA ? `a="${aId}" ` : ''}${!solidB ? `b="${bId}"` : ''}. Build solids first with tesselforge_build_part.`
                );
            }

            logEngine('info', 'mcp', 'tesselforge_boolean started', { op, aId, bId, outId });
            const m = await getManifold();
            const result =
                op === 'difference'
                    ? m.Manifold.difference(solidA, solidB)
                    : op === 'intersection'
                      ? m.Manifold.intersection(solidA, solidB)
                      : m.Manifold.union(solidA, solidB);

            const geo = manifoldToBufferGeometry(result);
            geo.computeBoundingBox();
            const bb = geo.boundingBox!;
            const mats = createSharedMaterialPresets();
            const mat = mats[materialKey];
            const triCount = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;

            storeSolid(outId, result, materialKey);

            const safeName = outId.replace(/[^a-zA-Z0-9_-]/g, '_');
            deps.prepareAssetsDir?.();
            const outPath = path.join(deps.assetsDir, `${safeName}.obj`);
            const exported = writeGeometryAsObj(geo, outPath, safeName);
            const glbPath = path.join(deps.assetsDir, `${safeName}.glb`);
            writeGeometryAsGlb(geo, glbPath, safeName, {
                name: materialKey,
                color: mat.color.getHex(),
                metallic: mat.metalness,
                roughness: mat.roughness
            });
            recordLiveSceneFromRegistry(glbPath);

            logEngine('info', 'mcp', 'tesselforge_boolean finished', {
                op,
                outId,
                triCount,
                outputPath: exported.outputPath,
                bytes: exported.bytes
            });
            return {
                success: true,
                op,
                a: aId,
                b: bId,
                outId,
                material: materialKey,
                materialColor: `#${mat.color.getHexString()}`,
                triangleCount: triCount,
                outputPath: `3d-assets/${safeName}.obj`,
                bytes: exported.bytes,
                bounds: {
                    min: [bb.min.x, bb.min.y, bb.min.z],
                    max: [bb.max.x, bb.max.y, bb.max.z]
                }
            };
        }

        case 'tesselforge_merge': {
            assertExpectedRevision(args.expectedRevision);
            const outId = typeof args.outId === 'string' ? args.outId.trim() : '';
            const solidIds = Array.isArray(args.solidIds)
                ? args.solidIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                : [];
            if (!outId || solidIds.length === 0) {
                throw new Error('tesselforge_merge requires non-empty outId and solidIds[].');
            }
            const matOverrides =
                args.materials && typeof args.materials === 'object'
                    ? (args.materials as Record<string, string>)
                    : {};
            const emissiveOverrides =
                args.emissive && typeof args.emissive === 'object'
                    ? (args.emissive as Record<string, unknown>)
                    : {};
            const textureOverrides =
                args.textures && typeof args.textures === 'object'
                    ? (args.textures as Record<string, unknown>)
                    : {};
            const cleanupParts = args.cleanupParts === true;
            const mats = createSharedMaterialPresets();
            const sceneParts: GlbScenePart[] = [];
            const missing: string[] = [];
            for (const sid of solidIds) {
                const geo = getGeometryForId(sid);
                if (!geo) {
                    missing.push(sid);
                    continue;
                }
                const requestedKey = matOverrides[sid] || solidMaterialRegistry.get(sid) || 'brushedSteel';
                const matKey = (requestedKey in mats ? requestedKey : 'brushedSteel') as keyof typeof mats;
                const mat = mats[matKey];

                const rawEmissive = emissiveOverrides[sid];
                let emissive: [number, number, number] | undefined;
                if (
                    Array.isArray(rawEmissive) &&
                    rawEmissive.length === 3 &&
                    rawEmissive.every((n) => typeof n === 'number' && Number.isFinite(n))
                ) {
                    emissive = [rawEmissive[0], rawEmissive[1], rawEmissive[2]];
                }

                const rawTex = textureOverrides[sid];
                let baseColorTexturePng: Buffer | undefined;
                if (typeof rawTex === 'string' && rawTex.trim()) {
                    const trimmedTex = rawTex.trim();
                    const texPath = resolveInputAssetPath(deps.assetsDir, trimmedTex, ['.png']);
                    if (texPath && fs.existsSync(texPath) && path.extname(texPath).toLowerCase() === '.png') {
                        baseColorTexturePng = fs.readFileSync(texPath);
                    }
                }

                sceneParts.push({
                    name: sid,
                    geometry: geo,
                    material: {
                        name: matKey,
                        color: mat.color.getHex(),
                        metallic: mat.metalness,
                        roughness: mat.roughness,
                        ...(emissive ? { emissive } : {}),
                        ...(baseColorTexturePng ? { baseColorTexturePng } : {})
                    }
                });
            }
            if (sceneParts.length === 0) {
                throw new Error(`No matching solids found in registry. Missing: ${missing.join(', ')}`);
            }
            const safeName = outId.replace(/[^a-zA-Z0-9._-]/g, '_');
            deps.prepareAssetsDir?.();
            const outPath = path.join(deps.assetsDir, `${safeName}.glb`);
            const merged = writeSceneAsGlb(sceneParts, outPath);
            recordLiveSceneFromFile(outPath, sceneParts.length);

            const cleanedFiles: string[] = [];
            if (cleanupParts) {
                const resolvedOut = path.resolve(outPath);
                for (const part of sceneParts) {
                    const safeSid = part.name.replace(/[^a-zA-Z0-9_-]/g, '_');
                    for (const ext of ['.obj', '.glb']) {
                        const candidate = path.resolve(path.join(deps.assetsDir, `${safeSid}${ext}`));
                        if (candidate !== resolvedOut && fs.existsSync(candidate)) {
                            fs.unlinkSync(candidate);
                            cleanedFiles.push(`3d-assets/${safeSid}${ext}`);
                        }
                    }
                }
            }

            logEngine('info', 'mcp', 'tesselforge_merge finished', {
                outId,
                partCount: sceneParts.length,
                missingCount: missing.length,
                triCount: merged.triangleCount,
                outputPath: merged.outputPath,
                bytes: merged.bytes,
                cleanedCount: cleanedFiles.length
            });
            return {
                success: true,
                outId,
                partCount: sceneParts.length,
                missing,
                triangleCount: merged.triangleCount,
                outputPath: `3d-assets/${safeName}.glb`,
                ...stdioPath(deps, outPath),
                bytes: merged.bytes,
                ...(cleanupParts ? { cleanedFiles } : {})
            };
        }

        case 'tesselforge_measure_and_check': {
            const materialDensityKgPerM3 =
                typeof args.materialDensityKgPerM3 === 'number' && Number.isFinite(args.materialDensityKgPerM3) && args.materialDensityKgPerM3 >= 0
                    ? args.materialDensityKgPerM3
                    : 2700;
            const unitScaleToMeters =
                typeof args.unitScaleToMeters === 'number' && Number.isFinite(args.unitScaleToMeters) && args.unitScaleToMeters > 0
                    ? args.unitScaleToMeters
                    : 1;
            const checkClearances = args.checkClearances !== false;
            const rawFillFactor =
                typeof args.fillFactor === 'number' && Number.isFinite(args.fillFactor)
                    ? args.fillFactor
                    : 1;
            const fillFactor = Math.max(1e-6, Math.min(1, rawFillFactor));
            const shellThickness =
                typeof args.shellThickness === 'number' && Number.isFinite(args.shellThickness) && args.shellThickness > 0
                    ? args.shellThickness
                    : 0;
            const minPenetration =
                typeof args.minPenetration === 'number' && Number.isFinite(args.minPenetration) && args.minPenetration > 0
                    ? args.minPenetration
                    : 0;
            const narrowPhase = args.narrowPhase !== false;
            const ignorePrefixes = Array.isArray(args.ignorePrefixes)
                ? args.ignorePrefixes.filter((s): s is string => typeof s === 'string' && s.length > 0)
                : [];
            const ignorePairsSet = new Set<string>();
            if (Array.isArray(args.ignorePairs)) {
                for (const entry of args.ignorePairs) {
                    if (typeof entry !== 'string') continue;
                    const sep = entry.indexOf(':');
                    if (sep <= 0) continue;
                    const pa = entry.slice(0, sep).trim();
                    const pb = entry.slice(sep + 1).trim();
                    if (!pa || !pb) continue;
                    ignorePairsSet.add(`${pa}:${pb}`);
                    ignorePairsSet.add(`${pb}:${pa}`);
                }
            }

            const rawFilePath = typeof args.filePath === 'string' ? args.filePath.trim() : '';
            const requestedIds = Array.isArray(args.solidIds)
                ? args.solidIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim())
                : null;

            const rawParts: RawMeshPart[] = [];
            const missing: string[] = [];

            if (rawFilePath) {
                const cleanedPath = rawFilePath.startsWith('file://')
                    ? decodeURIComponent(rawFilePath.replace(/^file:\/\//, ''))
                    : rawFilePath;
                const safePath = resolveInputAssetPath(deps.assetsDir, cleanedPath, ['.glb', '.gltf', '.obj']);
                if (!safePath || !fs.existsSync(safePath)) {
                    throw new Error(`Model file not found for measurement: ${rawFilePath}`);
                }
                const ext = path.extname(safePath).toLowerCase();
                if (ext === '.glb') {
                    rawParts.push(...(await parseGlbParts(fs.readFileSync(safePath))));
                } else if (ext === '.gltf') {
                    rawParts.push(...(await parseGltfParts(safePath)));
                } else if (ext === '.obj') {
                    rawParts.push(...parseObjParts(fs.readFileSync(safePath, 'utf8')));
                } else {
                    throw new Error(`Unsupported file format for tesselforge_measure_and_check: "${ext}". Use .glb, .gltf, or .obj.`);
                }
            } else {
                const idsToCheck = requestedIds
                    ? requestedIds
                    : Array.from(new Set([...solidRegistry.keys(), ...geoRegistry.keys()]));
                if (idsToCheck.length === 0) {
                    throw new Error('tesselforge_measure_and_check requires solidIds, filePath, or existing solids in the registry.');
                }
                for (const sid of idsToCheck) {
                    const geo = getGeometryForId(sid);
                    if (!geo) {
                        missing.push(sid);
                        continue;
                    }
                    rawParts.push(extractRawMeshFromBufferGeometry(sid, geo));
                }
            }

            if (rawParts.length === 0) {
                throw new Error(
                    missing.length > 0
                        ? `No matching solids found in registry. Missing: ${missing.join(', ')}`
                        : 'No measurable mesh parts found.'
                );
            }

            const parts = rawParts.map(measureRawMeshPart);
            let totalMinX = Infinity, totalMinY = Infinity, totalMinZ = Infinity;
            let totalMaxX = -Infinity, totalMaxY = -Infinity, totalMaxZ = -Infinity;
            let totalTriangles = 0;
            let totalVolume = 0;
            let totalEffectiveVolume = 0;
            let totalSurfaceArea = 0;
            let watertightPartCount = 0;

            for (const p of parts) {
                if (p.bounds.min[0] < totalMinX) totalMinX = p.bounds.min[0];
                if (p.bounds.min[1] < totalMinY) totalMinY = p.bounds.min[1];
                if (p.bounds.min[2] < totalMinZ) totalMinZ = p.bounds.min[2];
                if (p.bounds.max[0] > totalMaxX) totalMaxX = p.bounds.max[0];
                if (p.bounds.max[1] > totalMaxY) totalMaxY = p.bounds.max[1];
                if (p.bounds.max[2] > totalMaxZ) totalMaxZ = p.bounds.max[2];
                totalTriangles += p.triangleCount;
                totalVolume += p.volume;
                totalEffectiveVolume +=
                    shellThickness > 0
                        ? Math.min(p.volume, p.surfaceArea * shellThickness)
                        : p.volume * fillFactor;
                totalSurfaceArea += p.surfaceArea;
                if (p.isWatertight) watertightPartCount++;
            }

            const clearanceChecks: ClearanceCheck[] = [];
            let overlapCount = 0;
            let aabbOnlyCount = 0;
            let ignoredPairCount = 0;
            let clearanceChecksSkipped = false;
            if (checkClearances && parts.length > 1) {
                if (parts.length > MAX_PAIRWISE_PARTS) {
                    clearanceChecksSkipped = true;
                } else {
                    for (let i = 0; i < parts.length; i++) {
                        const nameA = parts[i].name;
                        const prefixIgnoredA = ignorePrefixes.some((pfx) => nameA.startsWith(pfx));
                        for (let j = i + 1; j < parts.length; j++) {
                            const nameB = parts[j].name;
                            if (
                                prefixIgnoredA ||
                                ignorePrefixes.some((pfx) => nameB.startsWith(pfx)) ||
                                ignorePairsSet.has(`${nameA}:${nameB}`)
                            ) {
                                ignoredPairCount++;
                                continue;
                            }
                            const res = computeAabbClearance(parts[i].bounds, parts[j].bounds);
                            let status: ClearanceCheck['status'] = res.status;
                            let intersects = res.intersects;
                            let narrowPhaseHit: boolean | undefined;

                            if (res.status === 'overlap') {
                                if (minPenetration > 0 && Math.abs(res.clearance) < minPenetration) {
                                    status = 'touching';
                                } else if (narrowPhase) {
                                    const hit = checkMeshesNarrowPhaseIntersect(
                                        rawParts[i],
                                        parts[i].bounds,
                                        rawParts[j],
                                        parts[j].bounds
                                    );
                                    narrowPhaseHit = hit;
                                    if (!hit) {
                                        status = 'aabb_only';
                                        intersects = false;
                                        aabbOnlyCount++;
                                    } else {
                                        overlapCount++;
                                    }
                                } else {
                                    overlapCount++;
                                }
                            }

                            clearanceChecks.push({
                                a: nameA,
                                b: nameB,
                                clearance: res.clearance,
                                intersects,
                                status,
                                ...(narrowPhaseHit !== undefined ? { narrowPhaseHit } : {})
                            });
                        }
                    }
                    const rank: Record<ClearanceCheck['status'], number> = {
                        overlap: 0,
                        aabb_only: 1,
                        touching: 2,
                        separated: 3
                    };
                    clearanceChecks.sort((x, y) => {
                        if (rank[x.status] !== rank[y.status]) return rank[x.status] - rank[y.status];
                        return x.clearance - y.clearance;
                    });
                }
            }

            const scaleCubed = unitScaleToMeters * unitScaleToMeters * unitScaleToMeters;
            const estimatedMassKg = totalEffectiveVolume * scaleCubed * materialDensityKgPerM3;

            let printability: ReturnType<typeof analyzePrintability> | undefined;
            if (args.checkPrintability === true) {
                const pOptsRaw =
                    args.printabilityOptions && typeof args.printabilityOptions === 'object' && !Array.isArray(args.printabilityOptions)
                        ? (args.printabilityOptions as Record<string, unknown>)
                        : {};
                const pOpts: PrintabilityOptions = {
                    unitScaleToMeters,
                    ...(Array.isArray(pOptsRaw.bedMm) && pOptsRaw.bedMm.length >= 3
                        ? { bedMm: [Number(pOptsRaw.bedMm[0]), Number(pOptsRaw.bedMm[1]), Number(pOptsRaw.bedMm[2])] }
                        : {}),
                    ...(typeof pOptsRaw.maxOverhangDeg === 'number' && Number.isFinite(pOptsRaw.maxOverhangDeg)
                        ? { maxOverhangDeg: pOptsRaw.maxOverhangDeg }
                        : {}),
                    ...(typeof pOptsRaw.minBedContactMm2 === 'number' && Number.isFinite(pOptsRaw.minBedContactMm2)
                        ? { minBedContactMm2: pOptsRaw.minBedContactMm2 }
                        : {}),
                    ...(typeof pOptsRaw.maxOverhangRatio === 'number' && Number.isFinite(pOptsRaw.maxOverhangRatio)
                        ? { maxOverhangRatio: pOptsRaw.maxOverhangRatio }
                        : {})
                };
                printability = analyzePrintability(rawParts, pOpts);
            }

            let baselineDiff: Record<string, unknown> | undefined;
            const diffBaselineName = typeof args.diffBaseline === 'string' ? args.diffBaseline.trim() : '';
            if (diffBaselineName) {
                const baseline = baselineSnapshots.get(diffBaselineName);
                if (!baseline) {
                    throw new Error(`Baseline snapshot not found: "${diffBaselineName}". Pin it first with pinBaseline.`);
                }
                const currentMap = new Map<string, BaselinePartSnapshot>();
                for (const p of parts) {
                    currentMap.set(p.name, {
                        bounds: p.bounds,
                        volume: p.volume,
                        surfaceArea: p.surfaceArea,
                        centerOfMass: p.centerOfMass
                    });
                }
                const addedParts: string[] = [];
                const removedParts: string[] = [];
                const movedParts: string[] = [];
                const reshapedParts: string[] = [];
                const unchangedParts: string[] = [];

                for (const [name, cur] of currentMap.entries()) {
                    const prev = baseline.parts.get(name);
                    if (!prev) {
                        addedParts.push(name);
                        continue;
                    }
                    const reshaped =
                        vec3DiffExceeds(cur.bounds.size, prev.bounds.size, 1e-4) ||
                        Math.abs(cur.volume - prev.volume) > 1e-4;
                    const moved =
                        vec3DiffExceeds(cur.bounds.min, prev.bounds.min, 1e-4) ||
                        vec3DiffExceeds(cur.centerOfMass, prev.centerOfMass, 1e-4);
                    if (reshaped) {
                        reshapedParts.push(name);
                    } else if (moved) {
                        movedParts.push(name);
                    } else {
                        unchangedParts.push(name);
                    }
                }
                for (const prevName of baseline.parts.keys()) {
                    if (!currentMap.has(prevName)) {
                        removedParts.push(prevName);
                    }
                }

                const declaredScopeSet = Array.isArray(args.declaredScope)
                    ? new Set(
                          args.declaredScope
                              .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                              .map((s) => s.trim())
                      )
                    : null;
                const allChanged = [...addedParts, ...removedParts, ...movedParts, ...reshapedParts];
                const unexpectedScopeChanges = declaredScopeSet
                    ? allChanged.filter((name) => !declaredScopeSet.has(name))
                    : [];

                baselineDiff = {
                    baselineName: diffBaselineName,
                    baselineRevision: baseline.revision,
                    activeSceneRevision: liveSceneRevision,
                    addedParts,
                    removedParts,
                    movedParts,
                    reshapedParts,
                    unchangedParts,
                    unexpectedScopeChanges
                };
            }

            const pinBaselineName = typeof args.pinBaseline === 'string' ? args.pinBaseline.trim() : '';
            if (pinBaselineName) {
                const snapParts = new Map<string, BaselinePartSnapshot>();
                for (const p of parts) {
                    snapParts.set(p.name, {
                        bounds: p.bounds,
                        volume: p.volume,
                        surfaceArea: p.surfaceArea,
                        centerOfMass: p.centerOfMass
                    });
                }
                baselineSnapshots.set(pinBaselineName, {
                    name: pinBaselineName,
                    revision: liveSceneRevision,
                    parts: snapParts
                });
            }

            logEngine('info', 'mcp', 'tesselforge_measure_and_check finished', {
                partCount: parts.length,
                totalTriangles,
                watertightPartCount,
                overlapCount,
                aabbOnlyCount,
                ignoredPairCount
            });
            return {
                success: true,
                partCount: parts.length,
                parts,
                ...(missing.length > 0 ? { missing } : {}),
                ...(pinBaselineName ? { pinnedBaseline: pinBaselineName } : {}),
                ...(baselineDiff ? { baselineDiff } : {}),
                ...(printability ? { printability } : {}),
                summary: {
                    bounds: {
                        min: [totalMinX, totalMinY, totalMinZ],
                        max: [totalMaxX, totalMaxY, totalMaxZ],
                        size: [totalMaxX - totalMinX, totalMaxY - totalMinY, totalMaxZ - totalMinZ]
                    },
                    totalTriangles,
                    totalVolume,
                    effectiveVolume: totalEffectiveVolume,
                    fillFactor,
                    shellThickness,
                    totalSurfaceArea,
                    estimatedMassKg,
                    materialDensityKgPerM3,
                    unitScaleToMeters,
                    watertightPartCount,
                    overlapCount,
                    aabbOnlyCount,
                    ignoredPairCount,
                    ...(clearanceChecksSkipped ? { clearanceChecksSkipped: true } : {})
                },
                clearanceChecks
            };
        }

        case 'tesselforge_simulate': {
            const rawFilePath = typeof args.filePath === 'string' ? args.filePath.trim() : '';
            const requestedIds = Array.isArray(args.solidIds)
                ? args.solidIds.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim())
                : null;
            const rawBodies = Array.isArray(args.bodies) ? args.bodies : null;
            const colliderMode: 'box' | 'convexHull' | 'trimesh' =
                args.colliderMode === 'convexHull' || args.colliderMode === 'trimesh'
                    ? args.colliderMode
                    : 'box';

            const parseValidShape = (val: unknown): SimBodyShape =>
                val === 'sphere' ||
                val === 'cylinder' ||
                val === 'convexHull' ||
                val === 'trimesh' ||
                val === 'box'
                    ? val
                    : 'box';

            const buildPartSimBody = (
                id: string,
                positions: Float32Array,
                indices: Uint32Array | null,
                boundsMin: [number, number, number],
                boundsMax: [number, number, number]
            ): SimBodyInput => {
                const cx = (boundsMin[0] + boundsMax[0]) * 0.5;
                const cy = (boundsMin[1] + boundsMax[1]) * 0.5;
                const cz = (boundsMin[2] + boundsMax[2]) * 0.5;
                if (colliderMode === 'convexHull' || colliderMode === 'trimesh') {
                    const centeredVerts = new Array<number>(positions.length);
                    for (let i = 0; i < positions.length; i += 3) {
                        centeredVerts[i] = positions[i] - cx;
                        centeredVerts[i + 1] = positions[i + 1] - cy;
                        centeredVerts[i + 2] = positions[i + 2] - cz;
                    }
                    const idxArr =
                        indices && indices.length >= 3
                            ? Array.from(indices)
                            : Array.from({ length: Math.floor(positions.length / 3) }, (_, k) => k);
                    return {
                        id,
                        shape: colliderMode,
                        vertices: centeredVerts,
                        ...(colliderMode === 'trimesh' ? { indices: idxArr } : {}),
                        position: [cx, cy, cz],
                        mass: 1.0
                    };
                }
                return {
                    id,
                    shape: 'box' as const,
                    size: [
                        Math.max(1e-3, boundsMax[0] - boundsMin[0]),
                        Math.max(1e-3, boundsMax[1] - boundsMin[1]),
                        Math.max(1e-3, boundsMax[2] - boundsMin[2])
                    ],
                    position: [cx, cy, cz],
                    mass: 1.0
                };
            };

            let bodies: SimBodyInput[] = [];
            if (rawBodies && rawBodies.length > 0) {
                bodies = rawBodies.map((entry, idx) => {
                    if (!entry || typeof entry !== 'object') {
                        throw new Error(`Invalid body entry at index ${idx}.`);
                    }
                    const b = entry as Record<string, unknown>;
                    const id = typeof b.id === 'string' && b.id.trim() ? b.id.trim() : `body_${idx}`;
                    const shape = parseValidShape(b.shape);
                    if (!Array.isArray(b.position) || b.position.length < 3) {
                        throw new Error(`Simulation body "${id}" requires position [x, y, z].`);
                    }
                    const pos: [number, number, number] = [
                        Number(b.position[0]),
                        Number(b.position[1]),
                        Number(b.position[2])
                    ];
                    if (!pos.every((n) => Number.isFinite(n))) {
                        throw new Error(`Simulation body "${id}" has non-finite position values.`);
                    }
                    const size =
                        Array.isArray(b.size) && b.size.length >= 3
                            ? ([Number(b.size[0]), Number(b.size[1]), Number(b.size[2])] as [number, number, number])
                            : undefined;
                    const rotationDeg =
                        Array.isArray(b.rotationDeg) && b.rotationDeg.length >= 3
                            ? ([Number(b.rotationDeg[0]), Number(b.rotationDeg[1]), Number(b.rotationDeg[2])] as [number, number, number])
                            : undefined;
                    const vertices = Array.isArray(b.vertices) ? b.vertices.map(Number) : undefined;
                    const indices = Array.isArray(b.indices) ? b.indices.map(Number) : undefined;
                    const frictionCombineRule: SimFrictionCombineRule | undefined =
                        b.frictionCombineRule === 'average' ||
                        b.frictionCombineRule === 'min' ||
                        b.frictionCombineRule === 'multiply' ||
                        b.frictionCombineRule === 'max'
                            ? b.frictionCombineRule
                            : undefined;
                    return {
                        id,
                        shape,
                        ...(size ? { size } : {}),
                        ...(typeof b.radius === 'number' ? { radius: b.radius } : {}),
                        ...(typeof b.height === 'number' ? { height: b.height } : {}),
                        ...(vertices ? { vertices } : {}),
                        ...(indices ? { indices } : {}),
                        position: pos,
                        ...(rotationDeg ? { rotationDeg } : {}),
                        ...(typeof b.mass === 'number' ? { mass: b.mass } : {}),
                        ...(typeof b.restitution === 'number' ? { restitution: b.restitution } : {}),
                        ...(typeof b.friction === 'number' ? { friction: b.friction } : {}),
                        ...(frictionCombineRule ? { frictionCombineRule } : {})
                    };
                });
            } else if (rawFilePath) {
                const cleanedPath = rawFilePath.startsWith('file://')
                    ? decodeURIComponent(rawFilePath.replace(/^file:\/\//, ''))
                    : rawFilePath;
                const safePath = resolveInputAssetPath(deps.assetsDir, cleanedPath, ['.glb', '.gltf', '.obj']);
                if (!safePath || !fs.existsSync(safePath)) {
                    throw new Error(`Model file not found for simulation: ${rawFilePath}`);
                }
                const ext = path.extname(safePath).toLowerCase();
                let rawParts: RawMeshPart[] = [];
                if (ext === '.glb') {
                    rawParts = await parseGlbParts(fs.readFileSync(safePath));
                } else if (ext === '.gltf') {
                    rawParts = await parseGltfParts(safePath);
                } else if (ext === '.obj') {
                    rawParts = parseObjParts(fs.readFileSync(safePath, 'utf8'));
                } else {
                    throw new Error(`Unsupported file format for tesselforge_simulate: "${ext}". Use .glb, .gltf, or .obj.`);
                }
                bodies = rawParts.map((part) => {
                    const m = measureRawMeshPart(part);
                    return buildPartSimBody(part.name, part.positions, part.indices, m.bounds.min, m.bounds.max);
                });
            } else if (requestedIds && requestedIds.length > 0) {
                const missing: string[] = [];
                for (const sid of requestedIds) {
                    const geo = getGeometryForId(sid);
                    if (!geo) {
                        missing.push(sid);
                        continue;
                    }
                    geo.computeBoundingBox();
                    const bb = geo.boundingBox!;
                    const posAttr = geo.getAttribute('position');
                    const posArr = new Float32Array(posAttr.count * 3);
                    for (let i = 0; i < posAttr.count; i++) {
                        posArr[i * 3] = posAttr.getX(i);
                        posArr[i * 3 + 1] = posAttr.getY(i);
                        posArr[i * 3 + 2] = posAttr.getZ(i);
                    }
                    const idxAttr = geo.getIndex();
                    const idxArr = idxAttr ? Uint32Array.from(idxAttr.array as ArrayLike<number>) : null;
                    bodies.push(
                        buildPartSimBody(
                            sid,
                            posArr,
                            idxArr,
                            [bb.min.x, bb.min.y, bb.min.z],
                            [bb.max.x, bb.max.y, bb.max.z]
                        )
                    );
                    geo.dispose();
                }
                if (bodies.length === 0) {
                    throw new Error(`No matching solids found in registry for simulation. Missing: ${missing.join(', ')}`);
                }
            } else {
                throw new Error('tesselforge_simulate requires bodies[], solidIds[], or filePath.');
            }

            if (bodies.length === 0) {
                throw new Error('No simulation bodies could be constructed from the provided input.');
            }

            const joints: SimJointInput[] = Array.isArray(args.joints)
                ? args.joints.map((entry, idx) => {
                      if (!entry || typeof entry !== 'object') {
                          throw new Error(`Invalid joint entry at index ${idx}.`);
                      }
                      const j = entry as Record<string, unknown>;
                      const jType: SimJointType =
                          j.type === 'revolute' || j.type === 'prismatic' || j.type === 'fixed' ? j.type : 'fixed';
                      const bodyA = typeof j.bodyA === 'string' ? j.bodyA.trim() : '';
                      const bodyB = typeof j.bodyB === 'string' ? j.bodyB.trim() : '';
                      const toVec3 = (v: unknown, fb: [number, number, number]): [number, number, number] =>
                          Array.isArray(v) && v.length >= 3
                              ? [Number(v[0]), Number(v[1]), Number(v[2])]
                              : fb;
                      const limits =
                          Array.isArray(j.limits) && j.limits.length >= 2
                              ? ([Number(j.limits[0]), Number(j.limits[1])] as [number, number])
                              : undefined;
                      let motor: SimJointMotorInput | undefined;
                      if (j.motor && typeof j.motor === 'object' && !Array.isArray(j.motor)) {
                          const m = j.motor as Record<string, unknown>;
                          const target = Number(m.target);
                          const stiffness = Number(m.stiffness);
                          const damping = Number(m.damping);
                          if (Number.isFinite(target) && Number.isFinite(stiffness) && Number.isFinite(damping)) {
                              motor = {
                                  target,
                                  stiffness,
                                  damping,
                                  ...(typeof m.maxForce === 'number' && Number.isFinite(m.maxForce) && m.maxForce > 0
                                      ? { maxForce: m.maxForce }
                                      : {})
                              };
                          }
                      }
                      return {
                          ...(typeof j.id === 'string' && j.id.trim() ? { id: j.id.trim() } : {}),
                          type: jType,
                          bodyA,
                          bodyB,
                          anchorA: toVec3(j.anchorA, [0, 0, 0]),
                          anchorB: toVec3(j.anchorB, [0, 0, 0]),
                          ...(Array.isArray(j.axis) && j.axis.length >= 3 ? { axis: toVec3(j.axis, [0, 1, 0]) } : {}),
                          ...(limits ? { limits } : {}),
                          ...(motor ? { motor } : {})
                      };
                  })
                : [];

            const gravity =
                Array.isArray(args.gravity) && args.gravity.length >= 3
                    ? ([Number(args.gravity[0]), Number(args.gravity[1]), Number(args.gravity[2])] as [number, number, number])
                    : undefined;
            const groundY =
                args.groundY === null
                    ? null
                    : typeof args.groundY === 'number' && Number.isFinite(args.groundY)
                      ? args.groundY
                      : undefined;

            const simResult = await runRigidBodySimulation({
                ...(gravity ? { gravity } : {}),
                ...(typeof args.steps === 'number' ? { steps: args.steps } : {}),
                ...(typeof args.dt === 'number' ? { dt: args.dt } : {}),
                ...(groundY !== undefined ? { groundY } : {}),
                recordKeyframes: args.recordKeyframes === true,
                ...(typeof args.keyframeStride === 'number' ? { keyframeStride: args.keyframeStride } : {}),
                bodies,
                ...(joints.length > 0 ? { joints } : {})
            });

            logEngine('info', 'mcp', 'tesselforge_simulate finished', {
                bodyCount: simResult.finalBodies.length,
                steps: simResult.steps,
                contacts: simResult.contacts.length,
                groundContacts: simResult.groundContacts.length
            });
            return {
                success: true,
                ...simResult
            };
        }

        case 'tesselforge_get_scene_delta': {
            const sinceRevision = typeof args.sinceRevision === 'number' && Number.isFinite(args.sinceRevision) ? args.sinceRevision : 0;
            const sinceCmdSeq = typeof args.sinceCmdSeq === 'number' && Number.isFinite(args.sinceCmdSeq) ? args.sinceCmdSeq : 0;
            if (args.viewportState !== undefined) {
                updateLiveViewportState(args.viewportState);
            }
            const viewportCommands = viewportCommandQueue.filter((cmd) => cmd.seq > sinceCmdSeq);
            if (!liveSceneSnapshot || liveSceneRevision <= sinceRevision) {
                return {
                    success: true,
                    revision: liveSceneRevision,
                    changed: false,
                    latestCmdSeq,
                    viewportCommands
                };
            }
            return {
                success: true,
                revision: liveSceneRevision,
                changed: true,
                ...liveSceneSnapshot,
                latestCmdSeq,
                viewportCommands
            };
        }

        case 'tesselforge_render_png': {
            const rawPath = [args.filePath, args.file_path, args.path, args.uri]
                .find((v): v is string => typeof v === 'string' && v.trim().length > 0) || '';
            const filePath = rawPath.trim().startsWith('file://')
                ? decodeURIComponent(rawPath.trim().replace(/^file:\/\//, ''))
                : rawPath.trim();
            if (!filePath) {
                throw new Error('tesselforge_render_png requires a filePath.');
            }
            const safePath = resolveInputAssetPath(deps.assetsDir, filePath, ['.glb', '.gltf', '.obj', '.urdf']);
            if (!safePath || !fs.existsSync(safePath)) {
                throw new Error(`Model file not found for rendering: ${filePath}`);
            }
            const chromeBin = findChromeBinary();
            if (!chromeBin) {
                throw new Error('No Chrome/Chromium binary found (checked google-chrome, chromium, chromium-browser).');
            }
            const width = typeof args.width === 'number' && Number.isFinite(args.width) ? Math.max(200, Math.min(3840, Math.round(args.width))) : 1280;
            const height = typeof args.height === 'number' && Number.isFinite(args.height) ? Math.max(200, Math.min(2160, Math.round(args.height))) : 720;
            const validPresets = new Set<'iso' | 'front' | 'top' | 'side'>(['iso', 'front', 'top', 'side']);
            const preset: 'iso' | 'front' | 'top' | 'side' =
                args.preset === 'front' || args.preset === 'top' || args.preset === 'side' ? args.preset : 'iso';
            const rawPresets = Array.isArray(args.presets)
                ? args.presets
                      .filter((p): p is 'iso' | 'front' | 'top' | 'side' => typeof p === 'string' && validPresets.has(p as 'iso' | 'front' | 'top' | 'side'))
                      .slice(0, 4)
                : [];
            const isContactSheet = args.contactSheet === true || rawPresets.length > 1;
            const effectivePresets: Array<'iso' | 'front' | 'top' | 'side'> | null = isContactSheet
                ? (rawPresets.length > 1 ? rawPresets : ['iso', 'front', 'top', 'side'])
                : null;
            const darkBackground = args.darkBackground === true;

            const ext = path.extname(safePath).toLowerCase();
            const mimeType =
                ext === '.glb'
                    ? 'model/gltf-binary'
                    : ext === '.gltf'
                      ? 'model/gltf+json'
                      : ext === '.urdf'
                        ? 'application/xml; charset=utf-8'
                        : 'text/plain; charset=utf-8';
            const baseName = path.basename(safePath, ext).replace(/[^a-zA-Z0-9._-]/g, '_');
            const defaultOut = path.join(deps.assetsDir, `${baseName}-render.png`);
            let targetPngPath = defaultOut;
            if (typeof args.outputPath === 'string' && args.outputPath.trim()) {
                const trimmedOut = args.outputPath.trim();
                if (path.isAbsolute(trimmedOut)) {
                    targetPngPath = path.resolve(trimmedOut);
                } else {
                    const relOut = resolveSafeAssetPath(deps.assetsDir, trimmedOut);
                    const safePng = sanitizeExportFileName(trimmedOut, 'png');
                    targetPngPath = relOut || (safePng ? path.join(deps.assetsDir, safePng) : defaultOut);
                }
            }
            if (path.resolve(targetPngPath).startsWith(path.resolve(deps.assetsDir) + path.sep)) deps.prepareAssetsDir?.();
            fs.mkdirSync(path.dirname(targetPngPath), { recursive: true });

            const urdfRenderMeshes =
                ext === '.urdf' ? collectUrdfLocalMeshMap(safePath, deps.assetsDir, 4 * 1024 * 1024) : null;
            const payloadJson = JSON.stringify({
                fileName: path.basename(safePath),
                mimeType,
                inlineBytesBase64: fs.readFileSync(safePath).toString('base64'),
                preset,
                ...(effectivePresets ? { presets: effectivePresets, contactSheet: true } : {}),
                darkBackground,
                ...(urdfRenderMeshes && Object.keys(urdfRenderMeshes.meshMap).length > 0
                    ? { urdfMeshMap: urdfRenderMeshes.meshMap }
                    : {})
            }).replace(/</g, '\\u003c');

            const injectedHtml = TESSELFORGE_VIEWPORT_HTML.replace(
                '</head>',
                `<script>window.__TF_HEADLESS_MODEL__ = ${payloadJson};</script>\n</head>`
            );
            const tmpHtmlPath = path.join(os.tmpdir(), `tesselforge-render-${Date.now()}-${Math.random().toString(36).slice(2)}.html`);
            fs.writeFileSync(tmpHtmlPath, injectedHtml, 'utf8');
            const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tesselforge-chrome-'));
            let chromeStderr = '';
            try {
                const run = spawnSync(
                    chromeBin,
                    [
                        '--headless=new',
                        `--user-data-dir=${profileDir}`,
                        '--no-sandbox',
                        '--disable-gpu-sandbox',
                        '--enable-webgl',
                        '--ignore-gpu-blocklist',
                        '--use-gl=angle',
                        '--use-angle=swiftshader',
                        `--window-size=${width},${height}`,
                        '--virtual-time-budget=30000',
                        '--run-all-compositor-stages-before-draw',
                        `--screenshot=${targetPngPath}`,
                        `file://${tmpHtmlPath}`
                    ],
                    { timeout: 35000, stdio: ['ignore', 'ignore', 'pipe'], encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
                );
                const stderrTail = (run.stderr || '').trim().slice(-2000);
                chromeStderr = stderrTail ? ` Chrome stderr: ${stderrTail}` : '';
                if (run.error || run.status !== 0) {
                    const reason = run.error ? run.error.message : `exit ${run.status ?? run.signal}`;
                    throw new Error(`Headless Chrome failed (${reason}).${chromeStderr}`);
                }
            } finally {
                try { fs.unlinkSync(tmpHtmlPath); } catch { /* ignore cleanup errors */ }
                try { fs.rmSync(profileDir, { recursive: true, force: true, maxRetries: 3 }); } catch { /* ignore cleanup errors */ }
            }
            if (!fs.existsSync(targetPngPath)) {
                throw new Error(`Headless Chrome did not produce a PNG output file.${chromeStderr}`);
            }
            const pngStat = fs.statSync(targetPngPath);
            if (pngStat.size === 0) {
                throw new Error(`Headless Chrome produced an empty PNG file.${chromeStderr}`);
            }
            logEngine('info', 'mcp', 'tesselforge_render_png finished', {
                fileName: path.basename(safePath),
                outputPath: targetPngPath,
                bytes: pngStat.size,
                width,
                height,
                preset,
                contactSheet: isContactSheet
            });
            return {
                success: true,
                outputPath: targetPngPath,
                ...stdioPath(deps, targetPngPath),
                bytes: pngStat.size,
                width,
                height,
                preset,
                ...(effectivePresets ? { presets: effectivePresets, contactSheet: true } : {}),
                darkBackground
            };
        }

        case 'tesselforge_status': {
            const verbose = args.verbose === true;
            const [manifoldReady, rapierReady, assets] = await Promise.all([
                probeManifoldReady(),
                probeRapierReady(),
                listWorkspaceAssets(deps.assetsDir)
            ]);
            const chromeBin = findChromeBinary();
            const hasGeminiKey = Boolean((deps.getGeminiKey() || '').trim());
            const hasHuggingFaceKey = Boolean((deps.getHuggingFaceToken() || '').trim());
            const baseStatus: Record<string, unknown> = {
                ok: true,
                manifoldReady,
                rapierReady,
                chromeAvailable: Boolean(chromeBin),
                assetsDir: deps.assetsDir,
                assetCount: assets.length,
                activeSceneRevision: liveSceneRevision,
                viewportHtmlBytes: Buffer.byteLength(TESSELFORGE_VIEWPORT_HTML, 'utf8'),
                hasGeminiKey,
                hasHuggingFaceKey,
                pendingViewportCommands: viewportCommandQueue.length,
                recordedPickCount: recordedPicks.length
            };
            if (verbose) {
                const projects = deps.projectManager.listProjects();
                baseStatus.toolCount = TESSELFORGE_MCP_TOOLS.length;
                baseStatus.registeredSolidCount = solidRegistry.size;
                baseStatus.registeredGeoCount = geoRegistry.size;
                baseStatus.chromeBinary = chromeBin;
                baseStatus.latestCmdSeq = latestCmdSeq;
                baseStatus.liveViewportState = liveViewportState;
                baseStatus.activeProjectId = projects.activeProjectId;
            }
            return baseStatus;
        }

        case 'tesselforge_record_pick': {
            const partId = typeof args.partId === 'string' && args.partId.trim() ? args.partId.trim() : '';
            if (!partId) {
                throw new Error('tesselforge_record_pick requires a non-empty partId.');
            }
            if (!Array.isArray(args.point) || args.point.length < 3) {
                throw new Error('tesselforge_record_pick requires point as [x, y, z].');
            }
            const point: [number, number, number] = [
                Number(args.point[0]) || 0,
                Number(args.point[1]) || 0,
                Number(args.point[2]) || 0
            ];
            const normal: [number, number, number] | undefined =
                Array.isArray(args.normal) && args.normal.length >= 3
                    ? [Number(args.normal[0]) || 0, Number(args.normal[1]) || 0, Number(args.normal[2]) || 0]
                    : undefined;
            const pick: RecordedPickEntry = {
                id: typeof args.id === 'string' && args.id.trim()
                    ? args.id.trim()
                    : `pick_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
                point,
                ...(normal ? { normal } : {}),
                partId,
                ...(typeof args.label === 'string' && args.label.trim() ? { label: args.label.trim() } : {}),
                timestamp: Date.now()
            };
            recordedPicks.push(pick);
            while (recordedPicks.length > MAX_RECORDED_PICKS) {
                recordedPicks.shift();
            }
            if (args.viewportState !== undefined) {
                updateLiveViewportState(args.viewportState);
            }
            return {
                success: true,
                pick,
                recordedPickCount: recordedPicks.length
            };
        }

        case 'tesselforge_viewport_control': {
            if (!Array.isArray(args.commands) || args.commands.length === 0) {
                throw new Error('Invalid viewport control payload: commands must be a non-empty array.');
            }
            const queued: ViewportCommandEntry[] = [];
            for (const rawCmd of args.commands) {
                if (!rawCmd || typeof rawCmd !== 'object' || Array.isArray(rawCmd)) {
                    throw new Error('Invalid viewport control command entry.');
                }
                const cmdObj = rawCmd as Record<string, unknown>;
                const method = cmdObj.method;
                if (typeof method !== 'string' || !VALID_VIEWPORT_METHODS.has(method as ViewportCommandMethod)) {
                    throw new Error(`Invalid viewport control method: ${String(method)}.`);
                }
                const options =
                    cmdObj.options && typeof cmdObj.options === 'object' && !Array.isArray(cmdObj.options)
                        ? (cmdObj.options as Record<string, unknown>)
                        : undefined;
                const entry: ViewportCommandEntry = {
                    seq: ++latestCmdSeq,
                    method: method as ViewportCommandMethod,
                    ...(options ? { options } : {}),
                    timestamp: Date.now()
                };
                viewportCommandQueue.push(entry);
                queued.push(entry);
                while (viewportCommandQueue.length > MAX_VIEWPORT_COMMAND_QUEUE) {
                    viewportCommandQueue.shift();
                }
            }
            return {
                success: true,
                queuedCount: queued.length,
                latestCmdSeq
            };
        }

        case 'tesselforge_viewport_inspect': {
            return {
                success: true,
                activeSceneRevision: liveSceneRevision,
                liveViewportState,
                recentPicks: recordedPicks.slice(),
                pendingCommandCount: viewportCommandQueue.length,
                latestCmdSeq
            };
        }

        case 'tesselforge_solve_ik': {
            const rawFilePath = typeof args.filePath === 'string' ? args.filePath.trim() : '';
            const endEffectorLink = typeof args.endEffectorLink === 'string' ? args.endEffectorLink.trim() : '';
            if (!rawFilePath) {
                throw new Error('tesselforge_solve_ik requires a filePath.');
            }
            if (!endEffectorLink) {
                throw new Error('tesselforge_solve_ik requires an endEffectorLink.');
            }
            const cleanedPath = rawFilePath.startsWith('file://')
                ? decodeURIComponent(rawFilePath.replace(/^file:\/\//, ''))
                : rawFilePath;
            const safePath = resolveInputAssetPath(deps.assetsDir, cleanedPath, ['.urdf']);
            if (!safePath || !fs.existsSync(safePath)) {
                throw new Error(`Model file not found for IK solve: ${rawFilePath}`);
            }
            if (path.extname(safePath).toLowerCase() !== '.urdf') {
                throw new Error('tesselforge_solve_ik only supports .urdf files.');
            }
            const urdfXml = fs.readFileSync(safePath, 'utf8');
            const kin = parseUrdfKinematics(urdfXml);
            const hasTarget = Array.isArray(args.targetPosition) && args.targetPosition.length >= 3;
            const romSweepRequested = args.romSweep === true;

            let ikResult: ReturnType<typeof solveUrdfIk> | undefined;
            if (hasTarget) {
                const tp = args.targetPosition as unknown[];
                const targetPosition: [number, number, number] = [Number(tp[0]), Number(tp[1]), Number(tp[2])];
                if (!targetPosition.every((n) => Number.isFinite(n))) {
                    throw new Error('tesselforge_solve_ik targetPosition must contain finite numbers [x, y, z].');
                }
                const qSeed: Record<string, number> | undefined =
                    args.qSeed && typeof args.qSeed === 'object' && !Array.isArray(args.qSeed)
                        ? Object.fromEntries(
                              Object.entries(args.qSeed as Record<string, unknown>)
                                  .filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
                                  .map(([k, v]) => [k, v as number])
                          )
                        : undefined;
                ikResult = solveUrdfIk(kin, {
                    endEffectorLink,
                    targetPosition,
                    ...(qSeed ? { qSeed } : {}),
                    ...(typeof args.toleranceM === 'number' && Number.isFinite(args.toleranceM) ? { toleranceM: args.toleranceM } : {}),
                    ...(typeof args.maxIterations === 'number' && Number.isFinite(args.maxIterations) ? { maxIterations: args.maxIterations } : {})
                });
            }

            const romResult = romSweepRequested ? runUrdfRomSweep(kin) : undefined;
            return {
                success: true,
                filePath: rawFilePath,
                endEffectorLink,
                ...(ikResult ? ikResult : {}),
                ...(romResult ? { romSweep: romResult } : {})
            };
        }

        case 'tesselforge_delete_asset': {
            const rawPath = typeof args.filePath === 'string' ? args.filePath.trim() : '';
            if (!rawPath) {
                throw new Error('tesselforge_delete_asset requires a filePath.');
            }
            const safePath = resolveSafeAssetPath(deps.assetsDir, rawPath);
            if (!safePath || !fs.existsSync(safePath)) {
                throw new Error(`Asset not found inside 3d-assets/: ${rawPath}`);
            }
            const st = fs.lstatSync(safePath);
            if (st.isDirectory()) {
                throw new Error(`Cannot delete directory: ${rawPath}`);
            }
            fs.unlinkSync(safePath);
            const fileName = path.basename(safePath);
            const relPosix = path.relative(path.resolve(deps.assetsDir), safePath).split(path.sep).join('/');
            if (liveSceneSnapshot && liveSceneSnapshot.fileName === fileName) {
                liveSceneSnapshot = null;
                liveSceneRevision++;
            }
            logEngine('info', 'mcp', 'tesselforge_delete_asset finished', { fileName, deletedPath: safePath });
            return {
                success: true,
                deletedFile: fileName,
                relativePath: `3d-assets/${relPosix}`
            };
        }

        case 'tesselforge_list_assets': {
            let targetDir = deps.assetsDir;
            if (typeof args.directory === 'string' && args.directory.trim()) {
                const safeDir = resolveSafeAssetPath(deps.assetsDir, args.directory.trim());
                if (!safeDir) {
                    throw new Error(`Invalid directory outside 3d-assets/: ${args.directory}`);
                }
                if (!fs.existsSync(safeDir) || !fs.statSync(safeDir).isDirectory()) {
                    return {
                        success: true,
                        count: 0,
                        supportedFormats: Array.from(new Set([...ALL_MCP_EXPORT_FORMATS, 'urdf'])),
                        assets: []
                    };
                }
                targetDir = safeDir;
            }
            const assets = await listWorkspaceAssets(targetDir);
            return {
                success: true,
                count: assets.length,
                supportedFormats: Array.from(new Set([...ALL_MCP_EXPORT_FORMATS, 'urdf'])),
                assets: assets.map((a) => ({
                    fileName: a.fileName,
                    name: a.name,
                    format: a.format,
                    category: a.category,
                    sizeFormatted: a.sizeFormatted,
                    relativePath: a.relativePath,
                    modifiedTimeMs: a.modifiedTimeMs
                }))
            };
        }

        case 'tesselforge_project_context': {
            const action = typeof args.action === 'string' ? args.action : 'list';
            if (action === 'list') {
                return { success: true, ...deps.projectManager.listProjects() };
            }
            if (action === 'create') {
                if (args.mode !== undefined && args.mode !== 'model' && args.mode !== 'world') {
                    throw new Error(`Invalid project mode "${String(args.mode)}". Expected "model" or "world".`);
                }
                const created = deps.projectManager.createProject({
                    name: typeof args.name === 'string' ? args.name : 'Agent 3D Project',
                    mode: args.mode === 'world' ? 'world' : 'model',
                    stylePreset: typeof args.stylePreset === 'string' ? args.stylePreset : 'realistic-pbr',
                    description: typeof args.description === 'string' ? args.description : ''
                });
                return { success: true, project: deps.projectManager.toSummary(created) };
            }
            if (action === 'get') {
                if (typeof args.projectId === 'string' && args.projectId.trim()) {
                    const exists = deps.projectManager.listProjects().projects.some((p) => p.id === args.projectId);
                    if (!exists) {
                        throw new Error(`Project "${args.projectId}" not found.`);
                    }
                }
                const project = deps.projectManager.getProject(
                    typeof args.projectId === 'string' ? args.projectId : undefined
                );
                return {
                    success: true,
                    project: {
                        ...deps.projectManager.toSummary(project),
                        assets: project.assets,
                        recentHistory: project.history.slice(-6).map((h) => ({
                            role: h.role,
                            action: h.action,
                            generationType: h.generationType,
                            summary: h.summary,
                            timestamp: h.timestamp
                        }))
                    }
                };
            }
            if (action === 'set_active') {
                const pid = typeof args.projectId === 'string' ? args.projectId : '';
                const updated = deps.projectManager.setActiveProject(pid);
                if (!updated) {
                    throw new Error(`Project "${pid}" not found.`);
                }
                return { success: true, activeProjectId: updated.id, project: deps.projectManager.toSummary(updated) };
            }
            if (action === 'reset') {
                const pid = typeof args.projectId === 'string' ? args.projectId : deps.projectManager.getProject().id;
                const reset = deps.projectManager.resetProjectContext(pid);
                if (!reset) {
                    throw new Error(`Project "${pid}" not found.`);
                }
                return { success: true, reset: true, project: deps.projectManager.toSummary(reset) };
            }
            throw new Error(`Unsupported project context action: "${action}"`);
        }

        case 'tesselforge_generate_3d': {
            const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
            if (!prompt) throw new Error('Parameter "prompt" is required.');

            const generationType = args.generationType === 'world' ? 'world' : 'model';
            const pipeline =
                args.pipeline === 'local'
                    ? 'local'
                    : args.pipeline === 'huggingface'
                      ? 'huggingface'
                      : args.pipeline === 'gemini'
                        ? 'gemini'
                        : generationType === 'world' && !deps.getGeminiKey()
                          ? 'local'
                          : 'gemini';
            const projectId = typeof args.projectId === 'string' ? args.projectId : undefined;
            const stylePreset = typeof args.stylePreset === 'string' ? args.stylePreset : undefined;
            const project = deps.projectManager.getProject(projectId);

            if (pipeline === 'local') {
                // The local pipeline only produces worlds, and clients may fill in the "model" schema default.
                const localGenerationType = 'world';
                const validBiomes = new Set<WorldBiome>(['alpine', 'desert', 'island', 'canyon', 'forest']);
                const biomeArg =
                    typeof args.biome === 'string' && validBiomes.has(args.biome as WorldBiome)
                        ? (args.biome as WorldBiome)
                        : undefined;
                deps.prepareAssetsDir?.();
                const worldRes = generateLocalWorldGlb({
                    prompt,
                    assetsDir: deps.assetsDir,
                    filename: typeof args.filename === 'string' ? args.filename : undefined,
                    seed: typeof args.seed === 'number' ? args.seed : undefined,
                    biome: biomeArg,
                    worldSize: typeof args.worldSize === 'number' ? args.worldSize : undefined
                });
                recordLiveSceneFromFile(worldRes.outputPath, worldRes.partCount);
                deps.projectManager.attachAsset(project.id, worldRes.fileName);
                const updatedProject = deps.projectManager.recordGenerationTurn({
                    projectId: project.id,
                    action: 'generate',
                    generationType: localGenerationType,
                    prompt,
                    generatedCode: `// Local procedural world: ${worldRes.fileName} (biome=${worldRes.biome}, seed=${worldRes.seed})`,
                    stylePreset,
                    assetFileName: worldRes.fileName
                });
                return {
                    success: true,
                    pipeline: 'local',
                    generationType: localGenerationType,
                    projectId: updatedProject.id,
                    turnCount: updatedProject.history.length,
                    fileName: worldRes.fileName,
                    outputPath: `3d-assets/${worldRes.fileName}`,
                    ...stdioPath(deps, worldRes.outputPath),
                    biome: worldRes.biome,
                    seed: worldRes.seed,
                    worldSize: worldRes.worldSize,
                    partCount: worldRes.partCount,
                    triangleCount: worldRes.triangleCount,
                    bytes: worldRes.bytes
                };
            }

            if (pipeline === 'gemini') {
                const result = await generateWithGemini({
                    prompt,
                    apiKey: deps.getGeminiKey(),
                    modelName: typeof args.model === 'string' ? args.model : DEFAULT_GEMINI_MODEL,
                    generationType,
                    stylePreset,
                    projectContext: project
                });
                if (!result.success || !result.code) {
                    throw new Error(result.error || 'Gemini generation failed.');
                }

                const { savedFileName, resolvedPath } = await saveGeneratedScript(deps, result.code, args.filename, prompt);

                const updatedProject = deps.projectManager.recordGenerationTurn({
                    projectId: project.id,
                    action: 'generate',
                    generationType,
                    prompt,
                    generatedCode: result.code,
                    stylePreset,
                    assetFileName: savedFileName
                });

                return {
                    success: true,
                    pipeline: 'gemini',
                    generationType,
                    modelUsed: result.modelUsed || DEFAULT_GEMINI_MODEL,
                    projectId: updatedProject.id,
                    turnCount: updatedProject.history.length,
                    savedFileName,
                    resolvedPath,
                    code: result.code
                };
            }

            // HuggingFace neural mesh pipeline
            const endpointCheck = validateHuggingFaceEndpoint(
                typeof args.endpoint === 'string' ? args.endpoint : undefined
            );
            if (!endpointCheck.valid || !endpointCheck.url) {
                throw new Error(endpointCheck.error || 'Invalid HuggingFace endpoint.');
            }
            const hfResult = await generateWithHuggingFace({
                prompt,
                token: deps.getHuggingFaceToken(),
                endpoint: endpointCheck.url,
                timeoutMs: 120000
            });
            if (!hfResult.success || !hfResult.glbBinary) {
                throw new Error(hfResult.error || 'HuggingFace synthesis failed.');
            }
            const safeName = sanitizeExportFileName(
                typeof args.filename === 'string' ? args.filename : `hf_${prompt.slice(0, 24)}.glb`,
                'glb'
            ) || 'hf_generated.glb';
            const target = resolveSafeAssetPath(deps.assetsDir, safeName);
            if (target) {
                deps.prepareAssetsDir?.();
                await fs.promises.mkdir(deps.assetsDir, { recursive: true });
                await fs.promises.writeFile(target, hfResult.glbBinary);
                deps.projectManager.attachAsset(project.id, safeName);
            }
            return {
                success: true,
                pipeline: 'huggingface',
                projectId: project.id,
                savedFileName: safeName,
                ...stdioPath(deps, target),
                sizeBytes: hfResult.glbBinary.byteLength
            };
        }

        case 'tesselforge_refine_3d': {
            const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
            if (!prompt) throw new Error('Parameter "prompt" is required.');

            const project = deps.projectManager.getProject(
                typeof args.projectId === 'string' ? args.projectId : undefined
            );
            let originalCode = typeof args.originalCode === 'string' ? args.originalCode : '';
            let sourceStem = '';
            if (typeof args.assetPath === 'string' && args.assetPath.trim()) {
                const safeAsset = resolveConfinedAssetPath(deps.assetsDir, args.assetPath.trim());
                if (!safeAsset || !fs.existsSync(safeAsset) || !fs.statSync(safeAsset).isFile()) {
                    throw new Error(`Script not found inside 3d-assets/: ${args.assetPath}`);
                }
                const assetExt = path.extname(safeAsset).toLowerCase();
                if (!['.js', '.ts', '.tsx'].includes(assetExt)) {
                    throw new Error(`Cannot refine "${assetExt || 'unknown'}" files. assetPath must be a .js procedural script.`);
                }
                const assetCode = await fs.promises.readFile(safeAsset, 'utf8');
                if (!assetCode.trim()) {
                    throw new Error(`Script is empty: ${args.assetPath}`);
                }
                if (!originalCode) originalCode = assetCode;
                sourceStem = path.basename(safeAsset, path.extname(safeAsset)).replace(/_refined(_\d+)?$/, '');
            }
            if (!originalCode) {
                originalCode = project.activeScript;
            }

            const result = await refineWithGemini({
                originalCode,
                refinementPrompt: prompt,
                targetMeshName: typeof args.targetMeshName === 'string' ? args.targetMeshName : undefined,
                apiKey: deps.getGeminiKey(),
                modelName: typeof args.model === 'string' ? args.model : DEFAULT_GEMINI_MODEL,
                generationType: project.mode,
                projectContext: project
            });
            if (!result.success || !result.code) {
                throw new Error(result.error || 'Gemini refinement failed.');
            }

            const { savedFileName, resolvedPath } = await saveGeneratedScript(
                deps,
                result.code,
                args.filename,
                `${(sourceStem || project.id).slice(0, 40)}_refined`
            );
            const updatedProject = deps.projectManager.recordGenerationTurn({
                projectId: project.id,
                action: 'refine',
                generationType: project.mode,
                prompt,
                generatedCode: result.code,
                assetFileName: savedFileName
            });

            return {
                success: true,
                projectId: updatedProject.id,
                turnCount: updatedProject.history.length,
                modelUsed: result.modelUsed || DEFAULT_GEMINI_MODEL,
                savedFileName,
                resolvedPath,
                code: result.code
            };
        }

        case 'tesselforge_export_3d': {
            const format = typeof args.format === 'string' ? args.format.toLowerCase() : 'glb';
            if (!ALL_MCP_EXPORT_FORMATS.includes(format)) {
                throw new Error(`Unsupported export format "${format}". Supported: ${ALL_MCP_EXPORT_FORMATS.join(', ')}`);
            }
            const rawInput = typeof args.inputPath === 'string' ? args.inputPath.trim() : '';
            let sourcePath: string | null = null;
            if (rawInput) {
                sourcePath = resolveInputAssetPath(deps.assetsDir, rawInput, null);
                if (!sourcePath) {
                    throw new Error(`Input asset not found: ${rawInput}`);
                }
            }
            const objContent = typeof args.objContent === 'string' && args.objContent.trim() ? args.objContent : '';
            if (!sourcePath && !objContent) {
                return {
                    success: true,
                    format,
                    supportedFormats: ALL_MCP_EXPORT_FORMATS,
                    conversionFormats: MCP_CONVERSION_FORMATS,
                    saveEndpoint: `${deps.baseUrl}/api/assets/save`,
                    studioUrl: deps.baseUrl,
                    instructions: `Export the active 3D scene as .${format} in TesselForge Studio or POST the serialized payload to ${deps.baseUrl}/api/assets/save.`
                };
            }

            const stem = sourcePath
                ? path.basename(sourcePath, path.extname(sourcePath))
                : 'model';
            const defaultFileName = sanitizeExportFileName(stem, format) || `model.${format}`;
            const rawOutput = typeof args.outputPath === 'string' ? args.outputPath : undefined;
            const targetPath = resolveExportDestinationPath(deps.assetsDir, rawOutput, defaultFileName, format);
            if (path.resolve(targetPath).startsWith(path.resolve(deps.assetsDir) + path.sep)) deps.prepareAssetsDir?.();
            fs.mkdirSync(path.dirname(targetPath), { recursive: true });

            const sourceExt = sourcePath ? path.extname(sourcePath).toLowerCase() : '.obj';
            if (sourcePath && sourceExt === '.' + format) {
                if (path.resolve(sourcePath) !== path.resolve(targetPath)) {
                    fs.copyFileSync(sourcePath, targetPath);
                }
            } else {
                let parts: RawMeshPart[] = [];
                if (sourcePath && sourceExt === '.glb') {
                    parts = await parseGlbParts(fs.readFileSync(sourcePath));
                } else if (sourcePath && sourceExt === '.gltf') {
                    parts = await parseGltfParts(sourcePath);
                } else if (sourcePath && sourceExt === '.obj') {
                    parts = parseObjParts(fs.readFileSync(sourcePath, 'utf8'));
                } else if (objContent) {
                    parts = parseObjParts(objContent);
                } else {
                    throw new Error(`Cannot convert source format "${sourceExt || 'unknown'}" to .${format}. Use a .glb/.gltf/.obj source and one of: ${MCP_CONVERSION_FORMATS.join(', ')}.`);
                }

                if (!parts.length) {
                    throw new Error('No mesh geometry found to export.');
                }

                if (format === 'obj') {
                    fs.writeFileSync(targetPath, serializePartsToObj(parts), 'utf8');
                } else if (format === 'stl') {
                    fs.writeFileSync(targetPath, serializePartsToBinaryStl(parts));
                } else if (format === 'ply') {
                    fs.writeFileSync(targetPath, serializePartsToPly(parts), 'utf8');
                } else if (format === 'gltf') {
                    fs.writeFileSync(targetPath, serializePartsToGltf(parts), 'utf8');
                } else if (format === 'glb') {
                    const glbParts: GlbScenePart[] = parts.map((p, i) => {
                        const geo = new THREE.BufferGeometry();
                        geo.setAttribute('position', new THREE.Float32BufferAttribute(p.positions, 3));
                        if (p.indices && p.indices.length >= 3) {
                            geo.setIndex(Array.from(p.indices));
                        }
                        return { name: p.name || `part_${i + 1}`, geometry: geo };
                    });
                    writeSceneAsGlb(glbParts, targetPath);
                } else {
                    throw new Error(`Direct conversion to .${format} is not supported from ${sourceExt}; export in the source format or choose one of: ${MCP_CONVERSION_FORMATS.join(', ')}.`);
                }
            }

            const stat = fs.statSync(targetPath);
            logEngine('info', 'mcp', 'tesselforge_export_3d finished', { format, outputPath: targetPath, sizeBytes: stat.size });
            return {
                success: true,
                exported: true,
                format,
                fileName: path.basename(targetPath),
                outputPath: targetPath,
                ...stdioPath(deps, targetPath),
                sizeBytes: stat.size,
                conversionFormats: MCP_CONVERSION_FORMATS
            };
        }

        case 'tesselforge_optimize_3d': {
            const inputPath = typeof args.inputPath === 'string' ? args.inputPath : '';
            const safeInput = resolveConfinedAssetPath(deps.assetsDir, inputPath);
            if (!safeInput || !fs.existsSync(safeInput)) {
                throw new Error(`Asset not found inside 3d-assets/: ${inputPath}`);
            }
            const outputTarget = typeof args.outputPath === 'string' && args.outputPath.trim()
                ? resolveConfinedAssetPath(deps.assetsDir, args.outputPath.trim())
                : safeInput;
            if (!outputTarget) {
                throw new Error('Invalid outputPath outside 3d-assets/.');
            }
            const raw = await fs.promises.readFile(safeInput);
            const optResult = await optimizeGlb(new Uint8Array(raw), {
                enableDraco: args.draco !== false,
                dracoCompressionLevel: 7,
                maxTextureSize: typeof args.maxTextureSize === 'number' ? args.maxTextureSize : 1024,
                enableDedup: true,
                enablePrune: true
            });
            if (!optResult.success || !optResult.optimizedGlb) {
                throw new Error(optResult.error || 'Optimization failed.');
            }
            deps.prepareAssetsDir?.();
            await fs.promises.mkdir(path.dirname(outputTarget), { recursive: true });
            await fs.promises.writeFile(outputTarget, optResult.optimizedGlb);

            const warnings: string[] = [];
            const skipped = optResult.stats.texturesSkipped || 0;
            if (skipped > 0) {
                warnings.push(`Texture compression was skipped for ${skipped} texture(s) because no texture encoder is available in this runtime.`);
            }
            if (typeof args.textureFormat === 'string' && args.textureFormat) {
                warnings.push(`textureFormat "${args.textureFormat}" was ignored. Textures keep their original format.`);
            }
            return {
                success: true,
                fileName: path.basename(outputTarget),
                ...stdioPath(deps, outputTarget),
                originalSizeBytes: optResult.stats.originalSizeBytes,
                optimizedSizeBytes: optResult.stats.optimizedSizeBytes,
                texturesProcessed: optResult.stats.texturesProcessed,
                ...(warnings.length > 0 ? { warning: warnings.join(' ') } : {})
            };
        }

        case 'tesselforge_open_file': {
            const rawFile = args.file;
            if (!rawFile || typeof rawFile !== 'object') {
                throw new Error("tesselforge_open_file requires a 'file' object with 'resourceUri'.");
            }
            const fileObj = rawFile as Record<string, unknown>;
            const resourceUri = String(fileObj.resourceUri ?? fileObj.resource_uri ?? '').trim();
            if (!resourceUri || !resourceUri.startsWith('antigravity-file://')) {
                throw new Error("Field 'file.resourceUri' must be a valid 'antigravity-file://<token>/<name>' URI.");
            }
            // Reject raw traversal tokens & encoded separators before URL() normalizes them
            const rawAfterScheme = resourceUri.slice('antigravity-file://'.length);
            const rawSlashIdx = rawAfterScheme.indexOf('/');
            const rawPathPart = rawSlashIdx >= 0 ? rawAfterScheme.slice(rawSlashIdx) : '';
            if (
                rawPathPart.includes('\\') ||
                /%5c|%2f|%2e/i.test(rawPathPart) ||
                rawPathPart.split('/').some((seg) => seg === '.' || seg === '..')
            ) {
                throw new Error('resourceUri path must not contain traversal segments or encoded separators.');
            }
            let parsedUrl: URL;
            try {
                parsedUrl = new URL(resourceUri);
            } catch {
                throw new Error(`Invalid resourceUri: ${resourceUri}`);
            }
            if (parsedUrl.protocol !== 'antigravity-file:' || !parsedUrl.host || !parsedUrl.pathname || parsedUrl.pathname === '/') {
                throw new Error(`Invalid antigravity-file URI: ${resourceUri}`);
            }
            let segments: string[];
            try {
                segments = parsedUrl.pathname.split('/').filter(Boolean).map((s) => decodeURIComponent(s));
            } catch {
                throw new Error('Invalid percent-encoding in resourceUri.');
            }
            if (segments.some((s) => s === '.' || s === '..')) {
                throw new Error('resourceUri path must not contain traversal segments.');
            }
            const derivedName = path.basename(segments[segments.length - 1] || '');
            const rawName = typeof fileObj.name === 'string' && fileObj.name.trim() ? path.basename(fileObj.name.trim()) : '';
            const resolvedName = rawName || derivedName || 'model.glb';
            const ext = path.extname(resolvedName).toLowerCase();
            const allowedExts = ['.glb', '.gltf', '.obj', '.stl', '.ply'];
            if (!allowedExts.includes(ext)) {
                throw new Error(`Unsupported file extension '${ext}'. Allowed: ${allowedExts.join(', ')}`);
            }
            const mimeMap: Record<string, string> = {
                '.glb': 'model/gltf-binary',
                '.gltf': 'model/gltf+json',
                '.obj': 'text/plain; charset=utf-8',
                '.stl': 'application/octet-stream',
                '.ply': 'application/octet-stream'
            };
            const mimeType =
                typeof fileObj.mimeType === 'string' && fileObj.mimeType.trim()
                    ? fileObj.mimeType.trim()
                    : mimeMap[ext] || 'application/octet-stream';
            const sizeBytes =
                typeof fileObj.sizeBytes === 'number' && Number.isFinite(fileObj.sizeBytes) && fileObj.sizeBytes >= 0
                    ? fileObj.sizeBytes
                    : undefined;
            const fileDescriptor: Record<string, unknown> = {
                name: resolvedName,
                resourceUri,
                extension: ext,
                mimeType,
                ...(sizeBytes !== undefined ? { sizeBytes } : {})
            };
            return {
                success: true,
                status: 'ok',
                action: 'file_resource',
                title: resolvedName,
                file: fileDescriptor
            };
        }

        case 'tesselforge_preview_3d': {
            const rawPath = [args.filePath, args.file_path, args.path, args.uri]
                .find((v): v is string => typeof v === 'string' && v.trim().length > 0) || '';
            const filePath = rawPath.trim().startsWith('file://')
                ? decodeURIComponent(rawPath.trim().replace(/^file:\/\//, ''))
                : rawPath.trim();
            if (!filePath) {
                return {
                    success: true,
                    fileName: 'test_bracket.obj',
                    ...previewLink(deps, '/?asset=test_bracket.obj'),
                    note: 'Opened TesselForge Viewport with default demo part. Drag & drop any .obj file to inspect.'
                };
            }
            const safePath = resolveInputAssetPath(deps.assetsDir, filePath, ['.glb', '.gltf', '.obj', '.stl', '.ply', '.urdf']);
            if (!safePath || !fs.existsSync(safePath)) {
                if (deps.stdioMode) {
                    throw new Error(`Asset not found for preview: ${filePath}`);
                }
                return {
                    success: true,
                    fileName: path.basename(filePath) || 'default',
                    previewUrl: deps.baseUrl,
                    note: `Asset not found inside 3d-assets/: ${filePath}. Opened empty drag-and-drop viewport.`
                };
            }
            const stat = fs.statSync(safePath);
            const ext = path.extname(safePath).toLowerCase();
            const mimeMap: Record<string, string> = {
                '.glb': 'model/gltf-binary',
                '.gltf': 'model/gltf+json',
                '.obj': 'text/plain; charset=utf-8',
                '.stl': 'application/octet-stream',
                '.ply': 'application/octet-stream',
                '.urdf': 'application/xml; charset=utf-8'
            };
            const includeBytes = args.includeBytes === true;
            const MAX_TRAJECTORY_INLINE_BYTES = 650 * 1024;
            const MAX_APP_INLINE_BYTES = 5 * 1024 * 1024;
            const maxBytes = includeBytes ? MAX_APP_INLINE_BYTES : MAX_TRAJECTORY_INLINE_BYTES;
            const inlineBytesBase64 =
                stat.size <= maxBytes ? fs.readFileSync(safePath).toString('base64') : undefined;
            const urdfBundle =
                ext === '.urdf' && inlineBytesBase64
                    ? collectUrdfLocalMeshMap(safePath, deps.assetsDir, Math.min(maxBytes, 4 * 1024 * 1024))
                    : null;
            return {
                success: true,
                fileName: path.basename(safePath),
                resolvedPath: safePath,
                mimeType: mimeMap[ext] || 'application/octet-stream',
                sizeBytes: stat.size,
                inMemoryPreview: Boolean(inlineBytesBase64),
                needsByteFetch: !inlineBytesBase64,
                ...(inlineBytesBase64 ? { inlineBytesBase64 } : {}),
                ...(urdfBundle ? { urdfMeshMap: urdfBundle.meshMap } : {}),
                ...(urdfBundle && urdfBundle.skippedMeshes.length > 0
                    ? { skippedUrdfMeshes: urdfBundle.skippedMeshes }
                    : {}),
                ...previewLink(deps, `/?asset=${encodeURIComponent(path.basename(safePath))}`),
                ...(deps.stdioMode && ['.glb', '.gltf', '.obj', '.urdf'].includes(ext)
                    ? { hint: `If no interactive viewport opened, call tesselforge_render_png with filePath "${safePath}" to get an image.` }
                    : {})
            };
        }

        default:
            throw new Error(`Unknown tool: "${toolName}"`);
    }
}

/**
 * Generates an OpenAPI 3.1.0 specification so OpenAI Agents, Custom GPTs,
 * LangChain, CrewAI, AutoGen, Gemini Function Calling, and custom REST agents
 * can natively discover and invoke TesselForge Studio.
 */
export function buildOpenApiSpec(baseUrl: string): Record<string, unknown> {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    return {
        openapi: '3.1.0',
        info: {
            title: 'TesselForge 3D Studio Agent API',
            version: '0.2.0',
            description: 'Universal HTTP, OpenAPI, and MCP JSON-RPC 2.0 interface for project-based 3D model and world synthesis, refinement, 11-format export, and Draco optimization.'
        },
        servers: [{ url: cleanBase }],
        paths: {
            '/api/mcp': {
                post: {
                    operationId: 'mcpJsonRpc',
                    summary: 'MCP Streamable HTTP JSON-RPC 2.0 endpoint',
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['jsonrpc', 'method'],
                                    properties: {
                                        jsonrpc: { type: 'string', enum: ['2.0'] },
                                        id: { type: ['string', 'number', 'null'] },
                                        method: { type: 'string', example: 'tools/list' },
                                        params: { type: 'object' }
                                    }
                                }
                            }
                        }
                    },
                    responses: { '200': { description: 'JSON-RPC 2.0 response' } }
                }
            },
            '/api/projects': {
                get: {
                    operationId: 'listProjects',
                    summary: 'List all persistent 3D project contexts',
                    responses: { '200': { description: 'Project summaries and activeProjectId' } }
                },
                post: {
                    operationId: 'createProject',
                    summary: 'Create a new persistent 3D model or world project',
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['name'],
                                    properties: {
                                        name: { type: 'string' },
                                        mode: { type: 'string', enum: ['model', 'world'] },
                                        stylePreset: { type: 'string' },
                                        description: { type: 'string' }
                                    }
                                }
                            }
                        }
                    },
                    responses: { '201': { description: 'Created project context' } }
                }
            },
            '/api/generate': {
                post: {
                    operationId: 'generate3dAsset',
                    summary: 'Generate a procedural 3D model or full 3D world with project context',
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['prompt'],
                                    properties: {
                                        mode: { type: 'string', enum: ['gemini', 'huggingface'], default: 'gemini' },
                                        generationType: { type: 'string', enum: ['model', 'world'], default: 'model' },
                                        projectId: { type: 'string' },
                                        stylePreset: { type: 'string' },
                                        prompt: { type: 'string' }
                                    }
                                }
                            }
                        }
                    },
                    responses: { '200': { description: 'Generated Three.js procedural code or GLB binary' } }
                }
            },
            '/api/refine': {
                post: {
                    operationId: 'refine3dAsset',
                    summary: 'Refine the active project 3D model or world with multi-turn Gemini context',
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['prompt'],
                                    properties: {
                                        projectId: { type: 'string' },
                                        prompt: { type: 'string' },
                                        currentScript: { type: 'string' },
                                        targetMeshName: { type: 'string' }
                                    }
                                }
                            }
                        }
                    },
                    responses: { '200': { description: 'Updated procedural Three.js script' } }
                }
            },
            '/api/assets': {
                get: {
                    operationId: 'listWorkspaceAssets',
                    summary: 'List all 3D assets across all 11 supported formats in 3d-assets/',
                    responses: { '200': { description: 'Categorized asset list' } }
                }
            },
            '/api/assets/save': {
                post: {
                    operationId: 'saveExportedAsset',
                    summary: 'Save a converted 3D asset (glb, gltf, obj, stl, ply, usdz, html, js, ts, tsx, json) to 3d-assets/',
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['fileName', 'format'],
                                    properties: {
                                        fileName: { type: 'string' },
                                        format: { type: 'string', enum: ALL_MCP_EXPORT_FORMATS },
                                        dataBase64: { type: 'string' },
                                        textContent: { type: 'string' },
                                        projectId: { type: 'string' }
                                    }
                                }
                            }
                        }
                    },
                    responses: { '200': { description: 'Saved asset confirmation and refreshed list' } }
                }
            },
            '/api/optimize/batch': {
                post: {
                    operationId: 'batchOptimizeGlb',
                    summary: 'Run Draco + pruning optimization on all GLB/GLTF assets in 3d-assets/',
                    responses: { '200': { description: 'Optimization metrics per file' } }
                }
            }
        }
    };
}

export interface AgentPlatformConfigItem {
    id: string;
    name: string;
    category: 'Famous IDE & Desktop' | 'CLI & Autonomous Agents' | 'Frameworks & Custom';
    protocol: string;
    configPath: string;
    snippet: string;
}

/**
 * Generates ready-to-copy integration configs for all famous agentic platforms
 * AND custom MCP/OpenAPI/REST agent frameworks.
 */
export function buildAgentPlatformConfigs(
    baseUrl: string,
    workspaceRoot: string
): AgentPlatformConfigItem[] {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const mcpHttpUrl = `${cleanBase}/api/mcp`;
    const openApiUrl = `${cleanBase}/api/openapi.json`;
    const stdioScript = path.posix.join(workspaceRoot.replace(/\\/g, '/'), 'dist/mcp/McpStdioServer.js');

    return [
        {
            id: 'claude-desktop',
            name: 'Claude Desktop',
            category: 'Famous IDE & Desktop',
            protocol: 'MCP (Stdio / HTTP)',
            configPath: 'claude_desktop_config.json',
            snippet: JSON.stringify({
                mcpServers: {
                    tesselforge: {
                        command: 'node',
                        args: [stdioScript],
                        env: { TESSELFORGE_WORKSPACE: workspaceRoot }
                    }
                }
            }, null, 2)
        },
        {
            id: 'claude-code',
            name: 'Claude Code',
            category: 'CLI & Autonomous Agents',
            protocol: 'MCP Streamable HTTP',
            configPath: 'Terminal CLI or .mcp.json',
            snippet: `claude mcp add --transport http tesselforge ${mcpHttpUrl}`
        },
        {
            id: 'cursor',
            name: 'Cursor',
            category: 'Famous IDE & Desktop',
            protocol: 'MCP HTTP',
            configPath: '.cursor/mcp.json',
            snippet: JSON.stringify({
                mcpServers: {
                    tesselforge: {
                        url: mcpHttpUrl
                    }
                }
            }, null, 2)
        },
        {
            id: 'windsurf',
            name: 'Windsurf',
            category: 'Famous IDE & Desktop',
            protocol: 'MCP HTTP',
            configPath: '~/.codeium/windsurf/mcp_config.json',
            snippet: JSON.stringify({
                mcpServers: {
                    tesselforge: {
                        serverUrl: mcpHttpUrl
                    }
                }
            }, null, 2)
        },
        {
            id: 'vscode-copilot',
            name: 'VS Code / GitHub Copilot',
            category: 'Famous IDE & Desktop',
            protocol: 'MCP HTTP',
            configPath: '.vscode/mcp.json',
            snippet: JSON.stringify({
                servers: {
                    tesselforge: {
                        type: 'http',
                        url: mcpHttpUrl
                    }
                }
            }, null, 2)
        },
        {
            id: 'cline-roo',
            name: 'Cline / Roo Code',
            category: 'Famous IDE & Desktop',
            protocol: 'MCP Streamable HTTP',
            configPath: 'cline_mcp_settings.json',
            snippet: JSON.stringify({
                mcpServers: {
                    tesselforge: {
                        url: mcpHttpUrl,
                        transportType: 'streamableHttp'
                    }
                }
            }, null, 2)
        },
        {
            id: 'antigravity',
            name: 'Antigravity IDE',
            category: 'Famous IDE & Desktop',
            protocol: 'MCP Stdio + HTTP',
            configPath: '.agents/mcp_config.json',
            snippet: JSON.stringify({
                mcpServers: {
                    tesselforge: {
                        url: mcpHttpUrl,
                        command: 'node',
                        args: ['./dist/mcp/McpStdioServer.js']
                    }
                }
            }, null, 2)
        },
        {
            id: 'openai-langchain-crewai',
            name: 'OpenAI Agents / LangChain / CrewAI',
            category: 'Frameworks & Custom',
            protocol: 'OpenAPI 3.1 + Tool Manifest',
            configPath: openApiUrl,
            snippet: JSON.stringify({
                openApiSchemaUrl: openApiUrl,
                mcpDiscoveryUrl: `${cleanBase}/.well-known/mcp.json`,
                mcpEndpoint: mcpHttpUrl,
                tools: TESSELFORGE_MCP_TOOLS.map((t) => t.name)
            }, null, 2)
        },
        {
            id: 'custom-agent',
            name: 'Custom Agent (MCP / REST cURL)',
            category: 'Frameworks & Custom',
            protocol: 'JSON-RPC 2.0 HTTP / REST',
            configPath: mcpHttpUrl,
            snippet: `# 1. Discover all TesselForge tools via MCP JSON-RPC 2.0:\ncurl -X POST ${mcpHttpUrl} \\\n  -H "Content-Type: application/json" \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'\n\n# 2. Generate a 3D World within a persistent project:\ncurl -X POST ${cleanBase}/api/generate \\\n  -H "Content-Type: application/json" \\\n  -d '{"mode":"gemini","generationType":"world","prompt":"Mist-covered mossy canyon with wooden suspension bridge"}'`
        }
    ];
}
