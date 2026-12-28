import * as fs from "fs";
import * as path from "path";
import type * as THREE from "three";

/**
 * Writes an indexed or non-indexed THREE.BufferGeometry to a clean Wavefront .obj file
 * headlessly in Node.js (zero DOM/FileReader dependencies).
 */
export function writeGeometryAsObj(
  geometry: THREE.BufferGeometry,
  outPath: string,
  objectName = "part",
): { outputPath: string; bytes: number; vertexCount: number; triangleCount: number } {
  const pos = geometry.getAttribute("position");
  if (!pos) {
    throw new Error("Geometry is missing a position attribute");
  }
  const index = geometry.getIndex();
  const lines: string[] = [
    "# TesselForge local manifold-3d export",
    `o ${objectName}`,
  ];

  for (let i = 0; i < pos.count; i++) {
    lines.push(
      `v ${pos.getX(i).toFixed(5)} ${pos.getY(i).toFixed(5)} ${pos.getZ(i).toFixed(5)}`,
    );
  }

  let triCount = 0;
  if (index) {
    for (let i = 0; i + 2 < index.count; i += 3) {
      lines.push(`f ${index.getX(i) + 1} ${index.getX(i + 1) + 1} ${index.getX(i + 2) + 1}`);
      triCount++;
    }
  } else {
    for (let i = 0; i + 2 < pos.count; i += 3) {
      lines.push(`f ${i + 1} ${i + 2} ${i + 3}`);
      triCount++;
    }
  }

  const content = lines.join("\n") + "\n";
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, content, "utf8");
  return {
    outputPath: outPath,
    bytes: Buffer.byteLength(content, "utf8"),
    vertexCount: pos.count,
    triangleCount: triCount,
  };
}
