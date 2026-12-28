import * as THREE from "three";
import type { SharedMaterialPresets } from "./types";
export type { SharedMaterialPresets };

/**
 * Shared PBR material presets aligned with PART_ENGINE.md and
 * Mechanical Typer's src/scene/Materials.ts.
 */
export function createSharedMaterialPresets(): SharedMaterialPresets {
  return {
    satinBlackEnamel: new THREE.MeshStandardMaterial({
      color: 0x1b1d21,
      roughness: 0.42,
      metalness: 0.25,
    }),
    brushedSteel: new THREE.MeshStandardMaterial({
      color: 0x8d939c,
      roughness: 0.44,
      metalness: 0.78,
    }),
    polishedNickel: new THREE.MeshStandardMaterial({
      color: 0xd0d4dc,
      roughness: 0.22,
      metalness: 0.92,
    }),
    agedBrass: new THREE.MeshStandardMaterial({
      color: 0xc5a059,
      roughness: 0.36,
      metalness: 0.84,
    }),
  };
}
