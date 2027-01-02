/** Coverage for plugin-delivered skills, Copilot renaming, and the package check. */
import { describe, it, beforeEach, afterEach } from 'node:test';
import * as assert from 'node:assert';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const names = require('../../scripts/skill-names.js');
const check = require('../../scripts/check-packages.js');
const { TESSELFORGE_MCP_TOOLS, MCP_CONVERSION_FORMATS } = require('../../dist/mcp/tools.js');

const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const skill = (short: string) => read(`skills/tesselforge-${short}/SKILL.md`);

describe('Skill delivery', () => {
  it('keeps skills and the MCP stub out of the extension', () => {
    const { contributes } = JSON.parse(read('package.json'));
    assert.strictEqual(contributes.chatSkills, undefined);
    assert.strictEqual(contributes.mcpServerDefinitionProviders, undefined);
    assert.ok(contributes.chatParticipants.some((p: { name: string }) => p.name === 'tesselforge'));
    assert.ok(!read('src/extension.ts').includes('McpServer'));
    const ignore = read('.vscodeignore').split(/\r?\n/);
    assert.ok(ignore.includes('skills/**') && ignore.includes('SKILL.md'));
  });

  it('points from the participant help to the shipped command form', () => {
    assert.ok(read('src/chat/ChatParticipant.ts').includes(names.copilotCommand('generate')));
  });

  it('ships exactly the 11 known skills with matching names', () => {
    const folders = fs.readdirSync(path.join(REPO, 'skills'));
    assert.deepStrictEqual([...folders, 'tesselforge-3d'].sort(), [...names.SKILL_NAMES].sort());
    assert.strictEqual(check.readFrontmatterName(read('SKILL.md')), 'tesselforge-3d');
    for (const folder of folders) {
      const text = read(`skills/${folder}/SKILL.md`);
      assert.strictEqual(check.readFrontmatterName(text), folder);
      const manual = names.COMMAND_SKILLS.includes(folder.replace('tesselforge-', ''));
      assert.strictEqual(/^disable-model-invocation: true$/m.test(text), manual, folder);
    }
  });

  it('names only existing tools', () => {
    const known = new Set(TESSELFORGE_MCP_TOOLS.map((t: { name: string }) => t.name));
    const files = [path.join(REPO, 'SKILL.md'), ...names.listMarkdownFiles(path.join(REPO, 'skills'))];
    for (const file of files) {
      for (const tool of fs.readFileSync(file, 'utf8').match(/tesselforge_[a-z0-9_]+/g) || []) {
        assert.ok(known.has(tool), `${file} names unknown tool ${tool}`);
      }
    }
  });

  it('starts each command with a tool check and uses real arguments', () => {
    for (const short of names.COMMAND_SKILLS) {
      const body = skill(short).split(/^---$/m)[2].trim();
      assert.match(body.split('\n')[0], /MCP server.*Node\.js/, short);
    }
    assert.match(skill('generate'), /hasGeminiKey[\s\S]*pipeline: "gemini"[\s\S]*pipeline: "local"[\s\S]*tesselforge_build_part[\s\S]*tesselforge_merge/);
    assert.match(skill('refine'), /`solidId`[\s\S]*`outId`[\s\S]*`assetPath`/);
    assert.match(skill('refine'), /Pass the part's `material` again/);
    for (const short of ['preview', 'optimize', 'export']) {
      assert.match(skill(short), /the latest model `resolvedPath`/, short);
    }
    assert.match(skill('preview'), /tesselforge_preview_3d[\s\S]*tesselforge_render_png[\s\S]*Preview in 3D Viewport/);
    assert.match(skill('optimize'), /`inputPath`[\s\S]*`outputPath`/);
    assert.ok(skill('export').includes('`inputPath`'));
    for (const format of MCP_CONVERSION_FORMATS) assert.ok(skill('export').includes(`\`${format}\``));
    for (const short of names.COMMAND_SKILLS) assert.ok(skill('help').includes(`/tesselforge-${short}`));
  });
});

describe('Copilot skill names', () => {
  let dir: string;
  const write = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), text);
  };
  const snapshot = () => Object.fromEntries(
    names.listMarkdownFiles(dir).map((f: string) => [path.relative(dir, f), fs.readFileSync(f, 'utf8')])
  );

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tf-skills-'));
    fs.cpSync(path.join(REPO, 'skills'), path.join(dir, 'skills'), { recursive: true });
    write('skills/tesselforge-3d/SKILL.md', read('SKILL.md'));
    write('runtime/dist/mcp/McpStdioServer.js', '');
    const config = JSON.stringify({ mcpServers: { tesselforge: { args: ['${PLUGIN_ROOT}/runtime/dist/mcp/McpStdioServer.js'] } } });
    write('mcp.json', config);
    write('mcp_config.json', config);
  });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  it('rewrites whole skill tokens only', () => {
    const input = 'Run `/tesselforge-generate` or (/tesselforge-help). Use `tesselforge-cad`, tesselforge-robotics/references/ and skills/tesselforge-3d/SKILL.md.';
    assert.strictEqual(
      names.rewriteSkillReferences(input, true),
      'Run `/tesselforge:generate` or (/tesselforge:help). Use `cad`, robotics/references/ and skills/3d/SKILL.md.'
    );
    const untouched = 'tesselforge_generate_3d tesselforge-3d-studio tesselforge-copilot-0.2.0.zip tesselforge-cad.zip my-tesselforge-cad tesselforge-other';
    assert.strictEqual(names.rewriteSkillReferences(untouched, true), untouched);
    assert.strictEqual(names.rewriteSkillReferences(input, false), input);
  });

  it('moves and rewrites the package when the switch is on', () => {
    write('skills/tesselforge-robotics/references/extra.md', 'See /tesselforge-preview');
    names.applyCopilotSkillNames(dir, true);
    assert.strictEqual(fs.readFileSync(path.join(dir, 'skills/robotics/references/extra.md'), 'utf8'), 'See /tesselforge:preview');
    assert.match(fs.readFileSync(path.join(dir, 'skills/generate/SKILL.md'), 'utf8'), /^name: generate$/m);
    assert.deepStrictEqual(check.checkPlugin(dir, 'copilot', true), []);
    assert.notDeepStrictEqual(check.checkPlugin(dir, 'cursor', true), []);
  });

  it('leaves the package unchanged when the switch is off', () => {
    const before = snapshot();
    names.applyCopilotSkillNames(dir, false);
    assert.deepStrictEqual(snapshot(), before);
    assert.strictEqual(names.copilotCommand('generate', false), '/tesselforge-generate');
    for (const host of ['cursor', 'antigravity', 'copilot']) assert.deepStrictEqual(check.checkPlugin(dir, host, false), []);
  });

  it('reports broken packages', () => {
    names.applyCopilotSkillNames(dir, true);
    write('CHANGELOG.md', 'tesselforge-world');
    write('skills/cad/SKILL.md', '---\nname: other\n---\n[x](missing.md) `robotics/references/nope.md`');
    fs.rmSync(path.join(dir, 'mcp.json'));
    const errors = check.checkPlugin(dir, 'copilot', true).join('\n');
    for (const expected of ['stale references', 'named other', 'missing.md', 'nope.md', 'missing MCP entry']) {
      assert.ok(errors.includes(expected), errors);
    }
    assert.deepStrictEqual(check.checkVsixFiles(['package.json', 'README.md']), []);
    assert.strictEqual(check.checkVsixFiles(['SKILL.md', 'skills/a/SKILL.md']).length, 2);
  });
});
