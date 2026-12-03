/**
 * test/mocks/huggingface.ts
 * Mock harness for HuggingFace Inference API client.
 */
import { createSyntheticGlb } from '../fixtures/test-glb-generator.ts';

export interface MockHfBehavior {
  mode: 'success_binary' | 'success_base64_json' | 'warmup_503' | 'unauthorized_401' | 'rate_limit_429' | 'timeout' | 'error_500';
  estimatedTime?: number;
  customGlb?: Uint8Array;
}

export class MockHuggingFaceClient {
  public static behavior: MockHfBehavior = { mode: 'success_binary' };

  public static async synthesizeMesh(options: {
    endpoint: string;
    token: string;
    prompt: string;
    imageBuffer?: Buffer;
    waitForModel?: boolean;
    timeoutMs?: number;
  }): Promise<Uint8Array> {
    if (!options.token || options.token.trim() === '') {
      throw new Error('Hugging Face API token is not configured. Please set tesselforge.huggingFaceToken in VS Code Settings.');
    }

    if (!options.prompt || options.prompt.trim() === '') {
      throw new Error('Prompt cannot be empty.');
    }

    switch (MockHuggingFaceClient.behavior.mode) {
      case 'unauthorized_401':
        throw new Error('Authentication failed (401): Invalid Hugging Face token.');

      case 'rate_limit_429':
        throw new Error('Hugging Face inference error (429): Rate limit exceeded. Please try again later.');

      case 'warmup_503': {
        const estTime = MockHuggingFaceClient.behavior.estimatedTime ?? 20;
        throw new Error(`Model is currently loading on Hugging Face. Estimated warm-up time: ${Math.round(estTime)}s. Please retry shortly.`);
      }

      case 'timeout':
        throw new Error(`Inference request timed out after ${options.timeoutMs || 30000}ms.`);

      case 'error_500':
        throw new Error('Hugging Face inference error (500): Internal server error processing 3D mesh.');

      case 'success_base64_json': {
        const glb = MockHuggingFaceClient.behavior.customGlb ?? createSyntheticGlb({ triangleCount: 30, vertexCount: 60 });
        const base64 = Buffer.from(glb).toString('base64');
        const jsonPayload = { mesh: `data:application/octet-stream;base64,${base64}` };
        const rawBase64 = jsonPayload.mesh.replace(/^data:.*?;base64,/, '');
        return Uint8Array.from(Buffer.from(rawBase64, 'base64'));
      }

      case 'success_binary':
      default:
        return MockHuggingFaceClient.behavior.customGlb ?? createSyntheticGlb({
          triangleCount: 50,
          vertexCount: 100,
          includeTexture: true,
          textureWidth: 128,
          textureHeight: 128
        });
    }
  }
}
