/**
 * Coverage for stdio-mode behavior: assets folder resolution, lazy creation,
 * resolvedPath reuse, preview, saved Gemini output, and conversion formats.
 */
import { describe, it, before, after } from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { handleMcpJsonRpc } = require('../../dist/server/agentHub.js');
const { resolveConfinedAssetPath } = require('../../dist/server/assetUtils.js');
const { ProjectContextManager } = require('../../dist/pipeline/ProjectContextManager.js');
const { getUserAssetsDir, resolveStdioAssetsDir } = require('../../dist/mcp/assetsLocation.js');
const { MCP_CONVERSION_FORMATS, ALL_MCP_EXPORT_FORMATS } = require('../../dist/mcp/tools.js');

type Json = Record<string, any>;
let root: string;
let assetsDir: string;
let deps: Json;

function makeDeps(extra: Json = {}): Json {
  return {
    assetsDir,
    baseUrl: '',
    stdioMode: true,
    projectManager: new ProjectContextManager(assetsDir),
    getGeminiKey: () => '',
    getHuggingFaceToken: () => '',
    ...extra
  };
}

async function call(name: string, args: Json = {}, d: Json = deps): Promise<Json> {
  const resp = await handleMcpJsonRpc({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, d);
  if (resp.error) throw new Error(resp.error.message);
  return resp.result.structuredContent;
}

function runServer(cwd: string, calls: Array<[string, Json]>, env: Json = {}): Json[] {
  const clean = { ...process.env };
  for (const k of ['TESSELFORGE_ASSETS_DIR', 'TESSELFORGE_WORKSPACE', 'TESSELFORGE_URL', 'GEMINI_API_KEY', 'HUGGINGFACE_TOKEN']) delete clean[k];
  const input = calls.map(([name, args], i) => JSON.stringify({ jsonrpc: '2.0', id: i + 1, method: 'tools/call', params: { name, arguments: args } })).join('\n') + '\n';
  const run = spawnSync(process.execPath, [path.join(REPO, 'dist', 'mcp', 'McpStdioServer.js')], { cwd, input, env: { ...clean, ...env }, encoding: 'utf8', timeout: 60000 });
  assert.strictEqual(run.status, 0, run.stderr);
  return run.stdout.trim().split('\n').map((l) => JSON.parse(l));
}

before(async () => {
  delete process.env['TESSELFORGE_ASSETS_DIR'];
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tf-stdio-')));
  assetsDir = path.join(root, 'custom-assets');
  fs.mkdirSync(assetsDir);
  deps = makeDeps();
  await call('tesselforge_build_part', { partId: 'cube', primitive: 'box', width: 1, height: 1, depth: 1 });
  await call('tesselforge_merge', { outId: 'cube_asm', solidIds: ['cube'] });
});

after(() => fs.rmSync(root, { recursive: true, force: true }));

describe('Assets folder resolution', () => {
  it('follows the documented order', () => {
    const plugin = path.join(root, 'plugin');
    const serverDir = path.join(plugin, 'runtime', 'dist', 'mcp');
    fs.mkdirSync(serverDir, { recursive: true });
    const base = { serverDir, cwd: plugin, platform: 'linux', homeDir: '/home/u' };
    const user = '/home/u/.local/share/tesselforge/3d-assets';
    assert.strictEqual(resolveStdioAssetsDir({ ...base, env: { TESSELFORGE_ASSETS_DIR: '/a', TESSELFORGE_WORKSPACE: '/w' } }), '/a');
    assert.strictEqual(resolveStdioAssetsDir({ ...base, env: { TESSELFORGE_WORKSPACE: '/w' } }), '/w/3d-assets');
    assert.strictEqual(resolveStdioAssetsDir({ ...base, env: {} }), user);
    assert.strictEqual(resolveStdioAssetsDir({ ...base, env: {}, cwd: root }), path.join(root, '3d-assets'));
    assert.strictEqual(resolveStdioAssetsDir({ ...base, env: {}, serverDir: path.join(plugin, 'dist', 'mcp') }), path.join(plugin, '3d-assets'));
    if (process.platform !== 'win32') {
      const link = path.join(root, 'plugin-link');
      fs.symlinkSync(plugin, link);
      assert.strictEqual(resolveStdioAssetsDir({ ...base, env: {}, cwd: link }), user);
    }
  });

  it('picks a per-platform user folder', () => {
    assert.strictEqual(getUserAssetsDir({ env: { XDG_DATA_HOME: '/x' }, platform: 'linux', homeDir: '/h' }), '/x/tesselforge/3d-assets');
    assert.strictEqual(getUserAssetsDir({ env: {}, platform: 'darwin', homeDir: '/h' }), '/h/Library/Application Support/tesselforge/3d-assets');
    assert.strictEqual(getUserAssetsDir({ env: { LOCALAPPDATA: 'C:\\L' }, platform: 'win32', homeDir: 'C:\\h' }), 'C:\\L\\tesselforge\\3d-assets');
  });

  it('creates and seeds the folder only on the first write', () => {
    const cwd = fs.mkdtempSync(path.join(root, 'ws-'));
    const dir = path.join(cwd, '3d-assets');
    const reads = runServer(cwd, [
      ['tesselforge_status', { verbose: true }],
      ['tesselforge_list_assets', {}],
      ['tesselforge_project_context', { action: 'get' }],
      ['tesselforge_preview_3d', {}],
      ['tesselforge_generate_3d', { prompt: 'a chair', pipeline: 'gemini' }]
    ]);
    assert.strictEqual(reads[0].result.structuredContent.assetsDir, dir);
    assert.strictEqual(reads[1].result.structuredContent.count, 0);
    assert.ok(reads[4].error);
    assert.ok(!fs.existsSync(dir));

    const [merged] = runServer(cwd, [
      ['tesselforge_build_part', { partId: 'p', primitive: 'box' }],
      ['tesselforge_merge', { outId: 'm', solidIds: ['p'] }]
    ]).slice(1);
    assert.strictEqual(merged.result.structuredContent.resolvedPath, path.join(dir, 'm.glb'));
    assert.ok(fs.existsSync(path.join(dir, 'laptop_15in_pro.glb')));
    assert.ok(fs.existsSync(path.join(dir, '.defaults-seeded')));
  });

  it('creates the folder for every kind of first write', () => {
    const ext = path.join(assetsDir, 'cube_asm.glb');
    const writers: Array<[string, Json]> = [
      ['tesselforge_generate_3d', { prompt: 'dunes', pipeline: 'local', worldSize: 10 }],
      ['tesselforge_export_3d', { inputPath: ext, format: 'stl' }],
      ['tesselforge_project_context', { action: 'create', name: 'x' }]
    ];
    writers.forEach((w, i) => {
      const dir = path.join(root, `lazy-${i}`);
      const [res] = runServer(root, [w], { TESSELFORGE_ASSETS_DIR: dir });
      assert.ok(res.result, JSON.stringify(res.error));
      assert.ok(fs.existsSync(path.join(dir, '.defaults-seeded')), w[0]);
    });
  });
});

describe('resolvedPath reuse', () => {
  it('optimizes a merge result into a sibling file', async () => {
    const merged = await call('tesselforge_merge', { outId: 'table', solidIds: ['cube'] });
    assert.strictEqual(merged.resolvedPath, path.join(assetsDir, 'table.glb'));
    const out = path.join(path.dirname(merged.resolvedPath), 'table-opt.glb');
    const opt = await call('tesselforge_optimize_3d', { inputPath: merged.resolvedPath, outputPath: out, textureFormat: 'webp' });
    assert.strictEqual(opt.resolvedPath, out);
    assert.ok(fs.existsSync(out));
    assert.strictEqual(opt.texturesProcessed, 0);
    assert.match(opt.warning, /textureFormat/);
    const plain = await call('tesselforge_optimize_3d', { inputPath: 'table.glb', outputPath: 'rel-opt.glb' });
    assert.strictEqual(plain.warning, undefined);
  });

  it('adds resolvedPath to generate and export only in stdio mode', async () => {
    const world = await call('tesselforge_generate_3d', { prompt: 'dunes', pipeline: 'local', worldSize: 10 });
    assert.ok(fs.existsSync(world.resolvedPath));
    const exp = await call('tesselforge_export_3d', { inputPath: 'cube_asm.glb', format: 'stl' });
    assert.strictEqual(exp.resolvedPath, path.join(assetsDir, 'cube_asm.stl'));
    const web = await call('tesselforge_export_3d', { inputPath: 'cube_asm.glb', format: 'stl' }, makeDeps({ stdioMode: false }));
    assert.strictEqual(web.resolvedPath, undefined);
  });

  it('rejects paths outside the folder and dotfiles', async () => {
    const outside = path.join(root, 'outside.glb');
    fs.copyFileSync(path.join(assetsDir, 'cube_asm.glb'), outside);
    const hidden = path.join(assetsDir, '.hidden.glb');
    fs.copyFileSync(outside, hidden);
    for (const bad of [outside, hidden, '.hidden.glb', '../outside.glb', path.join(assetsDir, '..', 'outside.glb'), assetsDir]) {
      assert.strictEqual(resolveConfinedAssetPath(assetsDir, bad), null, bad);
      await assert.rejects(call('tesselforge_optimize_3d', { inputPath: bad }), /not found/);
      await assert.rejects(call('tesselforge_optimize_3d', { inputPath: 'cube_asm.glb', outputPath: bad }), /Invalid outputPath/);
      await assert.rejects(call('tesselforge_refine_3d', { prompt: 'x', assetPath: bad }), /not found/);
    }
  });

  it('rejects new nested paths beneath a symlink that leaves the folder', { skip: process.platform === 'win32' }, async () => {
    const outsideDir = fs.mkdtempSync(path.join(root, 'escape-'));
    fs.symlinkSync(outsideDir, path.join(assetsDir, 'link'));
    fs.symlinkSync(path.join(outsideDir, 'gone'), path.join(assetsDir, 'dangling'));
    for (const bad of ['link/newdir/a.glb', 'link/newdir/deeper/a.glb', path.join(assetsDir, 'link/newdir/a.glb'), 'dangling/newdir/a.glb']) {
      assert.strictEqual(resolveConfinedAssetPath(assetsDir, bad), null, bad);
      await assert.rejects(call('tesselforge_optimize_3d', { inputPath: 'cube_asm.glb', outputPath: bad }), /Invalid outputPath/);
    }
    assert.deepStrictEqual(fs.readdirSync(outsideDir), []);
    assert.strictEqual(resolveConfinedAssetPath(assetsDir, 'fresh/nested/a.glb'), path.join(assetsDir, 'fresh/nested/a.glb'));
  });
});

describe('Preview', () => {
  it('omits the URL in stdio mode and hints at rendering', async () => {
    const empty = await call('tesselforge_preview_3d');
    assert.strictEqual(empty.success, true);
    assert.strictEqual(empty.previewUrl, undefined);
    const glb = await call('tesselforge_preview_3d', { filePath: 'cube_asm.glb' });
    assert.strictEqual(glb.previewUrl, undefined);
    assert.ok(glb.inlineBytesBase64);
    assert.match(glb.hint, /tesselforge_render_png/);
    const stl = await call('tesselforge_preview_3d', { filePath: 'cube_asm.stl' });
    assert.ok(stl.resolvedPath);
    assert.strictEqual(stl.hint, undefined);
    await assert.rejects(call('tesselforge_preview_3d', { filePath: 'missing.glb' }), /not found/);
    const withUrl = await call('tesselforge_preview_3d', { filePath: 'cube_asm.glb' }, makeDeps({ baseUrl: 'http://h' }));
    assert.strictEqual(withUrl.previewUrl, 'http://h/?asset=cube_asm.glb');
  });

  it('keeps web responses unchanged', async () => {
    const web = makeDeps({ stdioMode: undefined, baseUrl: 'http://h' });
    const glb = await call('tesselforge_preview_3d', { filePath: 'cube_asm.glb' }, web);
    assert.strictEqual(glb.previewUrl, 'http://h/?asset=cube_asm.glb');
    assert.strictEqual(glb.hint, undefined);
    const missing = await call('tesselforge_preview_3d', { filePath: 'missing.glb' }, web);
    assert.strictEqual(missing.success, true);
    assert.strictEqual(missing.previewUrl, 'http://h');
  });
});

describe('Saved Gemini output', () => {
  const realFetch = globalThis.fetch;
  const requests: string[] = [];
  let reply = '';
  let ai: Json;
  const script = (tag: string) => `function createModel(THREE) { var g = new THREE.Group(); g.name = '${tag}'; return g; }`;

  before(() => {
    ai = makeDeps({ getGeminiKey: () => 'test-key' });
    globalThis.fetch = (async (_url: any, init: any) => {
      requests.push(String(init?.body));
      const body = { candidates: [{ content: { role: 'model', parts: [{ text: '```javascript\n' + reply + '\n```' }] }, finishReason: 'STOP' }] };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as any;
  });
  after(() => {
    globalThis.fetch = realFetch;
  });

  it('saves generated code and refines it from resolvedPath', async () => {
    reply = script('first_marker');
    const gen = await call('tesselforge_generate_3d', { prompt: 'Brass Lamp', pipeline: 'gemini' }, ai);
    assert.strictEqual(gen.savedFileName, 'Brass_Lamp.js');
    assert.strictEqual(fs.readFileSync(gen.resolvedPath, 'utf8'), gen.code);

    reply = script('second_marker');
    const again = await call('tesselforge_generate_3d', { prompt: 'Brass Lamp', pipeline: 'gemini' }, ai);
    assert.strictEqual(again.savedFileName, 'Brass_Lamp_2.js');

    reply = script('refined_marker');
    const ref = await call('tesselforge_refine_3d', { prompt: 'taller', assetPath: gen.resolvedPath }, ai);
    assert.ok(requests[requests.length - 1].includes("EXISTING 3D SCRIPT:\\n```javascript\\n" + gen.code.slice(0, 20)));
    assert.ok(requests[requests.length - 1].split('EXISTING 3D SCRIPT')[1].includes('first_marker'));
    assert.strictEqual(ref.savedFileName, 'Brass_Lamp_refined.js');
    assert.ok(fs.readFileSync(ref.resolvedPath, 'utf8').includes('refined_marker'));
    assert.ok(fs.readFileSync(gen.resolvedPath, 'utf8').includes('first_marker'));

    const named = await call('tesselforge_refine_3d', { prompt: 'taller', assetPath: ref.savedFileName, filename: 'lamp_v3' }, ai);
    assert.strictEqual(named.savedFileName, 'lamp_v3.js');
  });

  it('rejects missing and non-script inputs', async () => {
    await assert.rejects(call('tesselforge_refine_3d', { prompt: 'x', assetPath: 'nope.js' }, ai), /not found/);
    await assert.rejects(call('tesselforge_refine_3d', { prompt: 'x', assetPath: 'cube_asm.glb' }, ai), /\.js procedural script/);
  });
});

describe('Conversion formats', () => {
  it('reports the five conversion formats and keeps the full list', async () => {
    assert.deepStrictEqual(MCP_CONVERSION_FORMATS, ['glb', 'gltf', 'obj', 'stl', 'ply']);
    const info = await call('tesselforge_export_3d', { format: 'tsx' });
    assert.deepStrictEqual(info.supportedFormats, ALL_MCP_EXPORT_FORMATS);
    assert.deepStrictEqual(info.conversionFormats, MCP_CONVERSION_FORMATS);
    await assert.rejects(call('tesselforge_export_3d', { inputPath: 'cube_asm.glb', format: 'usdz' }), /glb, gltf, obj, stl, ply/);
    await assert.rejects(call('tesselforge_export_3d', { inputPath: 'cube_asm.stl', format: 'obj' }), /glb, gltf, obj, stl, ply/);
  });
});
