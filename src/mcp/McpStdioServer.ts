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

import * as path from 'path';
import { ProjectContextManager } from '../pipeline/ProjectContextManager';
import { handleMcpJsonRpc, JsonRpcRequest, JsonRpcResponse } from '../server/agentHub';

const workspaceRoot = process.env['TESSELFORGE_WORKSPACE'] || process.cwd();
const assetsDir = path.join(workspaceRoot, '3d-assets');
const baseUrl = process.env['TESSELFORGE_URL'] || 'http://localhost:3000';
const projectManager = new ProjectContextManager(assetsDir);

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

function maybeExit(): void {
    if (stdinEnded && inFlight === 0) {
        process.exit(0);
    }
}

async function dispatchRequest(request: JsonRpcRequest, framing: 'content-length' | 'ndjson'): Promise<void> {
    inFlight++;
    try {
        const resp = await handleMcpJsonRpc(request, {
            assetsDir,
            baseUrl,
            projectManager,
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
