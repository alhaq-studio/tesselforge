/**
 * test/suite/phase3.test.ts
 * Standalone, deterministic Phase 3 verification suite for TesselForge.
 * Run with: npx tsx test/suite/phase3.test.ts
 */
import * as assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runRigidBodySimulation } from '../../src/engine/physicsSim';
import { getViewportHtml } from '../../src/engine/viewportHtml';
import { TESSELFORGE_MCP_TOOLS } from '../../src/mcp/tools';
import { ProjectContextManager } from '../../src/pipeline/ProjectContextManager';
import { handleMcpJsonRpc, type AgentHubDeps, type JsonRpcResponse } from '../../src/server/agentHub';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const EMOJI_REGEX = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/u;
const FORBIDDEN_EXTERNAL_REFS = ['gemcad_', 'cad-mcad', 'cad-ecad', 'cad-simulation'];

const SAMPLE_URDF = `<?xml version="1.0"?>
<robot name="test_arm">
  <link name="base_link">
    <visual>
      <geometry>
        <box size="0.4 0.4 0.2"/>
      </geometry>
    </visual>
  </link>
  <link name="upper_arm">
    <visual>
      <origin xyz="0 0 0.25" rpy="0 0 0"/>
      <geometry>
        <cylinder radius="0.06" length="0.5"/>
      </geometry>
    </visual>
  </link>
  <joint name="shoulder_yaw" type="revolute">
    <parent link="base_link"/>
    <child link="upper_arm"/>
    <origin xyz="0 0 0.1" rpy="0 0 0"/>
    <axis xyz="0 0 1"/>
    <limit lower="-1.57" upper="1.57" effort="10" velocity="1.0"/>
  </joint>
</robot>
`;

function approx(actual: number, expected: number, eps = 0.05, label?: string): void {
  const diff = Math.abs(actual - expected);
  assert.ok(
    diff <= eps,
    `${label ? label + ': ' : ''}expected ${actual} within ${eps} of ${expected} (diff=${diff})`
  );
}

function makeDeps(assetsDir: string): AgentHubDeps {
  return {
    assetsDir,
    baseUrl: 'http://127.0.0.1:0',
    projectManager: new ProjectContextManager(assetsDir),
    getGeminiKey: () => '',
    getHuggingFaceToken: () => ''
  };
}

let rpcSeq = 1;
async function callTool(
  deps: AgentHubDeps,
  name: string,
  args: Record<string, unknown>
): Promise<Record<string, any>> {
  const resp = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: rpcSeq++,
      method: 'tools/call',
      params: { name, arguments: args }
    },
    deps
  );
  assert.ok(resp, `Expected JSON-RPC response for ${name}`);
  if (resp.error) {
    throw new Error(`Tool ${name} failed (${resp.error.code}): ${resp.error.message}`);
  }
  const structured = (resp.result as any)?.structuredContent;
  assert.ok(structured && typeof structured === 'object', `Missing structuredContent for ${name}`);
  return structured as Record<string, any>;
}

async function callToolExpectError(
  deps: AgentHubDeps,
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  const resp = await handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: rpcSeq++,
      method: 'tools/call',
      params: { name, arguments: args }
    },
    deps
  );
  assert.ok(resp, `Expected JSON-RPC response for ${name}`);
  assert.ok(resp.error, `Expected error response from ${name}, got success`);
  return resp.error.message;
}

function frameContentLength(payload: Record<string, unknown>): Buffer {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  return Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'utf8'), body]);
}

async function runStdioSimulateCheck(assetsDir: string): Promise<void> {
  const tsxCli = path.join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const serverEntry = path.join(REPO_ROOT, 'src', 'mcp', 'McpStdioServer.ts');
  const child = spawn(process.execPath, [tsxCli, serverEntry], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      TESSELFORGE_ASSETS_DIR: assetsDir
    },
    stdio: ['pipe', 'pipe', 'pipe']
  });

  let stdoutBuf = Buffer.alloc(0);
  let stderrText = '';
  const responses = new Map<number, JsonRpcResponse>();

  const exitPromise = new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });

  child.stderr.on('data', (chunk: Buffer) => {
    stderrText += chunk.toString('utf8');
  });

  child.stdout.on('data', (chunk: Buffer) => {
    stdoutBuf = Buffer.concat([stdoutBuf, chunk]);
    while (stdoutBuf.length > 0) {
      const str = stdoutBuf.toString('utf8');
      const m = str.match(/^Content-Length:\s*(\d+)\r?\n\r?\n/i);
      if (!m) break;
      const headerLen = Buffer.byteLength(m[0], 'utf8');
      const bodyLen = parseInt(m[1], 10);
      if (stdoutBuf.length < headerLen + bodyLen) break;
      const bodyBuf = stdoutBuf.subarray(headerLen, headerLen + bodyLen);
      stdoutBuf = stdoutBuf.subarray(headerLen + bodyLen);
      const parsed = JSON.parse(bodyBuf.toString('utf8')) as JsonRpcResponse;
      if (typeof parsed.id === 'number') {
        responses.set(parsed.id, parsed);
      }
    }
  });

  const req = {
    jsonrpc: '2.0',
    id: 1,
    method: 'tools/call',
    params: {
      name: 'tesselforge_simulate',
      arguments: {
        steps: 180,
        groundY: 0,
        bodies: [
          {
            id: 'stdio_box',
            shape: 'box',
            size: [1, 1, 1],
            position: [0, 2.5, 0],
            mass: 1
          }
        ]
      }
    }
  };

  child.stdin.write(frameContentLength(req));
  child.stdin.end();

  let timeoutHandle: NodeJS.Timeout | undefined;
  const exitCode = await Promise.race([
    exitPromise,
    new Promise<never>((_, reject) => {
      timeoutHandle = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error(`McpStdioServer timed out. stderr=${stderrText}`));
      }, 30000);
      timeoutHandle.unref?.();
    })
  ]).finally(() => {
    if (timeoutHandle !== undefined) {
      clearTimeout(timeoutHandle);
    }
  });

  assert.equal(exitCode, 0, `McpStdioServer exited with ${exitCode}. stderr=${stderrText}`);
  const resp = responses.get(1);
  assert.ok(resp && !resp.error, `Expected success from stdio tesselforge_simulate, got ${JSON.stringify(resp)}`);
  const out = (resp.result as any).structuredContent;
  assert.equal(out.success, true);
  assert.equal(out.finalBodies.length, 1);
  approx(out.finalBodies[0].position[1], 0.5, 0.03, 'stdio dropped box resting Y');
  assert.ok(out.groundContacts.includes('stdio_box'), 'Expected ground contact for stdio_box');
}

interface TestCase {
  name: string;
  fn: () => Promise<void> | void;
}

async function main(): Promise<void> {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tesselforge-phase3-'));
  const prevAssetsEnv = process.env.TESSELFORGE_ASSETS_DIR;
  const assetsDir = path.join(tmpRoot, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  process.env.TESSELFORGE_ASSETS_DIR = assetsDir;
  const deps = makeDeps(assetsDir);

  const tests: TestCase[] = [
    {
      name: '1. physicsSim.ts direct tests (drop, stack, fixed body, contacts, keyframes)',
      fn: async () => {
        const dropRes = await runRigidBodySimulation({
          steps: 240,
          dt: 1 / 60,
          groundY: 0,
          recordKeyframes: true,
          keyframeStride: 60,
          bodies: [
            { id: 'drop_box', shape: 'box', size: [1, 1, 1], position: [0, 3, 0], mass: 1 }
          ]
        });
        assert.equal(dropRes.finalBodies.length, 1);
        const dropped = dropRes.finalBodies[0];
        approx(dropped.position[1], 0.5, 0.03, 'drop_box resting Y');
        const speed = Math.hypot(...dropped.linearVelocity);
        assert.ok(dropped.asleep || speed < 0.05, `Expected box asleep or near zero velocity, got asleep=${dropped.asleep}, speed=${speed}`);
        assert.ok(dropRes.groundContacts.includes('drop_box'), 'drop_box must touch ground');
        assert.ok(Array.isArray(dropRes.keyframes) && dropRes.keyframes.length === 5, `Expected 5 keyframes (0,60,120,180,240), got ${dropRes.keyframes?.length}`);

        const stackRes = await runRigidBodySimulation({
          steps: 240,
          dt: 1 / 60,
          groundY: 0,
          bodies: [
            { id: 'bottom_box', shape: 'box', size: [1, 1, 1], position: [0, 0.5, 0], mass: 2 },
            { id: 'top_box', shape: 'box', size: [0.8, 0.8, 0.8], position: [0, 1.5, 0], mass: 1 }
          ]
        });
        const bottom = stackRes.finalBodies.find((b) => b.id === 'bottom_box')!;
        const top = stackRes.finalBodies.find((b) => b.id === 'top_box')!;
        approx(bottom.position[1], 0.5, 0.05, 'bottom_box resting Y');
        approx(top.position[1], 1.4, 0.08, 'top_box resting Y (no tunneling)');
        assert.ok(
          stackRes.contacts.some((c) => c.a === 'bottom_box' && c.b === 'top_box'),
          `Expected body-to-body contact between stacked boxes, got ${JSON.stringify(stackRes.contacts)}`
        );

        const fixedRes = await runRigidBodySimulation({
          steps: 120,
          dt: 1 / 60,
          groundY: 0,
          bodies: [
            { id: 'anchor', shape: 'box', size: [1, 1, 1], position: [2, 4, 0], mass: 0 }
          ]
        });
        const anchor = fixedRes.finalBodies[0];
        approx(anchor.displacement, 0, 1e-6, 'fixed body displacement');
        approx(anchor.position[1], 4, 1e-6, 'fixed body Y');

        const overlapRes = await runRigidBodySimulation({
          steps: 30,
          dt: 1 / 60,
          groundY: null,
          gravity: [0, 0, 0],
          bodies: [
            { id: 'ov_a', shape: 'box', size: [1, 1, 1], position: [0, 0, 0], mass: 1 },
            { id: 'ov_b', shape: 'box', size: [1, 1, 1], position: [0.4, 0, 0], mass: 1 }
          ]
        });
        assert.ok(
          overlapRes.contacts.some((c) => c.a === 'ov_a' && c.b === 'ov_b'),
          `Expected contact pair ov_a/ov_b, got ${JSON.stringify(overlapRes.contacts)}`
        );
      }
    },
    {
      name: '2. tesselforge_simulate MCP tool (bodies[], solidIds[], filePath, invalid input, stdio)',
      fn: async () => {
        const bodiesRes = await callTool(deps, 'tesselforge_simulate', {
          steps: 180,
          groundY: 0,
          bodies: [
            { id: 'ball', shape: 'sphere', radius: 0.5, position: [0, 2.5, 0], mass: 1 }
          ]
        });
        assert.equal(bodiesRes.success, true);
        approx(bodiesRes.finalBodies[0].position[1], 0.5, 0.05, 'ball resting Y');

        await callTool(deps, 'tesselforge_build_part', {
          partId: 'sim_part',
          primitive: 'box',
          width: 1,
          height: 1,
          depth: 1
        });
        await callTool(deps, 'tesselforge_transform', {
          solidId: 'sim_part',
          outId: 'sim_lifted',
          translate: [0, 2.5, 0]
        });
        const solidRes = await callTool(deps, 'tesselforge_simulate', {
          solidIds: ['sim_lifted'],
          steps: 180,
          groundY: 0
        });
        assert.equal(solidRes.success, true);
        approx(solidRes.finalBodies[0].position[1], 0.5, 0.05, 'solidIds box resting Y');

        await callTool(deps, 'tesselforge_merge', {
          outId: 'sim_assembly',
          solidIds: ['sim_lifted']
        });
        const fileRes = await callTool(deps, 'tesselforge_simulate', {
          filePath: 'sim_assembly.glb',
          steps: 180,
          groundY: 0
        });
        assert.equal(fileRes.success, true);
        approx(fileRes.finalBodies[0].position[1], 0.5, 0.05, 'filePath GLB box resting Y');

        await callToolExpectError(deps, 'tesselforge_simulate', {});

        await runStdioSimulateCheck(assetsDir);
      }
    },
    {
      name: '3. .urdf robotics backend + viewportHtml.ts (list, preview, scripts, joint sliders, zero emojis)',
      fn: async () => {
        const urdfPath = path.join(assetsDir, 'test_arm.urdf');
        fs.writeFileSync(urdfPath, SAMPLE_URDF, 'utf8');

        const listRes = await callTool(deps, 'tesselforge_list_assets', {});
        assert.equal(listRes.success, true);
        assert.ok(
          listRes.assets.some((a: any) => a.fileName === 'test_arm.urdf' && a.format === 'urdf'),
          `Expected tesselforge_list_assets to discover test_arm.urdf, got ${JSON.stringify(listRes.assets)}`
        );

        const prevRes = await callTool(deps, 'tesselforge_preview_3d', {
          filePath: 'test_arm.urdf',
          includeBytes: true
        });
        assert.equal(prevRes.success, true);
        assert.equal(prevRes.mimeType, 'application/xml; charset=utf-8');
        assert.equal(typeof prevRes.inlineBytesBase64, 'string');
        const decoded = Buffer.from(prevRes.inlineBytesBase64, 'base64').toString('utf8');
        assert.ok(decoded.includes('<robot name="test_arm">'), 'Decoded base64 must match URDF XML');

        const html = getViewportHtml();
        const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
        assert.equal(scripts.length, 2, `Expected 2 inline <script> blocks, got ${scripts.length}`);
        for (let i = 0; i < scripts.length; i++) {
          new Function(scripts[i]);
        }
        for (const token of ['.urdf', 'URDFLoader', 'urdfJointsSection', 'setJointValue']) {
          assert.ok(html.includes(token), `viewportHtml missing required URDF token: ${token}`);
        }
        const vpSrc = fs.readFileSync(path.join(REPO_ROOT, 'src', 'engine', 'viewportHtml.ts'), 'utf8');
        assert.ok(!EMOJI_REGEX.test(vpSrc), 'src/engine/viewportHtml.ts must contain zero UTF-8 emojis');
        assert.ok(!EMOJI_REGEX.test(scripts[1]), 'viewportHtml inline app script must contain zero UTF-8 emojis');
      }
    },
    {
      name: '4. Standalone skills & governance (frontmatter, zero emojis, zero external cad coupling)',
      fn: () => {
        const skillFiles = [
          'SKILL.md',
          'skills/tesselforge-product/SKILL.md',
          'skills/tesselforge-robotics/SKILL.md',
          'skills/tesselforge-cad/SKILL.md',
          'skills/tesselforge-world/SKILL.md'
        ];
        const allDocs = [...skillFiles, 'rules/AGENTS.md'];

        for (const rel of allDocs) {
          const full = path.join(REPO_ROOT, rel);
          assert.ok(fs.existsSync(full), `Missing required doc/skill: ${rel}`);
          const content = fs.readFileSync(full, 'utf8');
          assert.ok(!EMOJI_REGEX.test(content), `${rel} must contain zero UTF-8 emojis`);
          for (const bad of FORBIDDEN_EXTERNAL_REFS) {
            assert.ok(!content.includes(bad), `${rel} must not reference "${bad}"`);
          }
        }

        for (const rel of skillFiles) {
          const content = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
          const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
          assert.ok(fmMatch, `${rel} must start with YAML frontmatter`);
          assert.ok(/^name:\s*.+/m.test(fmMatch[1]), `${rel} frontmatter must include name:`);
          assert.ok(/^description:\s*.+/m.test(fmMatch[1]), `${rel} frontmatter must include description:`);
        }
      }
    },
    {
      name: '5. Tool count check (23 tools including Batch E tools)',
      fn: () => {
        assert.equal(TESSELFORGE_MCP_TOOLS.length, 23, `Expected 23 MCP tools, got ${TESSELFORGE_MCP_TOOLS.length}`);
        assert.ok(
          TESSELFORGE_MCP_TOOLS.some((t) => t.name === 'tesselforge_simulate'),
          'Expected TESSELFORGE_MCP_TOOLS to include tesselforge_simulate'
        );
      }
    }
  ];

  let passed = 0;
  let failed = 0;

  try {
    console.log('=== TesselForge Phase 3 Test Suite ===');
    for (const tc of tests) {
      const start = Date.now();
      try {
        await tc.fn();
        console.log(`[OK] ${tc.name} (${Date.now() - start}ms)`);
        passed++;
      } catch (err) {
        console.error(`[FAIL] ${tc.name} (${Date.now() - start}ms)`);
        console.error(err instanceof Error ? err.stack || err.message : String(err));
        failed++;
      }
    }
  } finally {
    if (prevAssetsEnv === undefined) {
      delete process.env.TESSELFORGE_ASSETS_DIR;
    } else {
      process.env.TESSELFORGE_ASSETS_DIR = prevAssetsEnv;
    }
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${tests.length})`);
  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[FAIL] Fatal suite error:', err);
  process.exit(1);
});
