import * as path from 'path';
import * as THREE from 'three';
import { writeSceneAsGlb, GlbExportResult, GlbScenePart } from './exportGlb';

export type WorldBiome = 'alpine' | 'desert' | 'island' | 'canyon' | 'forest';

export interface LocalWorldOptions {
    prompt: string;
    assetsDir: string;
    filename?: string;
    seed?: number;
    biome?: WorldBiome;
    /** Square world side length in meters (clamped 10..120, default 40). */
    worldSize?: number;
    /** Heightfield grid resolution per side (clamped 8..64, default 32). */
    resolution?: number;
    /** Number of scattered biome props (clamped 0..60, default 18). */
    propCount?: number;
}

export interface LocalWorldResult extends GlbExportResult {
    fileName: string;
    biome: WorldBiome;
    seed: number;
    worldSize: number;
    resolution: number;
    partCount: number;
}

interface BiomePalette {
    groundColor: number;
    groundRoughness: number;
    groundMetalness: number;
    hasWater: boolean;
    waterColor: number;
    waterLevelRatio: number;
    rockColor: number;
    trunkColor: number;
    canopyColor: number;
    hasTrees: boolean;
    hasMesas: boolean;
    amplitudeRatio: number;
}

const BIOME_PALETTES: Record<WorldBiome, BiomePalette> = {
    alpine: {
        groundColor: 0x6c7a6e,
        groundRoughness: 0.9,
        groundMetalness: 0.02,
        hasWater: true,
        waterColor: 0x2f6d8c,
        waterLevelRatio: 0.22,
        rockColor: 0x7a7e85,
        trunkColor: 0x5c4033,
        canopyColor: 0x2d5a3d,
        hasTrees: true,
        hasMesas: false,
        amplitudeRatio: 0.16
    },
    desert: {
        groundColor: 0xd4b078,
        groundRoughness: 0.95,
        groundMetalness: 0.0,
        hasWater: false,
        waterColor: 0x2f6d8c,
        waterLevelRatio: 0,
        rockColor: 0x9c7b55,
        trunkColor: 0x6b5b45,
        canopyColor: 0x6e8544,
        hasTrees: false,
        hasMesas: true,
        amplitudeRatio: 0.08
    },
    island: {
        groundColor: 0xc2b280,
        groundRoughness: 0.88,
        groundMetalness: 0.0,
        hasWater: true,
        waterColor: 0x1d788f,
        waterLevelRatio: 0.34,
        rockColor: 0x6d7278,
        trunkColor: 0x6a4e35,
        canopyColor: 0x3b7d3e,
        hasTrees: true,
        hasMesas: false,
        amplitudeRatio: 0.14
    },
    canyon: {
        groundColor: 0xb36a48,
        groundRoughness: 0.92,
        groundMetalness: 0.02,
        hasWater: false,
        waterColor: 0x2f6d8c,
        waterLevelRatio: 0,
        rockColor: 0x8a4f36,
        trunkColor: 0x5c4033,
        canopyColor: 0x4b6e3f,
        hasTrees: false,
        hasMesas: true,
        amplitudeRatio: 0.18
    },
    forest: {
        groundColor: 0x4d6b43,
        groundRoughness: 0.93,
        groundMetalness: 0.0,
        hasWater: true,
        waterColor: 0x2b6273,
        waterLevelRatio: 0.18,
        rockColor: 0x73777c,
        trunkColor: 0x523928,
        canopyColor: 0x244f2c,
        hasTrees: true,
        hasMesas: false,
        amplitudeRatio: 0.1
    }
};

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
    if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
    return Math.max(min, Math.min(max, val));
}

export function hashStringToSeed(input: string): number {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < input.length; i++) {
        h ^= input.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
}

function mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function hash2D(ix: number, iz: number, seed: number): number {
    let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1442695041);
    h = (h ^ (h >>> 13)) >>> 0;
    h = Math.imul(h, 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise2D(x: number, z: number, seed: number): number {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    const fx = x - ix;
    const fz = z - iz;
    const ux = fx * fx * (3 - 2 * fx);
    const uz = fz * fz * (3 - 2 * fz);
    const a = hash2D(ix, iz, seed);
    const b = hash2D(ix + 1, iz, seed);
    const c = hash2D(ix, iz + 1, seed);
    const d = hash2D(ix + 1, iz + 1, seed);
    return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm2D(x: number, z: number, seed: number, octaves = 4): number {
    let total = 0;
    let amp = 0.5;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
        total += valueNoise2D(x * freq, z * freq, seed + i * 97) * amp;
        norm += amp;
        amp *= 0.5;
        freq *= 2.02;
    }
    return total / norm;
}

export function inferBiomeFromPrompt(prompt: string): WorldBiome {
    const p = prompt.toLowerCase();
    if (/(desert|dune|sahara|sand|arid|oasis)/.test(p)) return 'desert';
    if (/(island|ocean|coast|beach|archipelago|tropical|lagoon)/.test(p)) return 'island';
    if (/(canyon|mesa|gorge|badland|red rock|cliff)/.test(p)) return 'canyon';
    if (/(forest|wood|jungle|pine|grove|meadow|valley)/.test(p)) return 'forest';
    return 'alpine';
}

function sanitizeGlbName(raw: string | undefined, fallback: string): string {
    const base = (raw || fallback)
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/_{2,}/g, '_')
        .replace(/^\.+/, '');
    const withExt = base.toLowerCase().endsWith('.glb') ? base : `${base}.glb`;
    return withExt || `${fallback}.glb`;
}

/**
 * Deterministic, zero-API-key offline procedural world generator.
 * Builds a multi-material terrain heightfield, optional water plane, and
 * grounded biome props, exporting a single glTF 2.0 (.glb) under 5 MB.
 */
export function generateLocalWorldGlb(options: LocalWorldOptions): LocalWorldResult {
    const prompt = (options.prompt || '').trim();
    if (!prompt) {
        throw new Error('generateLocalWorldGlb requires a non-empty prompt.');
    }
    const seed =
        typeof options.seed === 'number' && Number.isFinite(options.seed)
            ? (Math.floor(options.seed) >>> 0)
            : hashStringToSeed(prompt);
    const biome: WorldBiome =
        options.biome && options.biome in BIOME_PALETTES ? options.biome : inferBiomeFromPrompt(prompt);
    const palette = BIOME_PALETTES[biome];
    const worldSize = clampNumber(options.worldSize, 10, 120, 40);
    const resolution = Math.round(clampNumber(options.resolution, 8, 64, 32));
    const propCount = Math.round(clampNumber(options.propCount, 0, 60, 18));
    const maxAmp = worldSize * palette.amplitudeRatio;
    const rng = mulberry32(seed);

    const sampleRawHeight = (x: number, z: number): number => {
        const nx = x / (worldSize * 0.28);
        const nz = z / (worldSize * 0.28);
        let h = fbm2D(nx, nz, seed, 4);
        if (biome === 'island') {
            const dist = Math.sqrt(x * x + z * z) / (worldSize * 0.5);
            const falloff = Math.max(0, 1 - dist * dist * 1.15);
            h = h * 0.65 * falloff + 0.35 * falloff;
        } else if (biome === 'canyon') {
            // Terraced mesa profile
            const steps = 4;
            h = Math.floor(h * steps) / steps + (h * steps - Math.floor(h * steps)) * 0.25;
        } else if (biome === 'alpine') {
            // Sharper ridge lines
            h = Math.pow(h, 1.35);
        }
        return h * maxAmp;
    };

    const parts: GlbScenePart[] = [];
    const ownedGeos: THREE.BufferGeometry[] = [];

    try {
        // 1. Terrain heightfield
        const terrainGeo = new THREE.PlaneGeometry(worldSize, worldSize, resolution, resolution);
        terrainGeo.rotateX(-Math.PI / 2);
        const pos = terrainGeo.getAttribute('position');
        let minY = Infinity;
        let maxY = -Infinity;
        const rawHeights = new Float32Array(pos.count);
        for (let i = 0; i < pos.count; i++) {
            const x = pos.getX(i);
            const z = pos.getZ(i);
            const y = sampleRawHeight(x, z);
            rawHeights[i] = y;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
        }
        const yOffset = Number.isFinite(minY) ? minY : 0;
        for (let i = 0; i < pos.count; i++) {
            pos.setY(i, rawHeights[i] - yOffset);
        }
        pos.needsUpdate = true;
        terrainGeo.computeVertexNormals();
        ownedGeos.push(terrainGeo);

        const heightSpan = Math.max(0.01, maxY - yOffset);
        const waterY = palette.waterLevelRatio * heightSpan;

        const sampleGroundedHeight = (x: number, z: number): number => sampleRawHeight(x, z) - yOffset;

        parts.push({
            name: 'terrain_ground',
            geometry: terrainGeo,
            material: {
                name: `${biome}_terrain`,
                color: palette.groundColor,
                roughness: palette.groundRoughness,
                metallic: palette.groundMetalness
            }
        });

        // 2. Water plane (if biome has water)
        if (palette.hasWater) {
            const waterGeo = new THREE.PlaneGeometry(worldSize, worldSize, 1, 1);
            waterGeo.rotateX(-Math.PI / 2);
            waterGeo.translate(0, waterY, 0);
            waterGeo.computeVertexNormals();
            ownedGeos.push(waterGeo);
            parts.push({
                name: 'water_plane',
                geometry: waterGeo,
                material: {
                    name: `${biome}_water`,
                    color: palette.waterColor,
                    roughness: 0.14,
                    metallic: 0.15
                }
            });
        }

        // 3. Deterministic biome props grounded on terrain heightfield
        const margin = worldSize * 0.44;
        let rockIdx = 0;
        let treeIdx = 0;
        let mesaIdx = 0;

        for (let i = 0; i < propCount; i++) {
            const px = (rng() * 2 - 1) * margin;
            const pz = (rng() * 2 - 1) * margin;
            const py = sampleGroundedHeight(px, pz);

            // Keep trees/rocks above water level when water is enabled
            if (palette.hasWater && py < waterY + 0.15) {
                continue;
            }

            const roll = rng();
            if (palette.hasTrees && roll < 0.68) {
                const scale = worldSize * (0.022 + rng() * 0.022);
                const trunkH = scale * 1.4;
                const trunkR = scale * 0.2;
                const trunkGeo = new THREE.CylinderGeometry(trunkR * 0.75, trunkR, trunkH, 7);
                trunkGeo.translate(px, py + trunkH * 0.45, pz);
                trunkGeo.computeVertexNormals();
                ownedGeos.push(trunkGeo);

                const canopyH = scale * 2.4;
                const canopyR = scale * 0.95;
                const canopyGeo =
                    biome === 'island'
                        ? new THREE.DodecahedronGeometry(canopyR * 0.78, 0)
                        : new THREE.ConeGeometry(canopyR, canopyH, 7);
                canopyGeo.translate(px, py + trunkH + canopyH * 0.35, pz);
                canopyGeo.computeVertexNormals();
                ownedGeos.push(canopyGeo);

                parts.push({
                    name: `tree_trunk_${treeIdx}`,
                    geometry: trunkGeo,
                    material: {
                        name: `${biome}_bark`,
                        color: palette.trunkColor,
                        roughness: 0.95,
                        metallic: 0.0
                    }
                });
                parts.push({
                    name: `tree_canopy_${treeIdx}`,
                    geometry: canopyGeo,
                    material: {
                        name: `${biome}_foliage`,
                        color: palette.canopyColor,
                        roughness: 0.85,
                        metallic: 0.0
                    }
                });
                treeIdx++;
            } else if (palette.hasMesas && roll < 0.45) {
                const mw = worldSize * (0.07 + rng() * 0.08);
                const mh = worldSize * (0.04 + rng() * 0.06);
                const md = worldSize * (0.07 + rng() * 0.08);
                const mesaGeo = new THREE.BoxGeometry(mw, mh, md);
                mesaGeo.rotateY(rng() * Math.PI);
                mesaGeo.translate(px, py + mh * 0.4, pz);
                mesaGeo.computeVertexNormals();
                ownedGeos.push(mesaGeo);
                parts.push({
                    name: `mesa_${mesaIdx++}`,
                    geometry: mesaGeo,
                    material: {
                        name: `${biome}_mesa`,
                        color: palette.rockColor,
                        roughness: 0.94,
                        metallic: 0.02
                    }
                });
            } else {
                const rockR = worldSize * (0.015 + rng() * 0.025);
                const rockGeo = new THREE.IcosahedronGeometry(rockR, 0);
                rockGeo.scale(1.0 + rng() * 0.6, 0.55 + rng() * 0.45, 0.9 + rng() * 0.6);
                rockGeo.rotateY(rng() * Math.PI * 2);
                rockGeo.translate(px, py + rockR * 0.3, pz);
                rockGeo.computeVertexNormals();
                ownedGeos.push(rockGeo);
                parts.push({
                    name: `rock_${rockIdx++}`,
                    geometry: rockGeo,
                    material: {
                        name: `${biome}_rock`,
                        color: palette.rockColor,
                        roughness: 0.92,
                        metallic: 0.04
                    }
                });
            }
        }

        const fileName = sanitizeGlbName(options.filename, `world_${biome}_${seed.toString(16).slice(0, 8)}`);
        const outputPath = path.join(options.assetsDir, fileName);
        const exportResult = writeSceneAsGlb(parts, outputPath);

        return {
            ...exportResult,
            fileName,
            biome,
            seed,
            worldSize,
            resolution,
            partCount: parts.length
        };
    } finally {
        for (const g of ownedGeos) {
            g.dispose();
        }
    }
}
