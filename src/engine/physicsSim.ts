import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';

export type SimBodyShape = 'box' | 'sphere' | 'cylinder' | 'convexHull' | 'trimesh';
export type SimJointType = 'fixed' | 'revolute' | 'prismatic';
export type SimFrictionCombineRule = 'average' | 'min' | 'multiply' | 'max';

export interface SimJointMotorInput {
    target: number;
    stiffness: number;
    damping: number;
    maxForce?: number;
}

export interface SimJointInput {
    id?: string;
    type: SimJointType;
    bodyA: string;
    bodyB: string;
    anchorA: [number, number, number];
    anchorB: [number, number, number];
    axis?: [number, number, number];
    limits?: [number, number];
    motor?: SimJointMotorInput;
}

export interface SimBodyInput {
    id: string;
    shape: SimBodyShape;
    /** [width, height, depth] for box shape. */
    size?: [number, number, number];
    /** Radius for sphere or cylinder shape. */
    radius?: number;
    /** Total height along local Y axis for cylinder shape. */
    height?: number;
    /** Flat vertex coordinates [x0, y0, z0, ...] for convexHull or trimesh shape. */
    vertices?: number[];
    /** Triangle index list [i0, i1, i2, ...] for trimesh shape. */
    indices?: number[];
    /** Initial world position [x, y, z]. */
    position: [number, number, number];
    /** Initial Euler rotation in degrees [rx, ry, rz]. */
    rotationDeg?: [number, number, number];
    /** Mass in kg; 0 creates a fixed (static) body. Defaults to 1.0. */
    mass?: number;
    /** Bounciness coefficient in 0..1. Defaults to 0.2. */
    restitution?: number;
    /** Surface friction coefficient >= 0. Defaults to 0.5. */
    friction?: number;
    /** Rule used to combine this body's friction coefficient with another collider. */
    frictionCombineRule?: SimFrictionCombineRule;
}

export interface SimRunInput {
    gravity?: [number, number, number];
    steps?: number;
    dt?: number;
    /** Static ground plane elevation. Set to null to disable ground. Defaults to 0. */
    groundY?: number | null;
    recordKeyframes?: boolean;
    keyframeStride?: number;
    bodies: SimBodyInput[];
    joints?: SimJointInput[];
}

export interface SimBodyFinalState {
    id: string;
    position: [number, number, number];
    rotationDeg: [number, number, number];
    linearVelocity: [number, number, number];
    asleep: boolean;
    displacement: number;
    /** Peak horizontal (XZ) displacement in millimetres across all simulation steps. */
    slipMm: number;
}

export interface SimContactPair {
    a: string;
    b: string;
}

export interface SimKeyframeBodyState {
    position: [number, number, number];
    rotationDeg: [number, number, number];
}

export interface SimKeyframe {
    step: number;
    time: number;
    bodies: Record<string, SimKeyframeBodyState>;
}

export interface SimRunResult {
    steps: number;
    dt: number;
    gravity: [number, number, number];
    groundY: number | null;
    finalBodies: SimBodyFinalState[];
    contacts: SimContactPair[];
    groundContacts: string[];
    jointCount: number;
    keyframes?: SimKeyframe[];
}

const GROUND_ID = '__ground__';
let rapierInitPromise: Promise<void> | null = null;

async function ensureRapierInit(): Promise<void> {
    if (!rapierInitPromise) {
        rapierInitPromise = RAPIER.init();
    }
    await rapierInitPromise;
}

function clampFinite(val: unknown, min: number, max: number, fallback: number): number {
    if (typeof val !== 'number' || !Number.isFinite(val)) {
        return fallback;
    }
    return Math.max(min, Math.min(max, val));
}

function normalizeVec3(val: unknown, fallback: [number, number, number]): [number, number, number] {
    if (Array.isArray(val) && val.length >= 3) {
        const x = Number(val[0]);
        const y = Number(val[1]);
        const z = Number(val[2]);
        if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
            return [x, y, z];
        }
    }
    return fallback;
}

function eulerDegToQuat(rotDeg: [number, number, number]): { x: number; y: number; z: number; w: number } {
    const euler = new THREE.Euler(
        THREE.MathUtils.degToRad(rotDeg[0]),
        THREE.MathUtils.degToRad(rotDeg[1]),
        THREE.MathUtils.degToRad(rotDeg[2]),
        'XYZ'
    );
    const q = new THREE.Quaternion().setFromEuler(euler);
    return { x: q.x, y: q.y, z: q.z, w: q.w };
}

function quatToEulerDeg(q: { x: number; y: number; z: number; w: number }): [number, number, number] {
    const euler = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w), 'XYZ');
    return [
        THREE.MathUtils.radToDeg(euler.x),
        THREE.MathUtils.radToDeg(euler.y),
        THREE.MathUtils.radToDeg(euler.z)
    ];
}

function buildColliderDesc(body: SimBodyInput): RAPIER.ColliderDesc {
    if (body.shape === 'sphere') {
        const r = Math.max(1e-4, typeof body.radius === 'number' && Number.isFinite(body.radius) ? body.radius : 0.5);
        return RAPIER.ColliderDesc.ball(r);
    }
    if (body.shape === 'cylinder') {
        const r = Math.max(1e-4, typeof body.radius === 'number' && Number.isFinite(body.radius) ? body.radius : 0.5);
        const h = Math.max(1e-4, typeof body.height === 'number' && Number.isFinite(body.height) ? body.height : 1.0);
        return RAPIER.ColliderDesc.cylinder(h * 0.5, r);
    }
    if (body.shape === 'convexHull') {
        if (!Array.isArray(body.vertices) || body.vertices.length < 12) {
            throw new Error(`Simulation body "${body.id}" with shape="convexHull" requires vertices[] with at least 4 points (12 floats).`);
        }
        const verts = new Float32Array(body.vertices.length - (body.vertices.length % 3));
        for (let i = 0; i < verts.length; i++) {
            const v = Number(body.vertices[i]);
            if (!Number.isFinite(v)) {
                throw new Error(`Simulation body "${body.id}" has non-finite vertex coordinate at index ${i}.`);
            }
            verts[i] = v;
        }
        // Reject collinear / degenerate point clouds before calling Rapier
        const p0x = verts[0], p0y = verts[1], p0z = verts[2];
        let maxCrossSq = 0;
        const nPts = verts.length / 3;
        for (let i = 1; i < nPts; i++) {
            const ax = verts[i * 3] - p0x;
            const ay = verts[i * 3 + 1] - p0y;
            const az = verts[i * 3 + 2] - p0z;
            for (let j = i + 1; j < nPts; j++) {
                const bx = verts[j * 3] - p0x;
                const by = verts[j * 3 + 1] - p0y;
                const bz = verts[j * 3 + 2] - p0z;
                const cx = ay * bz - az * by;
                const cy = az * bx - ax * bz;
                const cz = ax * by - ay * bx;
                const sq = cx * cx + cy * cy + cz * cz;
                if (sq > maxCrossSq) maxCrossSq = sq;
            }
        }
        if (maxCrossSq < 1e-10) {
            throw new Error(`Failed to compute convexHull collider for body "${body.id}": vertices are collinear or degenerate.`);
        }
        const hull = RAPIER.ColliderDesc.convexHull(verts);
        if (!hull) {
            throw new Error(`Failed to compute convexHull collider for body "${body.id}" (points may be coplanar or degenerate).`);
        }
        return hull;
    }
    if (body.shape === 'trimesh') {
        if (!Array.isArray(body.vertices) || body.vertices.length < 9) {
            throw new Error(`Simulation body "${body.id}" with shape="trimesh" requires vertices[] with at least 3 points (9 floats).`);
        }
        if (!Array.isArray(body.indices) || body.indices.length < 3) {
            throw new Error(`Simulation body "${body.id}" with shape="trimesh" requires indices[] with at least 1 triangle (3 ints).`);
        }
        const verts = new Float32Array(body.vertices.length - (body.vertices.length % 3));
        for (let i = 0; i < verts.length; i++) {
            const v = Number(body.vertices[i]);
            if (!Number.isFinite(v)) {
                throw new Error(`Simulation body "${body.id}" has non-finite vertex coordinate at index ${i}.`);
            }
            verts[i] = v;
        }
        const idxLen = body.indices.length - (body.indices.length % 3);
        const indices = new Uint32Array(idxLen);
        const vertCount = verts.length / 3;
        for (let i = 0; i < idxLen; i++) {
            const idx = Math.floor(Number(body.indices[i]));
            if (!Number.isFinite(idx) || idx < 0 || idx >= vertCount) {
                throw new Error(`Simulation body "${body.id}" has out-of-range trimesh index ${body.indices[i]} (vertex count: ${vertCount}).`);
            }
            indices[i] = idx;
        }
        return RAPIER.ColliderDesc.trimesh(verts, indices);
    }
    const size = normalizeVec3(body.size, [1, 1, 1]);
    return RAPIER.ColliderDesc.cuboid(
        Math.max(1e-4, Math.abs(size[0]) * 0.5),
        Math.max(1e-4, Math.abs(size[1]) * 0.5),
        Math.max(1e-4, Math.abs(size[2]) * 0.5)
    );
}

function toRapierCombineRule(rule: SimFrictionCombineRule): RAPIER.CoefficientCombineRule {
    switch (rule) {
        case 'min':
            return RAPIER.CoefficientCombineRule.Min;
        case 'multiply':
            return RAPIER.CoefficientCombineRule.Multiply;
        case 'max':
            return RAPIER.CoefficientCombineRule.Max;
        case 'average':
        default:
            return RAPIER.CoefficientCombineRule.Average;
    }
}

function normalizeAxisVec(val: unknown): { x: number; y: number; z: number } {
    const raw = normalizeVec3(val, [0, 1, 0]);
    const len = Math.hypot(raw[0], raw[1], raw[2]);
    if (len < 1e-6) return { x: 0, y: 1, z: 0 };
    return { x: raw[0] / len, y: raw[1] / len, z: raw[2] / len };
}

/**
 * Runs a deterministic offline rigid-body simulation using Rapier3D WASM.
 * Pure standalone execution with zero external service or plugin dependencies.
 */
export async function runRigidBodySimulation(input: SimRunInput): Promise<SimRunResult> {
    if (!input || !Array.isArray(input.bodies) || input.bodies.length === 0) {
        throw new Error('runRigidBodySimulation requires a non-empty bodies array.');
    }

    await ensureRapierInit();

    const gravity = normalizeVec3(input.gravity, [0, -9.81, 0]);
    const steps = Math.round(clampFinite(input.steps, 1, 1200, 120));
    const dt = clampFinite(input.dt, 0.001, 0.05, 1 / 60);
    const groundY: number | null =
        input.groundY === null
            ? null
            : typeof input.groundY === 'number' && Number.isFinite(input.groundY)
              ? input.groundY
              : 0;
    const recordKeyframes = input.recordKeyframes === true;
    const keyframeStride = Math.max(1, Math.round(clampFinite(input.keyframeStride, 1, 1200, 10)));

    const world = new RAPIER.World({ x: gravity[0], y: gravity[1], z: gravity[2] });
    world.timestep = dt;
    const eventQueue = new RAPIER.EventQueue(true);

    try {
        const handleToId = new Map<number, string>();
        const bodyById = new Map<string, RAPIER.RigidBody>();
        const entries: Array<{
            id: string;
            initPos: [number, number, number];
            body: RAPIER.RigidBody;
            collider: RAPIER.Collider;
            peakSlipMm: number;
        }> = [];
        const seenIds = new Set<string>();

        if (groundY !== null) {
            const groundHalfHeight = 1.0;
            const groundBodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(0, groundY - groundHalfHeight, 0);
            const groundBody = world.createRigidBody(groundBodyDesc);
            const groundColliderDesc = RAPIER.ColliderDesc.cuboid(500, groundHalfHeight, 500)
                .setRestitution(0.1)
                .setFriction(0.6)
                .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
            const groundCollider = world.createCollider(groundColliderDesc, groundBody);
            handleToId.set(groundCollider.handle, GROUND_ID);
        }

        for (const rawBody of input.bodies) {
            const id = typeof rawBody.id === 'string' ? rawBody.id.trim() : '';
            if (!id) {
                throw new Error('Every simulation body must have a non-empty string id.');
            }
            if (id === GROUND_ID) {
                throw new Error(`Reserved simulation body id "${GROUND_ID}" is not allowed.`);
            }
            if (seenIds.has(id)) {
                throw new Error(`Duplicate simulation body id: "${id}".`);
            }
            seenIds.add(id);

            const initPos = normalizeVec3(rawBody.position, [0, 0, 0]);
            const initRotDeg = normalizeVec3(rawBody.rotationDeg, [0, 0, 0]);
            const initQuat = eulerDegToQuat(initRotDeg);
            const mass =
                typeof rawBody.mass === 'number' && Number.isFinite(rawBody.mass) && rawBody.mass >= 0
                    ? rawBody.mass
                    : 1.0;
            const restitution = clampFinite(rawBody.restitution, 0, 1, 0.2);
            const friction = clampFinite(rawBody.friction, 0, 10, 0.5);

            const rbDesc = (mass === 0 ? RAPIER.RigidBodyDesc.fixed() : RAPIER.RigidBodyDesc.dynamic())
                .setTranslation(initPos[0], initPos[1], initPos[2])
                .setRotation(initQuat);
            const rb = world.createRigidBody(rbDesc);

            const colDesc = buildColliderDesc(rawBody)
                .setRestitution(restitution)
                .setFriction(friction)
                .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
            if (rawBody.frictionCombineRule !== undefined) {
                colDesc.setFrictionCombineRule(toRapierCombineRule(rawBody.frictionCombineRule));
            }
            if (mass > 0) {
                colDesc.setMass(mass);
            }
            let collider: RAPIER.Collider;
            try {
                collider = world.createCollider(colDesc, rb);
            } catch (colErr) {
                throw new Error(
                    `Failed to create ${rawBody.shape} collider for body "${id}": ${colErr instanceof Error ? colErr.message : 'degenerate geometry'}`
                );
            }
            handleToId.set(collider.handle, id);
            bodyById.set(id, rb);
            entries.push({ id, initPos, body: rb, collider, peakSlipMm: 0 });
        }

        let jointCount = 0;
        if (Array.isArray(input.joints) && input.joints.length > 0) {
            for (const j of input.joints) {
                const label = j.id || `${j.type}:${j.bodyA}->${j.bodyB}`;
                if (j.bodyA === j.bodyB) {
                    throw new Error(`Simulation joint "${label}" cannot connect body "${j.bodyA}" to itself.`);
                }
                const rbA = bodyById.get(j.bodyA);
                const rbB = bodyById.get(j.bodyB);
                if (!rbA) {
                    throw new Error(`Simulation joint "${label}" references unknown bodyA "${j.bodyA}".`);
                }
                if (!rbB) {
                    throw new Error(`Simulation joint "${label}" references unknown bodyB "${j.bodyB}".`);
                }
                const aA = normalizeVec3(j.anchorA, [0, 0, 0]);
                const aB = normalizeVec3(j.anchorB, [0, 0, 0]);
                const vA = { x: aA[0], y: aA[1], z: aA[2] };
                const vB = { x: aB[0], y: aB[1], z: aB[2] };
                const ax = normalizeAxisVec(j.axis);
                let jointData: RAPIER.JointData;
                if (j.type === 'fixed') {
                    jointData = RAPIER.JointData.fixed(
                        vA,
                        { x: 0, y: 0, z: 0, w: 1 },
                        vB,
                        { x: 0, y: 0, z: 0, w: 1 }
                    );
                } else if (j.type === 'revolute') {
                    jointData = RAPIER.JointData.revolute(vA, vB, ax);
                    if (Array.isArray(j.limits) && j.limits.length >= 2) {
                        const lo = Number(j.limits[0]);
                        const hi = Number(j.limits[1]);
                        if (Number.isFinite(lo) && Number.isFinite(hi) && lo <= hi) {
                            jointData.limitsEnabled = true;
                            jointData.limits = [lo, hi];
                        }
                    }
                } else if (j.type === 'prismatic') {
                    jointData = RAPIER.JointData.prismatic(vA, vB, ax);
                    if (Array.isArray(j.limits) && j.limits.length >= 2) {
                        const lo = Number(j.limits[0]);
                        const hi = Number(j.limits[1]);
                        if (Number.isFinite(lo) && Number.isFinite(hi) && lo <= hi) {
                            jointData.limitsEnabled = true;
                            jointData.limits = [lo, hi];
                        }
                    }
                } else {
                    throw new Error(`Unsupported joint type "${String(j.type)}" on joint "${label}". Use "fixed", "revolute", or "prismatic".`);
                }
                const createdJoint = world.createImpulseJoint(jointData, rbA, rbB, true);
                if (j.type === 'revolute' || j.type === 'prismatic') {
                    const unitJoint = createdJoint as RAPIER.UnitImpulseJoint;
                    if (Array.isArray(j.limits) && j.limits.length >= 2) {
                        const lo = Number(j.limits[0]);
                        const hi = Number(j.limits[1]);
                        if (Number.isFinite(lo) && Number.isFinite(hi) && lo <= hi) {
                            unitJoint.setLimits(lo, hi);
                        }
                    }
                    if (j.motor) {
                        const target = Number(j.motor.target);
                        const stiffness = Number(j.motor.stiffness);
                        const damping = Number(j.motor.damping);
                        if (Number.isFinite(target) && Number.isFinite(stiffness) && Number.isFinite(damping)) {
                            unitJoint.configureMotorPosition(target, stiffness, damping);
                            if (
                                typeof j.motor.maxForce === 'number' &&
                                Number.isFinite(j.motor.maxForce) &&
                                j.motor.maxForce > 0
                            ) {
                                unitJoint.setMotorMaxForce(j.motor.maxForce);
                            }
                        }
                    }
                }
                jointCount++;
            }
        }

        const contactPairKeys = new Set<string>();
        const contacts: SimContactPair[] = [];
        const groundContactsSet = new Set<string>();

        const recordPair = (idA: string | undefined, idB: string | undefined): void => {
            if (!idA || !idB || idA === idB) return;
            if (idA === GROUND_ID) {
                groundContactsSet.add(idB);
                return;
            }
            if (idB === GROUND_ID) {
                groundContactsSet.add(idA);
                return;
            }
            const [first, second] = idA < idB ? [idA, idB] : [idB, idA];
            const key = `${first}\0${second}`;
            if (!contactPairKeys.has(key)) {
                contactPairKeys.add(key);
                contacts.push({ a: first, b: second });
            }
        };

        const keyframes: SimKeyframe[] | undefined = recordKeyframes ? [] : undefined;
        const captureFrame = (stepIndex: number): void => {
            if (!keyframes) return;
            const bodiesState: Record<string, SimKeyframeBodyState> = {};
            for (const entry of entries) {
                const t = entry.body.translation();
                const r = entry.body.rotation();
                bodiesState[entry.id] = {
                    position: [t.x, t.y, t.z],
                    rotationDeg: quatToEulerDeg(r)
                };
            }
            keyframes.push({
                step: stepIndex,
                time: Number((stepIndex * dt).toFixed(6)),
                bodies: bodiesState
            });
        };

        if (recordKeyframes) {
            captureFrame(0);
        }

        for (let step = 1; step <= steps; step++) {
            world.step(eventQueue);
            eventQueue.drainCollisionEvents((h1, h2, started) => {
                if (!started) return;
                recordPair(handleToId.get(h1), handleToId.get(h2));
            });
            for (const entry of entries) {
                const t = entry.body.translation();
                const horizMm = Math.hypot(t.x - entry.initPos[0], t.z - entry.initPos[2]) * 1000;
                if (horizMm > entry.peakSlipMm) {
                    entry.peakSlipMm = horizMm;
                }
            }
            if (recordKeyframes && (step % keyframeStride === 0 || step === steps)) {
                captureFrame(step);
            }
        }

        // Also capture any resting or initially overlapping active narrow-phase contacts.
        for (const entry of entries) {
            world.contactPairsWith(entry.collider, (other) => {
                let hasContact = false;
                world.contactPair(entry.collider, other, (manifold) => {
                    if (manifold.numContacts() > 0) {
                        hasContact = true;
                    }
                });
                if (hasContact) {
                    recordPair(entry.id, handleToId.get(other.handle));
                }
            });
        }

        contacts.sort((x, y) => {
            if (x.a !== y.a) return x.a.localeCompare(y.a);
            return x.b.localeCompare(y.b);
        });
        const groundContacts = Array.from(groundContactsSet).sort();

        const finalBodies: SimBodyFinalState[] = entries.map((entry) => {
            const t = entry.body.translation();
            const r = entry.body.rotation();
            const v = entry.body.linvel();
            const dx = t.x - entry.initPos[0];
            const dy = t.y - entry.initPos[1];
            const dz = t.z - entry.initPos[2];
            return {
                id: entry.id,
                position: [t.x, t.y, t.z],
                rotationDeg: quatToEulerDeg(r),
                linearVelocity: [v.x, v.y, v.z],
                asleep: entry.body.isSleeping(),
                displacement: Math.sqrt(dx * dx + dy * dy + dz * dz),
                slipMm: entry.peakSlipMm
            };
        });

        return {
            steps,
            dt,
            gravity,
            groundY,
            finalBodies,
            contacts,
            groundContacts,
            jointCount,
            ...(keyframes ? { keyframes } : {})
        };
    } finally {
        eventQueue.free();
        world.free();
    }
}
