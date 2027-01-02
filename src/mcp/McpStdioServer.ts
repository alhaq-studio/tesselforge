#!/usr/bin/env node
/**
 * src/mcp/McpStdioServer.ts
 *
 * Universal Standalone MCP (Model Context Protocol) server over stdio (JSON-RPC 2.0).
 * Compatible with Claude Desktop, Claude Code, Cursor, Windsurf, Cline, VS Code,
 * Antigravity IDE, and any custom MCP stdio client.
 *
 * Launch: node dist/mcp/McpStdioServer.js
 */

import * as fs from 'fs';
import * as path from 'path';
import { ProjectContextManager } from '../pipeline/ProjectContextManager';
import { handleMcpJsonRpc, JsonRpcRequest, JsonRpcResponse } from '../server/agentHub';
import { resolveStdioAssetsDir } from './assetsLocation';

const assetsDir = resolveStdioAssetsDir({ serverDir: __dirname, cwd: process.cwd() });

function seedDefaultAssetsOnce(targetDir: string): void {
    const markerPath = path.join(targetDir, '.defaults-seeded');
    if (fs.existsSync(markerPath)) {
        return;
    }
    const candidates = [
        path.resolve(__dirname, '..', '..', 'default-assets'),
        path.resolve(__dirname, '..', '..', 'media', 'default-assets')
    ];
    const sourceDir = candidates.find((dir) => fs.existsSync(dir));
    if (!sourceDir) {
        return;
    }
    const modelExtRe = /\.(glb|gltf|obj|stl|ply|urdf)$/i;
    const copied: string[] = [];
    for (const entry of fs.readdirSync(sourceDir, { withFileTypes: true })) {
        if (!entry.isFile() || !modelExtRe.test(entry.name)) continue;
        const srcFile = path.join(sourceDir, entry.name);
        const dstFile = path.join(targetDir, entry.name);
        if (!fs.existsSync(dstFile)) {
            fs.copyFileSync(srcFile, dstFile);
            copied.push(entry.name);
        }
    }
    fs.writeFileSync(
        markerPath,
        JSON.stringify({ seededAt: new Date().toISOString(), files: copied }, null, 2) + '\n',
        'utf8'
    );
}

// The folder is created and seeded on the first write, so read-only sessions leave no trace.
function prepareAssetsDir(): void {
    fs.mkdirSync(assetsDir, { recursive: true });
    seedDefaultAssetsOnce(assetsDir);
}

const baseUrl = process.env['TESSELFORGE_URL'] || '';
const projectManager = new ProjectContextManager(assetsDir, prepareAssetsDir);

function sendResponse(response: JsonRpcResponse, framing: 'content-length' | 'ndjson' = 'content-length'): void {
    const body = JSON.stringify(response);
    if (framing === 'ndjson') {
        process.stdout.write(body + '\n');
        return;
    }
    const byteLen = Buffer.byteLength(body, 'utf8');
    const header = `Content-Length: ${byteLen}\r\n\r\n`;
    process.stdout.write(header + body);
}

let inFlight = 0;
let stdinEnded = false;
let requestQueue: Promise<void> = Promise.resolve();

function maybeExit(): void {
    if (stdinEnded && inFlight === 0) {
        process.exit(0);
    }
}

function dispatchRequest(request: JsonRpcRequest, framing: 'content-length' | 'ndjson'): Promise<void> {
    inFlight++;
    const run = async (): Promise<void> => {
        try {
            const resp = await handleMcpJsonRpc(request, {
                assetsDir,
                baseUrl,
                projectManager,
                stdioMode: true,
                prepareAssetsDir,
                getGeminiKey: () => process.env['GEMINI_API_KEY'] || '',
                getHuggingFaceToken: () => process.env['HUGGINGFACE_TOKEN'] || ''
            });

            if (resp !== null) {
                sendResponse(resp, framing);
            }
        } finally {
            inFlight--;
            maybeExit();
        }
    };
    const next = requestQueue.then(run, run);
    requestQueue = next.catch(() => {});
    return next;
}

function startStdioTransport(): void {
    let buffer = Buffer.alloc(0);

    process.stdin.on('data', (chunk: Uint8Array) => {
        buffer = Buffer.concat([buffer, Buffer.from(chunk)]);

        while (buffer.length > 0) {
            const bufStr = buffer.toString('utf-8');

            // Content-Length framing (LSP / MCP stdio)
            const headerMatch = bufStr.match(/^Content-Length:\s*(\d+)\r?\n\r?\n/i);
            if (headerMatch) {
                const headerLength = Buffer.byteLength(headerMatch[0], 'utf-8');
                const contentLength = parseInt(headerMatch[1], 10);
                const totalMessageLength = headerLength + contentLength;

                if (buffer.length >= totalMessageLength) {
                    const messageBytes = buffer.subarray(headerLength, totalMessageLength);
                    buffer = buffer.subarray(totalMessageLength);

                    try {
                        const request = JSON.parse(messageBytes.toString('utf-8')) as JsonRpcRequest;
                        if (request.jsonrpc === '2.0' && request.method) {
                            dispatchRequest(request, 'content-length').catch((err) => {
                                const message = err instanceof Error ? err.message : String(err);
                                if (request.id !== undefined && request.id !== null) {
                                    sendResponse({
                                        jsonrpc: '2.0',
                                        id: request.id,
                                        error: { code: -32603, message: `Internal error: ${message}` }
                                    }, 'content-length');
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

            // Newline-delimited JSON framing (NDJSON MCP stdio)
            const newlineIndex = bufStr.indexOf('\n');
            if (newlineIndex !== -1) {
                const line = bufStr.substring(0, newlineIndex).trim();
                buffer = buffer.subarray(Buffer.byteLength(bufStr.substring(0, newlineIndex + 1), 'utf-8'));

                if (line.startsWith('{') && line.endsWith('}')) {
                    try {
                        const request = JSON.parse(line) as JsonRpcRequest;
                        if (request.jsonrpc === '2.0' && request.method) {
                            dispatchRequest(request, 'ndjson').catch((err) => {
                                const message = err instanceof Error ? err.message : String(err);
                                if (request.id !== undefined && request.id !== null) {
                                    sendResponse({
                                        jsonrpc: '2.0',
                                        id: request.id,
                                        error: { code: -32603, message: `Internal error: ${message}` }
                                    }, 'ndjson');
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
        stdinEnded = true;
        maybeExit();
    });

    process.stderr.write('[TesselForge MCP] Universal stdio server ready.\n');
}

startStdioTransport();
