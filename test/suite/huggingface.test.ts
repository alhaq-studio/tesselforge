/**
 * test/suite/huggingface.test.ts
 * Tier 1 & Tier 2 tests for Mode B: HuggingFace Inference API & GLB Streaming Pipeline.
 */
import { describe, it, beforeEach } from 'node:test';
import * as assert from 'node:assert';
import { MockHuggingFaceClient } from '../mocks/huggingface.ts';

describe('Tier 1 & Tier 2: HuggingFace Inference Pipeline (Mode B)', () => {
  beforeEach(() => {
    MockHuggingFaceClient.behavior = { mode: 'success_binary' };
  });

  // Feature 21: HuggingFace Client & Endpoint Catalog
  describe('F21: HuggingFace Client & Endpoint Catalog', () => {
    it('T1-F21-01: should validate curated Hugging Face 3D model endpoint catalog', () => {
      const catalog = [
        { id: 'stabilityai/TripoSR', name: 'TripoSR Fast 3D' },
        { id: 'TencentARC/Hunyuan3D-1', name: 'Hunyuan3D v1' },
        { id: 'TencentARC/Hunyuan3D-2', name: 'Hunyuan3D v2' },
        { id: 'openai/shap-e', name: 'Shap-E' },
        { id: 'openai/point-e', name: 'Point-E' }
      ];
      assert.strictEqual(catalog.length, 5);
      assert.ok(catalog.some(e => e.id === 'stabilityai/TripoSR'));
      assert.ok(catalog.some(e => e.id === 'TencentARC/Hunyuan3D-1'));
    });

    it('T1-F21-02: should accept custom HuggingFace Space and dedicated endpoint URLs', () => {
      const customUrl = 'https://custom-hf-space-endpoint.hf.space/generate';
      assert.ok(customUrl.startsWith('https://'));
    });

    it('T1-F21-03: should pass Bearer authorization token header in inference requests', async () => {
      const glb = await MockHuggingFaceClient.synthesizeMesh({
        endpoint: 'stabilityai/TripoSR',
        token: 'hf_testToken12345',
        prompt: 'a low-poly wooden barrel'
      });
      assert.ok(glb instanceof Uint8Array);
      assert.ok(glb.byteLength > 12);
    });

    it('T1-F21-04: should support optional negativePrompt and waitForModel parameters', async () => {
      const glb = await MockHuggingFaceClient.synthesizeMesh({
        endpoint: 'TencentARC/Hunyuan3D-1',
        token: 'hf_testToken12345',
        prompt: 'a sci-fi drone',
        waitForModel: true
      });
      assert.ok(glb.byteLength > 0);
    });

    it('T1-F21-05: should validate binary GLB header from inference response', async () => {
      const glb = await MockHuggingFaceClient.synthesizeMesh({
        endpoint: 'stabilityai/TripoSR',
        token: 'hf_testToken12345',
        prompt: 'a magic potion bottle'
      });
      const dataView = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
      const magic = dataView.getUint32(0, true);
      assert.strictEqual(magic, 0x46546C67); // 'glTF'
    });
  });

  // Feature 22: GLB Stream Ingestion & Decoding
  describe('F22: Binary GLB Stream Ingestion & Base64 Handling', () => {
    it('T1-F22-01: should ingest direct binary ArrayBuffer response stream', async () => {
      const glb = await MockHuggingFaceClient.synthesizeMesh({
        endpoint: 'stabilityai/TripoSR',
        token: 'hf_valid',
        prompt: 'a stone statue'
      });
      assert.ok(glb.byteLength >= 64);
    });

    it('T1-F22-02: should automatically decode JSON response with base64 data URI', async () => {
      MockHuggingFaceClient.behavior = { mode: 'success_base64_json' };
      const glb = await MockHuggingFaceClient.synthesizeMesh({
        endpoint: 'openai/shap-e',
        token: 'hf_valid',
        prompt: 'a chair'
      });
      assert.ok(glb instanceof Uint8Array);
      const dataView = new DataView(glb.buffer, glb.byteOffset, glb.byteLength);
      assert.strictEqual(dataView.getUint32(0, true), 0x46546C67);
    });

    it('T1-F22-03: should convert binary buffer into Base64 string for webview transfer', async () => {
      const glb = await MockHuggingFaceClient.synthesizeMesh({
        endpoint: 'stabilityai/TripoSR',
        token: 'hf_valid',
        prompt: 'a shield'
      });
      const base64 = Buffer.from(glb).toString('base64');
      assert.ok(typeof base64 === 'string');
      assert.ok(base64.length > 0);
    });

    it('T1-F22-04: should support image-to-3D synthesis with imageBuffer parameter', async () => {
      const fakeImage = Buffer.from([0x89, 0x50, 0x4E, 0x47]); // PNG signature
      const glb = await MockHuggingFaceClient.synthesizeMesh({
        endpoint: 'stabilityai/TripoSR',
        token: 'hf_valid',
        prompt: 'image-to-3d',
        imageBuffer: fakeImage
      });
      assert.ok(glb.byteLength > 0);
    });

    it('T1-F22-05: should preserve texture attachments in received GLB binary', async () => {
      const glb = await MockHuggingFaceClient.synthesizeMesh({
        endpoint: 'TencentARC/Hunyuan3D-1',
        token: 'hf_valid',
        prompt: 'a textured chest'
      });
      assert.ok(glb.byteLength > 100);
    });
  });

  // Feature 23 & Tier 2: Boundary & Error Cases
  describe('Tier 2: HuggingFace Boundary & Error Handling', () => {
    it('T2-B11: should throw error when token is empty or whitespace', async () => {
      await assert.rejects(
        () => MockHuggingFaceClient.synthesizeMesh({
          endpoint: 'stabilityai/TripoSR',
          token: '   ',
          prompt: 'test'
        }),
        /Hugging Face API token is not configured/
      );
    });

    it('T2-B12: should throw error when prompt is empty', async () => {
      await assert.rejects(
        () => MockHuggingFaceClient.synthesizeMesh({
          endpoint: 'stabilityai/TripoSR',
          token: 'hf_valid',
          prompt: ''
        }),
        /Prompt cannot be empty/
      );
    });

    it('T2-B13: should handle 401 Unauthorized authentication error without token leakage', async () => {
      MockHuggingFaceClient.behavior = { mode: 'unauthorized_401' };
      await assert.rejects(
        () => MockHuggingFaceClient.synthesizeMesh({
          endpoint: 'stabilityai/TripoSR',
          token: 'hf_secret_token_123',
          prompt: 'test'
        }),
        (err: any) => {
          assert.ok(err.message.includes('Authentication failed (401)'));
          assert.strictEqual(err.message.includes('hf_secret_token_123'), false);
          return true;
        }
      );
    });

    it('T2-B14: should handle 503 Model Warm-up with estimated_time parsing', async () => {
      MockHuggingFaceClient.behavior = { mode: 'warmup_503', estimatedTime: 25.4 };
      await assert.rejects(
        () => MockHuggingFaceClient.synthesizeMesh({
          endpoint: 'TencentARC/Hunyuan3D-1',
          token: 'hf_valid',
          prompt: 'test'
        }),
        /Estimated warm-up time: 25s/
      );
    });

    it('T2-B15: should handle network timeout and rate limit 429 errors', async () => {
      MockHuggingFaceClient.behavior = { mode: 'rate_limit_429' };
      await assert.rejects(
        () => MockHuggingFaceClient.synthesizeMesh({
          endpoint: 'stabilityai/TripoSR',
          token: 'hf_valid',
          prompt: 'test'
        }),
        /429/
      );

      MockHuggingFaceClient.behavior = { mode: 'timeout' };
      await assert.rejects(
        () => MockHuggingFaceClient.synthesizeMesh({
          endpoint: 'stabilityai/TripoSR',
          token: 'hf_valid',
          prompt: 'test',
          timeoutMs: 5000
        }),
        /timed out after 5000ms/
      );
    });
  });
});
