import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as THREE from 'three';
import { handleMcpJsonRpc, type AgentHubDeps, type JsonRpcResponse } from '../../src/server/agentHub';
import { ProjectContextManager } from '../../src/pipeline/ProjectContextManager';

const LAPTOP_GLB = path.resolve(process.cwd(), '3d-assets', 'laptop_15in_pro.glb');
const SCRATCH_HOLLOW_PNG = '/home/habib/.gemini/antigravity/brain/1c937c33-b2f7-4189-99bb-e6ef6db8b1df/scratch/hollow_enclosure.png';

interface TestResult {
    name: string;
    ok: boolean;
    durationMs: number;
    error?: string;
}

function makeDeps(assetsDir: string): AgentHubDeps {
    return {
        assetsDir,
        baseUrl: 'http://localhost:3000',
        projectManager: new ProjectContextManager(assetsDir),
        getGeminiKey: () => undefined,
        getHfKey: () => undefined
    };
}

let rpcSeq = 1;
async function executeMcpTool(name: string, args: Record<string, unknown>, deps: AgentHubDeps): Promise<unknown> {
    const resp = (await handleMcpJsonRpc(
        { jsonrpc: '2.0', id: rpcSeq++, method: 'tools/call', params: { name, arguments: args } },
        deps
    )) as JsonRpcResponse;
    if (resp.error) {
        throw new Error(resp.error.message || JSON.stringify(resp.error));
    }
    const result = resp.result as { content?: Array<{ type: string; text?: string }>; isError?: boolean } | undefined;
    const text = result?.content?.[0]?.text ?? '';
    if (result?.isError) {
        throw new Error(text || `Tool ${name} returned isError`);
    }
    return JSON.parse(text);
}

function approx(actual: number, expected: number, tol: number, label: string): void {
    assert.ok(
        Math.abs(actual - expected) <= tol,
        `${label}: expected ~${expected} (+/-${tol}), got ${actual}`
    );
}

async function runGroup(name: string, fn: () => Promise<void>, results: TestResult[]): Promise<void> {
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
    console.log('=== TesselForge Batch B Test Suite ===');
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tesselforge-batchb-'));
    const assetsDir = path.join(tmpRoot, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    const deps = makeDeps(assetsDir);
    const results: TestResult[] = [];

    try {
        // 1. Hollow box (closed + openFace: 'top')
        await runGroup('1. Hollow box (closed & open top, exact analytical volumes, watertight)', async () => {
            const closedRes = await executeMcpTool('tesselforge_build_part', {
                partId: 'hb_closed',
                primitive: 'box',
                width: 2,
                height: 2,
                depth: 2,
                wallThickness: 0.2,
                openFace: 'none'
            }, deps) as Record<string, unknown>;
            assert.equal(closedRes.success, true);
            assert.equal(closedRes.wallThickness, 0.2);
            assert.equal(closedRes.openFace, 'none');

            const mClosed = await executeMcpTool('tesselforge_measure_and_check', {
                solidIds: ['hb_closed'],
                checkClearances: false
            }, deps) as { parts: Array<{ volume: number; isWatertight: boolean; openEdges: number; nonManifoldEdges: number }> };
            const expectedClosed = 2 * 2 * 2 - 1.6 * 1.6 * 1.6;
            approx(mClosed.parts[0].volume, expectedClosed, 0.005, 'closed hollow box volume');
            assert.equal(mClosed.parts[0].isWatertight, true);
            assert.equal(mClosed.parts[0].openEdges, 0);
            assert.equal(mClosed.parts[0].nonManifoldEdges, 0);

            const openRes = await executeMcpTool('tesselforge_build_part', {
                partId: 'hb_open_top',
                primitive: 'box',
                width: 2,
                height: 2,
                depth: 2,
                wallThickness: 0.2,
                openFace: 'top'
            }, deps) as Record<string, unknown>;
            assert.equal(openRes.success, true);
            assert.equal(openRes.openFace, 'top');

            const mOpen = await executeMcpTool('tesselforge_measure_and_check', {
                solidIds: ['hb_open_top'],
                checkClearances: false
            }, deps) as { parts: Array<{ volume: number; isWatertight: boolean; openEdges: number }> };
            const expectedOpen = 2 * 2 * 2 - 1.6 * 1.8 * 1.6;
            approx(mOpen.parts[0].volume, expectedOpen, 0.005, 'open-top hollow box volume');
            assert.equal(mOpen.parts[0].isWatertight, true);
            assert.equal(mOpen.parts[0].openEdges, 0);
        }, results);

        // 2. Hollow cylinder (open top) & hollow sphere
        await runGroup('2. Hollow cylinder (y-axis open top) & hollow sphere (watertight volume reduction)', async () => {
            await executeMcpTool('tesselforge_build_part', {
                partId: 'hcyl_solid',
                primitive: 'cylinder',
                radius: 1,
                height: 2,
                cylinderAxis: 'y'
            }, deps);
            await executeMcpTool('tesselforge_build_part', {
                partId: 'hcyl_hollow',
                primitive: 'cylinder',
                radius: 1,
                height: 2,
                cylinderAxis: 'y',
                wallThickness: 0.1,
                openFace: 'top'
            }, deps);
            await executeMcpTool('tesselforge_build_part', {
                partId: 'hsph_solid',
                primitive: 'sphere',
                radius: 1
            }, deps);
            await executeMcpTool('tesselforge_build_part', {
                partId: 'hsph_hollow',
                primitive: 'sphere',
                radius: 1,
                wallThickness: 0.2
            }, deps);

            const m = await executeMcpTool('tesselforge_measure_and_check', {
                solidIds: ['hcyl_solid', 'hcyl_hollow', 'hsph_solid', 'hsph_hollow'],
                checkClearances: false
            }, deps) as { parts: Array<{ name: string; volume: number; isWatertight: boolean; openEdges: number }> };
            const byName = new Map(m.parts.map((p) => [p.name, p]));
            const cylSolid = byName.get('hcyl_solid')!;
            const cylHollow = byName.get('hcyl_hollow')!;
            const sphSolid = byName.get('hsph_solid')!;
            const sphHollow = byName.get('hsph_hollow')!;

            assert.equal(cylHollow.isWatertight, true);
            assert.equal(cylHollow.openEdges, 0);
            assert.ok(cylHollow.volume < cylSolid.volume * 0.5, 'hollow cylinder volume should be much smaller than solid');
            approx(cylHollow.volume, Math.PI * (1 * 1 * 2 - 0.9 * 0.9 * 1.9), 0.15, 'hollow cylinder approx volume');

            assert.equal(sphHollow.isWatertight, true);
            assert.equal(sphHollow.openEdges, 0);
            approx(sphHollow.volume / sphSolid.volume, (1 - 0.8 * 0.8 * 0.8), 0.03, 'hollow sphere volume ratio');
        }, results);

        // 3. Hollow roundedBox + invalid wallThickness rejection
        await runGroup('3. Hollow roundedBox (closed & open top) + invalid wallThickness rejection', async () => {
            await executeMcpTool('tesselforge_build_part', {
                partId: 'hrb_solid',
                primitive: 'roundedBox',
                width: 2,
                height: 2,
                depth: 2,
                cornerRadius: 0.15,
                bevel: 0.04
            }, deps);
            await executeMcpTool('tesselforge_build_part', {
                partId: 'hrb_closed',
                primitive: 'roundedBox',
                width: 2,
                height: 2,
                depth: 2,
                cornerRadius: 0.15,
                bevel: 0.04,
                wallThickness: 0.15,
                openFace: 'none'
            }, deps);
            await executeMcpTool('tesselforge_build_part', {
                partId: 'hrb_open',
                primitive: 'roundedBox',
                width: 2,
                height: 2,
                depth: 2,
                cornerRadius: 0.15,
                bevel: 0.04,
                wallThickness: 0.15,
                openFace: 'top'
            }, deps);

            const m = await executeMcpTool('tesselforge_measure_and_check', {
                solidIds: ['hrb_solid', 'hrb_closed', 'hrb_open'],
                checkClearances: false
            }, deps) as { parts: Array<{ name: string; volume: number; isWatertight: boolean; openEdges: number }> };
            const byName = new Map(m.parts.map((p) => [p.name, p]));
            assert.equal(byName.get('hrb_closed')!.isWatertight, true);
            assert.equal(byName.get('hrb_open')!.isWatertight, true);
            assert.ok(byName.get('hrb_closed')!.volume < byName.get('hrb_solid')!.volume, 'closed hollow roundedBox must be lighter');
            assert.ok(byName.get('hrb_open')!.volume < byName.get('hrb_closed')!.volume, 'open-top hollow roundedBox must be lighter than closed');

            await assert.rejects(
                () => executeMcpTool('tesselforge_build_part', {
                    partId: 'bad_box',
                    primitive: 'box',
                    width: 1,
                    height: 1,
                    depth: 1,
                    wallThickness: 0.6
                }, deps),
                /wallThickness/i
            );
            await assert.rejects(
                () => executeMcpTool('tesselforge_build_part', {
                    partId: 'bad_neg',
                    primitive: 'box',
                    wallThickness: -0.1
                }, deps),
                /wallThickness/i
            );
        }, results);

        // 4. Mass estimation (fillFactor & shellThickness) on laptop_15in_pro.glb
        await runGroup('4. Mass estimation (fillFactor & shellThickness) on laptop_15in_pro.glb', async () => {
            assert.ok(fs.existsSync(LAPTOP_GLB), `Missing fixture: ${LAPTOP_GLB}`);
            const solid = await executeMcpTool('tesselforge_measure_and_check', {
                filePath: LAPTOP_GLB,
                materialDensityKgPerM3: 2700,
                unitScaleToMeters: 0.1,
                checkClearances: false
            }, deps) as { summary: { estimatedMassKg: number; totalVolume: number; effectiveVolume: number } };
            approx(solid.summary.estimatedMassKg, 12.18, 0.25, 'solid aluminum laptop mass');

            const filled = await executeMcpTool('tesselforge_measure_and_check', {
                filePath: LAPTOP_GLB,
                materialDensityKgPerM3: 2700,
                unitScaleToMeters: 0.1,
                fillFactor: 0.15,
                checkClearances: false
            }, deps) as { summary: { estimatedMassKg: number; totalVolume: number; effectiveVolume: number; fillFactor: number } };
            approx(filled.summary.estimatedMassKg, solid.summary.estimatedMassKg * 0.15, 0.05, 'fillFactor 0.15 mass');
            assert.equal(filled.summary.fillFactor, 0.15);

            const shelled = await executeMcpTool('tesselforge_measure_and_check', {
                filePath: LAPTOP_GLB,
                materialDensityKgPerM3: 2700,
                unitScaleToMeters: 0.1,
                shellThickness: 0.02,
                checkClearances: false
            }, deps) as { summary: { estimatedMassKg: number; shellThickness: number } };
            assert.equal(shelled.summary.shellThickness, 0.02);
            assert.ok(
                shelled.summary.estimatedMassKg > 1.5 && shelled.summary.estimatedMassKg < 5.5,
                `Expected realistic thin-wall mass (1.5..5.5 kg), got ${shelled.summary.estimatedMassKg}`
            );
        }, results);

        // 5. Narrow-phase filtering on rotated parallel separated plates (AABB false positive)
        await runGroup('5. Narrow-phase filters rotated AABB-only false positives', async () => {
            await executeMcpTool('tesselforge_build_part', {
                partId: 'plate_raw',
                primitive: 'box',
                width: 4,
                height: 0.1,
                depth: 1
            }, deps);
            await executeMcpTool('tesselforge_transform', {
                solidId: 'plate_raw',
                outId: 'plate_a',
                rotate: [0, 0, 45],
                translate: [0, 0, 0]
            }, deps);
            // Shift along normal (-sin45, cos45, 0) by 0.5 -> surface gap is 0.4, while AABBs deeply overlap!
            const n = 0.5 / Math.SQRT2;
            await executeMcpTool('tesselforge_transform', {
                solidId: 'plate_raw',
                outId: 'plate_b',
                rotate: [0, 0, 45],
                translate: [-n, n, 0]
            }, deps);

            const broad = await executeMcpTool('tesselforge_measure_and_check', {
                solidIds: ['plate_a', 'plate_b'],
                narrowPhase: false
            }, deps) as { summary: { overlapCount: number; aabbOnlyCount: number }; clearanceChecks: Array<{ status: string }> };
            assert.equal(broad.summary.overlapCount, 1);
            assert.equal(broad.clearanceChecks[0].status, 'overlap');

            const narrow = await executeMcpTool('tesselforge_measure_and_check', {
                solidIds: ['plate_a', 'plate_b'],
                narrowPhase: true
            }, deps) as { summary: { overlapCount: number; aabbOnlyCount: number }; clearanceChecks: Array<{ status: string; narrowPhaseHit?: boolean; intersects: boolean }> };
            assert.equal(narrow.summary.overlapCount, 0);
            assert.equal(narrow.summary.aabbOnlyCount, 1);
            assert.equal(narrow.clearanceChecks[0].status, 'aabb_only');
            assert.equal(narrow.clearanceChecks[0].narrowPhaseHit, false);
            assert.equal(narrow.clearanceChecks[0].intersects, false);
        }, results);

        // 6. True intersection & nested containment detected by narrow-phase
        await runGroup('6. Narrow-phase detects true rotated intersection & nested containment', async () => {
            await executeMcpTool('tesselforge_transform', {
                solidId: 'plate_raw',
                outId: 'plate_cross',
                rotate: [0, 0, -45],
                translate: [0, 0, 0]
            }, deps);
            const crossRes = await executeMcpTool('tesselforge_measure_and_check', {
                solidIds: ['plate_a', 'plate_cross'],
                narrowPhase: true
            }, deps) as { summary: { overlapCount: number }; clearanceChecks: Array<{ status: string; narrowPhaseHit?: boolean }> };
            assert.equal(crossRes.summary.overlapCount, 1);
            assert.equal(crossRes.clearanceChecks[0].status, 'overlap');
            assert.equal(crossRes.clearanceChecks[0].narrowPhaseHit, true);

            await executeMcpTool('tesselforge_build_part', {
                partId: 'nest_outer',
                primitive: 'box',
                width: 4,
                height: 4,
                depth: 4
            }, deps);
            await executeMcpTool('tesselforge_build_part', {
                partId: 'nest_inner',
                primitive: 'box',
                width: 1,
                height: 1,
                depth: 1
            }, deps);
            const nestRes = await executeMcpTool('tesselforge_measure_and_check', {
                solidIds: ['nest_outer', 'nest_inner'],
                narrowPhase: true
            }, deps) as { summary: { overlapCount: number }; clearanceChecks: Array<{ status: string; narrowPhaseHit?: boolean }> };
            assert.equal(nestRes.summary.overlapCount, 1);
            assert.equal(nestRes.clearanceChecks[0].status, 'overlap');
            assert.equal(nestRes.clearanceChecks[0].narrowPhaseHit, true);
        }, results);

        // 7. minPenetration, ignorePrefixes, ignorePairs, and laptop_15in_pro.glb narrow-phase check
        await runGroup('7. minPenetration, ignorePrefixes, ignorePairs & laptop_15in_pro.glb filtering', async () => {
            await executeMcpTool('tesselforge_build_part', {
                partId: 'tol_a',
                primitive: 'box',
                width: 1,
                height: 1,
                depth: 1
            }, deps);
            await executeMcpTool('tesselforge_transform', {
                solidId: 'tol_a',
                outId: 'tol_b',
                translate: [0.995, 0, 0]
            }, deps);
            const tolRes = await executeMcpTool('tesselforge_measure_and_check', {
                solidIds: ['tol_a', 'tol_b'],
                minPenetration: 0.01
            }, deps) as { summary: { overlapCount: number }; clearanceChecks: Array<{ status: string }> };
            assert.equal(tolRes.summary.overlapCount, 0);
            assert.equal(tolRes.clearanceChecks[0].status, 'touching');

            const ignPairRes = await executeMcpTool('tesselforge_measure_and_check', {
                solidIds: ['tol_a', 'tol_b'],
                ignorePairs: ['tol_b:tol_a']
            }, deps) as { summary: { overlapCount: number; ignoredPairCount: number }; clearanceChecks: unknown[] };
            assert.equal(ignPairRes.summary.ignoredPairCount, 1);
            assert.equal(ignPairRes.clearanceChecks.length, 0);

            const laptopBroad = await executeMcpTool('tesselforge_measure_and_check', {
                filePath: LAPTOP_GLB,
                narrowPhase: false
            }, deps) as { summary: { overlapCount: number; aabbOnlyCount: number } };
            const laptopNarrow = await executeMcpTool('tesselforge_measure_and_check', {
                filePath: LAPTOP_GLB,
                narrowPhase: true
            }, deps) as { summary: { overlapCount: number; aabbOnlyCount: number } };
            const laptopIgn = await executeMcpTool('tesselforge_measure_and_check', {
                filePath: LAPTOP_GLB,
                narrowPhase: true,
                ignorePrefixes: ['key_']
            }, deps) as { summary: { overlapCount: number; ignoredPairCount: number } };
            console.log('[INFO] laptop_15in_pro.glb overlaps:', {
                broad: laptopBroad.summary.overlapCount,
                narrow: laptopNarrow.summary.overlapCount,
                aabbOnly: laptopNarrow.summary.aabbOnlyCount,
                ignoringKeys: laptopIgn.summary.overlapCount,
                ignoredPairs: laptopIgn.summary.ignoredPairCount
            });
            assert.ok(laptopNarrow.summary.aabbOnlyCount > 0, 'Expected narrow-phase to filter at least 1 AABB-only pair on laptop');
            assert.ok(laptopNarrow.summary.overlapCount < laptopBroad.summary.overlapCount, 'Expected fewer true overlaps after narrow-phase');
            assert.ok(laptopIgn.summary.ignoredPairCount > 0, 'Expected ignorePrefixes to skip key_ pairs');
        }, results);

        // 8. Visual render check of an open-top hollow enclosure
        await runGroup('8. Hollow open-top enclosure renders cleanly via tesselforge_render_png', async () => {
            const outPng = SCRATCH_HOLLOW_PNG;
            fs.mkdirSync(path.dirname(outPng), { recursive: true });
            await executeMcpTool('tesselforge_build_part', {
                partId: 'demo_enclosure',
                primitive: 'roundedBox',
                width: 3,
                height: 1.2,
                depth: 2,
                cornerRadius: 0.2,
                bevel: 0.04,
                wallThickness: 0.16,
                openFace: 'top',
                material: 'agedBrass'
            }, deps);
            const r = await executeMcpTool('tesselforge_render_png', {
                filePath: path.join(assetsDir, 'demo_enclosure.glb'),
                outputPath: outPng,
                width: 960,
                height: 540,
                preset: 'iso'
            }, deps) as { success: boolean; bytes: number };
            assert.equal(r.success, true);
            assert.ok(r.bytes > 10000);
            const hdr = fs.readFileSync(outPng).subarray(0, 4);
            assert.deepEqual([...hdr], [0x89, 0x50, 0x4e, 0x47]);
        }, results);
    } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
    }

    const passed = results.filter((r) => r.ok).length;
    const failed = results.length - passed;
    console.log(`\nSummary: ${passed} passed, ${failed} failed (total ${results.length})`);
    if (failed > 0) process.exit(1);
    // Keep THREE reference typed cleanly
    assert.ok(THREE.REVISION);
}

main().catch((err) => {
    console.error('[FATAL]', err);
    process.exit(1);
});
