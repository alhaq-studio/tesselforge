#!/usr/bin/env node
/**
 * src/mcp/McpStdioServer.ts
 *
 * Standalone MCP (Model Context Protocol) server for Antigravity IDE.
 * Communicates over stdio (JSON-RPC 2.0) so Antigravity can discover
 * and invoke TesselForge tools without VS Code running.
 *
 * Launch: node dist/mcp/McpStdioServer.js
 */

import * as fs from 'fs';
import * as path from 'path';
import { TESSELFORGE_MCP_TOOLS } from './tools';

// ---------------------------------------------------------------------------
// JSON-RPC 2.0 types
// ---------------------------------------------------------------------------
interface JsonRpcRequest {
    jsonrpc: '2.0';
    id?: string | number | null;
    method: string;
    params?: Record<string, unknown>;
}

interface JsonRpcResponse {
    jsonrpc: '2.0';
    id: string | number | null;
    result?: unknown;
    error?: { code: number; message: string; data?: unknown };
}

// ---------------------------------------------------------------------------
// Utility: write a JSON-RPC response to stdout
// ---------------------------------------------------------------------------
function sendResponse(response: JsonRpcResponse): void {
    const body = JSON.stringify(response);
    // Use encodeURIComponent trick for byte length to avoid @types/vscode Buffer conflict
    const byteLen = unescape(encodeURIComponent(body)).length;
    const header = `Content-Length: ${byteLen}\r\n\r\n`;
    process.stdout.write(header + body);
}

function sendResult(id: string | number | null, result: unknown): void {
    sendResponse({ jsonrpc: '2.0', id, result });
}

function sendError(
    id: string | number | null,
    code: number,
    message: string,
    data?: unknown
): void {
    sendResponse({ jsonrpc: '2.0', id, error: { code, message, data } });
}

// ---------------------------------------------------------------------------
// Tool handler: workspace-level operations without VS Code API
// ---------------------------------------------------------------------------
const workspaceRoot = process.env['TESSELFORGE_WORKSPACE'] || process.cwd();
const assetsDir = path.join(workspaceRoot, '3d-assets');

function ensureAssetsDir(): void {
    if (!fs.existsSync(assetsDir)) {
        fs.mkdirSync(assetsDir, { recursive: true });
    }
}

async function handleToolCall(
    name: string,
    args: Record<string, unknown>
): Promise<unknown> {
    switch (name) {
        case 'tesselforge_generate_3d': {
            const prompt = args['prompt'] as string;
            if (!prompt || prompt.trim().length === 0) {
                throw new Error('Parameter "prompt" is required and cannot be empty.');
            }
            const pipeline = (args['pipeline'] as string) || 'gemini';
            const filename = (args['filename'] as string) || `${prompt.replace(/[^a-z0-9]+/gi, '_').substring(0, 40)}.glb`;

            // In standalone mode, we prepare the generation request
            // and return instructions for the agent to proceed.
            return {
                success: true,
                status: 'ready',
                pipeline,
                prompt: prompt.trim(),
                filename,
                format: (args['format'] as string) || 'glb',
                assetsDirectory: assetsDir,
                instructions: pipeline === 'gemini'
                    ? 'Use the Gemini API to generate a createModel(THREE) function for this prompt. The agent should call the VS Code extension command tesselforge.generateModel for viewport rendering.'
                    : 'Use the HuggingFace Inference API to generate a .glb binary for this prompt. Save the result to the assets directory.',
                autoOptimize: args['optimize'] !== false
            };
        }

        case 'tesselforge_refine_3d': {
            const prompt = args['prompt'] as string;
            if (!prompt || prompt.trim().length === 0) {
                throw new Error('Parameter "prompt" is required and cannot be empty.');
            }

            let originalCode = (args['originalCode'] as string) || '';
            const assetPath = args['assetPath'] as string;
            if (!originalCode && assetPath) {
                const resolvedAsset = path.isAbsolute(assetPath) ? assetPath : path.resolve(workspaceRoot, assetPath);
                if (fs.existsSync(resolvedAsset)) {
                    originalCode = fs.readFileSync(resolvedAsset, 'utf-8');
                }
            }

            return {
                success: true,
                status: 'ready',
                prompt: prompt.trim(),
                originalCodeLength: originalCode.length,
                instructions: 'Use the Gemini API with the specialized refinement prompt to modify the procedural createModel(THREE) script. Call tesselforge.generateModel or the webview refine API to preview changes live.'
            };
        }

        case 'tesselforge_export_3d': {
            const format = (args['format'] as string) || 'glb';
            const validFormats = ['glb', 'gltf', 'obj', 'stl', 'ply', 'usdz', 'html', 'js', 'json'];
            if (!validFormats.includes(format)) {
                throw new Error(`Parameter "format" must be one of: ${validFormats.join(', ')}`);
            }

            return {
                success: true,
                status: 'ready',
                format,
                assetsDirectory: assetsDir,
                instructions: `Export active 3D model or file into format: .${format}. Supported by TesselForge Multi-Format Exporter.`
            };
        }

        case 'tesselforge_optimize_3d': {
            const inputPath = args['inputPath'] as string;
            if (!inputPath) {
                throw new Error('Parameter "inputPath" is required.');
            }

            const resolvedInput = path.isAbsolute(inputPath)
                ? inputPath
                : path.resolve(workspaceRoot, inputPath);

            // Security: ensure path is within workspace
            const rel = path.relative(workspaceRoot, resolvedInput);
            if (rel.startsWith('..') || path.isAbsolute(rel)) {
                throw new Error('Security violation: path escapes workspace root.');
            }

            if (!fs.existsSync(resolvedInput)) {
                throw new Error(`File not found: ${resolvedInput}`);
            }

            const stats = fs.statSync(resolvedInput) as unknown as { size: number };
            return {
                success: true,
                status: 'ready',
                inputPath: rel,
                absolutePath: resolvedInput,
                sizeBytes: stats.size,
                sizeFormatted: `${(stats.size / 1024).toFixed(1)} KB`,
                instructions: 'Run the gltf-transform optimization pipeline on this file. Use the VS Code command tesselforge.optimizeModel for the full pipeline with Draco + WebP.',
                draco: args['draco'] !== false,
                textureFormat: (args['textureFormat'] as string) || 'webp'
            };
        }

        case 'tesselforge_preview_3d': {
            const filePath = args['filePath'] as string;
            if (!filePath) {
                throw new Error('Parameter "filePath" is required.');
            }

            const resolved = path.isAbsolute(filePath)
                ? filePath
                : path.resolve(workspaceRoot, filePath);

            const rel = path.relative(workspaceRoot, resolved);
            if (rel.startsWith('..') || path.isAbsolute(rel)) {
                throw new Error('Security violation: path escapes workspace root.');
            }

            if (!fs.existsSync(resolved)) {
                throw new Error(`File not found: ${resolved}`);
            }

            return {
                success: true,
                filePath: rel,
                absolutePath: resolved,
                instructions: 'Open the TesselForge 3D Viewport in VS Code with this file loaded. Use the command: tesselforge.previewAsset'
            };
        }

        case 'tesselforge_list_assets': {
            ensureAssetsDir();
            const scanDir = args['directory']
                ? path.resolve(workspaceRoot, args['directory'] as string)
                : assetsDir;

            const rel = path.relative(workspaceRoot, scanDir);
            if (rel.startsWith('..') || path.isAbsolute(rel)) {
                throw new Error('Security violation: directory escapes workspace root.');
            }

            if (!fs.existsSync(scanDir)) {
                return { success: true, count: 0, assets: [] };
            }

            const entries = fs.readdirSync(scanDir, { withFileTypes: true });
            const assets = entries
                .filter(e => e.isFile() && /\.(glb|gltf)$/i.test(e.name))
                .map(e => {
                    const fullPath = path.join(scanDir, e.name);
                    const stat = fs.statSync(fullPath) as unknown as { size: number; mtime: Date };
                    return {
                        name: e.name,
                        relativePath: path.relative(workspaceRoot, fullPath),
                        sizeBytes: stat.size,
                        sizeFormatted: `${(stat.size / 1024).toFixed(1)} KB`,
                        modifiedTime: stat.mtime.toISOString(),
                        extension: path.extname(e.name).toLowerCase().replace('.', '')
                    };
                })
                .sort((a, b) => new Date(b.modifiedTime).getTime() - new Date(a.modifiedTime).getTime());

            return {
                success: true,
                count: assets.length,
                directory: path.relative(workspaceRoot, scanDir),
                assets
            };
        }

        default:
            throw new Error(`Unknown tool: "${name}"`);
    }
}

// ---------------------------------------------------------------------------
// MCP Protocol Handlers
// ---------------------------------------------------------------------------
async function handleRequest(request: JsonRpcRequest): Promise<void> {
    const { id, method, params } = request;

    try {
        switch (method) {
            case 'initialize': {
                sendResult(id ?? null, {
                    protocolVersion: '2024-11-05',
                    capabilities: {
                        tools: { listChanged: false }
                    },
                    serverInfo: {
                        name: 'tesselforge-3d-studio',
                        version: '0.1.0'
                    }
                });
                break;
            }

            case 'notifications/initialized': {
                // Client acknowledges initialization — no response needed
                break;
            }

            case 'tools/list': {
                const tools = TESSELFORGE_MCP_TOOLS.map(tool => ({
                    name: tool.name,
                    description: tool.description,
                    inputSchema: tool.inputSchema
                }));
                sendResult(id ?? null, { tools });
                break;
            }

            case 'tools/call': {
                const toolName = (params as any)?.name as string;
                const toolArgs = ((params as any)?.arguments || {}) as Record<string, unknown>;

                if (!toolName) {
                    sendError(id ?? null, -32602, 'Missing tool name in params.name');
                    break;
                }

                const result = await handleToolCall(toolName, toolArgs);
                sendResult(id ?? null, {
                    content: [
                        {
                            type: 'text',
                            text: JSON.stringify(result, null, 2)
                        }
                    ]
                });
                break;
            }

            case 'resources/list': {
                sendResult(id ?? null, { resources: [] });
                break;
            }

            case 'prompts/list': {
                sendResult(id ?? null, { prompts: [] });
                break;
            }

            default: {
                if (id !== undefined && id !== null) {
                    sendError(id, -32601, `Method not found: ${method}`);
                }
                break;
            }
        }
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        sendError(id ?? null, -32000, message);
    }
}

// ---------------------------------------------------------------------------
// Stdio Transport: read Content-Length framed JSON-RPC messages from stdin
// ---------------------------------------------------------------------------
function startStdioTransport(): void {
    let buffer = Buffer.alloc(0);

    process.stdin.on('data', (chunk: Uint8Array) => {
        buffer = Buffer.concat([buffer, Buffer.from(chunk)]);

        while (buffer.length > 0) {
            const bufStr = buffer.toString('utf-8');

            // Check for Content-Length framing
            const headerMatch = bufStr.match(/^Content-Length:\s*(\d+)\r?\n\r?\n/i);
            if (headerMatch) {
                const headerLength = Buffer.byteLength(headerMatch[0], 'utf-8');
                const contentLength = parseInt(headerMatch[1], 10);
                const totalMessageLength = headerLength + contentLength;

                if (buffer.length >= totalMessageLength) {
                    const messageBytes = buffer.subarray(headerLength, totalMessageLength);
                    buffer = buffer.subarray(totalMessageLength);

                    try {
                        const jsonStr = messageBytes.toString('utf-8');
                        const request = JSON.parse(jsonStr) as JsonRpcRequest;
                        if (request.jsonrpc === '2.0' && request.method) {
                            handleRequest(request).catch(err => {
                                const message = err instanceof Error ? err.message : String(err);
                                if (request.id !== undefined && request.id !== null) {
                                    sendError(request.id, -32603, `Internal error: ${message}`);
                                }
                            });
                        }
                    } catch (parseErr) {
                        process.stderr.write(`[TesselForge MCP] JSON parse error: ${parseErr}\n`);
                    }
                    continue;
                }
                break;
            }

            // Check for newline-delimited JSON framing
            const newlineIndex = bufStr.indexOf('\n');
            if (newlineIndex !== -1) {
                const line = bufStr.substring(0, newlineIndex).trim();
                buffer = buffer.subarray(Buffer.byteLength(bufStr.substring(0, newlineIndex + 1), 'utf-8'));

                if (line.startsWith('{') && line.endsWith('}')) {
                    try {
                        const request = JSON.parse(line) as JsonRpcRequest;
                        if (request.jsonrpc === '2.0' && request.method) {
                            handleRequest(request).catch(err => {
                                const message = err instanceof Error ? err.message : String(err);
                                if (request.id !== undefined && request.id !== null) {
                                    sendError(request.id, -32603, `Internal error: ${message}`);
                                }
                            });
                        }
                    } catch {
                        // ignore malformed line
                    }
                }
                continue;
            }

            break;
        }
    });

    process.stdin.on('end', () => {
        process.exit(0);
    });

    process.stderr.write('[TesselForge MCP] Server started on stdio transport.\n');
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------
startStdioTransport();
