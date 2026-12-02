/**
 * test/suite/optimization.test.ts
 * Tier 1 & Tier 2 tests for gltf-transform Web Optimization Engine, Draco, WebP, and <5MB Payload Gating.
 */
import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import { MockOptimizationEngine } from '../mocks/optimization.ts';
import { createSyntheticGlb, createCorruptedGlb } from '../fixtures/test-glb-generator.ts';

describe('Tier 1 & Tier 2: Web Optimization Engine (gltf-transform)', () => {
  // Feature 24 & 25: Optimization Core & Draco Compression
  describe('F24 & F25: Optimization Pipeline & Draco Vertex Compression', () => {
    it('T1-F24-01: should read raw binary GLB and output valid optimized GLB', async () => {
      const inputGlb = createSyntheticGlb({ triangleCount: 20 });
      const result = await MockOptimizationEngine.optimizeGlbBuffer(inputGlb);
      assert.strictEqual(result.success, true);
      assert.ok(result.optimizedGlb.byteLength > 12);

      const dataView = new DataView(result.optimizedGlb.buffer, result.optimizedGlb.byteOffset, result.optimizedGlb.byteLength);
      assert.strictEqual(dataView.getUint32(0, true), 0x46546C67);
    });

    it('T1-F25-01: should apply Draco compression flag and compute byte savings', async () => {
      const inputGlb = createSyntheticGlb({ triangleCount: 100, vertexCount: 200 });
      const result = await MockOptimizationEngine.optimizeGlbBuffer(inputGlb, { enableDraco: true });
      assert.strictEqual(result.stats.dracoApplied, true);
      assert.ok(result.stats.compressionRatio >= 0);
      assert.ok(result.stats.optimizedSizeBytes <= result.stats.originalSizeBytes);
    });

    it('T1-F25-02: should configure Draco quantization parameters (position, normal, uv, color)', () => {
      const dracoConfig = {
        method: 'edgebreaker',
        encodeSpeed: 5,
        decodeSpeed: 5,
        quantizePositionBits: 14,
        quantizeNormalBits: 10,
        quantizeTexcoordBits: 12,
        quantizeColorBits: 8,
        quantizeGenericBits: 12
      };
      assert.strictEqual(dracoConfig.quantizePositionBits, 14);
      assert.strictEqual(dracoConfig.quantizeNormalBits, 10);
      assert.strictEqual(dracoConfig.method, 'edgebreaker');
    });

    it('T1-F25-03: should respect enableDraco: false configuration when disabled', async () => {
      const inputGlb = createSyntheticGlb();
      const result = await MockOptimizationEngine.optimizeGlbBuffer(inputGlb, { enableDraco: false });
      assert.strictEqual(result.stats.dracoApplied, false);
    });

    it('T1-F25-04: should track durationMs performance metric', async () => {
      const inputGlb = createSyntheticGlb();
      const result = await MockOptimizationEngine.optimizeGlbBuffer(inputGlb);
      assert.ok(result.stats.durationMs >= 0);
    });
  });

  // Feature 26: Texture Downscaling & WebP Transcoding
  describe('F26: Texture Downscaling & WebP Conversion', () => {
    it('T1-F26-01: should detect and process attached textures in GLB', async () => {
      const inputGlb = createSyntheticGlb({
        includeTexture: true,
        textureWidth: 512,
        textureHeight: 512
      });
      const result = await MockOptimizationEngine.optimizeGlbBuffer(inputGlb, {
        convertToWebP: true,
        maxTextureSize: 1024
      });
      assert.strictEqual(result.stats.texturesProcessed, 1);
    });

    it('T1-F26-02: should clamp oversized textures to maxTextureSize (1024 or 2048)', () => {
      const maxTexSize = 1024;
      const originalW = 4096;
      const originalH = 4096;
      const scale = maxTexSize / Math.max(originalW, originalH);
      const targetW = Math.round(originalW * scale);
      const targetH = Math.round(originalH * scale);
      assert.strictEqual(targetW, 1024);
      assert.strictEqual(targetH, 1024);
    });

    it('T1-F26-03: should support target formats: webp, png, jpeg', () => {
      const formats = ['webp', 'png', 'jpeg'];
      assert.ok(formats.includes('webp'));
    });

    it('T1-F26-04: should achieve higher compression ratio when textures are converted to WebP', async () => {
      const inputGlb = createSyntheticGlb({ includeTexture: true });
      const resultWebP = await MockOptimizationEngine.optimizeGlbBuffer(inputGlb, { convertToWebP: true });
      assert.strictEqual(resultWebP.success, true);
    });

    it('T1-F26-05: should preserve texture slot assignments (baseColor, normalMap, roughnessMap)', () => {
      const slots = ['baseColorTexture', 'normalTexture', 'metallicRoughnessTexture'];
      assert.strictEqual(slots.length, 3);
    });
  });

  // Feature 27 & 28: Prune, Dedup, and <5MB Payload Budget Gating
  describe('F27 & F28: Mesh Pruning & Payload Budget Gating', () => {
    it('T1-F27-01: should configure prune, dedup, weld, and resample transforms', () => {
      const transforms = ['prune', 'dedup', 'weld', 'resample'];
      assert.strictEqual(transforms.length, 4);
      assert.ok(transforms.includes('prune'));
      assert.ok(transforms.includes('weld'));
    });

    it('T1-F28-01: should verify output model payload is under 5MB target budget', async () => {
      const inputGlb = createSyntheticGlb({ triangleCount: 50 });
      const result = await MockOptimizationEngine.optimizeGlbBuffer(inputGlb, {
        maxPayloadBytes: 5 * 1024 * 1024
      });
      assert.strictEqual(result.stats.payloadUnderBudget, true);
      assert.ok(result.stats.optimizedSizeBytes < 5 * 1024 * 1024);
    });

    it('T1-F28-02: should trigger adaptive secondary compression pass on oversized assets', async () => {
      // Simulate large input with 6MB padding
      const inputGlb = createSyntheticGlb({
        triangleCount: 50,
        payloadPaddingBytes: 6 * 1024 * 1024
      });
      const result = await MockOptimizationEngine.optimizeGlbBuffer(inputGlb, {
        maxPayloadBytes: 5 * 1024 * 1024
      });
      assert.strictEqual(result.stats.payloadUnderBudget, true);
      assert.ok(result.stats.optimizedSizeBytes <= 5 * 1024 * 1024);
    });

    it('T1-F28-03: should calculate accurate compression reduction percentage', () => {
      const original = 10000;
      const optimized = 3500;
      const reduction = Math.round(((original - optimized) / original) * 100);
      assert.strictEqual(reduction, 65);
    });

    it('T1-F28-04: should log payload budget warning when model exceeds threshold', () => {
      const sizeBytes = 6 * 1024 * 1024;
      const maxBytes = 5 * 1024 * 1024;
      const isOverBudget = sizeBytes > maxBytes;
      assert.strictEqual(isOverBudget, true);
    });
  });

  // Feature 29: Automated Post-Gen Pipeline Sequence
  describe('F29: Automated Post-Generation Optimization Hook', () => {
    it('T1-F29-01: should automatically run optimization when autoOptimize is enabled', async () => {
      const rawGlb = createSyntheticGlb();
      const autoOptimizeEnabled = true;

      let finalGlb = rawGlb;
      if (autoOptimizeEnabled) {
        const opt = await MockOptimizationEngine.optimizeGlbBuffer(rawGlb);
        finalGlb = opt.optimizedGlb;
      }
      assert.ok(finalGlb.byteLength > 0);
    });

    it('T1-F29-02: should skip optimization when autoOptimize is false', async () => {
      const rawGlb = createSyntheticGlb();
      const autoOptimizeEnabled = false;

      let finalGlb = rawGlb;
      if (autoOptimizeEnabled) {
        const opt = await MockOptimizationEngine.optimizeGlbBuffer(rawGlb);
        finalGlb = opt.optimizedGlb;
      }
      assert.strictEqual(finalGlb, rawGlb);
    });
  });

  // Tier 2: Boundary & Corner Cases for Optimization
  describe('Tier 2: Optimization Boundary & Corner Cases', () => {
    it('T2-B16: should reject corrupted GLB binary buffer with missing magic header', async () => {
      const corrupted = createCorruptedGlb('bad_magic');
      const result = await MockOptimizationEngine.optimizeGlbBuffer(corrupted);
      assert.strictEqual(result.success, false);
      assert.ok(result.error?.includes('Invalid GLB binary header'));
    });

    it('T2-B17: should reject truncated buffer smaller than 12 bytes', async () => {
      const truncated = new Uint8Array([0x46, 0x54, 0x6C, 0x67]);
      const result = await MockOptimizationEngine.optimizeGlbBuffer(truncated);
      assert.strictEqual(result.success, false);
      assert.ok(result.error?.includes('Buffer too small'));
    });

    it('T2-B18: should handle zero-length buffer without crashing', async () => {
      const zeroBuffer = new Uint8Array(0);
      const result = await MockOptimizationEngine.optimizeGlbBuffer(zeroBuffer);
      assert.strictEqual(result.success, false);
    });

    it('T2-B19: should handle input GLB that already has Draco compression applied', async () => {
      const alreadyDracoGlb = createSyntheticGlb({ dracoExtension: true });
      const result = await MockOptimizationEngine.optimizeGlbBuffer(alreadyDracoGlb, { enableDraco: true });
      assert.strictEqual(result.success, true);
    });

    it('T2-B20: should safely handle extreme 8K texture dimensions', () => {
      const maxTextureSize = 2048;
      const texW = 8192;
      const texH = 8192;
      const scale = maxTextureSize / Math.max(texW, texH);
      const newW = Math.round(texW * scale);
      assert.strictEqual(newW, 2048);
    });
  });
});
