/**
 * test/mocks/gemini.ts
 * Mock harness for @google/generative-ai SDK and procedural generator.
 */

export interface MockGeminiBehavior {
  mode: 'success' | 'rate_limit' | 'syntax_error' | 'invalid_key' | 'missing_function' | 'markdown_wrapped';
  customCode?: string;
  delayMs?: number;
}

export class MockGoogleGenerativeAI {
  public apiKey: string;
  public static behavior: MockGeminiBehavior = { mode: 'success' };

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  public getGenerativeModel(options: { model: string; systemInstruction?: string }): MockGenerativeModel {
    return new MockGenerativeModel(options.model, this.apiKey);
  }
}

export class MockGenerativeModel {
  public model: string;
  public apiKey: string;

  constructor(model: string, apiKey: string) {
    this.model = model;
    this.apiKey = apiKey;
  }

  public async generateContent(prompt: string): Promise<{ response: { text: () => string } }> {
    if (!this.apiKey || this.apiKey.trim() === '') {
      throw new Error('API_KEY_INVALID: API key not provided or invalid.');
    }

    if (MockGoogleGenerativeAI.behavior.delayMs) {
      await new Promise(r => setTimeout(r, MockGoogleGenerativeAI.behavior.delayMs));
    }

    switch (MockGoogleGenerativeAI.behavior.mode) {
      case 'rate_limit':
        const err: any = new Error('Resource has been exhausted (e.g. check quota) - 429 Too Many Requests');
        err.status = 429;
        throw err;

      case 'invalid_key':
        throw new Error('API key not valid. Please pass a valid API key.');

      case 'syntax_error':
        return {
          response: {
            text: () => `function createModel(THREE) { const g = new THREE.Group(); return g; unclosed_syntax {{{`
          }
        };

      case 'missing_function':
        return {
          response: {
            text: () => `console.log("No createModel function exported here");`
          }
        };

      case 'markdown_wrapped':
        return {
          response: {
            text: () => `\`\`\`javascript
/**
 * Procedural model generated for: ${prompt}
 */
function createModel(THREE) {
  const group = new THREE.Group();
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshStandardMaterial({ color: 0x00ff00, roughness: 0.3 });
  const mesh = new THREE.Mesh(geometry, material);
  group.add(mesh);
  return group;
}
\`\`\`
Hope you like this 3D model!`
          }
        };

      case 'success':
      default:
        if (MockGoogleGenerativeAI.behavior.customCode) {
          return {
            response: {
              text: () => MockGoogleGenerativeAI.behavior.customCode!
            }
          };
        }
        return {
          response: {
            text: () => `function createModel(THREE) {
  const group = new THREE.Group();
  group.name = "procedural_${prompt.toLowerCase().replace(/[^a-z0-9]/g, '_')}";
  const geom = new THREE.CylinderGeometry(0.5, 0.5, 1.2, 16);
  const mat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.4, metalness: 0.6 });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.position.y = 0.6;
  group.add(mesh);
  return group;
}`
          }
        };
    }
  }
}

/**
 * Procedural code sanitizer matching implementation specification
 */
export function sanitizeProceduralCode(rawResponse: string): string {
  const match = rawResponse.match(/```(?:javascript|js)?([\s\S]*?)```/i);
  if (match) {
    return match[1].trim();
  }
  return rawResponse
    .replace(/```(?:javascript|js)?/gi, '')
    .replace(/```/g, '')
    .trim();
}
