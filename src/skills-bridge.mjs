import { execFile } from 'node:child_process';
import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';

const execFileAsync = promisify(execFile);

export const SKILL_SLUG_PATTERN = /^[a-z0-9][a-z0-9-_]*$/;
export const SKILL_LINE_LIMIT = 250;

export const ALLOWLISTED_SKILL_SCRIPTS = Object.freeze([
  'skill_lint.py',
  'private_scan.py',
  'extract_tokens.py',
  'contrast_check.py',
  'repo_audit.py',
  'fleet_health.py',
  'docs_drift.py',
  'receipt.py',
]);

const NEGATED_OBSIDIAN_CONTEXT = /\b(?:do\s+not|don't|never|no|avoid|forbid\w*|prohibit\w*|block\w*|replace\w*|read[- ]only|instead\s+of|without)\b/i;

const OBSIDIAN_WRITE_PATTERNS = [
  /\bobsidian[-_ ]write\b/i,
  /obsidian:\/\/(?:new|advanced-uri[^\s)]*mode=(?:write|append|prepend|new|overwrite))/i,
  /\b(?:write|save|append|create|export|push|route\s+live\s+writes?)\s+(?:directly\s+)?(?:to|into|in)\s+[^\n.;]{0,60}\bobsidian\b/i,
];

const DEPRECATED_EXECUTION_PATTERNS = [
  {
    id: 'hermes',
    label: 'hermes',
    replacement: 'CopilotKit/OpenBot, OpenClicky, or Gratis Schedules',
    mentionRegex: /\bhermes\b/i,
    directiveRegex: /(?:^\s*(?:[$>#-]\s*|\d+\.\s*)?(?:npx\s+|python3?\s+)?hermes\s+\S+|\b(?:run|start|invoke|spawn|call|execute|use)\s+`?hermes\b)/i,
  },
  {
    id: 'openclaw',
    label: 'openclaw',
    replacement: 'CopilotKit/OpenBot or OpenClicky specialists',
    mentionRegex: /\bopenclaw\b/i,
    directiveRegex: /(?:^\s*(?:[$>#-]\s*|\d+\.\s*)?(?:npx\s+)?openclaw\s+\S+|\b(?:run|start|invoke|spawn|call|execute|use)\s+`?openclaw\b)/i,
  },
  {
    id: 'launchctl',
    label: 'launchctl',
    replacement: 'in-process Gratis croner schedules (zero OS LaunchAgents)',
    mentionRegex: /\blaunchctl\b/i,
    directiveRegex: /(?:^\s*(?:[$>#-]\s*|\d+\.\s*)?(?:sudo\s+)?launchctl\s+(?:load|bootstrap|enable|start|submit|kickstart)\b|\blaunchctl\s+(?:load|bootstrap|enable|start|submit|kickstart)\b)/i,
  },
];

const NEGATIVE_GUARDRAIL_CONTEXT = /\b(?:do\s+not|don't|never|avoid|block\w*|forbid\w*|prohibit\w*|retire\w*|deprecated|zero\s+launchctl|no\s+launchctl|without\s+launchctl|remove\w*)\b/i;

export function validateSkillSlug(name) {
  if (typeof name !== 'string' || !name || name.length > 120 || !SKILL_SLUG_PATTERN.test(name)) {
    const err = new Error(`Invalid skill slug "${String(name)}". Expected ^[a-z0-9][a-z0-9-_]*$.`);
    err.code = 'INVALID_SKILL_SLUG';
    throw err;
  }
  return name;
}

export function parseSkillFrontmatter(markdown) {
  const normalized = String(markdown ?? '');
  const match = normalized.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  const meta = { name: '', description: '', group: '' };
  if (!match) return { frontmatter: meta, body: normalized };

  const yamlBlock = match[1];
  const body = normalized.slice(match[0].length);
  const lines = yamlBlock.split(/\r?\n/);
  let activeKey = null;
  let multilineBuffer = [];

  const commitMultiline = () => {
    if (activeKey && multilineBuffer.length > 0) {
      meta[activeKey] = multilineBuffer.join(' ').replace(/\s+/g, ' ').trim();
    }
    activeKey = null;
    multilineBuffer = [];
  };

  for (const line of lines) {
    if (activeKey) {
      if (/^\s+\S/.test(line)) {
        multilineBuffer.push(line.trim());
        continue;
      }
      commitMultiline();
    }
    const kv = line.match(/^([a-zA-Z0-9_-]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    const rawVal = kv[2].trim();
    const mappedKey = key === 'category' && !meta.group ? 'group' : key;
    if (!['name', 'description', 'group'].includes(mappedKey)) continue;
    if (rawVal === '|' || rawVal === '>' || rawVal === '|-' || rawVal === '>-' || rawVal === '') {
      activeKey = mappedKey;
      multilineBuffer = [];
    } else {
      meta[mappedKey] = rawVal.replace(/^['"]|['"]$/g, '').trim();
    }
  }
  commitMultiline();
  return { frontmatter: meta, body };
}

export function scanDeprecatedSkillDirectives(markdown) {
  const lines = String(markdown ?? '').split(/\r?\n/);
  const warnings = new Set();
  const blockedDirectives = [];
  const sanitizedLines = [];

  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    const lineNo = idx + 1;
    let lineBlockedReason = null;

    for (const rule of DEPRECATED_EXECUTION_PATTERNS) {
      if (!rule.mentionRegex.test(line)) continue;
      const isDirective = rule.directiveRegex.test(line) && !NEGATIVE_GUARDRAIL_CONTEXT.test(line);
      if (isDirective) {
        const msg = `Line ${lineNo}: blocked deprecated "${rule.label}" execution directive -> use ${rule.replacement}.`;
        warnings.add(msg);
        blockedDirectives.push({ line: lineNo, surface: rule.id, text: line.trim(), replacement: rule.replacement });
        lineBlockedReason = `${rule.label} -> ${rule.replacement}`;
      } else if (!NEGATIVE_GUARDRAIL_CONTEXT.test(line)) {
        warnings.add(`Line ${lineNo}: references retired/forbidden "${rule.label}" -> migrate to ${rule.replacement}.`);
      }
    }

    if (!NEGATED_OBSIDIAN_CONTEXT.test(line)) {
      for (const pattern of OBSIDIAN_WRITE_PATTERNS) {
        if (pattern.test(line)) {
          const replacement = 'Global-Research-Hub/inbox/ -> OpenKnowledge (Obsidian is read-only archive)';
          const msg = `Line ${lineNo}: blocked direct Obsidian write instruction -> route via ${replacement}.`;
          warnings.add(msg);
          blockedDirectives.push({ line: lineNo, surface: 'obsidian-write', text: line.trim(), replacement });
          lineBlockedReason = lineBlockedReason || `obsidian-write -> ${replacement}`;
          break;
        }
      }
    }

    if (lineBlockedReason) {
      sanitizedLines.push(`[BLOCKED DEPRECATED ICM DIRECTIVE (${lineBlockedReason})]`);
    } else {
      sanitizedLines.push(line);
    }
  }

  return {
    deprecatedWarnings: [...warnings],
    blockedDirectives,
    executionBlocked: blockedDirectives.length > 0,
    sanitizedContent: sanitizedLines.join('\n'),
  };
}

function buildScrubbedPythonEnv() {
  return {
    PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
    HOME: os.homedir(),
    TMPDIR: os.tmpdir(),
    LANG: process.env.LANG || 'C.UTF-8',
    PYTHONDONTWRITEBYTECODE: '1',
    PYTHONUNBUFFERED: '1',
    NO_COLOR: '1',
  };
}

export class SkillsBridge {
  constructor(options = {}) {
    this.skillsDir = options.skillsDir
      || process.env.M3TA_SKILLS_DIR
      || path.join(os.homedir(), '.agents', 'skills');
    const baseDataDir = options.directory || options.dataDir || process.env.GRATIS_DATA_DIR || '';
    this.receiptsDir = options.receiptsDir
      || process.env.M3TA_SKILL_RECEIPTS_DIR
      || (baseDataDir ? path.join(baseDataDir, 'run-receipts') : path.join(os.tmpdir(), 'm3ta-skill-receipts'));
    this.pythonBin = options.pythonBin || 'python3';
    this.timeoutMs = options.timeoutMs ?? 30_000;
  }

  async _resolveConfined(targetPath, rootPath = this.skillsDir) {
    const resolvedRoot = await realpath(rootPath);
    let resolvedTarget;
    try {
      resolvedTarget = await realpath(targetPath);
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        const notFound = new Error(`Skill resource not found: ${path.basename(targetPath)}`);
        notFound.code = 'SKILL_NOT_FOUND';
        throw notFound;
      }
      throw error;
    }
    if (resolvedTarget !== resolvedRoot && !resolvedTarget.startsWith(resolvedRoot + path.sep)) {
      const escapeErr = new Error('Skill path escapes the configured skillsDir boundary.');
      escapeErr.code = 'SKILL_SYMLINK_ESCAPE';
      throw escapeErr;
    }
    return { resolvedRoot, resolvedTarget };
  }

  async _readCatalog() {
    const catalogMap = new Map();
    const catalogPath = path.join(this.skillsDir, 'catalog.json');
    try {
      const { resolvedTarget } = await this._resolveConfined(catalogPath);
      const raw = JSON.parse(await readFile(resolvedTarget, 'utf8'));
      const entries = Array.isArray(raw)
        ? raw
        : Array.isArray(raw?.skills)
          ? raw.skills
          : raw && typeof raw === 'object'
            ? Object.entries(raw).map(([slug, val]) => ({ name: slug, ...(typeof val === 'object' ? val : {}) }))
            : [];
      for (const item of entries) {
        if (item && typeof item.name === 'string') {
          catalogMap.set(item.name.trim(), {
            description: typeof item.description === 'string' ? item.description.trim() : '',
            group: typeof item.group === 'string' ? item.group.trim() : (typeof item.category === 'string' ? item.category.trim() : ''),
          });
        }
      }
    } catch {
      // catalog.json is optional
    }
    return catalogMap;
  }

  async discover({ query = '', group = '', limit = 15 } = {}) {
    const maxItems = Math.max(1, Math.min(100, Number(limit) || 15));
    let dirEntries;
    try {
      dirEntries = await readdir(this.skillsDir, { withFileTypes: true });
    } catch (error) {
      if (error && error.code === 'ENOENT') {
        return { total: 0, count: 0, matches: [], skills: [] };
      }
      throw error;
    }

    const catalog = await this._readCatalog();
    const normalizedGroup = String(group || '').trim().toLowerCase();
    const queryTerms = String(query || '')
      .toLowerCase()
      .split(/\s+/)
      .map(t => t.trim())
      .filter(Boolean);

    const candidates = [];
    for (const entry of dirEntries) {
      if (!SKILL_SLUG_PATTERN.test(entry.name)) continue;
      const skillDir = path.join(this.skillsDir, entry.name);
      const skillMdPath = path.join(skillDir, 'SKILL.md');
      let resolvedSkillMd;
      try {
        ({ resolvedTarget: resolvedSkillMd } = await this._resolveConfined(skillMdPath));
      } catch {
        continue;
      }

      let rawHead;
      try {
        const content = await readFile(resolvedSkillMd, 'utf8');
        rawHead = content.slice(0, 4096);
      } catch {
        continue;
      }

      const { frontmatter } = parseSkillFrontmatter(rawHead);
      const catalogEntry = catalog.get(entry.name) || catalog.get(frontmatter.name) || {};
      const skillName = frontmatter.name || entry.name;
      const skillGroup = frontmatter.group || catalogEntry.group || 'general';
      const description = (frontmatter.description || catalogEntry.description || '').slice(0, 320);

      if (normalizedGroup && skillGroup.toLowerCase() !== normalizedGroup && !skillGroup.toLowerCase().includes(normalizedGroup)) {
        continue;
      }

      let score = 1;
      if (queryTerms.length > 0) {
        const hayName = `${entry.name} ${skillName}`.toLowerCase();
        const hayGroup = skillGroup.toLowerCase();
        const hayDesc = description.toLowerCase();
        score = 0;
        for (const term of queryTerms) {
          if (hayName === term) score += 12;
          else if (hayName.includes(term)) score += 6;
          if (hayGroup.includes(term)) score += 3;
          if (hayDesc.includes(term)) score += 2;
        }
        if (score === 0) continue;
      }

      candidates.push({
        score,
        item: {
          name: entry.name,
          title: skillName,
          group: skillGroup,
          description,
        },
      });
    }

    candidates.sort((a, b) => (b.score - a.score) || a.item.name.localeCompare(b.item.name));
    const matches = candidates.slice(0, maxItems).map(c => c.item);
    return {
      total: candidates.length,
      count: matches.length,
      matches,
      skills: matches,
    };
  }

  async _listSubdirFiles(skillRealDir, subdir) {
    const targetDir = path.join(skillRealDir, subdir);
    let entries;
    try {
      const { resolvedTarget } = await this._resolveConfined(targetDir, skillRealDir);
      entries = await readdir(resolvedTarget, { withFileTypes: true });
    } catch {
      return [];
    }

    const files = [];
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(targetDir, entry.name);
      try {
        const { resolvedTarget } = await this._resolveConfined(fullPath, skillRealDir);
        const info = await stat(resolvedTarget);
        if (info.isFile()) {
          files.push(`${subdir}/${entry.name}`);
        }
      } catch {
        // Ignore symlinks escaping skillRealDir
      }
    }
    return files.sort();
  }

  async load({ name, blockDeprecatedExecution = true, failOnDeprecatedDirective = false } = {}) {
    const slug = validateSkillSlug(name);
    const skillDir = path.join(this.skillsDir, slug);
    const { resolvedTarget: skillRealDir } = await this._resolveConfined(skillDir);
    const { resolvedTarget: skillMdReal } = await this._resolveConfined(path.join(skillRealDir, 'SKILL.md'), skillRealDir);

    const rawContent = await readFile(skillMdReal, 'utf8');
    const lineCount = rawContent.split(/\r?\n/).length;
    const lineLimitExceeded = lineCount > SKILL_LINE_LIMIT;
    const lineCountWarning = lineLimitExceeded
      ? `SKILL.md is ${lineCount} lines (exceeds ${SKILL_LINE_LIMIT}-line progressive disclosure guideline).`
      : null;

    const { frontmatter } = parseSkillFrontmatter(rawContent);
    const deprecationScan = scanDeprecatedSkillDirectives(rawContent);

    if (failOnDeprecatedDirective && deprecationScan.executionBlocked) {
      const err = new Error(
        `Deprecated ICM execution directives blocked in skill "${slug}": ${deprecationScan.deprecatedWarnings.join(' | ')}`,
      );
      err.code = 'DEPRECATED_SKILL_DIRECTIVE';
      err.deprecatedWarnings = deprecationScan.deprecatedWarnings;
      err.blockedDirectives = deprecationScan.blockedDirectives;
      throw err;
    }

    const [references, templates, scripts] = await Promise.all([
      this._listSubdirFiles(skillRealDir, 'references'),
      this._listSubdirFiles(skillRealDir, 'templates'),
      this._listSubdirFiles(skillRealDir, 'scripts'),
    ]);

    const allowlistedScripts = scripts
      .map(rel => path.posix.basename(rel))
      .filter(base => ALLOWLISTED_SKILL_SCRIPTS.includes(base));

    return {
      name: slug,
      frontmatterName: frontmatter.name || slug,
      description: frontmatter.description || '',
      group: frontmatter.group || 'general',
      lineCount,
      withinLineBudget: !lineLimitExceeded,
      lineLimitExceeded,
      lineCountWarning,
      references,
      templates,
      scripts,
      allowlistedScripts,
      deprecatedWarnings: deprecationScan.deprecatedWarnings,
      blockedDirectives: deprecationScan.blockedDirectives,
      executionBlocked: deprecationScan.executionBlocked,
      content: blockDeprecatedExecution ? deprecationScan.sanitizedContent : rawContent,
    };
  }

  async readResource({ name, resourcePath } = {}) {
    const slug = validateSkillSlug(name);
    if (typeof resourcePath !== 'string' || !resourcePath.trim() || resourcePath.includes('\0')) {
      const err = new Error('Provide a relative resourcePath under references/ or templates/.');
      err.code = 'INVALID_RESOURCE_PATH';
      throw err;
    }

    const normalizedRel = path.posix.normalize(resourcePath.replace(/\\/g, '/')).replace(/^\/+/, '');
    if (
      normalizedRel.startsWith('..')
      || (!normalizedRel.startsWith('references/') && !normalizedRel.startsWith('templates/'))
    ) {
      const err = new Error(`Skill resource "${resourcePath}" must live inside references/* or templates/*.`);
      err.code = 'RESOURCE_OUTSIDE_ALLOWED_DIRS';
      throw err;
    }

    const { resolvedTarget: skillRealDir } = await this._resolveConfined(path.join(this.skillsDir, slug));
    const allowedSubdir = normalizedRel.startsWith('references/') ? 'references' : 'templates';
    const { resolvedTarget: allowedSubdirReal } = await this._resolveConfined(
      path.join(skillRealDir, allowedSubdir),
      skillRealDir,
    );
    const { resolvedTarget: fileReal } = await this._resolveConfined(
      path.join(skillRealDir, normalizedRel),
      allowedSubdirReal,
    );

    const info = await stat(fileReal);
    if (!info.isFile() || info.size > 524_288) {
      throw new Error('Skill resource must be a regular UTF-8 file under 512 KB.');
    }

    const content = await readFile(fileReal, 'utf8');
    return {
      name: slug,
      resourcePath: normalizedRel,
      bytes: Buffer.byteLength(content, 'utf8'),
      content,
    };
  }

  async runAuditScript({ name, script, args = [] } = {}) {
    const slug = validateSkillSlug(name);
    if (typeof script !== 'string' || !script.trim() || script.includes('\0')) {
      const err = new Error('Provide an allowlisted audit script filename.');
      err.code = 'SCRIPT_NOT_ALLOWLISTED';
      throw err;
    }

    const normalizedScript = script.replace(/\\/g, '/').replace(/^scripts\//, '');
    if (
      normalizedScript.includes('/')
      || normalizedScript.includes('..')
      || !ALLOWLISTED_SKILL_SCRIPTS.includes(normalizedScript)
    ) {
      const err = new Error(
        `Audit script "${script}" is not allowlisted. Permitted scripts: ${ALLOWLISTED_SKILL_SCRIPTS.join(', ')}`,
      );
      err.code = 'SCRIPT_NOT_ALLOWLISTED';
      throw err;
    }

    if (!Array.isArray(args) || args.length > 32 || args.some(a => typeof a !== 'string' || a.length > 1024 || a.includes('\0'))) {
      const err = new Error('Script args must be an array of up to 32 strings.');
      err.code = 'INVALID_SCRIPT_ARGS';
      throw err;
    }

    const { resolvedTarget: skillRealDir } = await this._resolveConfined(path.join(this.skillsDir, slug));
    const { resolvedTarget: scriptsDirReal } = await this._resolveConfined(
      path.join(skillRealDir, 'scripts'),
      skillRealDir,
    );
    const { resolvedTarget: scriptReal } = await this._resolveConfined(
      path.join(scriptsDirReal, normalizedScript),
      scriptsDirReal,
    );

    const startedAt = Date.now();
    let stdout = '';
    let stderr = '';
    let exitCode = 0;
    let timedOut = false;

    try {
      const out = await execFileAsync(this.pythonBin, [scriptReal, ...args], {
        cwd: skillRealDir,
        env: buildScrubbedPythonEnv(),
        timeout: this.timeoutMs,
        maxBuffer: 1_048_576,
        windowsHide: true,
      });
      stdout = out.stdout || '';
      stderr = out.stderr || '';
    } catch (error) {
      stdout = error?.stdout || '';
      stderr = error?.stderr || String(error?.message || error);
      timedOut = Boolean(error?.killed && error?.signal);
      exitCode = Number.isInteger(error?.code) ? error.code : 1;
    }

    const finishedAt = Date.now();
    const isoNow = new Date(finishedAt).toISOString();
    const dateFolder = isoNow.slice(0, 10);
    const receiptDir = path.join(this.receiptsDir, dateFolder);
    await mkdir(receiptDir, { recursive: true, mode: 0o700 });

    const receiptFilename = `${finishedAt}-${slug}-${normalizedScript}.json`;
    const receiptPath = path.join(receiptDir, receiptFilename);
    const receipt = {
      receiptVersion: 1,
      timestamp: isoNow,
      epochMs: finishedAt,
      durationMs: finishedAt - startedAt,
      skill: slug,
      script: normalizedScript,
      args: [...args],
      ok: exitCode === 0 && !timedOut,
      exitCode,
      timedOut,
      stdout: stdout.slice(0, 65_536),
      stderr: stderr.slice(0, 65_536),
    };
    await writeFile(receiptPath, JSON.stringify(receipt, null, 2), { mode: 0o600 });

    return {
      ...receipt,
      receiptPath,
    };
  }

  toolDefinitions() {
    const asText = value => ({
      content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
    });

    const specs = [
      {
        name: 'discover_skills',
        description: 'Search the local M3ta Skills Brain (~/.agents/skills) progressively. Returns compact name, group, and trigger descriptions without loading full SKILL.md bodies.',
        inputShape: {
          query: z.string().max(200).optional(),
          group: z.string().max(80).optional(),
          limit: z.number().int().min(1).max(50).optional(),
        },
        execute: (input = {}) => this.discover(input),
      },
      {
        name: 'load_skill',
        description: 'Load a specific SKILL.md by slug from ~/.agents/skills with progressive resource listing and ICM deprecation guard checks.',
        inputShape: {
          name: z.string().min(1).max(120),
        },
        execute: input => this.load(input),
      },
      {
        name: 'read_skill_resource',
        description: 'Read a reference or template file inside a loaded skill (must be under references/* or templates/*).',
        inputShape: {
          name: z.string().min(1).max(120),
          resourcePath: z.string().min(1).max(260),
        },
        execute: input => this.readResource(input),
      },
      {
        name: 'run_skill_audit_script',
        description: `Run an allowlisted read-only Python audit script inside a skill's scripts/ folder (${ALLOWLISTED_SKILL_SCRIPTS.join(', ')}) with API keys scrubbed, saving a run-receipt JSON.`,
        inputShape: {
          name: z.string().min(1).max(120),
          script: z.enum(ALLOWLISTED_SKILL_SCRIPTS),
          args: z.array(z.string().max(1024)).max(32).optional(),
        },
        execute: input => this.runAuditScript(input),
      },
    ];

    return specs.map(spec => ({
      name: spec.name,
      description: spec.description,
      inputShape: spec.inputShape,
      schema: z.object(spec.inputShape),
      execute: spec.execute,
      handler: async (input = {}) => asText(await spec.execute(input)),
    }));
  }
}
