import * as THREE from 'three';

/**
 * Deterministic mounting anchor exposed by a parametric part.
 */
export interface SnapPoint {
    /** Local-space position relative to the returned group origin. */
    position: [number, number, number];
    /** Outward mating normal vector (unit length). */
    normal: [number, number, number];
    /** Optional alignment/hinge axis vector. */
    axis?: [number, number, number];
    /** Optional fastener or interface spec (e.g. "M3", "rivet-boss"). */
    spec?: string;
}

/**
 * Material slot dictionary injected into a PartBuilder.
 */
export interface PartMaterials {
    [slot: string]: THREE.Material;
}

/**
 * Pure, self-contained parametric part builder contract.
 * Builders must not mutate caller-owned `mats` or global scene state.
 */
export type PartBuilder<
    TMats extends PartMaterials,
    TOpts extends Record<string, unknown> = Record<string, unknown>
> = (mats: TMats, opts?: TOpts) => THREE.Group;

/**
 * Assigns stable dot-delimited identity to a part root group.
 * e.g. "carriage.marginRuler"
 */
export function attachPartIdentity(group: THREE.Group, partId: string): THREE.Group {
    group.name = partId;
    group.userData.partId = partId;
    return group;
}

/**
 * Attaches named snap points both to `group.userData.snapPoints`
 * and as lightweight `THREE.Object3D` locator children (`snap.<name>`).
 */
export function attachSnapPoints(
    group: THREE.Group,
    snapPoints: Record<string, SnapPoint>,
    createLocators = false
): THREE.Group {
    group.userData.snapPoints = { ...snapPoints };

    if (createLocators) {
        for (const [name, sp] of Object.entries(snapPoints)) {
            const locator = new THREE.Object3D();
            locator.name = `snap.${name}`;
            locator.position.set(sp.position[0], sp.position[1], sp.position[2]);
            locator.userData.snapPoint = sp;
            group.add(locator);
        }
    }

    return group;
}
