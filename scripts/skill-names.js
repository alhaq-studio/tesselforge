/**
 * Skill naming for the packaged plugins. VS Code shows plugin skills as
 * /<plugin>:<skill>, so the Copilot package drops the "tesselforge-" prefix.
 */
const fs = require('fs');
const path = require('path');

// Set to false to ship the Copilot package with the same names as the others.
const STRIP_PREFIX_FOR_COPILOT = true;

const PREFIX = 'tesselforge-';
const COMMAND_SKILLS = ['generate', 'optimize', 'preview', 'refine', 'export', 'help'];
const DOMAIN_SKILLS = ['3d', 'cad', 'product', 'robotics', 'world'];
const SHORT_NAMES = [...COMMAND_SKILLS, ...DOMAIN_SKILLS];
const SKILL_NAMES = SHORT_NAMES.map((name) => PREFIX + name);

// Whole tokens only: tesselforge-3d-studio and tesselforge-cad.zip stay intact.
const TOKEN = `(?<![\\w-])${PREFIX}(${SHORT_NAMES.join('|')})(?![\\w-]|\\.\\w)`;

function findSkillReferences(text) {
  return text.match(new RegExp(TOKEN, 'g')) || [];
}

function skillName(name, strip = STRIP_PREFIX_FOR_COPILOT) {
  return strip && SKILL_NAMES.includes(name) ? name.slice(PREFIX.length) : name;
}

function copilotCommand(shortName, strip = STRIP_PREFIX_FOR_COPILOT) {
  return strip ? `/tesselforge:${shortName}` : `/${PREFIX}${shortName}`;
}

function rewriteSkillReferences(text, strip = STRIP_PREFIX_FOR_COPILOT) {
  if (!strip) return text;
  // A slash that starts a token marks a slash command. A slash inside a path does not.
  return text
    .replace(new RegExp(`(?<![\\w./~}-])/${TOKEN}`, 'g'), '/tesselforge:$1')
    .replace(new RegExp(TOKEN, 'g'), '$1');
}

function listMarkdownFiles(dir) {
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...listMarkdownFiles(full));
    else if (/\.(md|mdc)$/i.test(entry.name)) files.push(full);
  }
  return files;
}

function applyCopilotSkillNames(pluginDir, strip = STRIP_PREFIX_FOR_COPILOT) {
  if (!strip) return;
  const skillsDir = path.join(pluginDir, 'skills');
  for (const name of SKILL_NAMES) {
    const from = path.join(skillsDir, name);
    if (fs.existsSync(from)) fs.renameSync(from, path.join(skillsDir, skillName(name, true)));
  }
  for (const entry of fs.readdirSync(pluginDir, { withFileTypes: true })) {
    // Bundled runtime dependencies carry their own documentation.
    if (entry.name === 'runtime') continue;
    const full = path.join(pluginDir, entry.name);
    const files = entry.isDirectory() ? listMarkdownFiles(full) : /\.md$/i.test(entry.name) ? [full] : [];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8');
      const next = rewriteSkillReferences(text, true);
      if (next !== text) fs.writeFileSync(file, next, 'utf8');
    }
  }
}

module.exports = {
  STRIP_PREFIX_FOR_COPILOT,
  COMMAND_SKILLS,
  DOMAIN_SKILLS,
  SKILL_NAMES,
  findSkillReferences,
  skillName,
  copilotCommand,
  rewriteSkillReferences,
  listMarkdownFiles,
  applyCopilotSkillNames
};
