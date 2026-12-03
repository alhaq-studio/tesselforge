import express, { Request } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { generateWithGemini, refineWithGemini, DEFAULT_GEMINI_MODEL } from './src/pipeline/GeminiPipeline';
import { generateWithHuggingFace } from './src/pipeline/HuggingFacePipeline';
import { ProjectContextManager } from './src/pipeline/ProjectContextManager';
import { optimizeGlb } from './src/optimization/OptimizationEngine';
import {
    ALL_EXPORT_FORMATS,
    decodeExportPayload,
    listWorkspaceAssets,
    resolveSafeAssetPath,
    sanitizeExportFileName
} from './src/server/assetUtils';
import {
    buildAgentPlatformConfigs,
    buildOpenApiSpec,
    handleMcpJsonRpc,
    JsonRpcRequest,
    validateHuggingFaceEndpoint
} from './src/server/agentHub';
import { TESSELFORGE_MCP_TOOLS } from './src/mcp/tools';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const PROJECT_ROOT = path.resolve(__dirname);
const WEB_DIR = path.join(PROJECT_ROOT, 'web');
const ASSETS_DIR = path.join(PROJECT_ROOT, '3d-assets');

const projectManager = new ProjectContextManager(ASSETS_DIR);

const app = express();
app.use(express.json({ limit: '50mb' }));

function getRequestBaseUrl(req: Request): string {
    const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol || 'http';
    const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || `localhost:${PORT}`;
    return `${proto}://${host}`;
}

/**
 * Resolves an API key for the current request only.
 * Optional per-user local vault header is used strictly in-memory for this call,
 * never logged, never persisted on disk, and never echoed in responses.
 */
function resolveEphemeralKey(req: Request, headerName: string, envName: string): string {
    const headerVal = req.header(headerName);
    if (typeof headerVal === 'string') {
        const trimmed = headerVal.trim();
        if (trimmed.length > 0 && trimmed.length <= 512) {
            return trimmed;
        }
    }
    return (process.env[envName] || '').trim();
}

// Health check (booleans only — never returns secrets or key prefixes)
app.get('/api/health', (_req, res) => {
    res.json({
        status: 'ok',
        geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
        huggingFaceConfigured: Boolean(process.env.HUGGINGFACE_TOKEN),
        defaultGeminiModel: DEFAULT_GEMINI_MODEL,
        supportedExportFormats: ALL_EXPORT_FORMATS,
        mcpEndpoint: '/api/mcp',
        openApiEndpoint: '/api/openapi.json'
    });
});

// ---------------------------------------------------------------------------
// Project-Based Context Management API
// ---------------------------------------------------------------------------
app.get('/api/projects', (_req, res) => {
    try {
        res.json(projectManager.listProjects());
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ error: `Failed to list projects: ${message}` });
    }
});

app.post('/api/projects', (req, res) => {
    try {
        const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
        if (!name) {
            res.status(400).json({ error: 'Project name is required.' });
            return;
        }
        const mode = req.body?.mode === 'world' ? 'world' : 'model';
        const stylePreset = typeof req.body?.stylePreset === 'string' ? req.body.stylePreset : 'realistic-pbr';
        const description = typeof req.body?.description === 'string' ? req.body.description : '';

        const created = projectManager.createProject({ name, mode, stylePreset, description });
        res.status(201).json({
            project: projectManager.toSummary(created),
            ...projectManager.listProjects()
        });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ error: `Failed to create project: ${message}` });
    }
});

app.get('/api/projects/:id', (req, res) => {
    try {
        const project = projectManager.getProject(req.params.id);
        res.json({
            project: {
                ...projectManager.toSummary(project),
                assets: project.assets,
                history: project.history.map((h) => ({
                    role: h.role,
                    action: h.action,
                    generationType: h.generationType,
                    prompt: h.prompt,
                    summary: h.summary,
                    timestamp: h.timestamp
                }))
            }
        });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ error: `Failed to inspect project: ${message}` });
    }
});

app.post('/api/projects/:id/activate', (req, res) => {
    const project = projectManager.setActiveProject(req.params.id);
    if (!project) {
        res.status(404).json({ error: 'Project not found.' });
        return;
    }
    res.json({
        project: projectManager.toSummary(project),
        ...projectManager.listProjects()
    });
});

app.post('/api/projects/:id/reset', (req, res) => {
    const project = projectManager.resetProjectContext(req.params.id);
    if (!project) {
        res.status(404).json({ error: 'Project not found.' });
        return;
    }
    res.json({
        reset: true,
        project: projectManager.toSummary(project),
        ...projectManager.listProjects()
    });
});

app.delete('/api/projects/:id', (req, res) => {
    const deleted = projectManager.deleteProject(req.params.id);
    if (!deleted) {
        res.status(400).json({ error: 'Cannot delete the default project or project was not found.' });
        return;
    }
    res.json({ deleted: true, ...projectManager.listProjects() });
});

// ---------------------------------------------------------------------------
// Workspace 3D Asset Management & Multi-Format Export Persistence
// ---------------------------------------------------------------------------
app.get('/api/assets', async (_req, res) => {
    try {
        const assets = await listWorkspaceAssets(ASSETS_DIR);
        res.json({ assets });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ error: `Failed to list assets: ${message}` });
    }
});

app.get('/api/assets/load', async (req, res) => {
    try {
        const requestedPath = typeof req.query.path === 'string' ? req.query.path : '';
        const safePath = resolveSafeAssetPath(ASSETS_DIR, requestedPath);
        if (!safePath || !fs.existsSync(safePath)) {
            res.status(404).json({ error: 'Asset not found.' });
            return;
        }

        const stat = await fs.promises.stat(safePath);
        if (!stat.isFile()) {
            res.status(400).json({ error: 'Requested path is not a file.' });
            return;
        }

        const ext = path.extname(safePath).toLowerCase().replace('.', '');
        const fileName = path.basename(safePath);

        if (ext === 'js' || ext === 'ts' || ext === 'tsx') {
            const code = await fs.promises.readFile(safePath, 'utf8');
            res.json({
                kind: 'procedural',
                format: ext,
                fileName,
                fileSize: stat.size,
                code
            });
            return;
        }

        const buffer = await fs.promises.readFile(safePath);
        res.json({
            kind: 'binary',
            format: ext,
            fileName,
            fileSize: stat.size,
            base64: buffer.toString('base64'),
            text: ['json', 'obj', 'gltf', 'html'].includes(ext) ? buffer.toString('utf8') : undefined
        });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ error: `Failed to load asset: ${message}` });
    }
});

// Save any of the 11 exported formats safely into 3d-assets/
app.post('/api/assets/save', async (req, res) => {
    try {
        const rawFileName = typeof req.body?.fileName === 'string' ? req.body.fileName : '';
        const format = typeof req.body?.format === 'string' ? req.body.format.toLowerCase() : '';
        const safeFileName = sanitizeExportFileName(rawFileName, format);
        if (!safeFileName) {
            res.status(400).json({
                saved: false,
                error: `Invalid filename or unsupported format. Supported formats: ${ALL_EXPORT_FORMATS.join(', ')}.`
            });
            return;
        }

        const decoded = decodeExportPayload({
            dataBase64: req.body?.dataBase64,
            glbBase64: req.body?.glbBase64,
            textContent: req.body?.textContent
        });
        if ('error' in decoded) {
            res.status(400).json({ saved: false, error: decoded.error });
            return;
        }

        const safeTargetPath = resolveSafeAssetPath(ASSETS_DIR, safeFileName);
        if (!safeTargetPath) {
            res.status(400).json({ saved: false, error: 'Target asset path is not permitted.' });
            return;
        }

        await fs.promises.mkdir(ASSETS_DIR, { recursive: true });
        await fs.promises.writeFile(safeTargetPath, decoded.buffer);

        const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : undefined;
        projectManager.attachAsset(projectId, safeFileName);

        const assets = await listWorkspaceAssets(ASSETS_DIR);
        res.json({
            saved: true,
            fileName: safeFileName,
            format: format || path.extname(safeFileName).replace('.', ''),
            relativePath: `3d-assets/${safeFileName}`,
            sizeBytes: decoded.buffer.byteLength,
            assets
        });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ saved: false, error: `Failed to save exported asset: ${message}` });
    }
});

app.delete('/api/assets', async (req, res) => {
    try {
        const requestedPath = typeof req.query.path === 'string' ? req.query.path : '';
        const safePath = resolveSafeAssetPath(ASSETS_DIR, requestedPath);
        if (!safePath || !fs.existsSync(safePath)) {
            res.status(404).json({ error: 'Asset not found.' });
            return;
        }

        await fs.promises.unlink(safePath);
        const assets = await listWorkspaceAssets(ASSETS_DIR);
        res.json({ deleted: true, assets });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ error: `Failed to delete asset: ${message}` });
    }
});

// ---------------------------------------------------------------------------
// Project-Based AI 3D Model & World Generation / Refinement API
// ---------------------------------------------------------------------------
app.post('/api/generate', async (req, res) => {
    try {
        const mode = req.body?.mode === 'huggingface' ? 'huggingface' : 'gemini';
        const generationType = req.body?.generationType === 'world' ? 'world' : 'model';
        const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
        const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : undefined;
        const stylePreset = typeof req.body?.stylePreset === 'string' ? req.body.stylePreset : undefined;
        const sceneSummary = typeof req.body?.sceneSummary === 'string' ? req.body.sceneSummary : undefined;
        const rawEndpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint.trim() : undefined;

        if (!prompt) {
            res.status(400).json({ success: false, error: 'Prompt cannot be empty.' });
            return;
        }

        const activeProject = projectManager.getProject(projectId);

        if (mode === 'gemini') {
            const apiKey = resolveEphemeralKey(req, 'X-User-Gemini-Key', 'GEMINI_API_KEY');
            const result = await generateWithGemini({
                prompt,
                apiKey,
                modelName: DEFAULT_GEMINI_MODEL,
                generationType,
                stylePreset: stylePreset || activeProject.stylePreset,
                projectContext: activeProject,
                sceneSummary
            });

            if (!result.success || !result.code) {
                res.status(apiKey ? 502 : 503).json({
                    success: false,
                    error: result.error || 'Gemini generation failed.'
                });
                return;
            }

            const updatedProject = projectManager.recordGenerationTurn({
                projectId: activeProject.id,
                action: 'generate',
                generationType,
                prompt,
                generatedCode: result.code,
                stylePreset: stylePreset || activeProject.stylePreset,
                sceneSummary
            });

            res.json({
                success: true,
                mode: 'gemini',
                generationType,
                modelUsed: result.modelUsed || DEFAULT_GEMINI_MODEL,
                prompt,
                code: result.code,
                project: projectManager.toSummary(updatedProject)
            });
            return;
        }

        // Mode B: HuggingFace Neural Mesh (strict SSRF allowlist on endpoint)
        const endpointValidation = validateHuggingFaceEndpoint(rawEndpoint);
        if (!endpointValidation.valid || !endpointValidation.url) {
            res.status(400).json({
                success: false,
                error: endpointValidation.error || 'Invalid HuggingFace endpoint URL.'
            });
            return;
        }

        const hfToken = resolveEphemeralKey(req, 'X-User-HF-Key', 'HUGGINGFACE_TOKEN');
        const hfResult = await generateWithHuggingFace({
            prompt,
            token: hfToken,
            endpoint: endpointValidation.url,
            timeoutMs: 120000
        });

        if (!hfResult.success || !hfResult.glbBinary) {
            res.status(hfToken ? 502 : 503).json({
                success: false,
                error: hfResult.error || 'HuggingFace synthesis failed. Configure HUGGINGFACE_TOKEN in server secrets or unlock your local Key Vault.'
            });
            return;
        }

        let finalGlb = hfResult.glbBinary;
        try {
            const opt = await optimizeGlb(finalGlb, { enableDraco: true, enableDedup: true, enablePrune: true });
            if (opt.success && opt.optimizedGlb) {
                finalGlb = opt.optimizedGlb;
            }
        } catch {
            // Keep original GLB if optimization fails
        }

        const fileName = sanitizeExportFileName(
            `hf_${prompt.replace(/[^a-z0-9]+/gi, '_').substring(0, 30)}.glb`,
            'glb'
        ) || 'hf_generated.glb';

        res.json({
            success: true,
            mode: 'huggingface',
            fileName,
            fileSize: finalGlb.byteLength,
            glbBase64: Buffer.from(finalGlb).toString('base64'),
            project: projectManager.toSummary(activeProject)
        });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ success: false, error: `Generation failed: ${message}` });
    }
});

app.post('/api/refine', async (req, res) => {
    try {
        const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
        const currentScript = typeof req.body?.currentScript === 'string' ? req.body.currentScript : '';
        const targetMeshName = typeof req.body?.targetMeshName === 'string' ? req.body.targetMeshName : undefined;
        const projectId = typeof req.body?.projectId === 'string' ? req.body.projectId : undefined;
        const sceneSummary = typeof req.body?.sceneSummary === 'string' ? req.body.sceneSummary : undefined;

        if (!prompt) {
            res.status(400).json({ success: false, error: 'Refinement prompt cannot be empty.' });
            return;
        }

        const activeProject = projectManager.getProject(projectId);
        const generationType = req.body?.generationType === 'world'
            ? 'world'
            : activeProject.mode;

        const apiKey = resolveEphemeralKey(req, 'X-User-Gemini-Key', 'GEMINI_API_KEY');
        const result = await refineWithGemini({
            originalCode: currentScript || activeProject.activeScript,
            refinementPrompt: prompt,
            targetMeshName,
            apiKey,
            modelName: DEFAULT_GEMINI_MODEL,
            generationType,
            projectContext: activeProject,
            sceneSummary
        });

        if (!result.success || !result.code) {
            res.status(apiKey ? 502 : 503).json({
                success: false,
                error: result.error || 'Gemini refinement failed.'
            });
            return;
        }

        const updatedProject = projectManager.recordGenerationTurn({
            projectId: activeProject.id,
            action: 'refine',
            generationType,
            prompt,
            generatedCode: result.code,
            sceneSummary
        });

        res.json({
            success: true,
            prompt,
            generationType,
            modelUsed: result.modelUsed || DEFAULT_GEMINI_MODEL,
            code: result.code,
            project: projectManager.toSummary(updatedProject)
        });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ success: false, error: `Refinement failed: ${message}` });
    }
});

// ---------------------------------------------------------------------------
// Universal Agentic Platform Endpoints (MCP Streamable HTTP + OpenAPI 3.1)
// ---------------------------------------------------------------------------
app.get('/.well-known/mcp.json', (req, res) => {
    const baseUrl = getRequestBaseUrl(req);
    res.json({
        name: 'tesselforge-3d-studio',
        version: '1.1.0',
        description: 'Universal MCP & OpenAPI 3D Model/World Studio with 11-format export and project-based Gemini context.',
        transport: {
            streamableHttp: `${baseUrl}/api/mcp`,
            stdioCommand: 'node dist/mcp/McpStdioServer.js'
        },
        openApiSchema: `${baseUrl}/api/openapi.json`,
        platformConfigs: `${baseUrl}/api/agents/configs`,
        tools: TESSELFORGE_MCP_TOOLS.map((t) => ({ name: t.name, description: t.description }))
    });
});

app.get('/api/mcp', (req, res) => {
    const baseUrl = getRequestBaseUrl(req);
    res.json({
        protocol: 'Model Context Protocol (JSON-RPC 2.0 over Streamable HTTP)',
        endpoint: `${baseUrl}/api/mcp`,
        methods: ['initialize', 'ping', 'tools/list', 'tools/call', 'resources/list', 'resources/read', 'prompts/list', 'prompts/get'],
        toolCount: TESSELFORGE_MCP_TOOLS.length,
        tools: TESSELFORGE_MCP_TOOLS.map((t) => t.name)
    });
});

app.post('/api/mcp', async (req, res) => {
    try {
        const baseUrl = getRequestBaseUrl(req);
        const body = req.body as JsonRpcRequest | JsonRpcRequest[];

        const deps = {
            assetsDir: ASSETS_DIR,
            baseUrl,
            projectManager,
            getGeminiKey: () => resolveEphemeralKey(req, 'X-User-Gemini-Key', 'GEMINI_API_KEY'),
            getHuggingFaceToken: () => resolveEphemeralKey(req, 'X-User-HF-Key', 'HUGGINGFACE_TOKEN')
        };

        if (Array.isArray(body)) {
            const responses = [];
            for (const item of body) {
                const resp = await handleMcpJsonRpc(item, deps);
                if (resp !== null) responses.push(resp);
            }
            res.json(responses);
            return;
        }

        const response = await handleMcpJsonRpc(body, deps);
        if (response === null) {
            res.status(204).end();
            return;
        }
        res.json(response);
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({
            jsonrpc: '2.0',
            id: null,
            error: { code: -32603, message }
        });
    }
});

app.get('/api/openapi.json', (req, res) => {
    const baseUrl = getRequestBaseUrl(req);
    res.json(buildOpenApiSpec(baseUrl));
});

app.get('/api/agents/configs', (req, res) => {
    const baseUrl = getRequestBaseUrl(req);
    res.json({
        baseUrl,
        mcpEndpoint: `${baseUrl}/api/mcp`,
        openApiUrl: `${baseUrl}/api/openapi.json`,
        discoveryUrl: `${baseUrl}/.well-known/mcp.json`,
        tools: TESSELFORGE_MCP_TOOLS,
        platforms: buildAgentPlatformConfigs(baseUrl, PROJECT_ROOT)
    });
});

// ---------------------------------------------------------------------------
// Batch Draco Optimization & User Manual
// ---------------------------------------------------------------------------
app.post('/api/optimize/batch', async (_req, res) => {
    try {
        const allAssets = await listWorkspaceAssets(ASSETS_DIR);
        const glbAssets = allAssets.filter((a) => a.extension === 'glb' || a.extension === 'gltf');

        if (glbAssets.length === 0) {
            res.json({ results: [], totalSavedBytes: 0, assets: allAssets });
            return;
        }

        const results: Array<{
            fileName: string;
            originalSize: number;
            optimizedSize: number;
            savedRatio: number;
            success: boolean;
            error?: string;
        }> = [];
        let totalOriginalBytes = 0;
        let totalOptimizedBytes = 0;

        for (const asset of glbAssets) {
            const safePath = resolveSafeAssetPath(ASSETS_DIR, asset.relativePath);
            if (!safePath) continue;

            try {
                const rawBuffer = await fs.promises.readFile(safePath);
                const optResult = await optimizeGlb(new Uint8Array(rawBuffer), {
                    enableDraco: true,
                    dracoCompressionLevel: 7,
                    maxTextureSize: 2048,
                    enableDedup: true,
                    enablePrune: true
                });

                if (optResult.success && optResult.optimizedGlb) {
                    await fs.promises.writeFile(safePath, optResult.optimizedGlb);
                    const origSize = optResult.stats.originalSizeBytes;
                    const optSize = optResult.stats.optimizedSizeBytes;
                    const savedRatio = origSize > 0 ? Math.max(0, ((origSize - optSize) / origSize) * 100) : 0;
                    results.push({
                        fileName: asset.fileName,
                        originalSize: origSize,
                        optimizedSize: optSize,
                        savedRatio,
                        success: true
                    });
                    totalOriginalBytes += origSize;
                    totalOptimizedBytes += optSize;
                } else {
                    results.push({
                        fileName: asset.fileName,
                        originalSize: asset.sizeBytes,
                        optimizedSize: asset.sizeBytes,
                        savedRatio: 0,
                        success: false,
                        error: optResult.error || 'Optimization failed'
                    });
                    totalOriginalBytes += asset.sizeBytes;
                    totalOptimizedBytes += asset.sizeBytes;
                }
            } catch (assetErr: unknown) {
                const errMsg = assetErr instanceof Error ? assetErr.message : String(assetErr);
                results.push({
                    fileName: asset.fileName,
                    originalSize: asset.sizeBytes,
                    optimizedSize: asset.sizeBytes,
                    savedRatio: 0,
                    success: false,
                    error: errMsg
                });
                totalOriginalBytes += asset.sizeBytes;
                totalOptimizedBytes += asset.sizeBytes;
            }
        }

        const totalSavedBytes = Math.max(0, totalOriginalBytes - totalOptimizedBytes);
        const updatedAssets = await listWorkspaceAssets(ASSETS_DIR);
        res.json({ results, totalSavedBytes, assets: updatedAssets });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        res.status(500).json({ error: `Batch optimization failed: ${message}` });
    }
});

app.get('/api/manual', async (_req, res) => {
    const manualPath = path.join(ASSETS_DIR, 'TESSELFORGE_USER_MANUAL.md');
    if (!fs.existsSync(manualPath)) {
        res.status(404).json({ error: 'User manual not found.' });
        return;
    }
    const content = await fs.promises.readFile(manualPath, 'utf8');
    res.json({ fileName: 'TESSELFORGE_USER_MANUAL.md', content });
});

// Serve static web viewport assets
app.use(express.static(WEB_DIR));

// Fallback to web/index.html for SPA routes (Express 5 compatible)
app.use((_req, res) => {
    res.sendFile(path.join(WEB_DIR, 'index.html'));
});

app.listen(PORT, HOST, () => {
    console.log(`[TesselForge] 3D Studio server running on http://${HOST}:${PORT}`);
});
