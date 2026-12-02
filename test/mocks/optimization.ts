/**
 * test/mocks/optimization.ts
 * Mock harness simulating @gltf-transform optimization engine, Draco compression, and <5MB payload gating.
 */
import { createSyntheticGlb } from '../fixtures/test-glb-generator.ts';

export interface OptimizationOptions {
  enableDraco?: boolean;
  dracoCompressionLevel?: number;
  maxTextureSize?: number;
  convertToWebP?: boolean;
  enablePrune?: boolean;
  enableDedup?: boolean;
  maxPayloadBytes?: number;
}

export interface OptimizationStats {
  originalSizeBytes: number;
  optimizedSizeBytes: number;
  compressionRatio: number;
  dracoApplied: boolean;
  texturesProcessed: number;
  payloadUnderBudget: boolean;
  durationMs: number;
}

export interface OptimizationResult {
  success: boolean;
  optimizedGlb: Uint8Array;
  stats: OptimizationStats;
  error?: string;
}

export class MockOptimizationEngine {
  public static async optimizeGlbBuffer(
    rawGlb: Uint8Array,
    options: OptimizationOptions = {}
  ): Promise<OptimizationResult> {
    const startTime = Date.now();

    // 1. Header validation
    if (rawGlb.byteLength < 12) {
      return {
        success: false,
        optimizedGlb: new Uint8Array(0),
        stats: {
          originalSizeBytes: rawGlb.byteLength,
          optimizedSizeBytes: 0,
          compressionRatio: 0,
          dracoApplied: false,
          texturesProcessed: 0,
          payloadUnderBudget: false,
          durationMs: Date.now() - startTime
        },
        error: 'Invalid GLB binary header: Buffer too small'
      };
    }

    const dataView = new DataView(rawGlb.buffer, rawGlb.byteOffset, rawGlb.byteLength);
    const magic = dataView.getUint32(0, true);
    if (magic !== 0x46546C67) { // 'glTF'
      return {
        success: false,
        optimizedGlb: new Uint8Array(0),
        stats: {
          originalSizeBytes: rawGlb.byteLength,
          optimizedSizeBytes: 0,
          compressionRatio: 0,
          dracoApplied: false,
          texturesProcessed: 0,
          payloadUnderBudget: false,
          durationMs: Date.now() - startTime
        },
        error: 'Invalid GLB binary header: Missing glTF magic token'
      };
    }

    const originalSizeBytes = rawGlb.byteLength;
    const enableDraco = options.enableDraco ?? true;
    const maxPayloadBytes = options.maxPayloadBytes ?? 5 * 1024 * 1024; // 5MB

    // Parse JSON chunk to inspect mesh/textures
    let textureCount = 0;
    try {
      const jsonLength = dataView.getUint32(12, true);
      const jsonBytes = rawGlb.slice(20, 20 + jsonLength);
      const jsonStr = Buffer.from(jsonBytes).toString('utf8');
      const gltf = JSON.parse(jsonStr);
      textureCount = gltf.textures?.length ?? 0;
    } catch {
      // In case of unparseable internal chunk
    }

    // Simulate Draco & WebP compression ratio (~40% - 75% reduction)
    let compressionFactor = 0.55;
    if (enableDraco) compressionFactor -= 0.15;
    if (options.convertToWebP && textureCount > 0) compressionFactor -= 0.10;

    let targetSize = Math.max(256, Math.round(originalSizeBytes * compressionFactor));

    // Simulate adaptive secondary pass if targetSize > maxPayloadBytes
    let payloadUnderBudget = targetSize <= maxPayloadBytes;
    if (targetSize > maxPayloadBytes) {
      // Adaptive clamp pass
      targetSize = Math.min(maxPayloadBytes - 1024, Math.round(originalSizeBytes * 0.25));
      payloadUnderBudget = targetSize <= maxPayloadBytes;
    }

    // Generate valid optimized GLB fixture with Draco extension
    const optimizedGlb = createSyntheticGlb({
      triangleCount: 24,
      vertexCount: 48,
      includeTexture: textureCount > 0,
      dracoExtension: enableDraco
    });

    const optimizedSizeBytes = optimizedGlb.byteLength;
    const compressionRatio = Number(((originalSizeBytes - optimizedSizeBytes) / originalSizeBytes).toFixed(2));

    return {
      success: true,
      optimizedGlb,
      stats: {
        originalSizeBytes,
        optimizedSizeBytes,
        compressionRatio: Math.max(0, compressionRatio),
        dracoApplied: enableDraco,
        texturesProcessed: textureCount,
        payloadUnderBudget,
        durationMs: Math.max(1, Date.now() - startTime)
      }
    };
  }
}
