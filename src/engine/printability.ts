export interface PrintabilityMeshPart {
  name: string;
  positions: Float32Array;
  indices: Uint32Array;
}

export interface PrintabilityOptions {
  unitScaleToMeters?: number;
  bedMm?: [number, number, number];
  maxOverhangDeg?: number;
  minBedContactMm2?: number;
  maxOverhangRatio?: number;
}

export interface PrintabilityReport {
  pass: boolean;
  issues: string[];
  bedFit: boolean;
  dimensionsMm: [number, number, number];
  bedMm: [number, number, number];
  bedContactAreaMm2: number;
  overhangRatio: number;
  maxOverhangDeg: number;
  connectedComponents: number;
  assumptions: Record<string, unknown>;
}

const DEFAULT_UNIT_SCALE_TO_METERS = 1;
const DEFAULT_BED_MM: [number, number, number] = [220, 250, 220];
const DEFAULT_MAX_OVERHANG_DEG = 45;
const DEFAULT_MIN_BED_CONTACT_MM2 = 25;
const DEFAULT_MAX_OVERHANG_RATIO = 0.05;

const BED_CONTACT_TOLERANCE_MM = 0.25;
const BED_CONTACT_NORMAL_Y_THRESHOLD = -0.7;
const VERTEX_WELD_GRID_MM = 1e-4;
const DEGENERATE_CROSS_EPS = 1e-12;

function round4(value: number): number {
  return Math.round(value * 1e4) / 1e4;
}

function quantizeCoord(valueMm: number): number {
  return Math.round(valueMm / VERTEX_WELD_GRID_MM);
}

function vertexKey(xMm: number, yMm: number, zMm: number): string {
  return `${quantizeCoord(xMm)},${quantizeCoord(yMm)},${quantizeCoord(zMm)}`;
}

/**
 * Analyzes mesh printability for FDM 3D printing assuming Y is vertical up.
 */
export function analyzePrintability(
  parts: PrintabilityMeshPart[],
  opts?: PrintabilityOptions
): PrintabilityReport {
  const unitScaleToMeters = opts?.unitScaleToMeters ?? DEFAULT_UNIT_SCALE_TO_METERS;
  const scaleMm = unitScaleToMeters * 1000;
  const bedMm: [number, number, number] = opts?.bedMm
    ? [opts.bedMm[0], opts.bedMm[1], opts.bedMm[2]]
    : [DEFAULT_BED_MM[0], DEFAULT_BED_MM[1], DEFAULT_BED_MM[2]];
  const maxOverhangDeg = opts?.maxOverhangDeg ?? DEFAULT_MAX_OVERHANG_DEG;
  const minBedContactMm2 = opts?.minBedContactMm2 ?? DEFAULT_MIN_BED_CONTACT_MM2;
  const maxOverhangRatio = opts?.maxOverhangRatio ?? DEFAULT_MAX_OVERHANG_RATIO;
  const overhangThresholdSin = Math.sin((maxOverhangDeg * Math.PI) / 180);

  const assumptions: Record<string, unknown> = {
    unitScaleToMeters,
    scaleMm,
    upAxis: 'Y',
    allowBedRotation90Deg: true,
    bedContactToleranceMm: BED_CONTACT_TOLERANCE_MM,
    bedContactNormalYThreshold: BED_CONTACT_NORMAL_Y_THRESHOLD,
    overhangNormalYThreshold: -round4(overhangThresholdSin),
    minBedContactMm2,
    maxOverhangRatio,
    vertexWeldGridMm: VERTEX_WELD_GRID_MM,
    partCount: parts.length,
  };

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let totalTriangles = 0;

  for (const part of parts) {
    const pos = part.positions;
    const idx = part.indices;
    const vertCount = Math.floor(pos.length / 3);
    const triCount = Math.floor(idx.length / 3);
    totalTriangles += triCount;

    for (let i = 0; i < vertCount; i++) {
      const o = i * 3;
      const x = pos[o] * scaleMm;
      const y = pos[o + 1] * scaleMm;
      const z = pos[o + 2] * scaleMm;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (z < minZ) minZ = z;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
      if (z > maxZ) maxZ = z;
    }
  }

  if (totalTriangles === 0 || !Number.isFinite(minX)) {
    return {
      pass: false,
      issues: ['No triangle geometry provided for printability analysis.'],
      bedFit: false,
      dimensionsMm: [0, 0, 0],
      bedMm,
      bedContactAreaMm2: 0,
      overhangRatio: 0,
      maxOverhangDeg,
      connectedComponents: 0,
      assumptions,
    };
  }

  const dx = maxX - minX;
  const dy = maxY - minY;
  const dz = maxZ - minZ;
  const dimensionsMm: [number, number, number] = [round4(dx), round4(dy), round4(dz)];

  const [bedX, bedY, bedZ] = bedMm;
  const bedFit = ((dx <= bedX && dz <= bedZ) || (dx <= bedZ && dz <= bedX)) && dy <= bedY;

  let totalAreaMm2 = 0;
  let bedContactAreaMm2 = 0;
  let overhangAreaMm2 = 0;

  // Quantized vertex welding + triangle adjacency for BFS connected components.
  const keyToVertexId = new Map<string, number>();
  const vertexToTris: number[][] = [];
  const triVerts: number[] = [];
  let validTriCount = 0;

  const getOrCreateVertexId = (xMm: number, yMm: number, zMm: number): number => {
    const key = vertexKey(xMm, yMm, zMm);
    const existing = keyToVertexId.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const id = vertexToTris.length;
    keyToVertexId.set(key, id);
    vertexToTris.push([]);
    return id;
  };

  for (const part of parts) {
    const pos = part.positions;
    const idx = part.indices;
    const vertCount = Math.floor(pos.length / 3);
    const triCount = Math.floor(idx.length / 3);

    for (let t = 0; t < triCount; t++) {
      const ti = t * 3;
      const i0 = idx[ti];
      const i1 = idx[ti + 1];
      const i2 = idx[ti + 2];
      if (i0 >= vertCount || i1 >= vertCount || i2 >= vertCount) {
        continue;
      }

      const o0 = i0 * 3;
      const o1 = i1 * 3;
      const o2 = i2 * 3;

      const x0 = pos[o0] * scaleMm;
      const y0 = pos[o0 + 1] * scaleMm;
      const z0 = pos[o0 + 2] * scaleMm;

      const x1 = pos[o1] * scaleMm;
      const y1 = pos[o1 + 1] * scaleMm;
      const z1 = pos[o1 + 2] * scaleMm;

      const x2 = pos[o2] * scaleMm;
      const y2 = pos[o2 + 1] * scaleMm;
      const z2 = pos[o2 + 2] * scaleMm;

      const e1x = x1 - x0;
      const e1y = y1 - y0;
      const e1z = z1 - z0;

      const e2x = x2 - x0;
      const e2y = y2 - y0;
      const e2z = z2 - z0;

      const cx = e1y * e2z - e1z * e2y;
      const cy = e1z * e2x - e1x * e2z;
      const cz = e1x * e2y - e1y * e2x;

      const crossLen = Math.hypot(cx, cy, cz);
      if (crossLen > DEGENERATE_CROSS_EPS) {
        const area = 0.5 * crossLen;
        const ny = cy / crossLen;
        const centroidY = (y0 + y1 + y2) / 3;
        totalAreaMm2 += area;

        if (Math.abs(centroidY - minY) <= BED_CONTACT_TOLERANCE_MM && ny < BED_CONTACT_NORMAL_Y_THRESHOLD) {
          bedContactAreaMm2 += area;
        } else if (ny < -overhangThresholdSin) {
          overhangAreaMm2 += area;
        }
      }

      const v0Id = getOrCreateVertexId(x0, y0, z0);
      const v1Id = getOrCreateVertexId(x1, y1, z1);
      const v2Id = getOrCreateVertexId(x2, y2, z2);

      const triId = validTriCount++;
      triVerts.push(v0Id, v1Id, v2Id);
      vertexToTris[v0Id].push(triId);
      vertexToTris[v1Id].push(triId);
      vertexToTris[v2Id].push(triId);
    }
  }

  const overhangRatio = totalAreaMm2 > 0 ? overhangAreaMm2 / totalAreaMm2 : 0;

  // BFS over triangles using welded vertices as shared edges/nodes.
  const visitedTri = new Uint8Array(validTriCount);
  const visitedVert = new Uint8Array(vertexToTris.length);
  const queue: number[] = [];
  let connectedComponents = 0;

  for (let t = 0; t < validTriCount; t++) {
    if (visitedTri[t]) continue;
    connectedComponents++;
    visitedTri[t] = 1;
    queue.length = 0;
    queue.push(t);
    let head = 0;

    while (head < queue.length) {
      const cur = queue[head++];
      const base = cur * 3;
      for (let k = 0; k < 3; k++) {
        const vid = triVerts[base + k];
        if (visitedVert[vid]) continue;
        visitedVert[vid] = 1;
        const neighbors = vertexToTris[vid];
        for (let n = 0; n < neighbors.length; n++) {
          const nextTri = neighbors[n];
          if (!visitedTri[nextTri]) {
            visitedTri[nextTri] = 1;
            queue.push(nextTri);
          }
        }
      }
    }
  }

  const issues: string[] = [];

  if (!bedFit) {
    issues.push(
      `Model dimensions (${dimensionsMm[0]} x ${dimensionsMm[1]} x ${dimensionsMm[2]} mm) exceed build volume (${bedX} x ${bedY} x ${bedZ} mm).`
    );
  }
  if (bedContactAreaMm2 < minBedContactMm2) {
    issues.push(
      `Bed contact area (${round4(bedContactAreaMm2)} mm2) is below minimum threshold (${minBedContactMm2} mm2).`
    );
  }
  if (overhangRatio > maxOverhangRatio) {
    issues.push(
      `Overhang ratio (${round4(overhangRatio)}) exceeds maximum threshold (${maxOverhangRatio}) at ${maxOverhangDeg} deg.`
    );
  }
  if (connectedComponents > 1) {
    issues.push(
      `Detected ${connectedComponents} disconnected mesh components (potential floating islands).`
    );
  }

  const pass =
    bedFit &&
    bedContactAreaMm2 >= minBedContactMm2 &&
    overhangRatio <= maxOverhangRatio &&
    connectedComponents === 1;

  return {
    pass,
    issues,
    bedFit,
    dimensionsMm,
    bedMm,
    bedContactAreaMm2: round4(bedContactAreaMm2),
    overhangRatio: round4(overhangRatio),
    maxOverhangDeg,
    connectedComponents,
    assumptions,
  };
}
