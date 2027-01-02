export type Vec3 = [number, number, number];

export type UrdfJointType =
  | 'revolute'
  | 'continuous'
  | 'prismatic'
  | 'fixed'
  | 'floating'
  | 'planar';

export interface UrdfOrigin {
  xyz: Vec3;
  rpy: Vec3;
}

export interface UrdfJointLimit {
  lower: number;
  upper: number;
  effort?: number;
  velocity?: number;
}

export interface UrdfJointMimic {
  joint: string;
  multiplier: number;
  offset: number;
}

export interface UrdfJoint {
  name: string;
  type: UrdfJointType;
  parent: string;
  child: string;
  origin: UrdfOrigin;
  axis: Vec3;
  limit: UrdfJointLimit;
  mimic?: UrdfJointMimic;
}

export interface UrdfKinematics {
  robotName?: string;
  links: string[];
  rootLinks: string[];
  joints: UrdfJoint[];
  jointByName: Record<string, UrdfJoint>;
  jointByChild: Record<string, UrdfJoint>;
  childrenByParent: Record<string, UrdfJoint[]>;
}

export interface UrdfFkResult {
  position: Vec3;
  linkPositions: Record<string, Vec3>;
  appliedJointValues: Record<string, number>;
}

export interface UrdfIkOptions {
  endEffectorLink: string;
  targetPosition: Vec3;
  qSeed?: Record<string, number>;
  toleranceM?: number;
  maxIterations?: number;
  restarts?: number;
}

export interface UrdfIkResult {
  converged: boolean;
  positionErrorM: number;
  iterations: number;
  jointValues: Record<string, number>;
  endEffectorPosition: Vec3;
  chainJoints: string[];
}

export interface UrdfRomSweepResult {
  jointCount: number;
  samplesChecked: number;
  workspaceBounds: {
    min: Vec3;
    max: Vec3;
  };
  perJointSummary: Array<{
    name: string;
    type: string;
    lower: number;
    upper: number;
    mimickedBy?: string;
  }>;
}

type Mat4 = Float64Array; // Row-major 4x4 homogeneous transform.

const VALID_JOINT_TYPES = new Set<UrdfJointType>([
  'revolute',
  'continuous',
  'prismatic',
  'fixed',
  'floating',
  'planar',
]);

function parseAttributes(attrText: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(attrText)) !== null) {
    attrs[match[1]] = match[2] !== undefined ? match[2] : match[3];
  }
  return attrs;
}

function parseVec3(raw: string | undefined, fallback: Vec3): Vec3 {
  if (!raw) return [fallback[0], fallback[1], fallback[2]];
  const parts = raw.trim().split(/\s+/).map(Number);
  if (parts.length < 3 || parts.slice(0, 3).some((n) => !Number.isFinite(n))) {
    return [fallback[0], fallback[1], fallback[2]];
  }
  return [parts[0], parts[1], parts[2]];
}

function normalizeVec3(v: Vec3, fallback: Vec3 = [1, 0, 0]): Vec3 {
  const len = Math.hypot(v[0], v[1], v[2]);
  if (len <= 1e-12) return [fallback[0], fallback[1], fallback[2]];
  return [v[0] / len, v[1] / len, v[2] / len];
}

function parseFiniteNumber(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Parses URDF XML kinematics using a standalone regex/stack scanner (no DOMParser).
 */
export function parseUrdfKinematics(urdfXml: string): UrdfKinematics {
  const stripped = urdfXml
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\?[\s\S]*?\?>/g, '');

  const robotMatch = /<robot\b([^>]*)>/i.exec(stripped);
  const robotName = robotMatch ? parseAttributes(robotMatch[1]).name : undefined;

  const linkSet = new Set<string>();
  const joints: UrdfJoint[] = [];
  const jointByName: Record<string, UrdfJoint> = {};
  const jointByChild: Record<string, UrdfJoint> = {};
  const childrenByParent: Record<string, UrdfJoint[]> = {};

  // Match XML tags sequentially to maintain current <joint> scope without DOMParser.
  const tagRegex = /<(\/?)([a-zA-Z_:][\w:.-]*)\b([^>]*?)(\/?)>/g;
  let currentJoint: Partial<UrdfJoint> | null = null;
  let tagMatch: RegExpExecArray | null;

  while ((tagMatch = tagRegex.exec(stripped)) !== null) {
    const isClosing = tagMatch[1] === '/';
    const tagName = tagMatch[2].toLowerCase();
    const attrText = tagMatch[3];
    const isSelfClosing = tagMatch[4] === '/';

    if (isClosing) {
      if (tagName === 'joint' && currentJoint) {
        if (currentJoint.name && currentJoint.parent && currentJoint.child && currentJoint.type) {
          const joint: UrdfJoint = {
            name: currentJoint.name,
            type: currentJoint.type,
            parent: currentJoint.parent,
            child: currentJoint.child,
            origin: currentJoint.origin ?? { xyz: [0, 0, 0], rpy: [0, 0, 0] },
            axis: currentJoint.axis ?? [1, 0, 0],
            limit:
              currentJoint.limit ??
              (currentJoint.type === 'revolute' || currentJoint.type === 'continuous'
                ? { lower: -Math.PI, upper: Math.PI }
                : { lower: 0, upper: 0 }),
            ...(currentJoint.mimic ? { mimic: currentJoint.mimic } : {}),
          };
          joints.push(joint);
          jointByName[joint.name] = joint;
          jointByChild[joint.child] = joint;
          if (!childrenByParent[joint.parent]) {
            childrenByParent[joint.parent] = [];
          }
          childrenByParent[joint.parent].push(joint);
          linkSet.add(joint.parent);
          linkSet.add(joint.child);
        }
        currentJoint = null;
      }
      continue;
    }

    const attrs = parseAttributes(attrText);

    if (tagName === 'link' && !currentJoint) {
      if (attrs.name) {
        linkSet.add(attrs.name);
      }
      continue;
    }

    if (tagName === 'joint') {
      const rawType = (attrs.type ?? 'fixed').toLowerCase() as UrdfJointType;
      const type: UrdfJointType = VALID_JOINT_TYPES.has(rawType) ? rawType : 'fixed';
      currentJoint = {
        name: attrs.name ?? '',
        type,
        origin: { xyz: [0, 0, 0], rpy: [0, 0, 0] },
        axis: [1, 0, 0],
      };
      if (isSelfClosing) {
        currentJoint = null;
      }
      continue;
    }

    if (!currentJoint) continue;

    if (tagName === 'parent' && attrs.link) {
      currentJoint.parent = attrs.link;
    } else if (tagName === 'child' && attrs.link) {
      currentJoint.child = attrs.link;
    } else if (tagName === 'origin') {
      currentJoint.origin = {
        xyz: parseVec3(attrs.xyz, [0, 0, 0]),
        rpy: parseVec3(attrs.rpy, [0, 0, 0]),
      };
    } else if (tagName === 'axis') {
      currentJoint.axis = normalizeVec3(parseVec3(attrs.xyz, [1, 0, 0]), [1, 0, 0]);
    } else if (tagName === 'limit') {
      const fallbackLower =
        currentJoint.type === 'revolute' || currentJoint.type === 'continuous' ? -Math.PI : 0;
      const fallbackUpper =
        currentJoint.type === 'revolute' || currentJoint.type === 'continuous' ? Math.PI : 0;
      const lower = parseFiniteNumber(attrs.lower, fallbackLower);
      const upper = parseFiniteNumber(attrs.upper, fallbackUpper);
      const limit: UrdfJointLimit = {
        lower: Math.min(lower, upper),
        upper: Math.max(lower, upper),
      };
      if (attrs.effort !== undefined) {
        const eff = Number(attrs.effort);
        if (Number.isFinite(eff)) limit.effort = eff;
      }
      if (attrs.velocity !== undefined) {
        const vel = Number(attrs.velocity);
        if (Number.isFinite(vel)) limit.velocity = vel;
      }
      currentJoint.limit = limit;
    } else if (tagName === 'mimic' && attrs.joint) {
      currentJoint.mimic = {
        joint: attrs.joint,
        multiplier: parseFiniteNumber(attrs.multiplier, 1),
        offset: parseFiniteNumber(attrs.offset, 0),
      };
    }
  }

  const links = Array.from(linkSet);
  const rootLinks = links.filter((name) => jointByChild[name] === undefined);

  return {
    robotName,
    links,
    rootLinks,
    joints,
    jointByName,
    jointByChild,
    childrenByParent,
  };
}

function mat4Identity(): Mat4 {
  const m = new Float64Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

function mat4Mul(a: Mat4, b: Mat4): Mat4 {
  const out = new Float64Array(16);
  for (let r = 0; r < 4; r++) {
    const r4 = r * 4;
    const a0 = a[r4];
    const a1 = a[r4 + 1];
    const a2 = a[r4 + 2];
    const a3 = a[r4 + 3];
    out[r4] = a0 * b[0] + a1 * b[4] + a2 * b[8] + a3 * b[12];
    out[r4 + 1] = a0 * b[1] + a1 * b[5] + a2 * b[9] + a3 * b[13];
    out[r4 + 2] = a0 * b[2] + a1 * b[6] + a2 * b[10] + a3 * b[14];
    out[r4 + 3] = a0 * b[3] + a1 * b[7] + a2 * b[11] + a3 * b[15];
  }
  return out;
}

function mat4FromOrigin(xyz: Vec3, rpy: Vec3): Mat4 {
  // URDF fixed-axis RPY: R = Rz(yaw) * Ry(pitch) * Rx(roll)
  const cr = Math.cos(rpy[0]);
  const sr = Math.sin(rpy[0]);
  const cp = Math.cos(rpy[1]);
  const sp = Math.sin(rpy[1]);
  const cy = Math.cos(rpy[2]);
  const sy = Math.sin(rpy[2]);

  const m = new Float64Array(16);
  m[0] = cy * cp;
  m[1] = cy * sp * sr - sy * cr;
  m[2] = cy * sp * cr + sy * sr;
  m[3] = xyz[0];

  m[4] = sy * cp;
  m[5] = sy * sp * sr + cy * cr;
  m[6] = sy * sp * cr - cy * sr;
  m[7] = xyz[1];

  m[8] = -sp;
  m[9] = cp * sr;
  m[10] = cp * cr;
  m[11] = xyz[2];

  m[15] = 1;
  return m;
}

function mat4FromAxisAngle(axis: Vec3, angle: number): Mat4 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const t = 1 - c;
  const x = axis[0];
  const y = axis[1];
  const z = axis[2];

  const m = new Float64Array(16);
  m[0] = t * x * x + c;
  m[1] = t * x * y - s * z;
  m[2] = t * x * z + s * y;

  m[4] = t * x * y + s * z;
  m[5] = t * y * y + c;
  m[6] = t * y * z - s * x;

  m[8] = t * x * z - s * y;
  m[9] = t * y * z + s * x;
  m[10] = t * z * z + c;

  m[15] = 1;
  return m;
}

function mat4FromTranslation(x: number, y: number, z: number): Mat4 {
  const m = mat4Identity();
  m[3] = x;
  m[7] = y;
  m[11] = z;
  return m;
}

function jointTransform(joint: UrdfJoint, value: number): Mat4 {
  const originTf = mat4FromOrigin(joint.origin.xyz, joint.origin.rpy);
  if (joint.type === 'revolute' || joint.type === 'continuous') {
    return mat4Mul(originTf, mat4FromAxisAngle(joint.axis, value));
  }
  if (joint.type === 'prismatic') {
    return mat4Mul(
      originTf,
      mat4FromTranslation(joint.axis[0] * value, joint.axis[1] * value, joint.axis[2] * value)
    );
  }
  return originTf;
}

function propagateMimics(
  kin: UrdfKinematics,
  rawJointValues: Record<string, number>
): Record<string, number> {
  const applied: Record<string, number> = {};
  for (const joint of kin.joints) {
    const val = rawJointValues[joint.name];
    applied[joint.name] = typeof val === 'number' && Number.isFinite(val) ? val : 0;
  }

  // Iterative propagation supports chained mimic relationships.
  const mimicJoints = kin.joints.filter((j) => j.mimic !== undefined);
  for (let pass = 0; pass < mimicJoints.length; pass++) {
    let changed = false;
    for (const joint of mimicJoints) {
      const m = joint.mimic!;
      const srcVal = applied[m.joint] ?? 0;
      const nextVal = srcVal * m.multiplier + m.offset;
      if (Math.abs(applied[joint.name] - nextVal) > 1e-12) {
        applied[joint.name] = nextVal;
        changed = true;
      }
    }
    if (!changed) break;
  }

  return applied;
}

function clampJointValue(joint: UrdfJoint, value: number): number {
  if (joint.type === 'continuous') {
    return value;
  }
  return Math.max(joint.limit.lower, Math.min(joint.limit.upper, value));
}

function isActuatedType(type: UrdfJointType): boolean {
  return type === 'revolute' || type === 'continuous' || type === 'prismatic';
}

/**
 * Computes Forward Kinematics for all links and returns the target link position.
 * Automatically propagates <mimic> joint values.
 */
export function solveUrdfFk(
  kin: UrdfKinematics,
  jointValues: Record<string, number>,
  targetLink: string
): UrdfFkResult {
  const appliedJointValues = propagateMimics(kin, jointValues);
  const transforms: Record<string, Mat4> = {};
  const linkPositions: Record<string, Vec3> = {};

  const roots = kin.rootLinks.length > 0 ? kin.rootLinks : kin.links.slice(0, 1);
  const queue: string[] = [];

  for (const root of roots) {
    transforms[root] = mat4Identity();
    linkPositions[root] = [0, 0, 0];
    queue.push(root);
  }

  let head = 0;
  while (head < queue.length) {
    const parentLink = queue[head++];
    const parentTf = transforms[parentLink];
    const children = kin.childrenByParent[parentLink];
    if (!children) continue;

    for (const joint of children) {
      if (transforms[joint.child] !== undefined) continue;
      const q = appliedJointValues[joint.name] ?? 0;
      const childTf = mat4Mul(parentTf, jointTransform(joint, q));
      transforms[joint.child] = childTf;
      linkPositions[joint.child] = [childTf[3], childTf[7], childTf[11]];
      queue.push(joint.child);
    }
  }

  const pos = linkPositions[targetLink] ?? [0, 0, 0];
  return {
    position: [pos[0], pos[1], pos[2]],
    linkPositions,
    appliedJointValues,
  };
}

function getJointChain(kin: UrdfKinematics, endEffectorLink: string): UrdfJoint[] {
  const chain: UrdfJoint[] = [];
  const visited = new Set<string>();
  let cur = endEffectorLink;

  while (cur && !visited.has(cur)) {
    visited.add(cur);
    const joint = kin.jointByChild[cur];
    if (!joint) break;
    chain.push(joint);
    cur = joint.parent;
  }

  chain.reverse();
  return chain;
}

function evalChainPosition(
  chain: UrdfJoint[],
  appliedValues: Record<string, number>
): Vec3 {
  let tf = mat4Identity();
  for (let i = 0; i < chain.length; i++) {
    const joint = chain[i];
    tf = mat4Mul(tf, jointTransform(joint, appliedValues[joint.name] ?? 0));
  }
  return [tf[3], tf[7], tf[11]];
}

function vec3Dist(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * Solves a 3x3 linear system A * x = b using exact cofactor expansion.
 * Returns null if the matrix is singular.
 */
function solve3x3(
  a00: number,
  a01: number,
  a02: number,
  a10: number,
  a11: number,
  a12: number,
  a20: number,
  a21: number,
  a22: number,
  b0: number,
  b1: number,
  b2: number
): Vec3 | null {
  const c00 = a11 * a22 - a12 * a21;
  const c01 = -(a10 * a22 - a12 * a20);
  const c02 = a10 * a21 - a11 * a20;

  const det = a00 * c00 + a01 * c01 + a02 * c02;
  if (Math.abs(det) < 1e-18) {
    return null;
  }

  const c10 = -(a01 * a22 - a02 * a21);
  const c11 = a00 * a22 - a02 * a20;
  const c12 = -(a00 * a21 - a01 * a20);

  const c20 = a01 * a12 - a02 * a11;
  const c21 = -(a00 * a12 - a02 * a10);
  const c22 = a00 * a11 - a01 * a10;

  const invDet = 1 / det;
  return [
    (c00 * b0 + c10 * b1 + c20 * b2) * invDet,
    (c01 * b0 + c11 * b1 + c21 * b2) * invDet,
    (c02 * b0 + c12 * b1 + c22 * b2) * invDet,
  ];
}

function createLCG(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/**
 * Solves Inverse Kinematics using numerical 3xN Jacobian + Damped Least-Squares (DLS)
 * with joint limit clamping, mimic propagation, and deterministic seeded restarts.
 */
export function solveUrdfIk(kin: UrdfKinematics, opts: UrdfIkOptions): UrdfIkResult {
  const toleranceM = opts.toleranceM ?? 0.002;
  const maxIterations = opts.maxIterations ?? 150;
  const restarts = Math.max(0, opts.restarts ?? 8);
  const target = opts.targetPosition;

  const chain = getJointChain(kin, opts.endEffectorLink);
  const activeJoints = chain.filter((j) => isActuatedType(j.type) && !j.mimic);
  const chainJoints = activeJoints.map((j) => j.name);

  if (activeJoints.length === 0) {
    const fk = solveUrdfFk(kin, opts.qSeed ?? {}, opts.endEffectorLink);
    const err = vec3Dist(fk.position, target);
    return {
      converged: err <= toleranceM,
      positionErrorM: err,
      iterations: 0,
      jointValues: fk.appliedJointValues,
      endEffectorPosition: fk.position,
      chainJoints,
    };
  }

  const evalPosition = (qMap: Record<string, number>): Vec3 => {
    const applied = propagateMimics(kin, qMap);
    return evalChainPosition(chain, applied);
  };

  const makeBaseMap = (source?: Record<string, number>): Record<string, number> => {
    const map: Record<string, number> = {};
    for (const joint of kin.joints) {
      if (source && typeof source[joint.name] === 'number' && Number.isFinite(source[joint.name])) {
        map[joint.name] = joint.mimic ? source[joint.name] : clampJointValue(joint, source[joint.name]);
      } else {
        map[joint.name] = 0;
      }
    }
    return map;
  };

  const seedList: Record<string, number>[] = [];
  // 1) User-supplied qSeed or zeros.
  seedList.push(makeBaseMap(opts.qSeed));
  // 2) Zero vector if qSeed was provided.
  if (opts.qSeed) {
    seedList.push(makeBaseMap(undefined));
  }
  // 3) Midpoint vector.
  const midMap = makeBaseMap(opts.qSeed);
  for (const joint of activeJoints) {
    midMap[joint.name] = clampJointValue(joint, (joint.limit.lower + joint.limit.upper) * 0.5);
  }
  seedList.push(midMap);

  // 4) Deterministic LCG-seeded perturbations inside joint limits.
  const rng = createLCG(0x51a7f01d);
  while (seedList.length < 1 + restarts) {
    const pMap = makeBaseMap(opts.qSeed);
    for (const joint of activeJoints) {
      const lo = joint.limit.lower;
      const hi = joint.limit.upper;
      const span = hi - lo;
      const val = span > 1e-9 ? lo + rng() * span : lo;
      pMap[joint.name] = clampJointValue(joint, val);
    }
    seedList.push(pMap);
  }

  const maxAttempts = Math.min(seedList.length, 1 + restarts);
  const n = activeJoints.length;
  const eps = 1e-5;

  let bestErr = Infinity;
  let bestQ: Record<string, number> = seedList[0];
  let bestPos: Vec3 = evalPosition(bestQ);
  let totalIterations = 0;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const q = { ...seedList[attempt] };
    let curPos = evalPosition(q);
    let curErr = vec3Dist(curPos, target);
    let lambda = 0.05;

    if (curErr < bestErr) {
      bestErr = curErr;
      bestQ = { ...q };
      bestPos = curPos;
    }

    if (curErr <= toleranceM) {
      return {
        converged: true,
        positionErrorM: curErr,
        iterations: totalIterations,
        jointValues: propagateMimics(kin, q),
        endEffectorPosition: curPos,
        chainJoints,
      };
    }

    for (let iter = 0; iter < maxIterations; iter++) {
      totalIterations++;

      const ex = target[0] - curPos[0];
      const ey = target[1] - curPos[1];
      const ez = target[2] - curPos[2];

      // Numerical 3xN Jacobian via central differences (with safe limit fallback).
      const Jx = new Float64Array(n);
      const Jy = new Float64Array(n);
      const Jz = new Float64Array(n);

      for (let j = 0; j < n; j++) {
        const joint = activeJoints[j];
        const orig = q[joint.name];
        const qPlus = clampJointValue(joint, orig + eps);
        const qMinus = clampJointValue(joint, orig - eps);
        const denom = qPlus - qMinus;

        if (Math.abs(denom) < 1e-12) {
          continue;
        }

        q[joint.name] = qPlus;
        const pPlus = evalPosition(q);

        q[joint.name] = qMinus;
        const pMinus = evalPosition(q);

        q[joint.name] = orig;

        const invD = 1 / denom;
        Jx[j] = (pPlus[0] - pMinus[0]) * invD;
        Jy[j] = (pPlus[1] - pMinus[1]) * invD;
        Jz[j] = (pPlus[2] - pMinus[2]) * invD;
      }

      // Compute A = J * J^T + lambda^2 * I (3x3 symmetric).
      const damp = lambda * lambda;
      let a00 = damp;
      let a01 = 0;
      let a02 = 0;
      let a11 = damp;
      let a12 = 0;
      let a22 = damp;

      for (let j = 0; j < n; j++) {
        const jx = Jx[j];
        const jy = Jy[j];
        const jz = Jz[j];
        a00 += jx * jx;
        a01 += jx * jy;
        a02 += jx * jz;
        a11 += jy * jy;
        a12 += jy * jz;
        a22 += jz * jz;
      }

      const y = solve3x3(a00, a01, a02, a01, a11, a12, a02, a12, a22, ex, ey, ez);
      if (!y) {
        lambda = Math.min(lambda * 2.5, 10);
        continue;
      }

      // dq = J^T * y with per-joint step cap for stability.
      const nextQ = { ...q };
      let maxDelta = 0;
      for (let j = 0; j < n; j++) {
        const joint = activeJoints[j];
        const rawDq = Jx[j] * y[0] + Jy[j] * y[1] + Jz[j] * y[2];
        const maxStep = joint.type === 'prismatic' ? 0.2 : 0.5;
        const dq = Math.max(-maxStep, Math.min(maxStep, rawDq));
        const clamped = clampJointValue(joint, q[joint.name] + dq);
        const appliedDelta = Math.abs(clamped - q[joint.name]);
        if (appliedDelta > maxDelta) maxDelta = appliedDelta;
        nextQ[joint.name] = clamped;
      }

      if (maxDelta < 1e-9) {
        break;
      }

      const nextPos = evalPosition(nextQ);
      const nextErr = vec3Dist(nextPos, target);

      if (nextErr < curErr) {
        for (let j = 0; j < n; j++) {
          const name = activeJoints[j].name;
          q[name] = nextQ[name];
        }
        curPos = nextPos;
        curErr = nextErr;
        lambda = Math.max(lambda * 0.5, 1e-4);

        if (curErr < bestErr) {
          bestErr = curErr;
          bestQ = { ...q };
          bestPos = curPos;
        }

        if (curErr <= toleranceM) {
          return {
            converged: true,
            positionErrorM: curErr,
            iterations: totalIterations,
            jointValues: propagateMimics(kin, q),
            endEffectorPosition: curPos,
            chainJoints,
          };
        }
      } else {
        lambda = Math.min(lambda * 2.5, 10);
        if (lambda >= 10) {
          break;
        }
      }
    }
  }

  return {
    converged: bestErr <= toleranceM,
    positionErrorM: bestErr,
    iterations: totalIterations,
    jointValues: propagateMimics(kin, bestQ),
    endEffectorPosition: bestPos,
    chainJoints,
  };
}

/**
 * Performs a deterministic Range-Of-Motion sweep across actuated joints
 * and estimates the workspace bounding box.
 */
export function runUrdfRomSweep(
  kin: UrdfKinematics,
  samplesPerJoint: number = 5
): UrdfRomSweepResult {
  const spj = Math.max(2, Math.floor(samplesPerJoint));

  const mimickedBy: Record<string, string[]> = {};
  for (const joint of kin.joints) {
    if (joint.mimic) {
      if (!mimickedBy[joint.mimic.joint]) {
        mimickedBy[joint.mimic.joint] = [];
      }
      mimickedBy[joint.mimic.joint].push(joint.name);
    }
  }

  const perJointSummary = kin.joints.map((joint) => {
    const followers = mimickedBy[joint.name];
    return {
      name: joint.name,
      type: joint.type,
      lower: joint.limit.lower,
      upper: joint.limit.upper,
      ...(followers && followers.length > 0 ? { mimickedBy: followers.join(',') } : {}),
    };
  });

  const activeJoints = kin.joints.filter((j) => isActuatedType(j.type) && !j.mimic);

  const min: Vec3 = [Infinity, Infinity, Infinity];
  const max: Vec3 = [-Infinity, -Infinity, -Infinity];
  const rootSet = new Set(kin.rootLinks);
  const sampleLinks =
    kin.links.length > kin.rootLinks.length
      ? kin.links.filter((l) => !rootSet.has(l))
      : kin.links;

  let samplesChecked = 0;

  const evaluateConfig = (q: Record<string, number>): void => {
    samplesChecked++;
    const fk = solveUrdfFk(kin, q, sampleLinks[0] ?? kin.links[0] ?? '');
    for (const link of sampleLinks) {
      const p = fk.linkPositions[link];
      if (!p) continue;
      if (p[0] < min[0]) min[0] = p[0];
      if (p[1] < min[1]) min[1] = p[1];
      if (p[2] < min[2]) min[2] = p[2];
      if (p[0] > max[0]) max[0] = p[0];
      if (p[1] > max[1]) max[1] = p[1];
      if (p[2] > max[2]) max[2] = p[2];
    }
  };

  // Baseline zero configuration.
  const zeroCfg: Record<string, number> = {};
  for (const joint of activeJoints) {
    zeroCfg[joint.name] = clampJointValue(joint, 0);
  }
  evaluateConfig(zeroCfg);

  // Midpoint configuration.
  const midCfg: Record<string, number> = {};
  for (const joint of activeJoints) {
    midCfg[joint.name] = (joint.limit.lower + joint.limit.upper) * 0.5;
  }
  if (activeJoints.length > 0) {
    evaluateConfig(midCfg);
  }

  // Per-joint axis sweeps from lower to upper.
  for (const joint of activeJoints) {
    const lo = joint.limit.lower;
    const hi = joint.limit.upper;
    for (let i = 0; i < spj; i++) {
      const t = spj === 1 ? 0.5 : i / (spj - 1);
      const q = { ...midCfg };
      q[joint.name] = lo + (hi - lo) * t;
      evaluateConfig(q);
    }
  }

  // Deterministic combined samples across all joints to capture diagonal workspace reach.
  if (activeJoints.length > 1) {
    const rng = createLCG(0x27b1d39f);
    const extraSamples = Math.min(128, spj * activeJoints.length * 4);
    for (let s = 0; s < extraSamples; s++) {
      const q: Record<string, number> = {};
      for (const joint of activeJoints) {
        const lo = joint.limit.lower;
        const hi = joint.limit.upper;
        q[joint.name] = lo + (hi - lo) * rng();
      }
      evaluateConfig(q);
    }
  }

  if (!Number.isFinite(min[0])) {
    return {
      jointCount: kin.joints.length,
      samplesChecked,
      workspaceBounds: { min: [0, 0, 0], max: [0, 0, 0] },
      perJointSummary,
    };
  }

  return {
    jointCount: kin.joints.length,
    samplesChecked,
    workspaceBounds: { min, max },
    perJointSummary,
  };
}
