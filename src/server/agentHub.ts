import * as fs from 'fs';
import * as path from 'path';
import { TESSELFORGE_MCP_TOOLS, ALL_MCP_EXPORT_FORMATS } from '../mcp/tools';
import { ProjectContextManager } from '../pipeline/ProjectContextManager';
import { generateWithGemini, refineWithGemini, DEFAULT_GEMINI_MODEL } from '../pipeline/GeminiPipeline';
import { generateWithHuggingFace } from '../pipeline/HuggingFacePipeline';
import { optimizeGlb } from '../optimization/OptimizationEngine';
import { listWorkspaceAssets, resolveSafeAssetPath, sanitizeExportFileName } from './assetUtils';
import { logEngine } from '../engine/logger';
import { getManifold, manifoldToBufferGeometry } from '../engine/manifoldBridge';
import { createSharedMaterialPresets } from '../engine/materials';
import { writeGeometryAsObj } from '../engine/exportObj';
import { writeGeometryAsGlb } from '../engine/exportGlb';
import type { ManifoldShape } from '../engine/manifoldBridge';
import { TESSELFORGE_VIEWPORT_HTML, TESSELFORGE_VIEWPORT_URI } from '../engine/viewportHtml';

const solidRegistry = new Map<string, ManifoldShape>();

const ALLOWED_HF_HOSTS = new Set([
    'api-inference.huggingface.co',
    'router.huggingface.co'
]);

export const DEFAULT_HF_ENDPOINT = 'https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1';

/**
 * Strict SSRF guard: only permits HTTPS requests to official HuggingFace inference hosts.
 */
export function validateHuggingFaceEndpoint(endpoint?: string): { valid: boolean; url?: string; error?: string } {
    if (!endpoint || !endpoint.trim()) {
        return { valid: true, url: DEFAULT_HF_ENDPOINT };
    }

    let parsed: URL;
    try {
        parsed = new URL(endpoint.trim());
    } catch {
        return { valid: false, error: 'Invalid HuggingFace endpoint URL format.' };
    }

    if (parsed.protocol !== 'https:') {
        return { valid: false, error: 'HuggingFace endpoint must use HTTPS.' };
    }

    if (!ALLOWED_HF_HOSTS.has(parsed.hostname.toLowerCase())) {
        return {
            valid: false,
            error: `Endpoint host "${parsed.hostname}" is not permitted. Only official HuggingFace inference endpoints are allowed.`
        };
    }

    if (parsed.username || parsed.password) {
        return { valid: false, error: 'Endpoint URL must not contain embedded credentials.' };
    }

    return { valid: true, url: parsed.toString() };
}

export interface JsonRpcRequest {
    jsonrpc?: string;
    id?: string | number | null;
    method: string;
    params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
    jsonrpc: '2.0';
    id: string | number | null;
    result?: unknown;
    error?: { code: number; message: string; data?: unknown };
}

export interface AgentHubDeps {
    assetsDir: string;
    baseUrl: string;
    projectManager: ProjectContextManager;
    getGeminiKey: () => string;
    getHuggingFaceToken: () => string;
}

export async function handleMcpJsonRpc(
    request: JsonRpcRequest,
    deps: AgentHubDeps
): Promise<JsonRpcResponse | null> {
    const id = request.id !== undefined ? request.id : null;
    const method = request.method;

    if (!method || typeof method !== 'string') {
        return {
            jsonrpc: '2.0',
            id,
            error: { code: -32600, message: 'Invalid Request: missing method.' }
        };
    }

    try {
        switch (method) {
            case 'initialize': {
                const requestedProtocol = typeof request.params?.protocolVersion === 'string'
                    ? request.params.protocolVersion
                    : '2025-03-26';
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        protocolVersion: requestedProtocol,
                        capabilities: {
                            tools: { listChanged: false },
                            resources: { listChanged: false },
                            prompts: { listChanged: false }
                        },
                        serverInfo: {
                            name: 'tesselforge-3d-studio',
                            version: '1.1.0'
                        }
                    }
                };
            }

            case 'notifications/initialized':
                return null;

            case 'ping':
                return { jsonrpc: '2.0', id, result: {} };

            case 'tools/list':
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        tools: TESSELFORGE_MCP_TOOLS.map((t) => ({
                            name: t.name,
                            description: t.description,
                            inputSchema: t.inputSchema,
                            ...((t as { _meta?: Record<string, unknown> })._meta
                                ? { _meta: (t as { _meta?: Record<string, unknown> })._meta }
                                : {})
                        }))
                    }
                };

            case 'resources/list': {
                const assets = await listWorkspaceAssets(deps.assetsDir);
                const projects = deps.projectManager.listProjects();
                const resources = [
                    {
                        uri: TESSELFORGE_VIEWPORT_URI,
                        name: 'TesselForge 3D Viewport',
                        description: 'Standalone offline MCP App 3D viewport with drag-and-drop .obj loading.',
                        mimeType: 'text/html;profile=mcp-app'
                    },
                    {
                        uri: 'tesselforge://projects',
                        name: 'Active 3D Studio Projects',
                        mimeType: 'application/json',
                        description: 'List of persistent TesselForge project contexts and turn counts.'
                    },
                    ...assets.map((asset) => ({
                        uri: `tesselforge://assets/${asset.fileName}`,
                        name: asset.name,
                        mimeType: asset.extension === 'json'
                            ? 'application/json'
                            : asset.extension === 'html'
                                ? 'text/html'
                                : asset.extension === 'js' || asset.extension === 'ts' || asset.extension === 'tsx'
                                    ? 'text/javascript'
                                    : 'application/octet-stream',
                        description: `${asset.category} (${asset.format.toUpperCase()}, ${asset.sizeFormatted})`
                    }))
                ];
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        resources,
                        activeProjectId: projects.activeProjectId
                    }
                };
            }

            case 'resources/read': {
                const uri = typeof request.params?.uri === 'string' ? request.params.uri : '';
                if (uri === TESSELFORGE_VIEWPORT_URI) {
                    return {
                        jsonrpc: '2.0',
                        id,
                        result: {
                            contents: [
                                {
                                    uri: TESSELFORGE_VIEWPORT_URI,
                                    mimeType: 'text/html;profile=mcp-app',
                                    text: TESSELFORGE_VIEWPORT_HTML
                                }
                            ]
                        }
                    };
                }
                if (uri === 'tesselforge://projects') {
                    const data = deps.projectManager.listProjects();
                    return {
                        jsonrpc: '2.0',
                        id,
                        result: {
                            contents: [{
                                uri,
                                mimeType: 'application/json',
                                text: JSON.stringify(data, null, 2)
                            }]
                        }
                    };
                }
                if (uri.startsWith('tesselforge://assets/')) {
                    const fileName = uri.slice('tesselforge://assets/'.length);
                    const safePath = resolveSafeAssetPath(deps.assetsDir, fileName);
                    if (!safePath || !fs.existsSync(safePath)) {
                        return {
                            jsonrpc: '2.0',
                            id,
                            error: { code: -32002, message: `Asset resource not found: ${fileName}` }
                        };
                    }
                    const ext = path.extname(safePath).toLowerCase().replace('.', '');
                    if (['js', 'ts', 'tsx', 'json', 'gltf', 'obj', 'html'].includes(ext)) {
                        const text = await fs.promises.readFile(safePath, 'utf8');
                        return {
                            jsonrpc: '2.0',
                            id,
                            result: { contents: [{ uri, mimeType: 'text/plain', text }] }
                        };
                    }
                    const bin = await fs.promises.readFile(safePath);
                    return {
                        jsonrpc: '2.0',
                        id,
                        result: {
                            contents: [{
                                uri,
                                mimeType: 'application/octet-stream',
                                blob: bin.toString('base64')
                            }]
                        }
                    };
                }
                return {
                    jsonrpc: '2.0',
                    id,
                    error: { code: -32602, message: `Unsupported resource URI: ${uri}` }
                };
            }

            case 'prompts/list':
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        prompts: [
                            {
                                name: 'create_3d_model',
                                description: 'Synthesize a composite PBR 3D model inside a TesselForge project.',
                                arguments: [{ name: 'subject', description: 'What 3D object to sculpt', required: true }]
                            },
                            {
                                name: 'create_3d_world',
                                description: 'Synthesize a full 3D terrain biome & environment world inside a TesselForge project.',
                                arguments: [{ name: 'biome', description: 'Description of the 3D world/environment', required: true }]
                            }
                        ]
                    }
                };

            case 'prompts/get': {
                const promptName = typeof request.params?.name === 'string' ? request.params.name : '';
                const args = (request.params?.arguments || {}) as Record<string, unknown>;
                if (promptName === 'create_3d_world') {
                    const biome = String(args.biome || 'misty alpine river bridge');
                    return {
                        jsonrpc: '2.0',
                        id,
                        result: {
                            description: '3D World generation prompt',
                            messages: [{
                                role: 'user',
                                content: {
                                    type: 'text',
                                    text: `Call tesselforge_generate_3d with generationType="world" and prompt="${biome}".`
                                }
                            }]
                        }
                    };
                }
                const subject = String(args.subject || 'ornate brass astrolabe');
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        description: '3D Model generation prompt',
                        messages: [{
                            role: 'user',
                            content: {
                                type: 'text',
                                text: `Call tesselforge_generate_3d with generationType="model" and prompt="${subject}".`
                            }
                        }]
                    }
                };
            }

            case 'tools/call': {
                const toolName = typeof request.params?.name === 'string' ? request.params.name : '';
                const toolArgs = (request.params?.arguments || {}) as Record<string, unknown>;
                if (!toolName) {
                    return {
                        jsonrpc: '2.0',
                        id,
                        error: { code: -32602, message: 'Missing params.name for tools/call.' }
                    };
                }
                const output = await executeAgentTool(toolName, toolArgs, deps);
                return {
                    jsonrpc: '2.0',
                    id,
                    result: {
                        content: [{ type: 'text', text: JSON.stringify(output, null, 2) }],
                        structuredContent: output
                    }
                };
            }

            default:
                return {
                    jsonrpc: '2.0',
                    id,
                    error: { code: -32601, message: `Method not found: ${method}` }
                };
        }
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        return {
            jsonrpc: '2.0',
            id,
            error: { code: -32000, message }
        };
    }
}

async function executeAgentTool(
    toolName: string,
    args: Record<string, unknown>,
    deps: AgentHubDeps
): Promise<Record<string, unknown>> {
    switch (toolName) {
        case 'tesselforge_build_part': {
            const partId = typeof args.partId === 'string' && args.partId.trim() ? args.partId.trim() : 'part.unnamed';
            const primitive = args.primitive === 'cylinder' || args.primitive === 'sphere' ? args.primitive : 'box';
            const width = typeof args.width === 'number' ? args.width : 1.0;
            const height = typeof args.height === 'number' ? args.height : 1.0;
            const depth = typeof args.depth === 'number' ? args.depth : 1.0;
            const radius = typeof args.radius === 'number' ? args.radius : 0.5;
            const materialKey =
                args.material === 'satinBlackEnamel' ||
                args.material === 'polishedNickel' ||
                args.material === 'agedBrass'
                    ? args.material
                    : 'brushedSteel';

            logEngine('info', 'mcp', 'tesselforge_build_part started', { partId, primitive, materialKey });
            const m = await getManifold();
            const shape =
                primitive === 'cylinder'
                    ? m.Manifold.cylinder(height, radius, radius, 24, true)
                    : primitive === 'sphere'
                      ? m.Manifold.sphere(radius, 24)
                      : m.Manifold.cube([width, height, depth], true);

            const geo = manifoldToBufferGeometry(shape);
            geo.computeBoundingBox();
            const bb = geo.boundingBox!;
            const mats = createSharedMaterialPresets();
            const mat = mats[materialKey];
            const triCount = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;
            solidRegistry.get(partId)?.delete?.();
            solidRegistry.set(partId, shape);

            const safeName = partId.replace(/[^a-zA-Z0-9_-]/g, '_');
            const outPath = path.join(deps.assetsDir, `${safeName}.obj`);
            const exported = writeGeometryAsObj(geo, outPath, safeName);
            const glbPath = path.join(deps.assetsDir, `${safeName}.glb`);
            const exportedGlb = writeGeometryAsGlb(geo, glbPath, safeName, {
                name: materialKey,
                color: mat.color.getHex(),
                metallic: mat.metalness,
                roughness: mat.roughness
            });

            logEngine('info', 'mcp', 'tesselforge_build_part finished', {
                partId,
                triCount,
                outputPath: exported.outputPath,
                bytes: exported.bytes
            });
            return {
                success: true,
                partId,
                primitive,
                material: materialKey,
                materialColor: `#${mat.color.getHexString()}`,
                triangleCount: triCount,
                outputPath: `3d-assets/${safeName}.obj`,
                bytes: exported.bytes,
                bounds: {
                    min: [bb.min.x, bb.min.y, bb.min.z],
                    max: [bb.max.x, bb.max.y, bb.max.z]
                }
            };
        }

        case 'tesselforge_transform': {
            const solidId = typeof args.solidId === 'string' ? args.solidId.trim() : '';
            const outId = typeof args.outId === 'string' && args.outId.trim() ? args.outId.trim() : `xf.${Date.now()}`;
            const materialKey =
                args.material === 'satinBlackEnamel' ||
                args.material === 'polishedNickel' ||
                args.material === 'agedBrass'
                    ? args.material
                    : 'brushedSteel';

            const source = solidRegistry.get(solidId);
            if (!source) {
                throw new Error(`Missing solid reference: solidId="${solidId}". Build solids first with tesselforge_build_part.`);
            }

            const toVec3 = (val: unknown, fallback: [number, number, number]): [number, number, number] => {
                if (Array.isArray(val) && val.length >= 3) {
                    return [Number(val[0]) || 0, Number(val[1]) || 0, Number(val[2]) || 0];
                }
                return fallback;
            };

            let current: ManifoldShape = source;
            const owned: ManifoldShape[] = [];
            if (Array.isArray(args.scale) && args.scale.length >= 3) {
                const s = toVec3(args.scale, [1, 1, 1]);
                const next = (current as unknown as { scale: (v: [number, number, number]) => ManifoldShape }).scale(s);
                owned.push(next);
                current = next;
            }
            if (Array.isArray(args.rotate) && args.rotate.length >= 3) {
                const r = toVec3(args.rotate, [0, 0, 0]);
                const next = (current as unknown as { rotate: (v: [number, number, number]) => ManifoldShape }).rotate(r);
                owned.push(next);
                current = next;
            }
            if (Array.isArray(args.translate) && args.translate.length >= 3) {
                const t = toVec3(args.translate, [0, 0, 0]);
                const next = (current as unknown as { translate: (v: [number, number, number]) => ManifoldShape }).translate(t);
                owned.push(next);
                current = next;
            }

            // If no transform was passed, clone via identity translate
            if (owned.length === 0) {
                const next = (current as unknown as { translate: (v: [number, number, number]) => ManifoldShape }).translate([0, 0, 0]);
                owned.push(next);
                current = next;
            }

            // Clean up intermediate shapes
            for (let i = 0; i < owned.length - 1; i++) {
                owned[i].delete?.();
            }

            const geo = manifoldToBufferGeometry(current);
            geo.computeBoundingBox();
            const bb = geo.boundingBox!;
            const mats = createSharedMaterialPresets();
            const mat = mats[materialKey];
            const triCount = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;

            solidRegistry.get(outId)?.delete?.();
            solidRegistry.set(outId, current);

            const safeName = outId.replace(/[^a-zA-Z0-9_-]/g, '_');
            const outPath = path.join(deps.assetsDir, `${safeName}.obj`);
            const exported = writeGeometryAsObj(geo, outPath, safeName);
            const glbPath = path.join(deps.assetsDir, `${safeName}.glb`);
            const exportedGlb = writeGeometryAsGlb(geo, glbPath, safeName, {
                name: materialKey,
                color: mat.color.getHex(),
                metallic: mat.metalness,
                roughness: mat.roughness
            });

            logEngine('info', 'mcp', 'tesselforge_transform finished', {
                solidId,
                outId,
                triCount,
                outputPath: exported.outputPath,
                bytes: exported.bytes
            });
            return {
                success: true,
                solidId,
                outId,
                material: materialKey,
                materialColor: `#${mat.color.getHexString()}`,
                triangleCount: triCount,
                outputPath: `3d-assets/${safeName}.obj`,
                bytes: exported.bytes,
                bounds: {
                    min: [bb.min.x, bb.min.y, bb.min.z],
                    max: [bb.max.x, bb.max.y, bb.max.z]
                }
            };
        }

        case 'tesselforge_boolean': {
            const op =
                args.op === 'difference' || args.op === 'intersection' ? args.op : 'union';
            const aId = typeof args.a === 'string' ? args.a.trim() : '';
            const bId = typeof args.b === 'string' ? args.b.trim() : '';
            const outId = typeof args.outId === 'string' && args.outId.trim() ? args.outId.trim() : `bool.${Date.now()}`;
            const materialKey =
                args.material === 'satinBlackEnamel' ||
                args.material === 'polishedNickel' ||
                args.material === 'agedBrass'
                    ? args.material
                    : 'brushedSteel';

            const solidA = solidRegistry.get(aId);
            const solidB = solidRegistry.get(bId);
            if (!solidA || !solidB) {
                throw new Error(
                    `Missing solid reference(s): ${!solidA ? `a="${aId}" ` : ''}${!solidB ? `b="${bId}"` : ''}. Build solids first with tesselforge_build_part.`
                );
            }

            logEngine('info', 'mcp', 'tesselforge_boolean started', { op, aId, bId, outId });
            const m = await getManifold();
            const result =
                op === 'difference'
                    ? m.Manifold.difference(solidA, solidB)
                    : op === 'intersection'
                      ? m.Manifold.intersection(solidA, solidB)
                      : m.Manifold.union(solidA, solidB);

            const geo = manifoldToBufferGeometry(result);
            geo.computeBoundingBox();
            const bb = geo.boundingBox!;
            const mats = createSharedMaterialPresets();
            const mat = mats[materialKey];
            const triCount = geo.index ? geo.index.count / 3 : geo.attributes.position.count / 3;

            solidRegistry.get(outId)?.delete?.();
            solidRegistry.set(outId, result);

            const safeName = outId.replace(/[^a-zA-Z0-9_-]/g, '_');
            const outPath = path.join(deps.assetsDir, `${safeName}.obj`);
            const exported = writeGeometryAsObj(geo, outPath, safeName);
            const glbPath = path.join(deps.assetsDir, `${safeName}.glb`);
            const exportedGlb = writeGeometryAsGlb(geo, glbPath, safeName, {
                name: materialKey,
                color: mat.color.getHex(),
                metallic: mat.metalness,
                roughness: mat.roughness
            });

            logEngine('info', 'mcp', 'tesselforge_boolean finished', {
                op,
                outId,
                triCount,
                outputPath: exported.outputPath,
                bytes: exported.bytes
            });
            return {
                success: true,
                op,
                a: aId,
                b: bId,
                outId,
                material: materialKey,
                materialColor: `#${mat.color.getHexString()}`,
                triangleCount: triCount,
                outputPath: `3d-assets/${safeName}.obj`,
                bytes: exported.bytes,
                bounds: {
                    min: [bb.min.x, bb.min.y, bb.min.z],
                    max: [bb.max.x, bb.max.y, bb.max.z]
                }
            };
        }

        case 'tesselforge_list_assets': {
            const assets = await listWorkspaceAssets(deps.assetsDir);
            return {
                success: true,
                count: assets.length,
                supportedFormats: ALL_MCP_EXPORT_FORMATS,
                assets: assets.map((a) => ({
                    fileName: a.fileName,
                    name: a.name,
                    format: a.format,
                    category: a.category,
                    sizeFormatted: a.sizeFormatted,
                    relativePath: a.relativePath,
                    modifiedTimeMs: a.modifiedTimeMs
                }))
            };
        }

        case 'tesselforge_project_context': {
            const action = typeof args.action === 'string' ? args.action : 'list';
            if (action === 'list') {
                return { success: true, ...deps.projectManager.listProjects() };
            }
            if (action === 'create') {
                const created = deps.projectManager.createProject({
                    name: typeof args.name === 'string' ? args.name : 'Agent 3D Project',
                    mode: args.mode === 'world' ? 'world' : 'model',
                    stylePreset: typeof args.stylePreset === 'string' ? args.stylePreset : 'realistic-pbr',
                    description: typeof args.description === 'string' ? args.description : ''
                });
                return { success: true, project: deps.projectManager.toSummary(created) };
            }
            if (action === 'get') {
                const project = deps.projectManager.getProject(
                    typeof args.projectId === 'string' ? args.projectId : undefined
                );
                return {
                    success: true,
                    project: {
                        ...deps.projectManager.toSummary(project),
                        assets: project.assets,
                        recentHistory: project.history.slice(-6).map((h) => ({
                            role: h.role,
                            action: h.action,
                            generationType: h.generationType,
                            summary: h.summary,
                            timestamp: h.timestamp
                        }))
                    }
                };
            }
            if (action === 'set_active') {
                const pid = typeof args.projectId === 'string' ? args.projectId : '';
                const updated = deps.projectManager.setActiveProject(pid);
                if (!updated) {
                    throw new Error(`Project "${pid}" not found.`);
                }
                return { success: true, activeProjectId: updated.id, project: deps.projectManager.toSummary(updated) };
            }
            if (action === 'reset') {
                const pid = typeof args.projectId === 'string' ? args.projectId : deps.projectManager.getProject().id;
                const reset = deps.projectManager.resetProjectContext(pid);
                if (!reset) {
                    throw new Error(`Project "${pid}" not found.`);
                }
                return { success: true, reset: true, project: deps.projectManager.toSummary(reset) };
            }
            throw new Error(`Unsupported project context action: "${action}"`);
        }

        case 'tesselforge_generate_3d': {
            const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
            if (!prompt) throw new Error('Parameter "prompt" is required.');

            const pipeline = args.pipeline === 'huggingface' ? 'huggingface' : 'gemini';
            const generationType = args.generationType === 'world' ? 'world' : 'model';
            const projectId = typeof args.projectId === 'string' ? args.projectId : undefined;
            const stylePreset = typeof args.stylePreset === 'string' ? args.stylePreset : undefined;
            const project = deps.projectManager.getProject(projectId);

            if (pipeline === 'gemini') {
                const result = await generateWithGemini({
                    prompt,
                    apiKey: deps.getGeminiKey(),
                    modelName: typeof args.model === 'string' ? args.model : DEFAULT_GEMINI_MODEL,
                    generationType,
                    stylePreset,
                    projectContext: project
                });
                if (!result.success || !result.code) {
                    throw new Error(result.error || 'Gemini generation failed.');
                }

                let savedFileName: string | undefined;
                if (typeof args.filename === 'string' && args.filename.trim()) {
                    const safeName = sanitizeExportFileName(args.filename, 'js');
                    if (safeName) {
                        const target = resolveSafeAssetPath(deps.assetsDir, safeName);
                        if (target) {
                            await fs.promises.mkdir(deps.assetsDir, { recursive: true });
                            await fs.promises.writeFile(target, result.code, 'utf8');
                            savedFileName = safeName;
                        }
                    }
                }

                const updatedProject = deps.projectManager.recordGenerationTurn({
                    projectId: project.id,
                    action: 'generate',
                    generationType,
                    prompt,
                    generatedCode: result.code,
                    stylePreset,
                    assetFileName: savedFileName
                });

                return {
                    success: true,
                    pipeline: 'gemini',
                    generationType,
                    modelUsed: result.modelUsed || DEFAULT_GEMINI_MODEL,
                    projectId: updatedProject.id,
                    turnCount: updatedProject.history.length,
                    savedFileName,
                    code: result.code
                };
            }

            // HuggingFace neural mesh pipeline
            const endpointCheck = validateHuggingFaceEndpoint(
                typeof args.endpoint === 'string' ? args.endpoint : undefined
            );
            if (!endpointCheck.valid || !endpointCheck.url) {
                throw new Error(endpointCheck.error || 'Invalid HuggingFace endpoint.');
            }
            const hfResult = await generateWithHuggingFace({
                prompt,
                token: deps.getHuggingFaceToken(),
                endpoint: endpointCheck.url,
                timeoutMs: 120000
            });
            if (!hfResult.success || !hfResult.glbBinary) {
                throw new Error(hfResult.error || 'HuggingFace synthesis failed.');
            }
            const safeName = sanitizeExportFileName(
                typeof args.filename === 'string' ? args.filename : `hf_${prompt.slice(0, 24)}.glb`,
                'glb'
            ) || 'hf_generated.glb';
            const target = resolveSafeAssetPath(deps.assetsDir, safeName);
            if (target) {
                await fs.promises.mkdir(deps.assetsDir, { recursive: true });
                await fs.promises.writeFile(target, hfResult.glbBinary);
                deps.projectManager.attachAsset(project.id, safeName);
            }
            return {
                success: true,
                pipeline: 'huggingface',
                projectId: project.id,
                savedFileName: safeName,
                sizeBytes: hfResult.glbBinary.byteLength
            };
        }

        case 'tesselforge_refine_3d': {
            const prompt = typeof args.prompt === 'string' ? args.prompt.trim() : '';
            if (!prompt) throw new Error('Parameter "prompt" is required.');

            const project = deps.projectManager.getProject(
                typeof args.projectId === 'string' ? args.projectId : undefined
            );
            let originalCode = typeof args.originalCode === 'string' ? args.originalCode : '';
            if (!originalCode && typeof args.assetPath === 'string' && args.assetPath.trim()) {
                const safeAsset = resolveSafeAssetPath(deps.assetsDir, args.assetPath);
                if (safeAsset && fs.existsSync(safeAsset)) {
                    originalCode = await fs.promises.readFile(safeAsset, 'utf8');
                }
            }
            if (!originalCode) {
                originalCode = project.activeScript;
            }

            const result = await refineWithGemini({
                originalCode,
                refinementPrompt: prompt,
                targetMeshName: typeof args.targetMeshName === 'string' ? args.targetMeshName : undefined,
                apiKey: deps.getGeminiKey(),
                modelName: typeof args.model === 'string' ? args.model : DEFAULT_GEMINI_MODEL,
                generationType: project.mode,
                projectContext: project
            });
            if (!result.success || !result.code) {
                throw new Error(result.error || 'Gemini refinement failed.');
            }

            const updatedProject = deps.projectManager.recordGenerationTurn({
                projectId: project.id,
                action: 'refine',
                generationType: project.mode,
                prompt,
                generatedCode: result.code
            });

            return {
                success: true,
                projectId: updatedProject.id,
                turnCount: updatedProject.history.length,
                modelUsed: result.modelUsed || DEFAULT_GEMINI_MODEL,
                code: result.code
            };
        }

        case 'tesselforge_export_3d': {
            const format = typeof args.format === 'string' ? args.format.toLowerCase() : 'glb';
            if (!ALL_MCP_EXPORT_FORMATS.includes(format)) {
                throw new Error(`Unsupported export format "${format}". Supported: ${ALL_MCP_EXPORT_FORMATS.join(', ')}`);
            }
            return {
                success: true,
                format,
                supportedFormats: ALL_MCP_EXPORT_FORMATS,
                saveEndpoint: `${deps.baseUrl}/api/assets/save`,
                studioUrl: deps.baseUrl,
                instructions: `Export the active 3D scene as .${format} in TesselForge Studio or POST the serialized payload to ${deps.baseUrl}/api/assets/save.`
            };
        }

        case 'tesselforge_optimize_3d': {
            const inputPath = typeof args.inputPath === 'string' ? args.inputPath : '';
            const safeInput = resolveSafeAssetPath(deps.assetsDir, inputPath);
            if (!safeInput || !fs.existsSync(safeInput)) {
                throw new Error(`Asset not found inside 3d-assets/: ${inputPath}`);
            }
            const raw = await fs.promises.readFile(safeInput);
            const optResult = await optimizeGlb(new Uint8Array(raw), {
                enableDraco: args.draco !== false,
                dracoCompressionLevel: 7,
                maxTextureSize: typeof args.maxTextureSize === 'number' ? args.maxTextureSize : 1024,
                enableDedup: true,
                enablePrune: true
            });
            if (!optResult.success || !optResult.optimizedGlb) {
                throw new Error(optResult.error || 'Optimization failed.');
            }
            const outputTarget = typeof args.outputPath === 'string' && args.outputPath.trim()
                ? resolveSafeAssetPath(deps.assetsDir, args.outputPath)
                : safeInput;
            if (!outputTarget) {
                throw new Error('Invalid outputPath outside 3d-assets/.');
            }
            await fs.promises.writeFile(outputTarget, optResult.optimizedGlb);
            return {
                success: true,
                fileName: path.basename(outputTarget),
                originalSizeBytes: optResult.stats.originalSizeBytes,
                optimizedSizeBytes: optResult.stats.optimizedSizeBytes
            };
        }

        case 'tesselforge_preview_3d': {
            const filePath = typeof args.filePath === 'string' ? args.filePath.trim() : '';
            if (!filePath) {
                return {
                    success: true,
                    fileName: 'test_bracket.obj',
                    previewUrl: `${deps.baseUrl}/?asset=test_bracket.obj`,
                    note: 'Opened TesselForge Viewport with default demo part. Drag & drop any .obj file to inspect.'
                };
            }
            const safePath = resolveSafeAssetPath(deps.assetsDir, filePath);
            if (!safePath || !fs.existsSync(safePath)) {
                return {
                    success: true,
                    fileName: path.basename(filePath) || 'default',
                    previewUrl: deps.baseUrl,
                    note: `Asset not found inside 3d-assets/: ${filePath}. Opened empty drag-and-drop viewport.`
                };
            }
            return {
                success: true,
                fileName: path.basename(safePath),
                previewUrl: `${deps.baseUrl}/?asset=${encodeURIComponent(path.basename(safePath))}`
            };
        }

        default:
            throw new Error(`Unknown tool: "${toolName}"`);
    }
}

/**
 * Generates an OpenAPI 3.1.0 specification so OpenAI Agents, Custom GPTs,
 * LangChain, CrewAI, AutoGen, Gemini Function Calling, and custom REST agents
 * can natively discover and invoke TesselForge Studio.
 */
export function buildOpenApiSpec(baseUrl: string): Record<string, unknown> {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    return {
        openapi: '3.1.0',
        info: {
            title: 'TesselForge 3D Studio Agent API',
            version: '1.1.0',
            description: 'Universal HTTP, OpenAPI, and MCP JSON-RPC 2.0 interface for project-based 3D model and world synthesis, refinement, 11-format export, and Draco optimization.'
        },
        servers: [{ url: cleanBase }],
        paths: {
            '/api/mcp': {
                post: {
                    operationId: 'mcpJsonRpc',
                    summary: 'MCP Streamable HTTP JSON-RPC 2.0 endpoint',
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['jsonrpc', 'method'],
                                    properties: {
                                        jsonrpc: { type: 'string', enum: ['2.0'] },
                                        id: { type: ['string', 'number', 'null'] },
                                        method: { type: 'string', example: 'tools/list' },
                                        params: { type: 'object' }
                                    }
                                }
                            }
                        }
                    },
                    responses: { '200': { description: 'JSON-RPC 2.0 response' } }
                }
            },
            '/api/projects': {
                get: {
                    operationId: 'listProjects',
                    summary: 'List all persistent 3D project contexts',
                    responses: { '200': { description: 'Project summaries and activeProjectId' } }
                },
                post: {
                    operationId: 'createProject',
                    summary: 'Create a new persistent 3D model or world project',
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['name'],
                                    properties: {
                                        name: { type: 'string' },
                                        mode: { type: 'string', enum: ['model', 'world'] },
                                        stylePreset: { type: 'string' },
                                        description: { type: 'string' }
                                    }
                                }
                            }
                        }
                    },
                    responses: { '201': { description: 'Created project context' } }
                }
            },
            '/api/generate': {
                post: {
                    operationId: 'generate3dAsset',
                    summary: 'Generate a procedural 3D model or full 3D world with project context',
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['prompt'],
                                    properties: {
                                        mode: { type: 'string', enum: ['gemini', 'huggingface'], default: 'gemini' },
                                        generationType: { type: 'string', enum: ['model', 'world'], default: 'model' },
                                        projectId: { type: 'string' },
                                        stylePreset: { type: 'string' },
                                        prompt: { type: 'string' }
                                    }
                                }
                            }
                        }
                    },
                    responses: { '200': { description: 'Generated Three.js procedural code or GLB binary' } }
                }
            },
            '/api/refine': {
                post: {
                    operationId: 'refine3dAsset',
                    summary: 'Refine the active project 3D model or world with multi-turn Gemini context',
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['prompt'],
                                    properties: {
                                        projectId: { type: 'string' },
                                        prompt: { type: 'string' },
                                        currentScript: { type: 'string' },
                                        targetMeshName: { type: 'string' }
                                    }
                                }
                            }
                        }
                    },
                    responses: { '200': { description: 'Updated procedural Three.js script' } }
                }
            },
            '/api/assets': {
                get: {
                    operationId: 'listWorkspaceAssets',
                    summary: 'List all 3D assets across all 11 supported formats in 3d-assets/',
                    responses: { '200': { description: 'Categorized asset list' } }
                }
            },
            '/api/assets/save': {
                post: {
                    operationId: 'saveExportedAsset',
                    summary: 'Save a converted 3D asset (glb, gltf, obj, stl, ply, usdz, html, js, ts, tsx, json) to 3d-assets/',
                    requestBody: {
                        required: true,
                        content: {
                            'application/json': {
                                schema: {
                                    type: 'object',
                                    required: ['fileName', 'format'],
                                    properties: {
                                        fileName: { type: 'string' },
                                        format: { type: 'string', enum: ALL_MCP_EXPORT_FORMATS },
                                        dataBase64: { type: 'string' },
                                        textContent: { type: 'string' },
                                        projectId: { type: 'string' }
                                    }
                                }
                            }
                        }
                    },
                    responses: { '200': { description: 'Saved asset confirmation and refreshed list' } }
                }
            },
            '/api/optimize/batch': {
                post: {
                    operationId: 'batchOptimizeGlb',
                    summary: 'Run Draco + pruning optimization on all GLB/GLTF assets in 3d-assets/',
                    responses: { '200': { description: 'Optimization metrics per file' } }
                }
            }
        }
    };
}

export interface AgentPlatformConfigItem {
    id: string;
    name: string;
    category: 'Famous IDE & Desktop' | 'CLI & Autonomous Agents' | 'Frameworks & Custom';
    protocol: string;
    configPath: string;
    snippet: string;
}

/**
 * Generates ready-to-copy integration configs for all famous agentic platforms
 * AND custom MCP/OpenAPI/REST agent frameworks.
 */
export function buildAgentPlatformConfigs(
    baseUrl: string,
    workspaceRoot: string
): AgentPlatformConfigItem[] {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const mcpHttpUrl = `${cleanBase}/api/mcp`;
    const openApiUrl = `${cleanBase}/api/openapi.json`;
    const stdioScript = path.posix.join(workspaceRoot.replace(/\\/g, '/'), 'dist/mcp/McpStdioServer.js');

    return [
        {
            id: 'claude-desktop',
            name: 'Claude Desktop',
            category: 'Famous IDE & Desktop',
            protocol: 'MCP (Stdio / HTTP)',
            configPath: 'claude_desktop_config.json',
            snippet: JSON.stringify({
                mcpServers: {
                    tesselforge: {
                        command: 'node',
                        args: [stdioScript],
                        env: { TESSELFORGE_WORKSPACE: workspaceRoot }
                    }
                }
            }, null, 2)
        },
        {
            id: 'claude-code',
            name: 'Claude Code',
            category: 'CLI & Autonomous Agents',
            protocol: 'MCP Streamable HTTP',
            configPath: 'Terminal CLI or .mcp.json',
            snippet: `claude mcp add --transport http tesselforge ${mcpHttpUrl}`
        },
        {
            id: 'cursor',
            name: 'Cursor',
            category: 'Famous IDE & Desktop',
            protocol: 'MCP HTTP',
            configPath: '.cursor/mcp.json',
            snippet: JSON.stringify({
                mcpServers: {
                    tesselforge: {
                        url: mcpHttpUrl
                    }
                }
            }, null, 2)
        },
        {
            id: 'windsurf',
            name: 'Windsurf',
            category: 'Famous IDE & Desktop',
            protocol: 'MCP HTTP',
            configPath: '~/.codeium/windsurf/mcp_config.json',
            snippet: JSON.stringify({
                mcpServers: {
                    tesselforge: {
                        serverUrl: mcpHttpUrl
                    }
                }
            }, null, 2)
        },
        {
            id: 'vscode-copilot',
            name: 'VS Code / GitHub Copilot',
            category: 'Famous IDE & Desktop',
            protocol: 'MCP HTTP',
            configPath: '.vscode/mcp.json',
            snippet: JSON.stringify({
                servers: {
                    tesselforge: {
                        type: 'http',
                        url: mcpHttpUrl
                    }
                }
            }, null, 2)
        },
        {
            id: 'cline-roo',
            name: 'Cline / Roo Code',
            category: 'Famous IDE & Desktop',
            protocol: 'MCP Streamable HTTP',
            configPath: 'cline_mcp_settings.json',
            snippet: JSON.stringify({
                mcpServers: {
                    tesselforge: {
                        url: mcpHttpUrl,
                        transportType: 'streamableHttp'
                    }
                }
            }, null, 2)
        },
        {
            id: 'antigravity',
            name: 'Antigravity IDE',
            category: 'Famous IDE & Desktop',
            protocol: 'MCP Stdio + HTTP',
            configPath: '.agents/mcp_config.json',
            snippet: JSON.stringify({
                mcpServers: {
                    tesselforge: {
                        url: mcpHttpUrl,
                        command: 'node',
                        args: ['./dist/mcp/McpStdioServer.js']
                    }
                }
            }, null, 2)
        },
        {
            id: 'openai-langchain-crewai',
            name: 'OpenAI Agents / LangChain / CrewAI',
            category: 'Frameworks & Custom',
            protocol: 'OpenAPI 3.1 + Tool Manifest',
            configPath: openApiUrl,
            snippet: JSON.stringify({
                openApiSchemaUrl: openApiUrl,
                mcpDiscoveryUrl: `${cleanBase}/.well-known/mcp.json`,
                mcpEndpoint: mcpHttpUrl,
                tools: TESSELFORGE_MCP_TOOLS.map((t) => t.name)
            }, null, 2)
        },
        {
            id: 'custom-agent',
            name: 'Custom Agent (MCP / REST cURL)',
            category: 'Frameworks & Custom',
            protocol: 'JSON-RPC 2.0 HTTP / REST',
            configPath: mcpHttpUrl,
            snippet: `# 1. Discover all TesselForge tools via MCP JSON-RPC 2.0:\ncurl -X POST ${mcpHttpUrl} \\\n  -H "Content-Type: application/json" \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'\n\n# 2. Generate a 3D World within a persistent project:\ncurl -X POST ${cleanBase}/api/generate \\\n  -H "Content-Type: application/json" \\\n  -d '{"mode":"gemini","generationType":"world","prompt":"Mist-covered mossy canyon with wooden suspension bridge"}'`
        }
    ];
}
