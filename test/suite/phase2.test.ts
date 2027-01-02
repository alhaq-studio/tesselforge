/**
 * test/suite/phase2.test.ts
 * Standalone, deterministic Phase 2 verification suite for TesselForge.
 * Run with: npx tsx test/suite/phase2.test.ts
 */
import * as assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as zlib from 'node:zlib';
import * as THREE from 'three';
import { writeGeometryAsGlb, writeSceneAsGlb } from '../../src/engine/exportGlb';
import { getViewportHtml } from '../../src/engine/viewportHtml';
import { ProjectContextManager } from '../../src/pipeline/ProjectContextManager';
import { handleMcpJsonRpc, type AgentHubDeps, type JsonRpcResponse } from '../../src/server/agentHub';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const LAPTOP_GLB = path.join(REPO_ROOT, '3d-assets', 'laptop_15in_pro.glb');

const GLB_MAGIC = 0x46546c67; // 'glTF'
const GLB_CHUNK_JSON = 0x4e4f534a; // 'JSON'
const GLB_CHUNK_BIN = 0x004e4942; // 'BIN\0'
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const EMOJI_REGEX = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/u;

function approx(actual: number, expected: number, eps = 1e-3, label?: string): void {
  const diff = Math.abs(actual - expected);
  assert.ok(
    diff <= eps,
    `${label ? label + ': ' : ''}expected ${actual} to be within ${eps} of ${expected} (diff=${diff})`
  );
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makeValidPng(width = 2, height = 2, rgba: [number, number, number, number] = [200, 160, 80, 255]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowStride = 1 + width * 4;
  const raw = Buffer.alloc(rowStride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * rowStride;
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 4;
      raw[px] = rgba[0];
      raw[px + 1] = rgba[1];
      raw[px + 2] = rgba[2];
      raw[px + 3] = rgba[3];
    }
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([PNG_MAGIC, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

interface ParsedGlb {
  version: number;
  totalLength: number;
  jsonChunkLen: number;
  binChunkLen: number;
  gltf: Record<string, any>;
  bin: Buffer;
}

function parseGlb(filePath: string): ParsedGlb {
  const buf = fs.readFileSync(filePath);
  assert.ok(buf.length >= 28, `GLB too small: ${buf.length} bytes`);
  assert.equal(buf.readUInt32LE(0), GLB_MAGIC, 'GLB magic must be glTF');
  const version = buf.readUInt32LE(4);
  assert.equal(version, 2, 'GLB version must be 2');
  const totalLength = buf.readUInt32LE(8);
  assert.equal(totalLength, buf.length, 'GLB header length must match file size');
  assert.equal(totalLength % 4, 0, 'GLB total length must be 4-byte aligned');

  const jsonChunkLen = buf.readUInt32LE(12);
  const jsonChunkType = buf.readUInt32LE(16);
  assert.equal(jsonChunkType, GLB_CHUNK_JSON, 'First chunk must be JSON');
  assert.equal(jsonChunkLen % 4, 0, 'JSON chunk length must be 4-byte aligned');
  const jsonStart = 20;
  const jsonEnd = jsonStart + jsonChunkLen;
  const gltf = JSON.parse(buf.subarray(jsonStart, jsonEnd).toString('utf8'));

  const binChunkLen = buf.readUInt32LE(jsonEnd);
  const binChunkType = buf.readUInt32LE(jsonEnd + 4);
  assert.equal(binChunkType, GLB_CHUNK_BIN, 'Second chunk must be BIN');
  assert.equal(binChunkLen % 4, 0, 'BIN chunk length must be 4-byte aligned');
  const binStart = jsonEnd + 8;
  const bin = buf.subarray(binStart, binStart + binChunkLen);
  assert.equal(binStart + binChunkLen, totalLength, 'Chunks must fill GLB exactly');

  return { version, totalLength, jsonChunkLen, binChunkLen, gltf, bin };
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

function createContentLengthFrame(payload: Record<string, unknown>): Buffer {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  return Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'utf8'), body]);
}

async function runStdioPipelineTest(assetsDir: string): Promise<void> {
  const tsxCli = path.join(REPO_ROOT, 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const serverEntry = path.join(REPO_ROOT, 'src', 'mcp', 'McpStdioServer.ts');
  assert.ok(fs.existsSync(tsxCli), `tsx CLI not found at ${tsxCli}`);
  assert.ok(fs.existsSync(serverEntry), `McpStdioServer.ts not found at ${serverEntry}`);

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

  const requests: Record<string, unknown>[] = [
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'tesselforge_build_part',
        arguments: {
          partId: 'fifo_base',
          primitive: 'box',
          width: 2,
          height: 1,
          depth: 2,
          material: 'brushedSteel'
        }
      }
    },
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: {
        name: 'tesselforge_transform',
        arguments: {
          solidId: 'fifo_base',
          outId: 'fifo_moved',
          translate: [5, 0, 0]
        }
      }
    },
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'tesselforge_merge',
        arguments: {
          outId: 'fifo_assembly',
          solidIds: ['fifo_base', 'fifo_moved'],
          cleanupParts: true
        }
      }
    }
  ];

  // Write all 3 requests back-to-back with zero delay to exercise FIFO queueing.
  child.stdin.write(Buffer.concat(requests.map(createContentLengthFrame)));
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
  assert.equal(responses.size, 3, `Expected 3 responses, got ${responses.size}. stderr=${stderrText}`);

  for (const id of [1, 2, 3]) {
    const r = responses.get(id)!;
    assert.ok(!r.error, `Pipelined request #${id} failed: ${r.error?.message}`);
  }

  const mergeRes = (responses.get(3)!.result as any).structuredContent;
  assert.equal(mergeRes.success, true);
  assert.equal(mergeRes.partCount, 2);
  assert.deepEqual(mergeRes.missing, []);
  const mergedPath = path.join(assetsDir, 'fifo_assembly.glb');
  assert.ok(fs.existsSync(mergedPath), 'Merged GLB must be written inside TESSELFORGE_ASSETS_DIR');
  assert.ok(!fs.existsSync(path.join(assetsDir, 'fifo_base.obj')), 'Intermediate fifo_base.obj should be cleaned');
  assert.ok(!fs.existsSync(path.join(assetsDir, 'fifo_moved.obj')), 'Intermediate fifo_moved.obj should be cleaned');
  const glb = parseGlb(mergedPath);
  assert.equal(glb.gltf.meshes.length, 2);
}

interface TestCase {
  name: string;
  fn: () => Promise<void> | void;
}

async function main(): Promise<void> {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tesselforge-phase2-'));
  const prevAssetsEnv = process.env.TESSELFORGE_ASSETS_DIR;
  const assetsDir = path.join(tmpRoot, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  process.env.TESSELFORGE_ASSETS_DIR = assetsDir;

  const deps = makeDeps(assetsDir);
  const samplePng = makeValidPng(2, 2, [32, 180, 220, 255]);
  const samplePngPath = path.join(assetsDir, 'sample_tex.png');
  fs.writeFileSync(samplePngPath, samplePng);

  const tests: TestCase[] = [
    {
      name: '1. exportGlb.ts (single, multi-material, UVs, PNG texture, emissive, empty-scene throw)',
      fn: () => {
        const boxGeo = new THREE.BoxGeometry(1, 2, 3);
        const singleOut = path.join(tmpRoot, 'single.glb');
        const singleRes = writeGeometryAsGlb(boxGeo, singleOut, 'single_box', {
          name: 'gold',
          color: 0xc5a059,
          metallic: 0.9,
          roughness: 0.25
        });
        assert.ok(singleRes.bytes > 0);
        assert.equal(singleRes.triangleCount, 12);
        const singleGlb = parseGlb(singleOut);
        assert.equal(singleGlb.gltf.materials.length, 1);
        assert.equal(singleGlb.gltf.materials[0].name, 'gold');
        assert.equal(singleGlb.gltf.materials[0].pbrMetallicRoughness.metallicFactor, 0.9);
        assert.equal(singleGlb.gltf.materials[0].pbrMetallicRoughness.roughnessFactor, 0.25);

        const planeGeo = new THREE.PlaneGeometry(2, 2);
        const multiOut = path.join(tmpRoot, 'multi.glb');
        const multiRes = writeSceneAsGlb(
          [
            {
              name: 'metal_part',
              geometry: boxGeo,
              material: { name: 'steel', color: 0xaab0b8, metallic: 0.95, roughness: 0.2 }
            },
            {
              name: 'textured_screen',
              geometry: planeGeo,
              material: {
                name: 'screen',
                color: 0xffffff,
                metallic: 0.0,
                roughness: 0.15,
                emissive: [0.2, 0.4, 0.8],
                baseColorTexturePng: samplePng
              }
            }
          ],
          multiOut
        );
        assert.equal(multiRes.triangleCount, 14);
        const multiGlb = parseGlb(multiOut);
        assert.equal(multiGlb.gltf.meshes.length, 2);
        assert.equal(multiGlb.gltf.materials.length, 2);
        assert.equal(multiGlb.gltf.materials[0].name, 'steel');
        assert.equal(multiGlb.gltf.materials[1].name, 'screen');
        assert.deepEqual(multiGlb.gltf.materials[1].emissiveFactor, [0.2, 0.4, 0.8]);
        assert.ok(
          multiGlb.gltf.meshes[1].primitives[0].attributes.TEXCOORD_0 !== undefined,
          'Textured mesh must include TEXCOORD_0'
        );
        assert.equal(multiGlb.gltf.images.length, 1);
        assert.equal(multiGlb.gltf.images[0].mimeType, 'image/png');
        assert.equal(multiGlb.gltf.textures.length, 1);
        assert.equal(multiGlb.gltf.textures[0].sampler, 0);
        assert.equal(multiGlb.gltf.samplers.length, 1);

        const imgView = multiGlb.gltf.bufferViews[multiGlb.gltf.images[0].bufferView];
        const embedded = multiGlb.bin.subarray(imgView.byteOffset, imgView.byteOffset + imgView.byteLength);
        assert.ok(embedded.subarray(0, 8).equals(PNG_MAGIC), 'Embedded image bytes must start with PNG magic');
        assert.equal(embedded.length, samplePng.length);

        assert.throws(
          () => writeSceneAsGlb([], path.join(tmpRoot, 'empty.glb')),
          /Cannot write empty scene to GLB/
        );
        boxGeo.dispose();
        planeGeo.dispose();
      }
    },
    {
      name: '2. roundedBox + tesselforge_pattern + cylinderAxis + boolean guard',
      fn: async () => {
        const rb = await callTool(deps, 'tesselforge_build_part', {
          partId: 'p2_rbox',
          primitive: 'roundedBox',
          width: 2.0,
          height: 1.0,
          depth: 0.5,
          cornerRadius: 0.1,
          bevel: 0.02,
          material: 'satinBlackEnamel'
        });
        assert.equal(rb.success, true);
        approx(rb.bounds.max[0] - rb.bounds.min[0], 2.0, 1e-2, 'roundedBox width');
        approx(rb.bounds.max[1] - rb.bounds.min[1], 1.0, 1e-2, 'roundedBox height');
        approx(rb.bounds.max[2] - rb.bounds.min[2], 0.5, 1e-2, 'roundedBox depth');

        const cylX = await callTool(deps, 'tesselforge_build_part', {
          partId: 'p2_cyl_x',
          primitive: 'cylinder',
          radius: 0.25,
          height: 2.0,
          cylinderAxis: 'x'
        });
        const cylY = await callTool(deps, 'tesselforge_build_part', {
          partId: 'p2_cyl_y',
          primitive: 'cylinder',
          radius: 0.25,
          height: 2.0,
          cylinderAxis: 'y'
        });
        const cylZ = await callTool(deps, 'tesselforge_build_part', {
          partId: 'p2_cyl_z',
          primitive: 'cylinder',
          radius: 0.25,
          height: 2.0,
          cylinderAxis: 'z'
        });
        approx(cylX.bounds.max[0] - cylX.bounds.min[0], 2.0, 1e-2, 'cylX span X');
        approx(cylX.bounds.max[1] - cylX.bounds.min[1], 0.5, 1e-2, 'cylX span Y');
        approx(cylY.bounds.max[1] - cylY.bounds.min[1], 2.0, 1e-2, 'cylY span Y');
        approx(cylY.bounds.max[0] - cylY.bounds.min[0], 0.5, 1e-2, 'cylY span X');
        approx(cylZ.bounds.max[2] - cylZ.bounds.min[2], 2.0, 1e-2, 'cylZ span Z');
        approx(cylZ.bounds.max[0] - cylZ.bounds.min[0], 0.5, 1e-2, 'cylZ span X');

        const patLinear = await callTool(deps, 'tesselforge_pattern', {
          solidId: 'p2_rbox',
          outPrefix: 'p2_lin',
          mode: 'linear',
          count: 3,
          step: [2.5, 0, 0],
          exportFiles: false
        });
        assert.equal(patLinear.count, 3);
        assert.deepEqual(patLinear.solidIds, ['p2_lin_0', 'p2_lin_1', 'p2_lin_2']);
        assert.ok(!fs.existsSync(path.join(assetsDir, 'p2_lin_0.obj')), 'exportFiles:false must not write OBJ');

        const patGrid = await callTool(deps, 'tesselforge_pattern', {
          solidId: 'p2_rbox',
          outPrefix: 'p2_grd',
          mode: 'grid',
          cols: 2,
          rows: 3,
          stepX: 2.2,
          stepZ: 1.5,
          exportFiles: true
        });
        assert.equal(patGrid.count, 6);
        assert.ok(fs.existsSync(path.join(assetsDir, 'p2_grd_0.obj')), 'exportFiles:true must write OBJ');
        assert.ok(fs.existsSync(path.join(assetsDir, 'p2_grd_5.glb')), 'exportFiles:true must write GLB');

        const patRadFull = await callTool(deps, 'tesselforge_pattern', {
          solidId: 'p2_cyl_z',
          outPrefix: 'p2_rad_full',
          mode: 'radial',
          count: 4,
          radius: 3.0,
          axis: 'y',
          startAngleDeg: 0,
          endAngleDeg: 360
        });
        assert.equal(patRadFull.count, 4);
        const radFullMeasure = await callTool(deps, 'tesselforge_measure_and_check', {
          solidIds: patRadFull.solidIds,
          checkClearances: false
        });
        const cx0 = radFullMeasure.parts[0].centerOfMass[0];
        const cz0 = radFullMeasure.parts[0].centerOfMass[2];
        const cx2 = radFullMeasure.parts[2].centerOfMass[0];
        const cz2 = radFullMeasure.parts[2].centerOfMass[2];
        approx(cx0, 3.0, 1e-2, 'radial full i=0 X');
        approx(cz0, 0.0, 1e-2, 'radial full i=0 Z');
        approx(cx2, -3.0, 1e-2, 'radial full i=2 X (180 deg)');
        approx(cz2, 0.0, 1e-2, 'radial full i=2 Z (180 deg)');

        const patRadArc = await callTool(deps, 'tesselforge_pattern', {
          solidId: 'p2_cyl_z',
          outPrefix: 'p2_rad_arc',
          mode: 'radial',
          count: 3,
          radius: 2.0,
          axis: 'y',
          startAngleDeg: 0,
          endAngleDeg: 180
        });
        assert.equal(patRadArc.count, 3);
        const radArcMeasure = await callTool(deps, 'tesselforge_measure_and_check', {
          solidIds: patRadArc.solidIds,
          checkClearances: false
        });
        approx(radArcMeasure.parts[0].centerOfMass[0], 2.0, 1e-2, 'radial arc i=0 X');
        approx(radArcMeasure.parts[1].centerOfMass[2], 2.0, 1e-2, 'radial arc i=1 Z (90 deg)');
        approx(radArcMeasure.parts[2].centerOfMass[0], -2.0, 1e-2, 'radial arc i=2 X (180 deg)');

        const limitErr = await callToolExpectError(deps, 'tesselforge_pattern', {
          solidId: 'p2_rbox',
          outPrefix: 'p2_too_many',
          mode: 'linear',
          count: 1001
        });
        assert.match(limitErr, /exceeds maximum/i);

        const boolErr = await callToolExpectError(deps, 'tesselforge_boolean', {
          op: 'union',
          a: 'p2_rbox',
          b: 'p2_cyl_z',
          outId: 'p2_bool_fail'
        });
        assert.match(boolErr, /manifold-3d solids|Geometry-only/i);
      }
    },
    {
      name: '3. tesselforge_merge (mixed solids, materials, emissive, PNG texture, cleanupParts, missing IDs)',
      fn: async () => {
        await callTool(deps, 'tesselforge_build_part', {
          partId: 'm_manifold',
          primitive: 'box',
          width: 2,
          height: 1,
          depth: 2,
          material: 'brushedSteel'
        });
        await callTool(deps, 'tesselforge_build_part', {
          partId: 'm_rbox',
          primitive: 'roundedBox',
          width: 1.2,
          height: 0.4,
          depth: 1.2,
          material: 'satinBlackEnamel'
        });
        assert.ok(fs.existsSync(path.join(assetsDir, 'm_manifold.obj')));
        assert.ok(fs.existsSync(path.join(assetsDir, 'm_rbox.glb')));

        const mergeRes = await callTool(deps, 'tesselforge_merge', {
          outId: 'm_assembly',
          solidIds: ['m_manifold', 'm_rbox', 'does_not_exist'],
          materials: { m_manifold: 'agedBrass', m_rbox: 'polishedNickel' },
          emissive: { m_rbox: [0.1, 0.5, 0.9] },
          textures: { m_rbox: 'sample_tex.png' },
          cleanupParts: true
        });
        assert.equal(mergeRes.success, true);
        assert.equal(mergeRes.partCount, 2);
        assert.deepEqual(mergeRes.missing, ['does_not_exist']);

        const outGlbPath = path.join(assetsDir, 'm_assembly.glb');
        assert.ok(fs.existsSync(outGlbPath), 'Merged GLB must exist');
        assert.ok(!fs.existsSync(path.join(assetsDir, 'm_manifold.obj')), 'm_manifold.obj should be deleted');
        assert.ok(!fs.existsSync(path.join(assetsDir, 'm_manifold.glb')), 'm_manifold.glb should be deleted');
        assert.ok(!fs.existsSync(path.join(assetsDir, 'm_rbox.obj')), 'm_rbox.obj should be deleted');
        assert.ok(!fs.existsSync(path.join(assetsDir, 'm_rbox.glb')), 'm_rbox.glb should be deleted');

        const glb = parseGlb(outGlbPath);
        assert.equal(glb.gltf.materials.length, 2);
        assert.equal(glb.gltf.materials[0].name, 'agedBrass');
        assert.equal(glb.gltf.materials[1].name, 'polishedNickel');
        assert.deepEqual(glb.gltf.materials[1].emissiveFactor, [0.1, 0.5, 0.9]);
        assert.equal(glb.gltf.images.length, 1);
        assert.equal(glb.gltf.textures.length, 1);
        assert.equal(glb.gltf.textures[0].sampler, 0);
        const iv = glb.gltf.bufferViews[glb.gltf.images[0].bufferView];
        assert.ok(glb.bin.subarray(iv.byteOffset, iv.byteOffset + 8).equals(PNG_MAGIC));
      }
    },
    {
      name: '4. tesselforge_measure_and_check (2x3x4 box, clearances, density/unit scaling, laptop_15in_pro.glb)',
      fn: async () => {
        await callTool(deps, 'tesselforge_build_part', {
          partId: 'mc_box',
          primitive: 'box',
          width: 2,
          height: 3,
          depth: 4
        });
        const boxCheck = await callTool(deps, 'tesselforge_measure_and_check', {
          solidIds: ['mc_box'],
          materialDensityKgPerM3: 1000,
          unitScaleToMeters: 0.1
        });
        assert.equal(boxCheck.partCount, 1);
        const p = boxCheck.parts[0];
        approx(p.volume, 24, 1e-3, '2x3x4 volume');
        approx(p.surfaceArea, 52, 1e-3, '2x3x4 surface area');
        approx(p.centerOfMass[0], 0, 1e-4, 'CoM X');
        approx(p.centerOfMass[1], 0, 1e-4, 'CoM Y');
        approx(p.centerOfMass[2], 0, 1e-4, 'CoM Z');
        assert.equal(p.isWatertight, true);
        assert.equal(p.openEdges, 0);
        // 24 * (0.1^3) * 1000 = 24 kg
        approx(boxCheck.summary.estimatedMassKg, 24, 1e-3, 'estimatedMassKg scaling');

        await callTool(deps, 'tesselforge_build_part', { partId: 'c_origin', primitive: 'box', width: 1, height: 1, depth: 1 });
        await callTool(deps, 'tesselforge_transform', { solidId: 'c_origin', outId: 'c_sep', translate: [2.5, 0, 0] });
        await callTool(deps, 'tesselforge_transform', { solidId: 'c_origin', outId: 'c_touch', translate: [1.0, 0, 0] });
        await callTool(deps, 'tesselforge_transform', { solidId: 'c_origin', outId: 'c_overlap', translate: [0.6, 0, 0] });

        const cl = await callTool(deps, 'tesselforge_measure_and_check', {
          solidIds: ['c_origin', 'c_sep', 'c_touch', 'c_overlap'],
          checkClearances: true
        });
        const findPair = (a: string, b: string) =>
          cl.clearanceChecks.find((c: any) => (c.a === a && c.b === b) || (c.a === b && c.b === a));

        const sep = findPair('c_origin', 'c_sep');
        assert.ok(sep && sep.status === 'separated' && sep.clearance > 0, `Expected separated gap, got ${JSON.stringify(sep)}`);
        approx(sep.clearance, 1.5, 1e-3, 'separated clearance');

        const touch = findPair('c_origin', 'c_touch');
        assert.ok(touch && touch.status === 'touching', `Expected touching, got ${JSON.stringify(touch)}`);
        approx(touch.clearance, 0, 1e-3, 'touching clearance');

        const ov = findPair('c_origin', 'c_overlap');
        assert.ok(ov && ov.status === 'overlap' && ov.clearance < 0, `Expected overlap, got ${JSON.stringify(ov)}`);
        approx(ov.clearance, -0.4, 1e-3, 'overlap penetration');
        assert.equal(cl.clearanceChecks[0].status, 'overlap', 'Overlaps must be sorted first');

        assert.ok(fs.existsSync(LAPTOP_GLB), `Missing fixture: ${LAPTOP_GLB}`);
        const laptop = await callTool(deps, 'tesselforge_measure_and_check', {
          filePath: LAPTOP_GLB,
          checkClearances: true
        });
        assert.equal(laptop.success, true);
        assert.ok(laptop.partCount > 50, `Expected many laptop parts, got ${laptop.partCount}`);
        assert.ok(laptop.summary.totalTriangles > 1000);
        assert.ok(laptop.summary.watertightPartCount > 0);
      }
    },
    {
      name: '5. tesselforge_delete_asset (valid delete + reject path traversal)',
      fn: async () => {
        const victim = path.join(assetsDir, 'delete_me.glb');
        fs.writeFileSync(victim, Buffer.from('placeholder'));
        const outside = path.join(tmpRoot, 'do_not_delete.txt');
        fs.writeFileSync(outside, 'keep');

        const delRes = await callTool(deps, 'tesselforge_delete_asset', {
          filePath: 'delete_me.glb'
        });
        assert.equal(delRes.success, true);
        assert.ok(!fs.existsSync(victim), 'Target file inside assetsDir must be deleted');

        await callToolExpectError(deps, 'tesselforge_delete_asset', {
          filePath: '../do_not_delete.txt'
        });
        assert.ok(fs.existsSync(outside), 'Path traversal must NOT delete outside file');
      }
    },
    {
      name: '6. TESSELFORGE_ASSETS_DIR + McpStdioServer.ts FIFO ordering',
      fn: async () => {
        const isoDir = path.join(tmpRoot, 'stdio-isolated-assets');
        await runStdioPipelineTest(isoDir);
      }
    },
    {
      name: '7. tesselforge_get_scene_delta (revision increments, inlineBytesBase64, unchanged when matched)',
      fn: async () => {
        const initial = await callTool(deps, 'tesselforge_get_scene_delta', { sinceRevision: 0 });
        const revBefore = initial.revision as number;

        await callTool(deps, 'tesselforge_build_part', {
          partId: 'delta_probe',
          primitive: 'box',
          width: 1,
          height: 1,
          depth: 1
        });

        const updated = await callTool(deps, 'tesselforge_get_scene_delta', { sinceRevision: revBefore });
        assert.equal(updated.changed, true);
        assert.ok(updated.revision > revBefore, `Expected revision > ${revBefore}, got ${updated.revision}`);
        assert.equal(typeof updated.inlineBytesBase64, 'string');
        assert.ok(updated.inlineBytesBase64.length > 100, 'Expected non-empty base64 GLB payload');

        const same = await callTool(deps, 'tesselforge_get_scene_delta', { sinceRevision: updated.revision });
        assert.equal(same.changed, false);
        assert.equal(same.revision, updated.revision);
      }
    },
    {
      name: '8. tesselforge_render_png (headless render of laptop_15in_pro.glb)',
      fn: async () => {
        const outPng = path.join(tmpRoot, 'laptop_phase2_test.png');
        const res = await callTool(deps, 'tesselforge_render_png', {
          filePath: LAPTOP_GLB,
          outputPath: outPng,
          width: 1280,
          height: 720,
          preset: 'iso'
        });
        assert.equal(res.success, true);
        assert.equal(path.resolve(res.outputPath), path.resolve(outPng));
        assert.ok(fs.existsSync(outPng), 'Rendered PNG file must exist at requested outputPath');
        const pngBuf = fs.readFileSync(outPng);
        assert.ok(pngBuf.subarray(0, 8).equals(PNG_MAGIC), 'Output must have valid PNG magic bytes');
        assert.ok(pngBuf.length > 50000, `Expected non-trivial render > 50000 bytes, got ${pngBuf.length}`);
      }
    },
    {
      name: '9. viewportHtml.ts integrity (scripts parse, Phase 1/2 tokens, zero emojis)',
      fn: () => {
        const html = getViewportHtml();
        const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
        assert.equal(scripts.length, 2, `Expected 2 inline <script> blocks, got ${scripts.length}`);
        for (let i = 0; i < scripts.length; i++) {
          assert.ok(scripts[i].length > 1000, `Script[${i}] unexpectedly short (${scripts[i].length})`);
          new Function(scripts[i]);
        }

        const requiredTokens = [
          'PMREMGenerator',
          'rngExplode',
          'localClippingEnabled',
          'btnClay',
          'btnLive',
          'btnRender',
          'btnDelete',
          'partTooltip',
          'partDimsCard'
        ];
        for (const token of requiredTokens) {
          assert.ok(html.includes(token), `viewportHtml missing required token: ${token}`);
        }

        const vpSource = fs.readFileSync(path.join(REPO_ROOT, 'src', 'engine', 'viewportHtml.ts'), 'utf8');
        assert.ok(!EMOJI_REGEX.test(vpSource), 'src/engine/viewportHtml.ts must contain zero UTF-8 emojis');
        assert.ok(!EMOJI_REGEX.test(scripts[1]), 'viewportHtml inline app script must contain zero UTF-8 emojis');
      }
    }
  ];

  let passed = 0;
  let failed = 0;

  try {
    console.log('=== TesselForge Phase 2 Test Suite ===');
    for (const tc of tests) {
      const start = Date.now();
      try {
        await tc.fn();
        const ms = Date.now() - start;
        console.log(`[OK] ${tc.name} (${ms}ms)`);
        passed++;
      } catch (err) {
        const ms = Date.now() - start;
        console.error(`[FAIL] ${tc.name} (${ms}ms)`);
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
