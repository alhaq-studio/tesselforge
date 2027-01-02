/**
 * test/suite/batchE.test.ts
 * Batch E verification suite for TesselForge:
 * - E1: tesselforge_measure_and_check(checkPrintability: true)
 * - E2: tesselforge_solve_ik (reachable, unreachable, romSweep) on demo_arm_geared.urdf
 * - E3: pinBaseline / diffBaseline / declaredScope + expectedRevision optimistic concurrency
 * - E4: tesselforge_simulate motorized revolute joint, slipMm, and frictionCombineRule: 'min'
 *
 * Run with: npx tsx test/suite/batchE.test.ts
 */
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseUrdfKinematics, solveUrdfFk } from '../../src/engine/ikSolver';
import { ProjectContextManager } from '../../src/pipeline/ProjectContextManager';
import { handleMcpJsonRpc, type AgentHubDeps, type JsonRpcResponse } from '../../src/server/agentHub';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const WORKSPACE_ASSETS = path.join(REPO_ROOT, '3d-assets');

interface TestResult {
  name: string;
  ok: boolean;
  durationMs: number;
  error?: string;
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
  args: Record<string, unknown> = {}
): Promise<Record<string, any>> {
  const resp = (await handleMcpJsonRpc(
    { jsonrpc: '2.0', id: rpcSeq++, method: 'tools/call', params: { name, arguments: args } },
    deps
  )) as JsonRpcResponse;
  assert.ok(resp, `Expected JSON-RPC response for ${name}`);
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
  return JSON.parse(result.content?.[0]?.text ?? '{}');
}

async function callToolExpectError(
  deps: AgentHubDeps,
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  const resp = (await handleMcpJsonRpc(
    { jsonrpc: '2.0', id: rpcSeq++, method: 'tools/call', params: { name, arguments: args } },
    deps
  )) as JsonRpcResponse;
  assert.ok(resp?.error, `Expected error from ${name}, got success`);
  return resp.error.message;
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
  console.log('=== TesselForge Batch E Test Suite (E1 - E4) ===');
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tesselforge-batche-'));
  const assetsDir = path.join(tmpRoot, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  const prevAssetsEnv = process.env.TESSELFORGE_ASSETS_DIR;
  delete process.env.TESSELFORGE_ASSETS_DIR;
  const deps = makeDeps(assetsDir);
  const results: TestResult[] = [];

  try {
    // E1: Printability check on grounded box vs floating island / oversized box
    await runGroup('1. E1: Printability check (grounded box pass, floating island & oversized fail)', async () => {
      await callTool(deps, 'tesselforge_build_part', {
        partId: 'e1_grounded_box',
        primitive: 'box',
        width: 0.1,
        height: 0.05,
        depth: 0.1
      });
      const passRes = await callTool(deps, 'tesselforge_measure_and_check', {
        solidIds: ['e1_grounded_box'],
        checkPrintability: true
      });
      assert.ok(passRes.printability, 'Expected printability report on response');
      assert.equal(passRes.printability.pass, true, `Expected grounded box pass=true, got ${JSON.stringify(passRes.printability)}`);
      assert.equal(passRes.printability.bedFit, true);
      assert.equal(passRes.printability.connectedComponents, 1);
      assert.equal(passRes.printability.overhangRatio, 0);

      // Floating island multi-part
      await callTool(deps, 'tesselforge_build_part', {
        partId: 'e1_island_top',
        primitive: 'box',
        width: 0.04,
        height: 0.04,
        depth: 0.04
      });
      await callTool(deps, 'tesselforge_transform', {
        solidId: 'e1_island_top',
        outId: 'e1_island_floating',
        translate: [0, 0.2, 0]
      });
      const floatRes = await callTool(deps, 'tesselforge_measure_and_check', {
        solidIds: ['e1_grounded_box', 'e1_island_floating'],
        checkPrintability: true
      });
      assert.equal(floatRes.printability.pass, false);
      assert.ok(floatRes.printability.connectedComponents >= 2, `Expected >= 2 connected components, got ${floatRes.printability.connectedComponents}`);
      assert.ok(floatRes.printability.issues.length > 0);

      // Oversized box failing bed fit
      await callTool(deps, 'tesselforge_build_part', {
        partId: 'e1_huge_box',
        primitive: 'box',
        width: 0.5,
        height: 0.1,
        depth: 0.5
      });
      const bigRes = await callTool(deps, 'tesselforge_measure_and_check', {
        solidIds: ['e1_huge_box'],
        checkPrintability: true,
        printabilityOptions: { bedMm: [220, 220, 220] }
      });
      assert.equal(bigRes.printability.pass, false);
      assert.equal(bigRes.printability.bedFit, false);
      assert.ok(bigRes.printability.issues.length > 0);
    }, results);

    // E2: tesselforge_solve_ik on demo_arm_geared.urdf
    await runGroup('2. E2: tesselforge_solve_ik (reachable, unreachable, romSweep)', async () => {
      const wsDeps = makeDeps(WORKSPACE_ASSETS);
      const urdfFile = 'demo_arm_geared.urdf';
      const urdfXml = fs.readFileSync(path.join(WORKSPACE_ASSETS, urdfFile), 'utf8');
      const kin = parseUrdfKinematics(urdfXml);
      const eeLink = 'wrist_pitch_link';
      const targetFk = solveUrdfFk(kin, {
        joint_1_base: 0.45,
        joint_2_shoulder: 0.5,
        joint_3_elbow: -0.65,
        joint_4_wrist_roll: 0.1,
        joint_5_wrist_pitch: 0.2
      }, eeLink);

      // Reachable target
      const reach = await callTool(wsDeps, 'tesselforge_solve_ik', {
        filePath: urdfFile,
        endEffectorLink: eeLink,
        targetPosition: targetFk.position,
        toleranceM: 0.002
      });
      assert.equal(reach.converged, true, `Expected reachable IK to converge, got ${JSON.stringify(reach)}`);
      assert.ok(reach.positionErrorM <= 0.002, `Expected error <= 0.002m, got ${reach.positionErrorM}`);

      // Unreachable far target
      const far = await callTool(wsDeps, 'tesselforge_solve_ik', {
        filePath: urdfFile,
        endEffectorLink: eeLink,
        targetPosition: [5.0, 5.0, 5.0],
        toleranceM: 0.002
      });
      assert.equal(far.converged, false);
      assert.ok(far.positionErrorM > 1.0);

      // ROM sweep
      const sweep = await callTool(wsDeps, 'tesselforge_solve_ik', {
        filePath: urdfFile,
        endEffectorLink: eeLink,
        romSweep: true
      });
      assert.ok(sweep.romSweep, 'Expected romSweep result');
      assert.ok(sweep.romSweep.workspaceBounds?.min?.length === 3);
      assert.ok(sweep.romSweep.workspaceBounds?.max?.length === 3);
      assert.ok(Array.isArray(sweep.romSweep.perJointSummary) && sweep.romSweep.perJointSummary.length >= 5);
    }, results);

    // E3: Baseline pin/diff with declaredScope + expectedRevision optimistic concurrency
    await runGroup('3. E3: pinBaseline/diffBaseline/declaredScope + expectedRevision guard', async () => {
      await callTool(deps, 'tesselforge_build_part', {
        partId: 'e3_base',
        primitive: 'box',
        width: 0.2,
        height: 0.1,
        depth: 0.2
      });
      await callTool(deps, 'tesselforge_build_part', {
        partId: 'e3_stay',
        primitive: 'box',
        width: 0.1,
        height: 0.1,
        depth: 0.1
      });

      const pinned = await callTool(deps, 'tesselforge_measure_and_check', {
        solidIds: ['e3_base', 'e3_stay'],
        pinBaseline: 'v1_baseline'
      });
      assert.ok(pinned.pinnedBaseline === 'v1_baseline' || pinned.baselinePinned === 'v1_baseline' || pinned.success === true);

      // Mutate e3_base (moved) and add e3_extra
      await callTool(deps, 'tesselforge_transform', {
        solidId: 'e3_base',
        outId: 'e3_base',
        translate: [0.5, 0, 0]
      });
      await callTool(deps, 'tesselforge_build_part', {
        partId: 'e3_extra',
        primitive: 'cylinder',
        radius: 0.05,
        height: 0.1
      });

      const diffRes = await callTool(deps, 'tesselforge_measure_and_check', {
        solidIds: ['e3_base', 'e3_stay', 'e3_extra'],
        diffBaseline: 'v1_baseline',
        declaredScope: ['e3_base']
      });
      const diff = diffRes.baselineDiff;
      assert.ok(diff, `Expected baselineDiff in response, got ${JSON.stringify(diffRes)}`);
      assert.equal(diff.baselineName, 'v1_baseline');
      assert.ok(diff.movedParts.includes('e3_base'), `Expected e3_base in movedParts, got ${JSON.stringify(diff)}`);
      assert.ok(diff.addedParts.includes('e3_extra'), `Expected e3_extra in addedParts, got ${JSON.stringify(diff)}`);
      assert.ok(diff.unchangedParts.includes('e3_stay'), `Expected e3_stay in unchangedParts, got ${JSON.stringify(diff)}`);
      assert.ok(
        diff.unexpectedScopeChanges.includes('e3_extra'),
        `Expected e3_extra flagged in unexpectedScopeChanges, got ${JSON.stringify(diff.unexpectedScopeChanges)}`
      );

      // Optimistic concurrency guard: wrong expectedRevision must throw revision conflict error
      const errMsg = await callToolExpectError(deps, 'tesselforge_transform', {
        solidId: 'e3_stay',
        outId: 'e3_stay_moved',
        translate: [0, 0.2, 0],
        expectedRevision: 999999
      });
      assert.ok(/revision conflict/i.test(errMsg), `Expected revision conflict error, got: ${errMsg}`);
    }, results);

    // E4: Motorized revolute joint, slipMm, and frictionCombineRule: 'min'
    await runGroup('4. E4: tesselforge_simulate motorized revolute joint, slipMm, frictionCombineRule', async () => {
      const sim = await callTool(deps, 'tesselforge_simulate', {
        steps: 180,
        gravity: [0, 0, 0],
        groundY: null,
        bodies: [
          {
            id: 'base',
            shape: 'box',
            size: [0.4, 0.4, 0.4],
            position: [0, 0, 0],
            mass: 0,
            frictionCombineRule: 'min'
          },
          {
            id: 'arm',
            shape: 'box',
            size: [1.0, 0.15, 0.15],
            position: [0.5, 0, 0.4],
            mass: 1.0,
            frictionCombineRule: 'min'
          }
        ],
        joints: [
          {
            id: 'motor_hinge',
            type: 'revolute',
            bodyA: 'base',
            bodyB: 'arm',
            anchorA: [0, 0, 0.4],
            anchorB: [-0.5, 0, 0],
            axis: [0, 0, 1],
            motor: {
              target: 0.75,
              stiffness: 40,
              damping: 8
            }
          }
        ]
      });
      assert.equal(sim.success, true);
      const arm = sim.finalBodies.find((b: any) => b.id === 'arm');
      assert.ok(arm, 'Expected arm body in finalBodies');
      assert.equal(typeof arm.slipMm, 'number');
      assert.ok(arm.slipMm >= 0, `Expected slipMm >= 0, got ${arm.slipMm}`);
      const angle = Math.atan2(arm.position[1], arm.position[0]);
      assert.ok(
        Math.abs(angle - 0.75) < 0.25,
        `Expected motorized revolute joint to drive arm toward 0.75 rad, got ${angle.toFixed(3)} rad`
      );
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
  console.error('[FAIL] Fatal Batch E suite error:', err);
  process.exit(1);
});
