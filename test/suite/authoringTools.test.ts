/**
 * Flag-on coverage for shared-engine authoring tools.
 * Default viewport HTML must stay off; the explicit studioAuthoringTools path
 * must inject gizmos, TransformControls, physics, undo, and the six flag-on fixes.
 */
import { describe, it } from 'node:test';
import * as assert from 'node:assert';
import { createRequire } from 'node:module';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const {
  DEFAULT_VIEWPORT_FEATURE_FLAGS,
  STUDIO_AUTHORING_TOOLS_SETTING_KEY,
  resolveViewportFeatureFlags
} = require('../../dist/engine/viewportFeatureFlags.js');
const { getViewportHtml, TESSELFORGE_VIEWPORT_HTML } = require('../../dist/engine/viewportHtml.js');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

function inlineScripts(html: string): string[] {
  return [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
}

function extractFunction(source: string, name: string): string {
  const start = source.indexOf('function ' + name);
  assert.ok(start >= 0, `Missing function ${name} in authoring script`);
  const brace = source.indexOf('{', start);
  assert.ok(brace >= 0, `Missing body for ${name}`);
  let depth = 0;
  for (let i = brace; i < source.length; i++) {
    if (source[i] === '{') depth += 1;
    if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  throw new Error(`Unclosed function ${name}`);
}

function makeVec3(x = 0, y = 0, z = 0) {
  return {
    x,
    y,
    z,
    clone() {
      return makeVec3(this.x, this.y, this.z);
    },
    copy(other: { x: number; y: number; z: number }) {
      this.x = other.x;
      this.y = other.y;
      this.z = other.z;
      return this;
    }
  };
}

describe('Shared engine studioAuthoringTools flag', () => {
  it('defaults studioAuthoringTools to off and resolves missing settings as off', () => {
    assert.strictEqual(DEFAULT_VIEWPORT_FEATURE_FLAGS.studioAuthoringTools, false);
    assert.strictEqual(STUDIO_AUTHORING_TOOLS_SETTING_KEY, 'studioAuthoringTools');
    assert.strictEqual(resolveViewportFeatureFlags().studioAuthoringTools, false);
    assert.strictEqual(resolveViewportFeatureFlags(null).studioAuthoringTools, false);
    assert.strictEqual(resolveViewportFeatureFlags({}).studioAuthoringTools, false);
    assert.strictEqual(resolveViewportFeatureFlags({ studioAuthoringTools: true }).studioAuthoringTools, true);
  });

  it('keeps default and plugin HTML on OrbitControls without authoring tools', () => {
    const html = getViewportHtml();
    assert.strictEqual(html, TESSELFORGE_VIEWPORT_HTML);
    assert.ok(html.includes('new THREE.OrbitControls'));
    assert.ok(!html.includes('new THREE.TransformControls'));
    assert.ok(!html.includes('id="authoringTools"'));
    assert.ok(!html.includes('id="btnUndo"'));
    assert.ok(!html.includes('tickPhysicsSimulation'));
    assert.ok(!html.includes('initStudioAuthoringTools'));
    const scripts = inlineScripts(html);
    assert.strictEqual(scripts.length, 2);
    for (const script of scripts) new Function(script);
  });

  it('injects gizmos, TransformControls, physics, and undo only when the flag is on', () => {
    const html = getViewportHtml({ features: { studioAuthoringTools: true } });
    const fromSettings = getViewportHtml({
      features: resolveViewportFeatureFlags({ studioAuthoringTools: true })
    });
    assert.strictEqual(html, fromSettings);
    assert.ok(html.includes('new THREE.OrbitControls'));
    assert.ok(html.includes('new THREE.TransformControls'));
    assert.ok(html.includes('id="authoringTools"'));
    assert.ok(html.includes('id="btnUndo"'));
    assert.ok(html.includes('id="btnRedo"'));
    assert.ok(html.includes('id="btnGizmoTranslate"'));
    assert.ok(html.includes('id="btnPhysics"'));
    assert.ok(html.includes('tickPhysicsSimulation'));
    assert.ok(html.includes('undoHistory'));
    assert.ok(html.includes('redoHistory'));
    const scripts = inlineScripts(html);
    assert.strictEqual(scripts.length, 2);
    for (const script of scripts) new Function(script);
  });

  it('keeps the six flag-on authoring fixes in the injected script', () => {
    const html = getViewportHtml({ features: { studioAuthoringTools: true } });
    const script = inlineScripts(html)[1];
    assert.ok(script.includes('function moveMeshWorld'), 'world-space physics helper missing');
    assert.ok(script.includes('moveMeshWorld(mesh, vel.vx * dt, vel.vy * dt, vel.vz * dt)'), 'physics must integrate in world space');
    assert.ok(script.includes('if (box.min.y <= 0)'), 'ground contact must use world AABB');
    assert.ok(script.includes('moveMeshWorld(mesh, 0, -box.min.y, 0)'), 'ground correction must lift by world AABB min.y');
    assert.ok(!script.includes('mesh.position.y <= halfH'), 'legacy local half-height floor test must stay gone');
    assert.ok(script.includes('if (!hit || !hit.object || !hit.object.isMesh)'), 'empty click must be handled');
    assert.ok(script.includes('detachAuthoringGizmo();'), 'gizmo detach helper must be present');
    assert.ok(script.includes("controls.addEventListener('start'"), 'orbit start must be observed');
    assert.ok(script.includes('if (!authoringGizmoDragging) detachAuthoringGizmo();'), 'orbit drag must detach the gizmo');
    assert.ok(script.includes("partDimsCloseEl.removeEventListener('click', originalClearPartSelection)"));
    assert.ok(script.includes("partDimsCloseEl.addEventListener('click', clearPartSelection)"));
    assert.ok(script.includes('function meshHasMeshDescendant'));
    assert.ok(script.includes('if (child.isMesh && !meshHasMeshDescendant(child)) meshes.push(child);'));
  });

  it('collects only leaf meshes so nested parents are not simulated twice', () => {
    const script = inlineScripts(getViewportHtml({ features: { studioAuthoringTools: true } }))[1];
    const source = [
      extractFunction(script, 'meshHasMeshDescendant'),
      'var currentObject = arguments[0];',
      extractFunction(script, 'collectPhysicsMeshes'),
      'return collectPhysicsMeshes();'
    ].join('\n');
    const collect = new Function(source) as (root: unknown) => Array<{ name: string }>;

    const leaf = { name: 'leaf', isMesh: true, children: [] as unknown[], traverse(fn: (n: unknown) => void) { fn(this); } };
    const nestedLeaf = { name: 'nestedLeaf', isMesh: true, children: [] as unknown[], traverse(fn: (n: unknown) => void) { fn(this); } };
    const parentMesh = {
      name: 'parentMesh',
      isMesh: true,
      children: [nestedLeaf],
      traverse(fn: (n: unknown) => void) {
        fn(this);
        nestedLeaf.traverse(fn);
      }
    };
    const root = {
      name: 'root',
      isMesh: false,
      children: [leaf, parentMesh],
      traverse(fn: (n: unknown) => void) {
        fn(this);
        leaf.traverse(fn);
        parentMesh.traverse(fn);
      }
    };

    const meshes = collect(root).map((mesh) => mesh.name);
    assert.deepStrictEqual(meshes, ['leaf', 'nestedLeaf']);
  });

  it('moves nested meshes in world space through the parent transform', () => {
    const script = inlineScripts(getViewportHtml({ features: { studioAuthoringTools: true } }))[1];
    const THREE = {
      Vector3: function Vector3(this: { x: number; y: number; z: number; clone: () => unknown; copy: (other: { x: number; y: number; z: number }) => unknown }, x = 0, y = 0, z = 0) {
        this.x = x;
        this.y = y;
        this.z = z;
        this.clone = function () {
          return makeVec3(this.x, this.y, this.z);
        };
        this.copy = function (other: { x: number; y: number; z: number }) {
          this.x = other.x;
          this.y = other.y;
          this.z = other.z;
          return this;
        };
      }
    };
    const parent = {
      updateMatrixWorld() {},
      worldToLocal(world: { x: number; y: number; z: number }) {
        world.y -= 2;
        return world;
      }
    };
    const mesh = {
      parent,
      position: makeVec3(0, 0.4, 0),
      updateMatrixWorld() {},
      getWorldPosition(target: { x: number; y: number; z: number }) {
        target.x = this.position.x;
        target.y = this.position.y + 2;
        target.z = this.position.z;
        return target;
      }
    };
    const move = new Function(
      'THREE',
      extractFunction(script, 'getMeshWorldPosition') +
        extractFunction(script, 'setMeshWorldPosition') +
        extractFunction(script, 'moveMeshWorld') +
        'return moveMeshWorld;'
    )(THREE) as (target: unknown, dx: number, dy: number, dz: number) => void;
    move(mesh, 0, -0.5, 0);
    assert.ok(Math.abs(mesh.position.y - (-0.1)) < 1e-9, `expected local y -0.1 after world move, got ${mesh.position.y}`);
  });

  it('does not enable studioAuthoringTools in IDE, web, plugin, or default HTML callers', () => {
    const callers = [
      path.join(REPO_ROOT, 'src', 'panels', 'ViewportPanel.ts'),
      path.join(REPO_ROOT, 'scripts', 'build-web.js'),
      path.join(REPO_ROOT, 'src', 'server', 'agentHub.ts'),
      path.join(REPO_ROOT, 'src', 'engine', 'viewportHtml.ts')
    ];
    for (const file of callers) {
      const text = fs.readFileSync(file, 'utf8');
      assert.ok(!text.includes('studioAuthoringTools: true'), `${path.relative(REPO_ROOT, file)} must not force the flag on`);
    }
    const panel = fs.readFileSync(path.join(REPO_ROOT, 'src', 'panels', 'ViewportPanel.ts'), 'utf8');
    const web = fs.readFileSync(path.join(REPO_ROOT, 'scripts', 'build-web.js'), 'utf8');
    const hub = fs.readFileSync(path.join(REPO_ROOT, 'src', 'server', 'agentHub.ts'), 'utf8');
    assert.ok(panel.includes('getViewportHtml()'));
    assert.ok(web.includes('getViewportHtml()'));
    assert.ok(hub.includes('TESSELFORGE_VIEWPORT_HTML'));
  });
});
