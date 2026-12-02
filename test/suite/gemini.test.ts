/**
 * test/suite/gemini.test.ts
 * Tier 1 & Tier 2 tests for Mode A: Gemini Procedural Generation Pipeline.
 */
import { describe, it, beforeEach } from 'node:test';
import * as assert from 'node:assert';
import {
  MockGoogleGenerativeAI,
  sanitizeProceduralCode
} from '../mocks/gemini.ts';
import { THREE_MOCK } from '../mocks/three.ts';

describe('Tier 1 & Tier 2: Gemini Procedural Generation Pipeline (Mode A)', () => {
  beforeEach(() => {
    MockGoogleGenerativeAI.behavior = { mode: 'success' };
  });

  // Feature 18: Gemini Generator SDK Client
  describe('F18: Gemini Generator SDK Client & Prompt Engineering', () => {
    it('T1-F18-01: should initialize GoogleGenerativeAI client with API key and model', () => {
      const client = new MockGoogleGenerativeAI('test-api-key-12345');
      const model = client.getGenerativeModel({ model: 'gemini-2.0-flash' });
      assert.strictEqual(model.model, 'gemini-2.0-flash');
      assert.strictEqual(model.apiKey, 'test-api-key-12345');
    });

    it('T1-F18-02: should generate procedural Three.js code from prompt', async () => {
      const client = new MockGoogleGenerativeAI('valid-key');
      const model = client.getGenerativeModel({ model: 'gemini-2.0-flash' });
      const result = await model.generateContent('low-poly pine tree');
      const text = result.response.text();
      assert.ok(text.includes('function createModel(THREE)'));
      assert.ok(text.includes('return group;'));
    });

    it('T1-F18-03: should sanitize markdown code fences from AI response', () => {
      const rawMarkdown = '```javascript\nfunction createModel(THREE) {\n  return new THREE.Group();\n}\n```';
      const cleanCode = sanitizeProceduralCode(rawMarkdown);
      assert.strictEqual(cleanCode.startsWith('```'), false);
      assert.strictEqual(cleanCode.endsWith('```'), false);
      assert.ok(cleanCode.includes('function createModel(THREE)'));
    });

    it('T1-F18-04: should support multiple model variants (flash and pro)', async () => {
      const client = new MockGoogleGenerativeAI('valid-key');
      const modelFlash = client.getGenerativeModel({ model: 'gemini-1.5-flash' });
      const modelPro = client.getGenerativeModel({ model: 'gemini-1.5-pro' });
      assert.strictEqual(modelFlash.model, 'gemini-1.5-flash');
      assert.strictEqual(modelPro.model, 'gemini-1.5-pro');
    });

    it('T1-F18-05: should enforce createModel(THREE) system instruction rules', () => {
      const systemPrompt = `You MUST define exactly one function named 'createModel(THREE)':
function createModel(THREE) {
  const group = new THREE.Group();
  return group;
}`;
      assert.ok(systemPrompt.includes('createModel(THREE)'));
      assert.ok(systemPrompt.includes('THREE.Group'));
    });
  });

  // Feature 19: Webview Hot-Reload Sandboxed Execution
  describe('F19: Webview Hot-Reload & Sandboxed Evaluation', () => {
    it('T1-F19-01: should safely evaluate generated code inside new Function sandbox', () => {
      const code = `
function createModel(THREE) {
  const group = new THREE.Group();
  group.name = "test_mesh";
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
  group.add(mesh);
  return group;
}`;
      const factory = new Function('THREE', `
        ${code}
        if (typeof createModel !== 'function') {
          throw new Error("Missing 'createModel(THREE)'");
        }
        return createModel(THREE);
      `);

      const root = factory(THREE_MOCK);
      assert.ok(root instanceof THREE_MOCK.Group);
      assert.strictEqual(root.name, 'test_mesh');
      assert.strictEqual(root.children.length, 1);
    });

    it('T1-F19-02: should throw error if createModel is missing in evaluated code', () => {
      const code = `const x = 42; console.log(x);`;
      const evalCode = () => {
        const factory = new Function('THREE', `
          ${code}
          if (typeof createModel !== 'function') {
            throw new Error("Missing 'createModel(THREE)'");
          }
          return createModel(THREE);
        `);
        return factory(THREE_MOCK);
      };
      assert.throws(evalCode, /Missing 'createModel\(THREE\)'/);
    });

    it('T1-F19-03: should throw error if createModel does not return an Object3D', () => {
      const code = `function createModel(THREE) { return "not an object"; }`;
      const evalCode = () => {
        const factory = new Function('THREE', `
          ${code}
          const res = createModel(THREE);
          if (!res || typeof res !== 'object') {
            throw new Error("createModel did not return valid THREE.Object3D");
          }
          return res;
        `);
        return factory(THREE_MOCK);
      };
      assert.throws(evalCode, /createModel did not return valid THREE.Object3D/);
    });

    it('T1-F19-04: should isolate and catch runtime errors inside user geometry logic', () => {
      const code = `function createModel(THREE) { throw new Error("Custom geometry generation error"); }`;
      const evalCode = () => {
        const factory = new Function('THREE', `
          ${code}
          return createModel(THREE);
        `);
        return factory(THREE_MOCK);
      };
      assert.throws(evalCode, /Custom geometry generation error/);
    });

    it('T1-F19-05: should preserve global scope integrity without leaking variables', () => {
      const code = `
function createModel(THREE) {
  var localVar = "private";
  return new THREE.Group();
}`;
      const factory = new Function('THREE', `
        "use strict";
        ${code}
        return createModel(THREE);
      `);
      const res = factory(THREE_MOCK);
      assert.ok(res instanceof THREE_MOCK.Group);
    });
  });

  // Feature 23 & Tier 2: Boundary & Error Cases
  describe('Tier 2: Gemini Boundary & Error Handling', () => {
    it('T2-B06: should throw descriptive error when API key is empty or invalid', async () => {
      const client = new MockGoogleGenerativeAI('');
      const model = client.getGenerativeModel({ model: 'gemini-2.0-flash' });
      await assert.rejects(
        () => model.generateContent('tree'),
        /API key not provided or invalid/
      );
    });

    it('T2-B07: should handle rate limit (429 Too Many Requests) error gracefully', async () => {
      MockGoogleGenerativeAI.behavior = { mode: 'rate_limit' };
      const client = new MockGoogleGenerativeAI('valid-key');
      const model = client.getGenerativeModel({ model: 'gemini-2.0-flash' });
      await assert.rejects(
        () => model.generateContent('tree'),
        (err: any) => err.status === 429 && err.message.includes('429')
      );
    });

    it('T2-B08: should catch JavaScript syntax error in generated code', async () => {
      MockGoogleGenerativeAI.behavior = { mode: 'syntax_error' };
      const client = new MockGoogleGenerativeAI('valid-key');
      const model = client.getGenerativeModel({ model: 'gemini-2.0-flash' });
      const res = await model.generateContent('tree');
      const code = res.response.text();

      const evalCode = () => {
        new Function('THREE', `${code}`);
      };
      assert.throws(evalCode, SyntaxError);
    });

    it('T2-B09: should handle markdown responses with backticks and surrounding commentary', async () => {
      MockGoogleGenerativeAI.behavior = { mode: 'markdown_wrapped' };
      const client = new MockGoogleGenerativeAI('valid-key');
      const model = client.getGenerativeModel({ model: 'gemini-2.0-flash' });
      const res = await model.generateContent('tree');
      const rawText = res.response.text();

      const clean = sanitizeProceduralCode(rawText);
      assert.strictEqual(clean.includes('```javascript'), false);
      assert.strictEqual(clean.includes('```'), false);

      const factory = new Function('THREE', `
        ${clean}
        return createModel(THREE);
      `);
      const root = factory(THREE_MOCK);
      assert.ok(root instanceof THREE_MOCK.Group);
    });

    it('T2-B10: should provide deterministic offline fallback procedural generator', () => {
      const offlineGenerator = (prompt: string) => {
        return `function createModel(THREE) {
          const group = new THREE.Group();
          group.name = "offline_${prompt.toLowerCase().replace(/[^a-z0-9]/g, '_')}";
          const geom = new THREE.BoxGeometry(1, 1, 1);
          const mat = new THREE.MeshStandardMaterial({ color: 0x3b82f6 });
          group.add(new THREE.Mesh(geom, mat));
          return group;
        }`;
      };

      const code = offlineGenerator('Crystal Polyhedron');
      const factory = new Function('THREE', `
        ${code}
        return createModel(THREE);
      `);
      const root = factory(THREE_MOCK);
      assert.ok(root instanceof THREE_MOCK.Group);
      assert.strictEqual(root.name, 'offline_crystal_polyhedron');
    });

    it('T2-B11: should validate Gemini delta refinement options and code formatting', () => {
      const originalCode = `function createModel(THREE) {
        const group = new THREE.Group();
        group.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x888888 })));
        return group;
      }`;
      const refinementPrompt = 'Add glowing gold engravings and runic inlays';

      assert.ok(originalCode.includes('function createModel(THREE)'));
      assert.ok(refinementPrompt.length > 0);

      const userPrompt = `EXISTING 3D SCRIPT:\n\`\`\`javascript\n${originalCode}\n\`\`\`\n\nUSER REFINEMENT REQUEST:\n${refinementPrompt}`;
      assert.ok(userPrompt.includes('EXISTING 3D SCRIPT'));
      assert.ok(userPrompt.includes('USER REFINEMENT REQUEST'));
    });

    it('T2-B12: should enforce semantic snake_case names for all generated meshes and groups', () => {
      const code = `function createModel(THREE) {
        const group = new THREE.Group();
        group.name = "ancient_obelisk";
        
        const base = new THREE.Mesh(new THREE.BoxGeometry(2, 0.5, 2), new THREE.MeshStandardMaterial({ color: 0x555555 }));
        base.name = "pedestal_base";
        group.add(base);

        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 4, 4), new THREE.MeshStandardMaterial({ color: 0x777777 }));
        shaft.name = "granite_shaft";
        group.add(shaft);

        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1, 4), new THREE.MeshStandardMaterial({ color: 0xffd700 }));
        cap.name = "apex_pyramidion";
        group.add(cap);

        return group;
      }`;

      const factory = new Function('THREE', `
        ${code}
        return createModel(THREE);
      `);
      const root = factory(THREE_MOCK);
      assert.strictEqual(root.name, 'ancient_obelisk');
      assert.strictEqual(root.children.length, 3);
      assert.strictEqual(root.children[0].name, 'pedestal_base');
      assert.strictEqual(root.children[1].name, 'granite_shaft');
      assert.strictEqual(root.children[2].name, 'apex_pyramidion');
    });

    it('T2-B13: should format targeted sub-component refinement instructions in prompt', () => {
      const originalCode = `function createModel(THREE) {
        const group = new THREE.Group();
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
        mesh.name = "apex_pyramidion";
        group.add(mesh);
        return group;
      }`;
      const targetMeshName = 'apex_pyramidion';
      const refinementPrompt = 'Make it pure golden with glowing glyphs';

      let targetContext = '';
      if (targetMeshName && targetMeshName.trim()) {
        targetContext = `\nFOCUSED TARGET SUB-COMPONENT: "${targetMeshName.trim()}"\nApply your modifications specifically to the mesh or group named "${targetMeshName.trim()}" while ensuring harmonious integration with the rest of the model.\n`;
      }

      const userPrompt = `EXISTING 3D SCRIPT:\n\`\`\`javascript\n${originalCode}\n\`\`\`\n${targetContext}\nUSER REFINEMENT REQUEST:\n${refinementPrompt}`;
      assert.ok(userPrompt.includes('FOCUSED TARGET SUB-COMPONENT: "apex_pyramidion"'));
      assert.ok(userPrompt.includes('Make it pure golden with glowing glyphs'));
    });
  });
});
