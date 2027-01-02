/** Checks the packaged plugins and the VSIX file list. Run after package-plugin.js. */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const names = require('./skill-names');

const rootDir = path.resolve(__dirname, '..');
const HOSTS = { cursor: 'mcp.json', antigravity: 'mcp_config.json', copilot: 'mcp.json' };

function readFrontmatterName(text) {
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  const name = front && /^name:\s*(\S+)\s*$/m.exec(front[1]);
  return name ? name[1] : null;
}

/** Returns referenced skill paths that do not exist. */
function findBrokenPaths(file, skillsDir) {
  const text = fs.readFileSync(file, 'utf8');
  const broken = [];
  for (const [, target] of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
    if (/^[a-z]+:/i.test(target)) continue;
    if (!fs.existsSync(path.resolve(path.dirname(file), target))) broken.push(target);
  }
  for (const [target] of text.matchAll(/(?<=`)[\w-]+\/(?:references\/[\w.-]*|SKILL\.md)(?=`)/g)) {
    if (!fs.existsSync(path.join(skillsDir, target))) broken.push(target);
  }
  return broken;
}

function checkPlugin(pluginDir, host, strip = names.STRIP_PREFIX_FOR_COPILOT) {
  const errors = [];
  const short = host === 'copilot' && strip;
  const skillsDir = path.join(pluginDir, 'skills');
  if (!fs.existsSync(skillsDir)) return [`${host}: missing skills folder`];

  const expected = names.SKILL_NAMES.map((n) => names.skillName(n, short)).sort();
  const actual = fs.readdirSync(skillsDir).sort();
  if (actual.join() !== expected.join()) errors.push(`${host}: skills are [${actual}], expected [${expected}]`);

  const markdown = names.listMarkdownFiles(skillsDir);
  const skillFiles = markdown.filter((f) => path.basename(f) === 'SKILL.md');
  if (skillFiles.length !== expected.length) errors.push(`${host}: found ${skillFiles.length} SKILL.md files`);
  for (const file of skillFiles) {
    const folder = path.basename(path.dirname(file));
    const name = readFrontmatterName(fs.readFileSync(file, 'utf8'));
    if (name !== folder) errors.push(`${host}: skill in ${folder} is named ${name}`);
  }
  for (const file of markdown) {
    for (const target of findBrokenPaths(file, skillsDir)) {
      errors.push(`${host}: broken path ${target} in ${path.relative(pluginDir, file)}`);
    }
  }
  if (short) {
    for (const entry of fs.readdirSync(pluginDir, { withFileTypes: true })) {
      if (entry.name === 'runtime') continue;
      const full = path.join(pluginDir, entry.name);
      for (const file of entry.isDirectory() ? names.listMarkdownFiles(full) : /\.md$/i.test(entry.name) ? [full] : []) {
        const stale = names.findSkillReferences(fs.readFileSync(file, 'utf8'));
        if (stale.length) errors.push(`${host}: stale references ${stale.join(', ')} in ${path.relative(pluginDir, file)}`);
      }
    }
  }

  const mcpFile = path.join(pluginDir, HOSTS[host]);
  const server = fs.existsSync(mcpFile) ? JSON.parse(fs.readFileSync(mcpFile, 'utf8')).mcpServers?.tesselforge : null;
  const entry = server && server.args && server.args[0];
  if (!entry || !fs.existsSync(path.join(pluginDir, entry.replace(/^\$\{\w+\}\//, '')))) {
    errors.push(`${host}: missing MCP entry in ${HOSTS[host]}`);
  }
  return errors;
}

function checkVsixFiles(files) {
  return files
    .filter((f) => /(^|\/)SKILL\.md$/.test(f) || f.startsWith('skills/'))
    .map((f) => `vsix: unexpected skill file ${f}`);
}

module.exports = { checkPlugin, checkVsixFiles, findBrokenPaths, readFrontmatterName };

if (require.main === module) {
  const { version } = require(path.join(rootDir, 'package.json'));
  const errors = Object.keys(HOSTS).flatMap((host) =>
    checkPlugin(path.join(rootDir, 'dist-release', `tesselforge-${host}-${version}`), host)
  );
  const vsce = path.join(rootDir, 'node_modules', '@vscode', 'vsce', 'vsce');
  const listing = execFileSync(process.execPath, [vsce, 'ls', '--no-dependencies'], { cwd: rootDir, encoding: 'utf8' });
  const files = listing.split(/\r?\n/).filter(Boolean);
  if (!files.includes('package.json')) errors.push('vsix: could not list packaged files');
  errors.push(...checkVsixFiles(files));
  if (errors.length) {
    for (const e of errors) console.error('[ERROR]', e);
    process.exit(1);
  }
  console.log('[OK] Plugin skills, MCP entries, and VSIX contents look correct.');
}
