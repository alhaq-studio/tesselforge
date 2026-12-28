/**
 * Canonical, host-agnostic Scene & Assembly Tree contract.
 * Shared across the Antigravity MCP plugin, Web app (apps/web),
 * and Desktop wrapper (Tauri v2). Zero host SDK imports.
 */
export interface Vec3 {
    x: number;
    y: number;
    z: number;
}

export interface SceneTransform {
    position: Vec3;
    rotationDeg: Vec3;
    scale: Vec3;
}

export interface SceneNode {
    id: string;
    name: string;
    type: 'group' | 'mesh' | 'asset';
    visible: boolean;
    /** Reference to an AssetEntry.id or solidRegistry partId (when type !== 'group'). */
    assetId?: string;
    material?: 'satinBlackEnamel' | 'brushedSteel' | 'polishedNickel' | 'agedBrass';
    transform: SceneTransform;
    children: SceneNode[];
}

export interface SceneGraph {
    version: 1;
    name: string;
    root: SceneNode;
}

export function createIdentityTransform(): SceneTransform {
    return {
        position: { x: 0, y: 0, z: 0 },
        rotationDeg: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 }
    };
}

export function createSceneGraph(name = 'Untitled Scene'): SceneGraph {
    return {
        version: 1,
        name,
        root: {
            id: 'root',
            name: 'Scene Root',
            type: 'group',
            visible: true,
            transform: createIdentityTransform(),
            children: []
        }
    };
}

export function findSceneNode(node: SceneNode, id: string): SceneNode | null {
    if (node.id === id) return node;
    for (const child of node.children) {
        const found = findSceneNode(child, id);
        if (found) return found;
    }
    return null;
}

export function addSceneNode(
    graph: SceneGraph,
    parentId: string,
    node: Omit<SceneNode, 'children' | 'transform'> & {
        transform?: Partial<SceneTransform>;
        children?: SceneNode[];
    }
): SceneNode {
    const parent = findSceneNode(graph.root, parentId);
    if (!parent) {
        throw new Error(`Parent scene node not found: "${parentId}"`);
    }
    const base = createIdentityTransform();
    const created: SceneNode = {
        ...node,
        transform: {
            position: node.transform?.position ?? base.position,
            rotationDeg: node.transform?.rotationDeg ?? base.rotationDeg,
            scale: node.transform?.scale ?? base.scale
        },
        children: node.children ?? []
    };
    parent.children.push(created);
    return created;
}

export function removeSceneNode(node: SceneNode, id: string): boolean {
    const idx = node.children.findIndex((c) => c.id === id);
    if (idx !== -1) {
        node.children.splice(idx, 1);
        return true;
    }
    for (const child of node.children) {
        if (removeSceneNode(child, id)) return true;
    }
    return false;
}

export function serializeSceneGraph(graph: SceneGraph): string {
    return JSON.stringify(graph, null, 2);
}

export function parseSceneGraph(json: string): SceneGraph {
    const parsed = JSON.parse(json) as SceneGraph;
    if (!parsed || parsed.version !== 1 || !parsed.root || !Array.isArray(parsed.root.children)) {
        throw new Error('Invalid SceneGraph JSON (expected version 1 with root.children).');
    }
    return parsed;
}
