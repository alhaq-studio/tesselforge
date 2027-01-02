import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { handleMcpJsonRpc, type AgentHubDeps, type JsonRpcResponse } from '../../src/server/agentHub';
import { ProjectContextManager } from '../../src/pipeline/ProjectContextManager';

const SCRATCH_DIR = '/home/habib/.gemini/antigravity/brain/1c937c33-b2f7-4189-99bb-e6ef6db8b1df/scratch';
const WORKSPACE_ASSETS = path.resolve(process.cwd(), '3d-assets');
const PLUGIN_DATA_ASSETS = '/home/habib/.gemini/antigravity/plugin_data/tesselforge/3d-assets';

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
    } as AgentHubDeps;
}

let rpcSeq = 1;
async function executeMcpTool(name: string, args: Record<string, unknown>, deps: AgentHubDeps): Promise<any> {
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

/** Parses an ASCII OBJ string written by tesselforge_build_part into a binary STL buffer. */
function objToBinaryStl(objText: string, scale = 1.0): Buffer {
    const verts: Array<[number, number, number]> = [];
    const tris: Array<[number, number, number]> = [];
    for (const rawLine of objText.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (line.startsWith('v ')) {
            const p = line.split(/\s+/);
            verts.push([Number(p[1]) * scale, Number(p[2]) * scale, Number(p[3]) * scale]);
        } else if (line.startsWith('f ')) {
            const tokens = line.split(/\s+/).slice(1).map((t) => parseInt(t.split('/')[0], 10) - 1);
            for (let i = 1; i + 1 < tokens.length; i++) {
                tris.push([tokens[0], tokens[i], tokens[i + 1]]);
            }
        }
    }
    const buf = Buffer.alloc(84 + tris.length * 50);
    buf.write('TesselForge binary STL', 0, 'ascii');
    buf.writeUInt32LE(tris.length, 80);
    let offset = 84;
    for (const [i0, i1, i2] of tris) {
        const a = verts[i0];
        const b = verts[i1];
        const c = verts[i2];
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
        const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len; ny /= len; nz /= len;
        buf.writeFloatLE(nx, offset); offset += 4;
        buf.writeFloatLE(ny, offset); offset += 4;
        buf.writeFloatLE(nz, offset); offset += 4;
        for (const p of [a, b, c]) {
            buf.writeFloatLE(p[0], offset); offset += 4;
            buf.writeFloatLE(p[1], offset); offset += 4;
            buf.writeFloatLE(p[2], offset); offset += 4;
        }
        buf.writeUInt16LE(0, offset); offset += 2;
    }
    return buf;
}

/** Builds a minimal valid binary STL cube for C1 local URDF mesh testing. */
function makeCubeBinaryStl(half = 0.08): Buffer {
    const v = [
        [-half, -half, -half], [half, -half, -half], [half, half, -half], [-half, half, -half],
        [-half, -half, half], [half, -half, half], [half, half, half], [-half, half, half]
    ];
    const faces = [
        [0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7],
        [0, 1, 5], [0, 5, 4], [2, 3, 7], [2, 7, 6],
        [0, 4, 7], [0, 7, 3], [1, 2, 6], [1, 6, 5]
    ];
    const buf = Buffer.alloc(84 + faces.length * 50);
    buf.write('TesselForge cube STL', 0, 'ascii');
    buf.writeUInt32LE(faces.length, 80);
    let offset = 84;
    for (const [i0, i1, i2] of faces) {
        const a = v[i0], b = v[i1], c = v[i2];
        buf.writeFloatLE(0, offset); offset += 4;
        buf.writeFloatLE(0, offset); offset += 4;
        buf.writeFloatLE(1, offset); offset += 4;
        for (const p of [a, b, c]) {
            buf.writeFloatLE(p[0], offset); offset += 4;
            buf.writeFloatLE(p[1], offset); offset += 4;
            buf.writeFloatLE(p[2], offset); offset += 4;
        }
        buf.writeUInt16LE(0, offset); offset += 2;
    }
    return buf;
}

function buildGearedCobotUrdf(): string {
    return `<?xml version="1.0"?>
<robot name="tesselforge_geared_cobot_6dof">
  <material name="dark_chassis"><color rgba="0.16 0.17 0.20 1"/></material>
  <material name="brushed_alum"><color rgba="0.72 0.74 0.78 1"/></material>
  <material name="machined_brass"><color rgba="0.78 0.62 0.28 1"/></material>
  <material name="hardened_steel"><color rgba="0.46 0.49 0.54 1"/></material>
  <material name="led_emerald"><color rgba="0.12 0.88 0.46 1"/></material>
  <material name="rubber_pad"><color rgba="0.10 0.10 0.11 1"/></material>

  <link name="base_link">
    <visual>
      <origin xyz="0 0 0.015" rpy="0 0 0"/>
      <geometry><cylinder radius="0.115" length="0.03"/></geometry>
      <material name="dark_chassis"/>
    </visual>
    <visual>
      <origin xyz="0 0 0.045" rpy="0 0 0"/>
      <geometry><mesh filename="meshes/gear_base_ring.stl" scale="1 1 1"/></geometry>
      <material name="machined_brass"/>
    </visual>
    <visual>
      <origin xyz="0 0 0.068" rpy="0 0 0"/>
      <geometry><cylinder radius="0.072" length="0.018"/></geometry>
      <material name="led_emerald"/>
    </visual>
  </link>

  <joint name="joint_1_base" type="revolute">
    <parent link="base_link"/>
    <child link="turret_link"/>
    <origin xyz="0 0 0.078" rpy="0 0 0"/>
    <axis xyz="0 0 1"/>
    <limit lower="-3.14159" upper="3.14159" effort="120" velocity="2.5"/>
  </joint>

  <link name="turret_link">
    <visual>
      <origin xyz="0 0 0.055" rpy="0 0 0"/>
      <geometry><cylinder radius="0.068" length="0.11"/></geometry>
      <material name="brushed_alum"/>
    </visual>
    <visual>
      <origin xyz="0 0.068 0.09" rpy="1.5708 0 0"/>
      <geometry><mesh filename="meshes/gear_shoulder.stl" scale="1 1 1"/></geometry>
      <material name="machined_brass"/>
    </visual>
    <visual>
      <origin xyz="0 -0.068 0.09" rpy="1.5708 0 0"/>
      <geometry><mesh filename="meshes/gear_shoulder.stl" scale="1 1 1"/></geometry>
      <material name="hardened_steel"/>
    </visual>
  </link>

  <joint name="joint_2_shoulder" type="revolute">
    <parent link="turret_link"/>
    <child link="upper_arm_link"/>
    <origin xyz="0 0 0.09" rpy="0 0 0"/>
    <axis xyz="0 1 0"/>
    <limit lower="-1.9" upper="1.9" effort="150" velocity="2.0"/>
  </joint>

  <link name="upper_arm_link">
    <visual>
      <origin xyz="0 0 0.16" rpy="0 0 0"/>
      <geometry><box size="0.074 0.066 0.32"/></geometry>
      <material name="brushed_alum"/>
    </visual>
    <visual>
      <origin xyz="0.042 0 0.16" rpy="0 0 0"/>
      <geometry><box size="0.012 0.036 0.24"/></geometry>
      <material name="dark_chassis"/>
    </visual>
    <visual>
      <origin xyz="0 0.054 0.32" rpy="1.5708 0 0"/>
      <geometry><mesh filename="meshes/gear_elbow.stl" scale="1 1 1"/></geometry>
      <material name="machined_brass"/>
    </visual>
    <visual>
      <origin xyz="0 -0.054 0.32" rpy="1.5708 0 0"/>
      <geometry><mesh filename="meshes/gear_elbow.stl" scale="1 1 1"/></geometry>
      <material name="hardened_steel"/>
    </visual>
  </link>

  <joint name="joint_3_elbow" type="revolute">
    <parent link="upper_arm_link"/>
    <child link="forearm_link"/>
    <origin xyz="0 0 0.32" rpy="0 0 0"/>
    <axis xyz="0 1 0"/>
    <limit lower="-2.4" upper="2.4" effort="90" velocity="2.5"/>
  </joint>

  <link name="forearm_link">
    <visual>
      <origin xyz="0 0 0.14" rpy="0 0 0"/>
      <geometry><cylinder radius="0.038" length="0.28"/></geometry>
      <material name="brushed_alum"/>
    </visual>
    <visual>
      <origin xyz="0 0 0.275" rpy="0 0 0"/>
      <geometry><mesh filename="meshes/gear_wrist.stl" scale="1 1 1"/></geometry>
      <material name="machined_brass"/>
    </visual>
  </link>

  <joint name="joint_4_wrist_roll" type="continuous">
    <parent link="forearm_link"/>
    <child link="wrist_roll_link"/>
    <origin xyz="0 0 0.285" rpy="0 0 0"/>
    <axis xyz="0 0 1"/>
  </joint>

  <link name="wrist_roll_link">
    <visual>
      <origin xyz="0 0 0.03" rpy="0 0 0"/>
      <geometry><cylinder radius="0.034" length="0.06"/></geometry>
      <material name="dark_chassis"/>
    </visual>
  </link>

  <joint name="joint_5_wrist_pitch" type="revolute">
    <parent link="wrist_roll_link"/>
    <child link="wrist_pitch_link"/>
    <origin xyz="0 0 0.06" rpy="0 0 0"/>
    <axis xyz="0 1 0"/>
    <limit lower="-2.1" upper="2.1" effort="35" velocity="3.5"/>
  </joint>

  <link name="wrist_pitch_link">
    <visual>
      <origin xyz="0 0.034 0" rpy="1.5708 0 0"/>
      <geometry><mesh filename="meshes/gear_wrist.stl" scale="0.85 0.85 0.85"/></geometry>
      <material name="hardened_steel"/>
    </visual>
    <visual>
      <origin xyz="0 0 0.03" rpy="0 0 0"/>
      <geometry><box size="0.044 0.115 0.028"/></geometry>
      <material name="brushed_alum"/>
    </visual>
    <visual>
      <origin xyz="0.028 0 0.025" rpy="0 1.5708 0"/>
      <geometry><cylinder radius="0.011" length="0.016"/></geometry>
      <material name="led_emerald"/>
    </visual>
  </link>

  <joint name="gripper_slide" type="prismatic">
    <parent link="wrist_pitch_link"/>
    <child link="gripper_jaw_left"/>
    <origin xyz="0 0.026 0.044" rpy="0 0 0"/>
    <axis xyz="0 1 0"/>
    <limit lower="0.0" upper="0.032" effort="25" velocity="0.2"/>
  </joint>

  <link name="gripper_jaw_left">
    <visual>
      <origin xyz="0 0 0.04" rpy="0 0 0"/>
      <geometry><box size="0.022 0.012 0.08"/></geometry>
      <material name="hardened_steel"/>
    </visual>
    <visual>
      <origin xyz="0 -0.007 0.052" rpy="0 0 0"/>
      <geometry><box size="0.02 0.004 0.046"/></geometry>
      <material name="rubber_pad"/>
    </visual>
  </link>

  <joint name="gripper_jaw_right_joint" type="prismatic">
    <parent link="wrist_pitch_link"/>
    <child link="gripper_jaw_right"/>
    <origin xyz="0 -0.026 0.044" rpy="0 0 0"/>
    <axis xyz="0 1 0"/>
    <limit lower="-0.032" upper="0.0" effort="25" velocity="0.2"/>
    <mimic joint="gripper_slide" multiplier="-1" offset="0"/>
  </joint>

  <link name="gripper_jaw_right">
    <visual>
      <origin xyz="0 0 0.04" rpy="0 0 0"/>
      <geometry><box size="0.022 0.012 0.08"/></geometry>
      <material name="hardened_steel"/>
    </visual>
    <visual>
      <origin xyz="0 0.007 0.052" rpy="0 0 0"/>
      <geometry><box size="0.02 0.004 0.046"/></geometry>
      <material name="rubber_pad"/>
    </visual>
  </link>
</robot>
`;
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
    console.log('=== TesselForge Batch C Test Suite (C1 + C2 + C3 + C4 Gear + Geared Arm Stress Test) ===');
    fs.mkdirSync(SCRATCH_DIR, { recursive: true });
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'tesselforge-batchc-'));
    const assetsDir = path.join(tmpRoot, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });
    const deps = makeDeps(assetsDir);
    const results: TestResult[] = [];

    try {
        // C1: Offline local URDF <mesh> bundling + safety rejections + headless render
        await runGroup('1. C1: Local URDF <mesh> bundling, unsafe rejection, headless STL render', async () => {
            const stlPath = path.join(assetsDir, 'link_mesh.stl');
            fs.writeFileSync(stlPath, makeCubeBinaryStl(0.09));
            const urdfPath = path.join(assetsDir, 'local_mesh_test.urdf');
            fs.writeFileSync(
                urdfPath,
                `<?xml version="1.0"?>
<robot name="mesh_test">
  <link name="base_link">
    <visual>
      <origin xyz="0 0 0.09"/>
      <geometry><mesh filename="link_mesh.stl"/></geometry>
      <material name="brass"><color rgba="0.8 0.65 0.3 1"/></material>
    </visual>
    <visual>
      <geometry><mesh filename="http://evil.example/remote.stl"/></geometry>
    </visual>
    <visual>
      <geometry><mesh filename="../escape.stl"/></geometry>
    </visual>
  </link>
</robot>`,
                'utf8'
            );

            const preview = await executeMcpTool('tesselforge_preview_3d', { filePath: 'local_mesh_test.urdf', includeBytes: true }, deps);
            assert.equal(preview.success, true);
            assert.ok(preview.urdfMeshMap && preview.urdfMeshMap['link_mesh.stl'], 'expected link_mesh.stl in urdfMeshMap');
            assert.ok(preview.urdfMeshMap['link_mesh.stl'].base64.length > 100);
            assert.ok(Array.isArray(preview.skippedUrdfMeshes));
            assert.ok(preview.skippedUrdfMeshes.includes('http://evil.example/remote.stl'));
            assert.ok(preview.skippedUrdfMeshes.includes('../escape.stl'));

            const renderOut = path.join(SCRATCH_DIR, 'urdf_local_mesh.png');
            const rendered = await executeMcpTool('tesselforge_render_png', {
                filePath: 'local_mesh_test.urdf',
                outputPath: renderOut,
                width: 800,
                height: 600,
                preset: 'iso'
            }, deps);
            assert.equal(rendered.success, true);
            assert.ok(fs.existsSync(renderOut) && fs.statSync(renderOut).size > 5000, 'urdf_local_mesh.png must be > 5 KB');
        }, results);

        // C2a: Rapier convexHull drop + ground contact
        await runGroup('2. C2: Rapier convexHull rigid-body drop onto ground', async () => {
            const sim = await executeMcpTool('tesselforge_simulate', {
                steps: 120,
                groundY: 0,
                bodies: [
                    {
                        id: 'tetra_hull',
                        shape: 'convexHull',
                        position: [0, 2.0, 0],
                        mass: 1.5,
                        vertices: [
                            0, 0.5, 0,
                            -0.4, -0.3, -0.4,
                            0.4, -0.3, -0.4,
                            0, -0.3, 0.45
                        ]
                    }
                ]
            }, deps);
            assert.equal(sim.success, true);
            assert.ok(sim.groundContacts.includes('tetra_hull'), 'tetra_hull must touch ground');
            const body = sim.finalBodies.find((b: any) => b.id === 'tetra_hull');
            assert.ok(body.position[1] < 1.0 && body.position[1] > -0.1, `unexpected resting Y: ${body.position[1]}`);
        }, results);

        // C2b: Rapier static trimesh ramp + rolling sphere
        await runGroup('3. C2: Rapier static trimesh ramp + dynamic rolling sphere', async () => {
            const sim = await executeMcpTool('tesselforge_simulate', {
                steps: 180,
                groundY: 0,
                bodies: [
                    {
                        id: 'ramp',
                        shape: 'trimesh',
                        position: [0, 0, 0],
                        mass: 0,
                        vertices: [
                            -2, 2.0, -1,
                            2, 0.2, -1,
                            2, 0.2, 1,
                            -2, 2.0, 1
                        ],
                        indices: [0, 2, 1, 0, 3, 2]
                    },
                    {
                        id: 'ball',
                        shape: 'sphere',
                        radius: 0.25,
                        position: [-1.4, 2.2, 0],
                        mass: 1.0,
                        friction: 0.2
                    }
                ]
            }, deps);
            assert.equal(sim.success, true);
            const ball = sim.finalBodies.find((b: any) => b.id === 'ball');
            assert.ok(ball.displacement > 0.5, `ball should roll down ramp (disp=${ball.displacement})`);
            assert.ok(ball.position[0] > -0.8, `ball should move +X down slope (x=${ball.position[0]})`);
            assert.ok(sim.contacts.some((c: any) => c.a === 'ball' && c.b === 'ramp'), 'ball must register contact with ramp');
        }, results);

        // C2c: Rapier articulated revolute pendulum + prismatic slider with limits
        await runGroup('4. C2: Rapier articulated revolute pendulum & prismatic slider limits', async () => {
            const rev = await executeMcpTool('tesselforge_simulate', {
                steps: 120,
                groundY: -10,
                bodies: [
                    { id: 'anchor', shape: 'box', size: [0.2, 0.2, 0.2], position: [0, 3, 0], mass: 0 },
                    { id: 'bob', shape: 'sphere', radius: 0.2, position: [1.0, 3, 0], mass: 1.0 }
                ],
                joints: [
                    {
                        id: 'hinge',
                        type: 'revolute',
                        bodyA: 'anchor',
                        bodyB: 'bob',
                        anchorA: [0, 0, 0],
                        anchorB: [-1.0, 0, 0],
                        axis: [0, 0, 1]
                    }
                ]
            }, deps);
            assert.equal(rev.jointCount, 1);
            const bob = rev.finalBodies.find((b: any) => b.id === 'bob');
            const dist = Math.hypot(bob.position[0] - 0, bob.position[1] - 3, bob.position[2] - 0);
            assert.ok(Math.abs(dist - 1.0) < 0.08, `pendulum bob must remain ~1.0 m from anchor (got ${dist.toFixed(4)})`);
            assert.ok(bob.position[1] < 2.8, `pendulum bob should swing downward under gravity (y=${bob.position[1]})`);

            const pris = await executeMcpTool('tesselforge_simulate', {
                steps: 120,
                groundY: -10,
                bodies: [
                    { id: 'rail', shape: 'box', size: [0.2, 0.2, 0.2], position: [0, 2, 0], mass: 0 },
                    { id: 'carriage', shape: 'box', size: [0.2, 0.2, 0.2], position: [0.5, 2, 0], mass: 1.0 }
                ],
                joints: [
                    {
                        id: 'slider',
                        type: 'prismatic',
                        bodyA: 'rail',
                        bodyB: 'carriage',
                        anchorA: [0.5, 0, 0],
                        anchorB: [0, 0, 0],
                        axis: [0, 1, 0],
                        limits: [-0.4, 0.4]
                    }
                ]
            }, deps);
            assert.equal(pris.jointCount, 1);
            const car = pris.finalBodies.find((b: any) => b.id === 'carriage');
            assert.ok(car.position[1] >= 1.55 && car.position[1] <= 1.7, `prismatic slider must hit lower -0.4 limit (~1.6, got y=${car.position[1]})`);
        }, results);

        // C3: Offline deterministic procedural world generator + headless render
        await runGroup('5. C3: Offline procedural world generator (pipeline="local") + render', async () => {
            const w1 = await executeMcpTool('tesselforge_generate_3d', {
                pipeline: 'local',
                generationType: 'world',
                prompt: 'alpine mountain valley with pine forest and glacial lake',
                seed: 4242,
                worldSize: 40,
                filename: 'local_world_alpine.glb'
            }, deps);
            const w2 = await executeMcpTool('tesselforge_generate_3d', {
                pipeline: 'local',
                generationType: 'world',
                prompt: 'alpine mountain valley with pine forest and glacial lake',
                seed: 4242,
                worldSize: 40,
                filename: 'local_world_alpine_copy.glb'
            }, deps);
            assert.equal(w1.success, true);
            assert.equal(w1.pipeline, 'local');
            assert.ok(w1.partCount >= 10, `expected >= 10 world parts, got ${w1.partCount}`);
            assert.ok(w1.bytes > 1000 && w1.bytes < 5 * 1024 * 1024, `world GLB size out of budget: ${w1.bytes}`);
            assert.equal(w1.bytes, w2.bytes, 'same seed + prompt must produce deterministic byte size');

            const renderOut = path.join(SCRATCH_DIR, 'local_world.png');
            const rendered = await executeMcpTool('tesselforge_render_png', {
                filePath: 'local_world_alpine.glb',
                outputPath: renderOut,
                width: 1280,
                height: 720,
                preset: 'iso'
            }, deps);
            assert.equal(rendered.success, true);
            assert.ok(fs.existsSync(renderOut) && fs.statSync(renderOut).size > 10000, 'local_world.png must be > 10 KB');
        }, results);

        // C4 + Geared 6-DOF URDF Robot Arm Stress Test
        await runGroup('6. C4 + Stress Test: Parametric spur gears + geared 6-DOF URDF cobot arm', async () => {
            const gearSpecs = [
                { id: 'gear_base_ring', teeth: 32, module: 0.0052, height: 0.032, boreRadius: 0.048, material: 'agedBrass' },
                { id: 'gear_shoulder', teeth: 24, module: 0.0044, height: 0.024, boreRadius: 0.022, material: 'agedBrass' },
                { id: 'gear_elbow', teeth: 20, module: 0.0038, height: 0.02, boreRadius: 0.016, material: 'agedBrass' },
                { id: 'gear_wrist', teeth: 16, module: 0.0032, height: 0.016, boreRadius: 0.012, material: 'brushedSteel' }
            ];

            const wsMeshDir = path.join(WORKSPACE_ASSETS, 'meshes');
            const pdMeshDir = path.join(PLUGIN_DATA_ASSETS, 'meshes');
            fs.mkdirSync(wsMeshDir, { recursive: true });
            fs.mkdirSync(pdMeshDir, { recursive: true });

            for (const g of gearSpecs) {
                const built = await executeMcpTool('tesselforge_build_part', {
                    partId: g.id,
                    primitive: 'gear',
                    teeth: g.teeth,
                    module: g.module,
                    height: g.height,
                    boreRadius: g.boreRadius,
                    cylinderAxis: 'z',
                    pressureAngleDeg: 20,
                    material: g.material
                }, deps);
                assert.equal(built.success, true);
                assert.equal(built.primitive, 'gear');
                assert.equal(built.teeth, g.teeth);
                assert.ok(built.triangleCount > g.teeth * 10, `gear ${g.id} should have toothed mesh triangles (got ${built.triangleCount})`);

                // Verify gear geometry with tesselforge_measure_and_check
                const check = await executeMcpTool('tesselforge_measure_and_check', {
                    filePath: `${g.id}.glb`,
                    densityKgPerM3: 8500
                }, deps);
                assert.equal(check.success, true);
                assert.equal(check.parts[0].isWatertight, true, `gear ${g.id} must be watertight`);
                assert.ok(check.parts[0].volume > 0 && check.summary.estimatedMassKg > 0, `gear ${g.id} must have positive volume/mass`);

                const objText = fs.readFileSync(path.join(assetsDir, `${g.id}.obj`), 'utf8');
                const stlBuf = objToBinaryStl(objText);
                fs.writeFileSync(path.join(wsMeshDir, `${g.id}.stl`), stlBuf);
                fs.writeFileSync(path.join(pdMeshDir, `${g.id}.stl`), stlBuf);
            }

            // Write geared 6-DOF URDF robot arm referencing the local .stl gear meshes
            const urdfText = buildGearedCobotUrdf();
            const wsUrdf = path.join(WORKSPACE_ASSETS, 'demo_arm_geared.urdf');
            const pdUrdf = path.join(PLUGIN_DATA_ASSETS, 'demo_arm_geared.urdf');
            fs.writeFileSync(wsUrdf, urdfText, 'utf8');
            fs.writeFileSync(pdUrdf, urdfText, 'utf8');

            const wsDeps = makeDeps(WORKSPACE_ASSETS);
            const preview = await executeMcpTool('tesselforge_preview_3d', {
                filePath: 'demo_arm_geared.urdf',
                includeBytes: true
            }, wsDeps);
            assert.equal(preview.success, true);
            for (const g of gearSpecs) {
                const key = `meshes/${g.id}.stl`;
                assert.ok(preview.urdfMeshMap && preview.urdfMeshMap[key], `missing ${key} in urdfMeshMap`);
            }

            // Physics stress test: simulate 2-link articulated gear arm under gravity
            const armSim = await executeMcpTool('tesselforge_simulate', {
                steps: 120,
                groundY: 0,
                bodies: [
                    { id: 'base', shape: 'cylinder', radius: 0.115, height: 0.08, position: [0, 0.04, 0], mass: 0 },
                    { id: 'upper_arm', shape: 'box', size: [0.074, 0.32, 0.066], position: [0, 0.25, 0], mass: 3.5 },
                    { id: 'forearm', shape: 'cylinder', radius: 0.038, height: 0.28, position: [0, 0.55, 0], mass: 1.8 }
                ],
                joints: [
                    { id: 'shoulder', type: 'revolute', bodyA: 'base', bodyB: 'upper_arm', anchorA: [0, 0.05, 0], anchorB: [0, -0.16, 0], axis: [0, 0, 1], limits: [-1.8, 1.8] },
                    { id: 'elbow', type: 'revolute', bodyA: 'upper_arm', bodyB: 'forearm', anchorA: [0, 0.16, 0], anchorB: [0, -0.14, 0], axis: [0, 0, 1], limits: [-2.2, 2.2] }
                ]
            }, wsDeps);
            assert.equal(armSim.jointCount, 2);

            // Headless render of demo_arm_geared.urdf with real local STL gear meshes
            const renderOut = path.join(SCRATCH_DIR, 'demo_arm_geared.png');
            const rendered = await executeMcpTool('tesselforge_render_png', {
                filePath: 'demo_arm_geared.urdf',
                outputPath: renderOut,
                width: 1280,
                height: 720,
                preset: 'iso',
                darkBackground: true
            }, wsDeps);
            assert.equal(rendered.success, true);
            assert.ok(fs.existsSync(renderOut) && fs.statSync(renderOut).size > 10000, 'demo_arm_geared.png must be > 10 KB');
        }, results);
    } finally {
        fs.rmSync(tmpRoot, { recursive: true, force: true });
    }

    const passed = results.filter((r) => r.ok).length;
    const failed = results.filter((r) => !r.ok).length;
    console.log(`\n=== Summary: ${passed} passed, ${failed} failed ===`);
    if (failed > 0) process.exit(1);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
