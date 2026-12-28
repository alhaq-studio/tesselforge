import type * as THREE from "three";

export interface SnapPoint {
  id: string;
  position: [number, number, number];
  normal?: [number, number, number];
  axis?: [number, number, number];
  description?: string;
}

export type PartBuilder<TMats = SharedMaterialPresets, TOpts = Record<string, unknown>> = (
  mats: TMats,
  opts?: TOpts,
) => THREE.Group;

export interface SharedMaterialPresets {
  satinBlackEnamel: THREE.MeshStandardMaterial;
  brushedSteel: THREE.MeshStandardMaterial;
  polishedNickel: THREE.MeshStandardMaterial;
  agedBrass: THREE.MeshStandardMaterial;
}

export interface PartBuildSummary {
  partId: string;
  outputPath?: string;
  bounds: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
  snapPoints: SnapPoint[];
  triangleCount: number;
}
