/**
 * Coverage for IDE viewport loading, the preview command, the default model,
 * and Attach to Chat.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { vscode as mock, MockUri } from '../mocks/vscode.ts';

const vscode: any = mock;
const require = createRequire(import.meta.url);
const Module = require('node:module');
const origLoad = Module._load;
Module._load = function (request: string) {
  if (request === 'vscode') return vscode;
  return origLoad.apply(this, arguments);
};
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const { ConfigManager } = require('../../dist/config/ConfigManager.js');
const { AssetStorage } = require('../../dist/storage/AssetStorage.js');
const { ViewportPanel } = require('../../dist/panels/ViewportPanel.js');
const { executePreviewAsset } = require('../../dist/commands/PreviewAssetCommand.js');
const { getUserAssetsDir } = require('../../dist/mcp/assetsLocation.js');
const { TESSELFORGE_VIEWPORT_HTML } = require('../../dist/engine/viewportHtml.js');

const enc = (s: string) => new TextEncoder().encode(s);
const extUri = MockUri.file('/mock/extension');
const defaultUri = MockUri.joinPath(extUri, 'media', 'default-assets', 'laptop_15in_pro.glb');
let config: any;
let storage: any;
let tmp: string;
const savedEnv = { ...process.env };

async function send(panel: any, msg: any) {
  panel.panel.webview.simulateMessageFromWebview(msg);
  await new Promise((r) => setTimeout(r, 20));
  return panel.panel.webview.messagesSentToWebview;
}
const open = () => ViewportPanel.render(extUri, storage, config);

beforeEach(() => {
  vscode.reset();
  config = new ConfigManager();
  storage = new AssetStorage(config);
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tf-ide-')));
  delete process.env['TESSELFORGE_ASSETS_DIR'];
});
afterEach(() => {
  ViewportPanel.currentPanel?.dispose();
  process.env = { ...savedEnv };
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Manifest', () => {
  it('exposes the preview command and revives restored panels', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
    assert.deepStrictEqual(pkg.activationEvents, [`onWebviewPanel:${ViewportPanel.viewType}`]);
    const find = (menu: string) => pkg.contributes.menus[menu].find((m: any) => m.command === 'tesselforge.previewAsset');
    assert.strictEqual(find('commandPalette').when, undefined);
    const re = new RegExp(find('explorer/context').when.match(/\/(.*)\/i/)[1], 'i');
    for (const e of ['glb', 'gltf', 'obj', 'stl', 'ply', 'urdf', 'js']) assert.ok(re.test('.' + e), e);
  });
});

describe('Workspace asset loading', () => {
  it('loads mesh and URDF formats and reports unsupported ones', async () => {
    const panel = open();
    for (const e of ['obj', 'stl', 'ply', 'urdf']) {
      await vscode.workspace.fs.writeFile(MockUri.file(`/mock/workspace/3d-assets/a.${e}`), enc('data'));
      const sent = await send(panel, { type: 'loadWorkspaceAsset', filePath: `3d-assets/a.${e}` });
      assert.strictEqual(sent.at(-1).type, 'loadModel');
      assert.strictEqual(sent.at(-1).fileName, `a.${e}`);
    }
    assert.ok((await storage.listAssets()).some((a: any) => a.extension === 'urdf'));
    const sent = await send(panel, { type: 'loadWorkspaceAsset', filePath: '3d-assets/a.usdz' });
    assert.strictEqual(sent.at(-1).type, 'showError');
  });

  it('shows the default model read-only when there are no assets', async () => {
    await vscode.workspace.fs.writeFile(defaultUri, enc('glb'));
    const sent = await send(open(), { type: 'webviewReady' });
    assert.strictEqual(sent.at(-1).fileName, 'laptop_15in_pro.glb');
    await assert.rejects(vscode.workspace.fs.stat(MockUri.file('/mock/workspace/3d-assets')));
    ViewportPanel.currentPanel.dispose();

    vscode.workspace.workspaceFolders = undefined;
    const sent2 = await send(open(), { type: 'webviewReady' });
    assert.strictEqual(sent2.at(-1).fileName, 'laptop_15in_pro.glb');
  });

  it('does not replace a requested model or load over existing assets', async () => {
    await vscode.workspace.fs.writeFile(defaultUri, enc('glb'));
    const panel = open();
    await panel.loadModelFromBuffer(enc('x'), 'mine.glb');
    assert.deepStrictEqual((await send(panel, { type: 'webviewReady' })).filter((m: any) => m.type === 'loadModel').map((m: any) => m.fileName), ['mine.glb']);
    panel.dispose();
    await vscode.workspace.fs.writeFile(MockUri.file('/mock/workspace/3d-assets/b.glb'), enc('x'));
    assert.ok(!(await send(open(), { type: 'webviewReady' })).some((m: any) => m.type === 'loadModel'));
  });
});

describe('Preview command', () => {
  const ctx = { extensionUri: extUri };

  it('offers all formats and starts in the user assets folder', async () => {
    Object.assign(process.env, { XDG_DATA_HOME: tmp, HOME: tmp, LOCALAPPDATA: tmp });
    const dir = getUserAssetsDir();
    fs.mkdirSync(dir, { recursive: true });
    const orig = vscode.window.showOpenDialog;
    let opts: any;
    vscode.window.showOpenDialog = async (o: any) => { opts = o; return undefined; };
    try {
      await executePreviewAsset(ctx, storage, config);
    } finally {
      vscode.window.showOpenDialog = orig;
    }
    assert.deepStrictEqual(opts.filters['3D Assets'], ['glb', 'gltf', 'obj', 'stl', 'ply', 'urdf', 'js']);
    assert.strictEqual(opts.defaultUri.fsPath, dir);
  });

  it('evaluates .js files', async () => {
    const uri = MockUri.file('/elsewhere/my_lamp.js');
    await vscode.workspace.fs.writeFile(uri, enc('code'));
    await executePreviewAsset(ctx, storage, config, uri);
    assert.deepStrictEqual(ViewportPanel.currentPanel.panel.webview.messagesSentToWebview.at(-1), { type: 'evalProceduralCode', code: 'code', prompt: 'my lamp' });
  });

  it('confines URDF meshes to the opened file folder', async () => {
    const dir = path.join(tmp, 'robot');
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'in.stl'), 'solid');
    fs.writeFileSync(path.join(tmp, 'out.stl'), 'solid');
    const xml = '<robot><mesh filename="in.stl"/><mesh filename="../out.stl"/></robot>';
    const file = path.join(dir, 'r.urdf');
    fs.writeFileSync(file, xml);
    await vscode.workspace.fs.writeFile(MockUri.file(file), enc(xml));
    await executePreviewAsset(ctx, storage, config, MockUri.file(file));
    const msg = ViewportPanel.currentPanel.panel.webview.messagesSentToWebview.at(-1);
    assert.deepStrictEqual(Object.keys(msg.urdfMeshMap), ['in.stl']);
  });
});

describe('Attach to Chat host', () => {
  it('opens chat in VS Code and copies elsewhere', async () => {
    const copied: string[] = [];
    const opened: any[] = [];
    vscode.env.clipboard = { writeText: async (t: string) => { copied.push(t); } };
    vscode.commands.registerCommand('workbench.action.chat.open', (o: any) => { opened.push(o); });
    const panel = open();
    const msg = { type: 'attachToChat', label: 'L', context: 'C' };

    vscode.env.appName = 'Visual Studio Code';
    assert.deepStrictEqual((await send(panel, msg)).at(-1), { type: 'attachToChatResult', ok: true, mode: 'chat' });
    assert.ok(opened[0].query.includes('C') && opened[0].isPartialQuery);

    vscode.env.appName = 'Cursor';
    assert.strictEqual((await send(panel, msg)).at(-1).mode, 'clipboard');
    assert.strictEqual(copied.length, 1);

    vscode.env.clipboard = { writeText: async () => { throw new Error('denied'); } };
    assert.deepStrictEqual((await send(panel, msg)).at(-1), { type: 'attachToChatResult', ok: false, error: 'denied' });
  });
});

describe('Webview host bridge', () => {
  const slice = (a: string, b: string) => {
    const i = TESSELFORGE_VIEWPORT_HTML.indexOf(a);
    const j = TESSELFORGE_VIEWPORT_HTML.indexOf(b, i);
    assert.ok(i >= 0 && j > i, a);
    return TESSELFORGE_VIEWPORT_HTML.slice(i, j);
  };

  function bridge() {
    const posted: any[] = [];
    const loaded: any[] = [];
    let click = () => {};
    const button = { addEventListener: (_: string, fn: () => void) => { click = fn; }, classList: { add() {}, remove() {} }, style: {} };
    const ctx: any = {
      isVsCodeHost: true, atob, File, activeUrdfMeshMap: null,
      statsEl: { textContent: '' }, modelSel: { value: 'asset:old.glb' }, btnDeleteEl: {}, modelMeta: { textContent: 'm.glb (1 KB)' },
      postToVsCodeHost: (m: any) => posted.push(m),
      syncDropdownSelection() {},
      getViewportState: () => ({}),
      document: { getElementById: (id: string) => (id === 'btnAttachChat' ? button : null) }
    };
    ctx.loadModelFile = (f: File) => loaded.push({ name: f.name, map: vm.runInContext('activeUrdfMeshMap', ctx) });
    vm.createContext(ctx);
    vm.runInContext(
      slice('function decodeBase64ToBytes', 'var btnLiveEl') + slice('var headlessFramesAfterReady', 'function animate()'),
      ctx
    );
    return { ctx, posted, loaded, click: () => click() };
  }

  it('passes the URDF mesh map and clears it for other files', () => {
    const { ctx, loaded } = bridge();
    const map = { 'a.stl': { base64: 'AA==' } };
    ctx.handleVsCodeHostMessage({ type: 'loadModel', glbBase64: 'AAAA', fileName: 'r.urdf', urdfMeshMap: map });
    ctx.handleVsCodeHostMessage({ type: 'loadModel', glbBase64: 'AAAA', fileName: 'm.glb' });
    assert.strictEqual(loaded[0].map, map);
    assert.strictEqual(loaded[1].map, null);
    assert.strictEqual(ctx.modelSel.value, '');
  });

  it('reports Attach to Chat success only after acknowledgement', () => {
    const { ctx, posted, click } = bridge();
    ctx.modelSel.value = '';
    click();
    assert.strictEqual(posted[0].type, 'attachToChat');
    assert.strictEqual(JSON.parse(posted[0].context).model, 'm.glb');
    assert.match(ctx.statsEl.textContent, /^\[INFO\]/);
    ctx.handleVsCodeHostMessage({ type: 'attachToChatResult', ok: true, mode: 'clipboard' });
    assert.match(ctx.statsEl.textContent, /^\[OK\].*clipboard/);
    ctx.handleVsCodeHostMessage({ type: 'attachToChatResult', ok: false, error: 'no' });
    assert.match(ctx.statsEl.textContent, /^\[WARNING\]/);
  });
});
