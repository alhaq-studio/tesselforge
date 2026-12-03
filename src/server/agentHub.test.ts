import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ProjectContextManager } from '../pipeline/ProjectContextManager';
import {
    buildAgentPlatformConfigs,
    buildOpenApiSpec,
    handleMcpJsonRpc,
    validateHuggingFaceEndpoint
} from './agentHub';

describe('agentHub (Universal Agentic Platforms & MCP)', () => {
    it('validates HuggingFace endpoints strictly against SSRF', () => {
        assert.equal(validateHuggingFaceEndpoint(undefined).valid, true);
        assert.equal(
            validateHuggingFaceEndpoint('https://api-inference.huggingface.co/models/TencentARC/Hunyuan3D-1').valid,
            true
        );
        assert.equal(
            validateHuggingFaceEndpoint('https://router.huggingface.co/hf-inference/models/stabilityai/TripoSR').valid,
            true
        );
        assert.equal(validateHuggingFaceEndpoint('http://127.0.0.1:8080/internal').valid, false);
        assert.equal(validateHuggingFaceEndpoint('https://169.254.169.254/latest/meta-data/').valid, false);
        assert.equal(validateHuggingFaceEndpoint('https://evil.example.com/models/x').valid, false);
        assert.equal(validateHuggingFaceEndpoint('file:///etc/passwd').valid, false);
    });

    it('handles MCP JSON-RPC initialize, tools/list, and live project/asset tool calls', async () => {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-mcp-'));
        try {
            fs.writeFileSync(path.join(tmpDir, 'demo_cube.glb'), Buffer.from('glTF'));
            const projectManager = new ProjectContextManager(tmpDir);
            const deps = {
                assetsDir: tmpDir,
                baseUrl: 'http://localhost:3000',
                projectManager,
                getGeminiKey: () => '',
                getHuggingFaceToken: () => ''
            };

            const initResp = await handleMcpJsonRpc(
                { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } },
                deps
            );
            assert.ok(initResp && initResp.result);

            const listResp = await handleMcpJsonRpc(
                { jsonrpc: '2.0', id: 2, method: 'tools/list' },
                deps
            );
            const tools = (listResp?.result as { tools: Array<{ name: string }> }).tools;
            assert.ok(tools.some((t) => t.name === 'tesselforge_generate_3d'));
            assert.ok(tools.some((t) => t.name === 'tesselforge_project_context'));
            assert.ok(tools.some((t) => t.name === 'tesselforge_export_3d'));

            const assetsCall = await handleMcpJsonRpc(
                { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'tesselforge_list_assets', arguments: {} } },
                deps
            );
            const structuredAssets = (assetsCall?.result as { structuredContent: { count: number } }).structuredContent;
            assert.equal(structuredAssets.count, 1);

            const createProjCall = await handleMcpJsonRpc(
                {
                    jsonrpc: '2.0',
                    id: 4,
                    method: 'tools/call',
                    params: {
                        name: 'tesselforge_project_context',
                        arguments: { action: 'create', name: 'Cyber Citadel', mode: 'world' }
                    }
                },
                deps
            );
            const created = (createProjCall?.result as { structuredContent: { project: { name: string; mode: string } } }).structuredContent;
            assert.equal(created.project.name, 'Cyber Citadel');
            assert.equal(created.project.mode, 'world');

            const exportCall = await handleMcpJsonRpc(
                {
                    jsonrpc: '2.0',
                    id: 5,
                    method: 'tools/call',
                    params: { name: 'tesselforge_export_3d', arguments: { format: 'tsx' } }
                },
                deps
            );
            const exp = (exportCall?.result as { structuredContent: { format: string; supportedFormats: string[] } }).structuredContent;
            assert.equal(exp.format, 'tsx');
            assert.equal(exp.supportedFormats.length, 11);
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });

    it('builds OpenAPI 3.1 schema and configs for famous + custom agentic platforms', () => {
        const spec = buildOpenApiSpec('http://localhost:3000') as { openapi: string; paths: Record<string, unknown> };
        assert.equal(spec.openapi, '3.1.0');
        assert.ok(spec.paths['/api/mcp']);
        assert.ok(spec.paths['/api/generate']);
        assert.ok(spec.paths['/api/projects']);
        assert.ok(spec.paths['/api/assets/save']);

        const configs = buildAgentPlatformConfigs('http://localhost:3000', '/workspace');
        const ids = configs.map((c) => c.id);
        for (const expected of [
            'claude-desktop',
            'claude-code',
            'cursor',
            'windsurf',
            'vscode-copilot',
            'cline-roo',
            'antigravity',
            'openai-langchain-crewai',
            'custom-agent'
        ]) {
            assert.ok(ids.includes(expected), `missing platform config: ${expected}`);
        }
    });
});
