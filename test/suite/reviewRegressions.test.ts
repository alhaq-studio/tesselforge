/**
 * Regression coverage for STL/PLY viewport loading, absolute input paths,
 * Draco-compressed glTF input, and the local pipeline's generation type.
 */
import { describe, it, before, after } from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { handleMcpJsonRpc } = require('../../dist/server/agentHub.js');
const { resolveInputAssetPath } = require('../../dist/server/assetUtils.js');
const { ProjectContextManager } = require('../../dist/pipeline/ProjectContextManager.js');
const { TESSELFORGE_VIEWPORT_HTML } = require('../../dist/engine/viewportHtml.js');

type Json = Record<string, any>;

let root: string;
let assetsDir: string;
let deps: Json;
let seq = 1;

async function call(name: string, args: Json): Promise<Json> {
  const resp = await handleMcpJsonRpc(
    { jsonrpc: '2.0', id: seq++, method: 'tools/call', params: { name, arguments: args } },
    deps
  );
  if (resp.error) throw new Error(resp.error.message);
  const text = resp.result.content[0].text;
  if (resp.result.isError) throw new Error(text);
  return resp.result.structuredContent || JSON.parse(text);
}

function readGlb(buf: Buffer): { json: Json; bin: Buffer } {
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen;
  return { json, bin: buf.subarray(binStart + 8, binStart + 8 + buf.readUInt32LE(binStart)) };
}

function writeGlb(json: Json, bin: Buffer): Buffer {
  let text = JSON.stringify(json);
  text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4);
  const jsonBuf = Buffer.from(text);
  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + jsonBuf.length + bin.length, 8);
  header.writeUInt32LE(jsonBuf.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(bin.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jsonBuf, binHeader, bin]);
}

async function makeBox(id: string, size: number): Promise<string> {
  await call('tesselforge_build_part', { partId: id, primitive: 'box', width: size, height: size, depth: size });
  await call('tesselforge_merge', { outId: id, solidIds: [id] });
  return path.join(assetsDir, `${id}.glb`);
}

function near(actual: number, expected: number, tol = 0.01) {
  assert.ok(Math.abs(actual - expected) <= tol, `expected ~${expected}, got ${actual}`);
}

// Runs the viewport's real loader functions against the real bundled Three.js.
function makeViewportHarness() {
  const scripts = [...TESSELFORGE_VIEWPORT_HTML.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  assert.strictEqual(scripts.length, 2);
  const app = scripts[1];
  const start = app.indexOf('function inlineGlbTextures');
  const end = app.indexOf("fileEl.addEventListener('change'");
  assert.ok(start >= 0 && end > start, 'viewport loader section not found');

  class FakeFileReader {
    result: ArrayBuffer | null = null;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    readAsArrayBuffer(file: Blob) {
      file.arrayBuffer().then((buf) => {
        // Loaders check instanceof ArrayBuffer, so copy into the vm realm.
        const copy = new (vm.runInContext('Uint8Array', ctx))(buf.byteLength);
        copy.set(new Uint8Array(buf));
        this.result = copy.buffer;
        this.onload?.();
      });
    }
  }

  const statsEl = { textContent: '' };
  let loaded: any = null;
  const ctx: Json = {
    console, setTimeout, clearTimeout, setInterval, clearInterval, queueMicrotask,
    TextDecoder, TextEncoder, atob, btoa, performance, URL, Blob, WebAssembly,
    FileReader: FakeFileReader,
    statsEl,
    setActiveModel(obj: any, label: string) {
      loaded = obj;
      statsEl.textContent = '[OK] ' + label;
    }
  };
  ctx.window = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  vm.runInContext(scripts[0], ctx);
  vm.runInContext(
    'function decodeBase64ToBytes(b64) { var s = atob(b64); var b = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }\n' +
      app.slice(start, end),
    ctx
  );

  return async (name: string, data: Buffer | string) => {
    loaded = null;
    statsEl.textContent = '';
    ctx.loadModelFile(new File([data], name));
    for (let i = 0; i < 500 && !/^\[(OK|ERROR|WARNING)\]/.test(statsEl.textContent); i++) {
      await new Promise((r) => setTimeout(r, 10));
    }
    return { status: statsEl.textContent, object: loaded };
  };
}

before(async () => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tf-regress-')));
  assetsDir = path.join(root, '3d-assets');
  fs.mkdirSync(assetsDir);
  deps = {
    assetsDir,
    baseUrl: 'http://127.0.0.1:0',
    projectManager: new ProjectContextManager(assetsDir),
    getGeminiKey: () => '',
    getHuggingFaceToken: () => ''
  };
  await makeBox('big', 2);
  await makeBox('small', 1);
  await call('tesselforge_optimize_3d', { inputPath: 'big.glb', outputPath: 'big-draco.glb', draco: true });
});

after(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

describe('Viewport STL, PLY, and Draco loading', () => {
  let load: Awaited<ReturnType<typeof makeViewportHarness>>;
  before(() => {
    load = makeViewportHarness();
  });

  it('renders STL and PLY files accepted by tesselforge_open_file', async () => {
    for (const format of ['stl', 'ply']) {
      const opened = await call('tesselforge_open_file', {
        file: { name: `part.${format}`, resourceUri: `antigravity-file://token/part.${format}` }
      });
      assert.ok(opened.file, `open_file should accept .${format}`);
      await call('tesselforge_export_3d', { inputPath: 'big.glb', format, outputPath: `part.${format}` });
      const res = await load(`part.${format}`, fs.readFileSync(path.join(assetsDir, `part.${format}`)));
      assert.match(res.status, /^\[OK\]/);
      assert.ok(res.object.isMesh);
      assert.ok(res.object.geometry.getAttribute('normal'));
    }
  });

  it('renders ASCII STL and point-cloud PLY, and reports empty input', async () => {
    const stl = 'solid t\nfacet normal 0 0 0\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid t\n';
    const stlRes = await load('tri.STL', stl);
    assert.match(stlRes.status, /^\[OK\]/);
    assert.strictEqual(stlRes.object.geometry.getAttribute('normal').getZ(0), 1);

    const header = 'ply\nformat ascii 1.0\nelement vertex 2\nproperty float x\nproperty float y\nproperty float z\nend_header\n';
    const points = await load('cloud.ply', header + '0 0 0\n1 1 1\n');
    assert.match(points.status, /^\[OK\]/);
    assert.ok(points.object.isPoints);

    const empty = await load('empty.stl', 'solid t\nendsolid t\n');
    assert.match(empty.status, /^\[ERROR\] STL parse failed/);
  });

  it('offers STL and PLY in the file picker', () => {
    assert.ok(TESSELFORGE_VIEWPORT_HTML.includes('accept=".glb,.gltf,.obj,.stl,.ply,.urdf"'));
  });

  it('renders Draco-compressed GLB', async () => {
    const res = await load('big-draco.glb', fs.readFileSync(path.join(assetsDir, 'big-draco.glb')));
    assert.match(res.status, /^\[OK\]/);
    let triangles = 0;
    res.object.traverse((c: any) => {
      if (c.isMesh) triangles += c.geometry.index.count / 3;
    });
    assert.strictEqual(triangles, 12);
  });
});

describe('Absolute input path resolution', () => {
  let external: string;
  before(() => {
    fs.mkdirSync(path.join(root, 'outside'));
    external = path.join(root, 'outside', 'model.glb');
    fs.copyFileSync(path.join(assetsDir, 'big.glb'), external);
    const collision = path.join(assetsDir, external);
    fs.mkdirSync(path.dirname(collision), { recursive: true });
    fs.copyFileSync(path.join(assetsDir, 'small.glb'), collision);
  });

  it('uses the external file for export, measure, simulate, and preview', async () => {
    await call('tesselforge_export_3d', { inputPath: external, format: 'glb', outputPath: 'copy.glb' });
    assert.ok(fs.readFileSync(path.join(assetsDir, 'copy.glb')).equals(fs.readFileSync(external)));

    const measured = await call('tesselforge_measure_and_check', { filePath: external });
    near(measured.parts[0].volume, 8);

    const sim = await call('tesselforge_simulate', { filePath: external, steps: 180, groundY: 0 });
    near(sim.finalBodies[0].position[1], 1, 0.05);

    const preview = await call('tesselforge_preview_3d', { filePath: 'file://' + external });
    assert.strictEqual(preview.resolvedPath, external);
  });

  it('still resolves relative paths and absolute paths inside the assets directory', async () => {
    const inside = path.join(assetsDir, 'small.glb');
    for (const filePath of ['small.glb', '3d-assets/small.glb', inside, '/small.glb']) {
      assert.strictEqual(resolveInputAssetPath(assetsDir, filePath, ['.glb']), inside, filePath);
      const measured = await call('tesselforge_measure_and_check', { filePath });
      near(measured.parts[0].volume, 1);
    }
    fs.writeFileSync(path.join(assetsDir, 'scene.json'), '{}');
    const json = path.join(assetsDir, 'scene.json');
    assert.strictEqual(resolveInputAssetPath(assetsDir, json, ['.glb']), json);
  });

  it('keeps traversal, hidden-file, symlink, and extension checks', async () => {
    assert.strictEqual(resolveInputAssetPath(assetsDir, '../outside/model.glb', null), null);
    assert.strictEqual(resolveInputAssetPath(assetsDir, 'big.glb\0', null), null);
    assert.strictEqual(resolveInputAssetPath(assetsDir, external + '\0', null), null);

    const hidden = path.join(assetsDir, '.hidden.glb');
    fs.copyFileSync(external, hidden);
    assert.strictEqual(resolveInputAssetPath(assetsDir, '.hidden.glb', null), null);
    assert.strictEqual(resolveInputAssetPath(assetsDir, hidden, null), null);

    const link = path.join(assetsDir, 'escape.glb');
    fs.symlinkSync(external, link);
    assert.strictEqual(resolveInputAssetPath(assetsDir, 'escape.glb', null), null);
    assert.strictEqual(resolveInputAssetPath(assetsDir, link, null), null);

    const txt = path.join(root, 'outside', 'notes.txt');
    fs.writeFileSync(txt, 'x');
    await assert.rejects(call('tesselforge_measure_and_check', { filePath: txt }), /not found/);
    await assert.rejects(call('tesselforge_export_3d', { inputPath: '../outside/model.glb', format: 'glb' }), /not found/);
  });
});

describe('Draco-compressed glTF input', () => {
  it('measures, simulates, and converts Draco GLB', async () => {
    const { json } = readGlb(fs.readFileSync(path.join(assetsDir, 'big-draco.glb')));
    assert.ok(json.extensionsUsed.includes('KHR_draco_mesh_compression'));

    const measured = await call('tesselforge_measure_and_check', { filePath: 'big-draco.glb' });
    assert.strictEqual(measured.parts[0].triangleCount, 12);
    near(measured.parts[0].volume, 8);

    const sim = await call('tesselforge_simulate', { filePath: 'big-draco.glb', steps: 180, groundY: 0 });
    near(sim.finalBodies[0].position[1], 1, 0.05);

    await call('tesselforge_export_3d', { inputPath: 'big-draco.glb', format: 'stl', outputPath: 'from-draco.stl' });
    assert.strictEqual(fs.readFileSync(path.join(assetsDir, 'from-draco.stl')).readUInt32LE(80), 12);
  });

  it('decodes Draco in .gltf and applies node transforms', async () => {
    const { json, bin } = readGlb(fs.readFileSync(path.join(assetsDir, 'big-draco.glb')));
    json.buffers[0].uri = 'data:application/octet-stream;base64,' + bin.toString('base64');
    json.nodes[0].translation = [10, 0, 0];
    fs.writeFileSync(path.join(assetsDir, 'moved.gltf'), JSON.stringify(json));
    const measured = await call('tesselforge_measure_and_check', { filePath: 'moved.gltf' });
    near(measured.parts[0].centerOfMass[0], 10);
  });

  it('rejects corrupt Draco payloads explicitly', async () => {
    const { json, bin } = readGlb(fs.readFileSync(path.join(assetsDir, 'big-draco.glb')));
    fs.writeFileSync(path.join(assetsDir, 'corrupt.glb'), writeGlb(json, Buffer.alloc(bin.length)));
    await assert.rejects(call('tesselforge_measure_and_check', { filePath: 'corrupt.glb' }), /Draco/);
  });
});

describe('Local pipeline generation type', () => {
  it('records local output as a world when generationType is omitted or defaulted', async () => {
    for (const extra of [{}, { generationType: 'model' }]) {
      const res = await call('tesselforge_generate_3d', { prompt: 'desert dunes', pipeline: 'local', worldSize: 10, ...extra });
      assert.strictEqual(res.generationType, 'world');
      const project = deps.projectManager.getProject(res.projectId);
      assert.strictEqual(project.mode, 'world');
      assert.strictEqual(project.history[project.history.length - 1].generationType, 'world');
    }
  });
});
