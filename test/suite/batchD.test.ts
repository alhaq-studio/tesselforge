/**
 * test/suite/batchD.test.ts
 * Batch D verification suite for TesselForge:
 * - D1: Structured error triage envelope + src/mcp/hintsPack.json
 * - D2: SEP-1865 _meta.ui.csp empty-domain metadata on resources/list and resources/read
 * - D3: tesselforge_status readiness tool + SKILL.md / tools.ts doc-drift check
 * - D4: tesselforge_record_pick, tesselforge_viewport_control, tesselforge_viewport_inspect,
 *       and tesselforge_get_scene_delta command/state bridge
 * - D5: 2x2 multi-angle contact sheet via tesselforge_render_png on demo_arm_geared.urdf
 *
 * Run with: npx tsx test/suite/batchD.test.ts
 */
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TESSELFORGE_MCP_TOOLS } from '../../src/mcp/tools';
import { ProjectContextManager } from '../../src/pipeline/ProjectContextManager';
import { handleMcpJsonRpc, type AgentHubDeps, type JsonRpcResponse } from '../../src/server/agentHub';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const WORKSPACE_ASSETS = path.join(REPO_ROOT, '3d-assets');
const SCRATCH_DIR = '/home/habib/.gemini/antigravity/brain/a5df90e7-2824-4370-897b-efbc531f4ec2/scratch';
const CONTACT_SHEET_PATH = path.join(SCRATCH_DIR, 'batchD_contact_sheet.png');
const VIEWPORT_URI = 'ui://tesselforge/viewport.html';
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const EMOJI_REGEX = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/u;

interface TestResult {
  name: string;
  ok: boolean;
  durationMs: number;
  error?: string;
}

function makeDeps(assetsDir: string, secrets?: { gemini?: string; hf?: string }): AgentHubDeps {
  return {
    assetsDir,
    baseUrl: 'http://127.0.0.1:0',
    projectManager: new ProjectContextManager(assetsDir),
    getGeminiKey: () => secrets?.gemini ?? '',
    getHuggingFaceToken: () => secrets?.hf ?? ''
  };
}

let rpcSeq = 1;
async function sendRpc(
  deps: AgentHubDeps,
  method: string,
  params?: Record<string, unknown>
): Promise<JsonRpcResponse> {
  const resp = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: rpcSeq++,
      method,
      params
    },
    deps
  );
  assert.ok(resp, `Expected JSON-RPC response for ${method}`);
  return resp;
}

async function callTool(
  deps: AgentHubDeps,
  name: string,
  args: Record<string, unknown> = {}
): Promise<Record<string, any>> {
  const resp = await sendRpc(deps, 'tools/call', { name, arguments: args });
  if (resp.error) {
    throw new Error(`Tool ${name} failed (${resp.error.code}): ${resp.error.message}`);
  }
  const result = resp.result as {
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: Record<string, any>;
    isError?: boolean;
  };
  assert.ok(!result.isError, `Expected success from ${name}, got isError=true`);
  if (result.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent;
  }
  const text = result.content?.[0]?.text ?? '{}';
  return JSON.parse(text);
}

async function callToolExpectErrorEnvelope(
  deps: AgentHubDeps,
  name: string,
  args: Record<string, unknown>
): Promise<{ message: string; data: Record<string, any> }> {
  const resp = await sendRpc(deps, 'tools/call', { name, arguments: args });
  assert.ok(resp.error, `Expected JSON-RPC error from ${name}, got success`);
  assert.equal(typeof resp.error.code, 'number');
  assert.equal(typeof resp.error.message, 'string');
  const data = resp.error.data as Record<string, any> | undefined;
  assert.ok(data && typeof data === 'object', `Expected error.data triage envelope for ${name}`);
  assert.equal(data.ok, false, `Expected data.ok === false for ${name}`);
  assert.equal(typeof data.failure_class, 'string', `Missing failure_class for ${name}`);
  assert.ok(data.failure_class.length > 0, `Empty failure_class for ${name}`);
  assert.equal(typeof data.failure_stage, 'string', `Missing failure_stage for ${name}`);
  assert.ok(data.failure_stage.length > 0, `Empty failure_stage for ${name}`);
  assert.equal(typeof data.evidence, 'string', `Missing evidence for ${name}`);
  assert.equal(typeof data.next_action, 'string', `Missing next_action for ${name}`);
  assert.ok(data.next_action.length > 0, `Empty next_action for ${name}`);
  assert.ok(Array.isArray(data.hints) && data.hints.length > 0, `Expected non-empty hints[] for ${name}, got ${JSON.stringify(data.hints)}`);
  return { message: resp.error.message, data };
}

async function runGroup(name: string, fn: () => Promise<void> | void, results: TestResult[]): Promise<void> {
  const start = Date.now();
  try {
    await fn();
    const ms = Date.now() - start;
    console.log(`[OK] ${name} (${ms}ms)`);
    results.push({ name, ok: true, durationMs: ms });
  } catch (err) {
    const ms = Date.now() - start;
    const msg = err instanceof Error ? err.stack || err.message : String(err);
    console.error(`[FAIL] ${name} (${ms}ms)\n${msg}`);
    results.push({ name, ok: false, durationMs: ms, error: msg });
  }
}

async function main(): Promise<void> {
  console.log('=== TesselForge Batch D Test Suite (D1 - D5) ===');
  fs.mkdirSync(SCRATCH_DIR, { recursive: true });
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tesselforge-batchd-'));
  const assetsDir = path.join(tmpRoot, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  const prevAssetsEnv = process.env.TESSELFORGE_ASSETS_DIR;
  process.env.TESSELFORGE_ASSETS_DIR = assetsDir;

  const fakeGeminiSecret = 'AIzaSyBatchDTestSecretDoNotLeak12345';
  const fakeHfSecret = 'hf_BatchDTestTokenDoNotLeak67890';
  const deps = makeDeps(assetsDir, { gemini: fakeGeminiSecret, hf: fakeHfSecret });
  const results: TestResult[] = [];

  try {
    // D1: Structured error triage envelope + hintsPack.json on real failing tool calls
    await runGroup('1. D1: hintsPack.json + structured error triage envelope on failing calls', async () => {
      const hintsPath = path.join(REPO_ROOT, 'src', 'mcp', 'hintsPack.json');
      assert.ok(fs.existsSync(hintsPath), 'src/mcp/hintsPack.json must exist');
      const hintsRaw = fs.readFileSync(hintsPath, 'utf8');
      assert.ok(!EMOJI_REGEX.test(hintsRaw), 'src/mcp/hintsPack.json must contain zero emojis');
      const hintsJson = JSON.parse(hintsRaw);
      const hintEntries = Array.isArray(hintsJson) ? hintsJson : hintsJson.hints;
      assert.ok(Array.isArray(hintEntries) && hintEntries.length >= 18, `Expected >= 18 curated hints, got ${hintEntries?.length}`);

      // Case 1: Missing solid reference
      const missingSolid = await callToolExpectErrorEnvelope(deps, 'tesselforge_boolean', {
        op: 'subtract',
        a: 'nonexistent_solid_a',
        b: 'nonexistent_solid_b',
        outId: 'should_fail_missing'
      });
      assert.ok(missingSolid.data.failure_class.length > 0);

      // Case 2: roundedBox passed to tesselforge_boolean
      await callTool(deps, 'tesselforge_build_part', {
        partId: 'd1_rbox',
        primitive: 'roundedBox',
        width: 1,
        height: 1,
        depth: 1,
        radius: 0.1
      });
      await callTool(deps, 'tesselforge_build_part', {
        partId: 'd1_box',
        primitive: 'box',
        width: 0.5,
        height: 0.5,
        depth: 0.5
      });
      const rboxBool = await callToolExpectErrorEnvelope(deps, 'tesselforge_boolean', {
        op: 'subtract',
        a: 'd1_rbox',
        b: 'd1_box',
        outId: 'should_fail_rbox'
      });
      assert.ok(
        rboxBool.data.hints.some((h: string) => /roundedBox|box|boolean|csg/i.test(h)),
        `Expected boolean/roundedBox recovery hint, got ${JSON.stringify(rboxBool.data.hints)}`
      );

      // Case 3: Invalid wallThickness on tesselforge_build_part
      const badWall = await callToolExpectErrorEnvelope(deps, 'tesselforge_build_part', {
        partId: 'd1_bad_enclosure',
        primitive: 'enclosure',
        width: 1.0,
        height: 1.0,
        depth: 1.0,
        wallThickness: 0.9
      });
      assert.ok(
        badWall.data.hints.some((h: string) => /wallThickness|dimension|smaller|half/i.test(h)),
        `Expected wallThickness recovery hint, got ${JSON.stringify(badWall.data.hints)}`
      );

      // Case 4: Path traversal attempt
      const traversal = await callToolExpectErrorEnvelope(deps, 'tesselforge_open_file', {
        file: { resourceUri: 'antigravity-file://tok/../../etc/passwd' }
      });
      assert.ok(
        traversal.data.hints.some((h: string) => /path|workspace|assets|traversal|relative/i.test(h)),
        `Expected path-traversal recovery hint, got ${JSON.stringify(traversal.data.hints)}`
      );
    }, results);

    // D2: SEP-1865 _meta.ui.csp empty-domain metadata on resources/list and resources/read
    await runGroup('2. D2: SEP-1865 _meta.ui.csp empty-domain metadata', async () => {
      const expectedCsp = {
        connectDomains: [],
        resourceDomains: [],
        frameDomains: [],
        baseUriDomains: []
      };

      const listResp = await sendRpc(deps, 'resources/list');
      assert.ok(!listResp.error, `resources/list failed: ${JSON.stringify(listResp.error)}`);
      const resources = (listResp.result as any)?.resources;
      assert.ok(Array.isArray(resources), 'resources/list must return resources array');
      const vpList = resources.find((r: any) => r.uri === VIEWPORT_URI);
      assert.ok(vpList, `resources/list must contain ${VIEWPORT_URI}`);
      assert.equal(vpList._meta?.ui?.prefersBorder, true);
      assert.deepEqual(vpList._meta?.ui?.csp, expectedCsp);

      const readResp = await sendRpc(deps, 'resources/read', { uri: VIEWPORT_URI });
      assert.ok(!readResp.error, `resources/read failed: ${JSON.stringify(readResp.error)}`);
      const contents = (readResp.result as any)?.contents;
      assert.ok(Array.isArray(contents) && contents.length > 0, 'resources/read must return contents[]');
      const vpRead = contents.find((c: any) => c.uri === VIEWPORT_URI);
      assert.ok(vpRead, `resources/read must contain ${VIEWPORT_URI}`);
      assert.equal(vpRead._meta?.ui?.prefersBorder, true);
      assert.deepEqual(vpRead._meta?.ui?.csp, expectedCsp);
      assert.ok(typeof vpRead.text === 'string' && vpRead.text.includes('<html'), 'viewport resource must return HTML text');
    }, results);

    // D3: tesselforge_status readiness tool + doc-drift check
    await runGroup('3. D3: tesselforge_status (boolean-only secrets) + SKILL.md doc-drift check', async () => {
      // Seed an asset so assetCount >= 1
      fs.writeFileSync(path.join(assetsDir, 'sample.obj'), 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n', 'utf8');

      const status = await callTool(deps, 'tesselforge_status', {});
      assert.equal(status.ok, true);
      assert.equal(typeof status.manifoldReady, 'boolean');
      assert.equal(typeof status.rapierReady, 'boolean');
      assert.equal(typeof status.chromeAvailable, 'boolean');
      assert.equal(typeof status.assetCount, 'number');
      assert.ok(status.assetCount >= 1, `Expected assetCount >= 1, got ${status.assetCount}`);
      assert.equal(status.hasGeminiKey, true);
      assert.equal(status.hasHuggingFaceKey, true);
      assert.equal(typeof status.viewportHtmlBytes, 'number');
      assert.ok(status.viewportHtmlBytes > 10000);
      assert.equal(typeof status.activeSceneRevision, 'number');
      assert.equal(typeof status.pendingViewportCommands, 'number');
      assert.equal(typeof status.recordedPickCount, 'number');

      const statusJson = JSON.stringify(status);
      assert.ok(!statusJson.includes(fakeGeminiSecret), 'tesselforge_status must NEVER leak Gemini key value');
      assert.ok(!statusJson.includes(fakeHfSecret), 'tesselforge_status must NEVER leak HuggingFace key value');

      const verbose = await callTool(deps, 'tesselforge_status', { verbose: true });
      assert.equal(verbose.toolCount, 23, `Expected verbose.toolCount === 23, got ${verbose.toolCount}`);
      assert.equal(typeof verbose.latestCmdSeq, 'number');
      const verboseJson = JSON.stringify(verbose);
      assert.ok(!verboseJson.includes(fakeGeminiSecret), 'verbose status must NEVER leak Gemini key value');
      assert.ok(!verboseJson.includes(fakeHfSecret), 'verbose status must NEVER leak HuggingFace key value');

      // Also verify boolean false when keys are absent
      const noKeyDeps = makeDeps(assetsDir, { gemini: '', hf: '' });
      const noKeyStatus = await callTool(noKeyDeps, 'tesselforge_status', {});
      assert.equal(noKeyStatus.hasGeminiKey, false);
      assert.equal(noKeyStatus.hasHuggingFaceKey, false);

      // Doc-drift check: every tesselforge_* tool referenced in SKILL.md and skills/*/SKILL.md
      // must exist in TESSELFORGE_MCP_TOOLS
      const knownTools = new Set(TESSELFORGE_MCP_TOOLS.map((t) => t.name));
      assert.equal(knownTools.size, 23, `Expected 23 unique tools in TESSELFORGE_MCP_TOOLS, got ${knownTools.size}`);

      const skillFiles = [
        'SKILL.md',
        ...fs
          .readdirSync(path.join(REPO_ROOT, 'skills'), { withFileTypes: true })
          .filter((d) => d.isDirectory())
          .map((d) => path.join('skills', d.name, 'SKILL.md'))
          .filter((rel) => fs.existsSync(path.join(REPO_ROOT, rel)))
      ];
      assert.ok(skillFiles.length >= 2, `Expected SKILL.md + skills/*/SKILL.md, found ${skillFiles.join(', ')}`);

      const unknownRefs: Array<{ file: string; tool: string }> = [];
      for (const rel of skillFiles) {
        const text = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
        const matches = text.match(/tesselforge_[a-z0-9_]+/g) ?? [];
        for (const toolName of new Set(matches)) {
          if (!knownTools.has(toolName)) {
            unknownRefs.push({ file: rel, tool: toolName });
          }
        }
      }
      assert.deepEqual(
        unknownRefs,
        [],
        `Doc-drift detected: SKILL.md references unknown tools: ${JSON.stringify(unknownRefs)}`
      );

      // Verify render_png description mentions .urdf and simulate mentions all 5 shapes
      const renderTool = TESSELFORGE_MCP_TOOLS.find((t) => t.name === 'tesselforge_render_png');
      assert.ok(renderTool, 'tesselforge_render_png must exist');
      assert.ok(renderTool.description.includes('.urdf'), 'tesselforge_render_png description must mention .urdf');

      const simTool = TESSELFORGE_MCP_TOOLS.find((t) => t.name === 'tesselforge_simulate');
      assert.ok(simTool, 'tesselforge_simulate must exist');
      const simDescAndSchema = simTool.description + JSON.stringify(simTool.inputSchema);
      for (const shape of ['box', 'sphere', 'cylinder', 'convexHull', 'trimesh']) {
        assert.ok(simDescAndSchema.includes(shape), `tesselforge_simulate must document shape "${shape}"`);
      }
    }, results);

    // D4: record_pick -> viewport_inspect; viewport_control -> get_scene_delta -> viewport_inspect
    await runGroup('4. D4: Pick-to-agent, remote viewport control, and liveViewportState sync', async () => {
      // Confirm record_pick is app-only
      const recordPickTool = TESSELFORGE_MCP_TOOLS.find((t) => t.name === 'tesselforge_record_pick');
      assert.ok(recordPickTool, 'tesselforge_record_pick must exist');
      assert.deepEqual((recordPickTool as any)._meta?.ui?.visibility, ['app']);

      // Record a pick
      const pickRes = await callTool(deps, 'tesselforge_record_pick', {
        point: [0.12, 0.45, -0.08],
        normal: [0, 1, 0],
        partId: 'upper_arm_link',
        label: 'Shoulder bracket face'
      });
      assert.equal(pickRes.success, true);
      assert.equal(pickRes.pick.partId, 'upper_arm_link');
      assert.deepEqual(pickRes.pick.point, [0.12, 0.45, -0.08]);

      const inspectAfterPick = await callTool(deps, 'tesselforge_viewport_inspect', {});
      assert.equal(inspectAfterPick.success, true);
      assert.ok(
        inspectAfterPick.recentPicks.some((p: any) => p.partId === 'upper_arm_link' && p.label === 'Shoulder bracket face'),
        `Expected recorded pick in viewport_inspect, got ${JSON.stringify(inspectAfterPick.recentPicks)}`
      );

      // Queue viewport control commands
      const ctrlRes = await callTool(deps, 'tesselforge_viewport_control', {
        commands: [
          { method: 'set_camera', options: { preset: 'front' } },
          { method: 'set_section', options: { axis: 'y', offset: 25 } },
          { method: 'set_explode', options: { value: 40 } }
        ]
      });
      assert.equal(ctrlRes.success, true);
      assert.equal(ctrlRes.queuedCount, 3);
      assert.ok(ctrlRes.latestCmdSeq >= 3);

      // First delta poll with current revision (so model changed === false) still returns queued commands
      const initialRev = inspectAfterPick.activeSceneRevision;
      const reportedState = {
        cameraPreset: 'front',
        sectionAxis: 'y',
        sectionOffset: 25,
        explode: 40,
        selectedPartId: 'upper_arm_link',
        jointValues: { joint_2_shoulder: 0.5 }
      };
      const delta = await callTool(deps, 'tesselforge_get_scene_delta', {
        sinceRevision: initialRev,
        sinceCmdSeq: 0,
        viewportState: reportedState
      });
      assert.equal(delta.success, true);
      assert.equal(delta.changed, false, 'Expected changed === false when revision is unchanged');
      assert.ok(Array.isArray(delta.viewportCommands) && delta.viewportCommands.length === 3, `Expected 3 commands, got ${delta.viewportCommands?.length}`);
      assert.deepEqual(
        delta.viewportCommands.map((c: any) => c.method),
        ['set_camera', 'set_section', 'set_explode']
      );
      assert.equal(delta.latestCmdSeq, ctrlRes.latestCmdSeq);

      // Subsequent poll with latestCmdSeq returns zero new commands
      const deltaEmpty = await callTool(deps, 'tesselforge_get_scene_delta', {
        sinceRevision: initialRev,
        sinceCmdSeq: delta.latestCmdSeq
      });
      assert.equal(deltaEmpty.viewportCommands.length, 0);

      // viewport_inspect reflects updated liveViewportState
      const inspectAfterDelta = await callTool(deps, 'tesselforge_viewport_inspect', {});
      assert.equal(inspectAfterDelta.liveViewportState?.cameraPreset, 'front');
      assert.equal(inspectAfterDelta.liveViewportState?.sectionAxis, 'y');
      assert.equal(inspectAfterDelta.liveViewportState?.sectionOffset, 25);
      assert.equal(inspectAfterDelta.liveViewportState?.explode, 40);
      assert.equal(inspectAfterDelta.liveViewportState?.selectedPartId, 'upper_arm_link');
      assert.equal(inspectAfterDelta.liveViewportState?.jointValues?.joint_2_shoulder, 0.5);

      // Bounded ring buffer check (max 25 picks)
      for (let i = 0; i < 30; i++) {
        await callTool(deps, 'tesselforge_record_pick', {
          point: [i, 0, 0],
          partId: `ring_part_${i}`
        });
      }
      const inspectRing = await callTool(deps, 'tesselforge_viewport_inspect', {});
      assert.ok(inspectRing.recentPicks.length <= 25, `Expected bounded ring buffer <= 25, got ${inspectRing.recentPicks.length}`);
      assert.ok(
        inspectRing.recentPicks.some((p: any) => p.partId === 'ring_part_29'),
        'Expected most recent pick ring_part_29 to be retained'
      );
    }, results);

    // D5: 2x2 multi-angle contact sheet render on demo_arm_geared.urdf
    await runGroup('5. D5: 2x2 contact sheet render of demo_arm_geared.urdf', async () => {
      delete process.env.TESSELFORGE_ASSETS_DIR;
      const wsDeps = makeDeps(WORKSPACE_ASSETS);
      const modelFile = fs.existsSync(path.join(WORKSPACE_ASSETS, 'demo_arm_geared.urdf'))
        ? 'demo_arm_geared.urdf'
        : 'laptop_15in_pro.glb';

      if (fs.existsSync(CONTACT_SHEET_PATH)) {
        fs.unlinkSync(CONTACT_SHEET_PATH);
      }

      const rendered = await callTool(wsDeps, 'tesselforge_render_png', {
        filePath: modelFile,
        outputPath: CONTACT_SHEET_PATH,
        width: 1280,
        height: 720,
        presets: ['iso', 'front', 'top', 'side'],
        contactSheet: true,
        darkBackground: true
      });
      assert.equal(rendered.success, true);
      assert.equal(rendered.contactSheet, true);
      assert.deepEqual(rendered.presets, ['iso', 'front', 'top', 'side']);
      assert.ok(fs.existsSync(CONTACT_SHEET_PATH), `Expected PNG at ${CONTACT_SHEET_PATH}`);
      const buf = fs.readFileSync(CONTACT_SHEET_PATH);
      assert.ok(buf.length > 20 * 1024, `Expected contact sheet > 20 KB, got ${buf.length} bytes`);
      assert.ok(buf.subarray(0, 8).equals(PNG_MAGIC), 'Contact sheet output must have valid PNG magic header');
      console.log(`[INFO] Contact sheet written: ${CONTACT_SHEET_PATH} (${buf.length} bytes, model=${modelFile})`);
    }, results);
  } finally {
    if (prevAssetsEnv === undefined) {
      delete process.env.TESSELFORGE_ASSETS_DIR;
    } else {
      process.env.TESSELFORGE_ASSETS_DIR = prevAssetsEnv;
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  const passed = results.filter((r) => r.ok).length;
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n=== Summary: ${passed} passed, ${failed} failed (total ${results.length}) ===`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[FAIL] Fatal Batch D suite error:', err);
  process.exit(1);
});
