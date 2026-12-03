import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { ProjectContextManager } from './ProjectContextManager';
import { buildProjectContents, extractCodeBlock, validateProceduralSyntax } from './GeminiPipeline';

describe('ProjectContextManager & Gemini project context', () => {
    it('creates, switches, persists, and resets multi-turn project contexts', () => {
        const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-proj-'));
        try {
            const mgr = new ProjectContextManager(tmpDir);
            const initial = mgr.listProjects();
            assert.equal(initial.activeProjectId, 'default-studio');
            assert.equal(initial.projects.length, 1);

            const worldProj = mgr.createProject({
                name: 'Alpine Valley World',
                mode: 'world',
                stylePreset: 'realistic-pbr',
                description: 'Snow-capped canyon with mossy river bridge'
            });
            assert.equal(worldProj.mode, 'world');
            assert.equal(worldProj.name, 'Alpine Valley World');

            const sampleScript = 'function createModel(THREE) { const group = new THREE.Group(); return group; }';
            const updated = mgr.recordGenerationTurn({
                projectId: worldProj.id,
                action: 'generate',
                generationType: 'world',
                prompt: 'Create a pine canyon river bridge',
                generatedCode: sampleScript,
                sceneSummary: 'Model "Alpine" (5 meshes)'
            });
            assert.equal(updated.history.length, 2);
            assert.equal(updated.activeScript, sampleScript);

            // Reload from disk to confirm persistence
            const mgr2 = new ProjectContextManager(tmpDir);
            const reloaded = mgr2.getProject(worldProj.id);
            assert.equal(reloaded.history.length, 2);
            assert.equal(reloaded.description, 'Snow-capped canyon with mossy river bridge');

            // Build multi-turn Gemini contents from project context
            const turns = buildProjectContents({
                projectContext: reloaded,
                currentUserMessage: 'Add glowing lantern posts along the stone bridge',
                generationType: 'world',
                stylePreset: 'realistic-pbr'
            });
            assert.ok(turns.length >= 5, 'should include project brief, history turns, and current prompt');
            assert.ok(turns[0].parts[0].text.includes('Alpine Valley World'));

            // Reset clears history and active script cleanly
            const reset = mgr2.resetProjectContext(worldProj.id);
            assert.ok(reset);
            assert.equal(reset.history.length, 0);
            assert.equal(reset.activeScript, '');
        } finally {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        }
    });

    it('extracts and syntax-validates procedural Three.js code blocks', () => {
        const raw = '```javascript\nimport * as THREE from "three";\nfunction createWorld(THREE) {\n  const group = new THREE.Group();\n  return group;\n}\nexport default createModel;\n```';
        const extracted = extractCodeBlock(raw);
        assert.ok(extracted);
        assert.ok(extracted.includes('function createModel(THREE)'));
        assert.ok(!extracted.includes('import * as THREE'));

        const validCheck = validateProceduralSyntax(extracted);
        assert.equal(validCheck.valid, true);

        const brokenCheck = validateProceduralSyntax('function createModel(THREE) { const x = ; }');
        assert.equal(brokenCheck.valid, false);
    });
});
