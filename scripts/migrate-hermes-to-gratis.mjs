#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateTiming } from '../src/schedules.mjs';

export const NOTION_WORKSPACE_BOARD_ID = '4356a0f5-eb38-818c-b6e3-d2707f6e336f';
export const DEFAULT_OFF_PEAK_MINUTES = Object.freeze([7, 23]);

export const RESTRICTED_PRIVACY_PATHS = Object.freeze([
  '00-Inbox',
  '01-Inbox',
  '12-Personal-Command',
  '50-Records/Daily',
]);

export const RESTRICTED_PRIVACY_MARKERS = Object.freeze([
  'private',
  'family',
  'spiritual',
  'human-only',
  'verbatim: true',
]);

const DEPRECATED_REWRITE_RULES = [
  {
    surface: 'hermes',
    pattern: /\bhermes(?:-agent|-gateway|-daemon)?\b/gi,
    replacement: 'CopilotKit/OpenBot & OpenClicky (M3ta-OS Gratis)',
  },
  {
    surface: 'openclaw',
    pattern: /\bopenclaw\b/gi,
    replacement: 'CopilotKit/OpenBot & OpenClicky (M3ta-OS Gratis)',
  },
  {
    surface: 'orca',
    pattern: /\borca\b/gi,
    replacement: 'metaos-command-center (http://127.0.0.1:9782)',
  },
  {
    surface: 'herdr',
    pattern: /\bherdr\b/gi,
    replacement: 'metaos-command-center (http://127.0.0.1:9782)',
  },
  {
    surface: 'gg-coder',
    pattern: /\bgg-coder\b/gi,
    replacement: 'metaos-command-center (http://127.0.0.1:9782)',
  },
  {
    surface: 'ghostty',
    pattern: /\bghostty\b/gi,
    replacement: 'native macOS Terminal',
  },
  {
    surface: 'dart',
    pattern: /\bdart(?:\s+(?:ai|board|tasks?|tracker|workspace))?\b/gi,
    replacement: 'Notion Workspace Board',
  },
  {
    surface: 'obsidian-write',
    pattern: /\b(?:write|save|append|export)\s+(?:directly\s+)?(?:to|into)\s+obsidian(?:\s+vault)?\b/gi,
    replacement: 'capture into Global-Research-Hub/inbox/ (indexed by OpenKnowledge)',
  },
];

function sha256Hex(text) {
  return createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex');
}

async function fileExists(targetPath) {
  try {
    const info = await stat(targetPath);
    return info.isFile();
  } catch {
    return false;
  }
}

async function dirExists(targetPath) {
  try {
    const info = await stat(targetPath);
    return info.isDirectory();
  } catch {
    return false;
  }
}

export function transformSoulMarkdown(rawMarkdown) {
  const source = String(rawMarkdown ?? '');
  const withoutComments = source.replace(/<!--[\s\S]*?-->/g, '');
  const hadHtmlComments = withoutComments !== source;

  let transformed = withoutComments;
  const rewritesApplied = [];
  for (const rule of DEPRECATED_REWRITE_RULES) {
    if (rule.pattern.test(transformed)) {
      rewritesApplied.push(rule.surface);
      transformed = transformed.replace(rule.pattern, rule.replacement);
    }
    rule.pattern.lastIndex = 0;
  }

  const instructions = transformed
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    instructions,
    hadHtmlComments,
    rewritesApplied,
  };
}

function pickDeterministicOffPeakMinute(seed, slots = DEFAULT_OFF_PEAK_MINUTES) {
  const digest = createHash('sha256').update(String(seed), 'utf8').digest();
  return slots[digest[0] % slots.length];
}

export function transformHermesCronJobs(rawJobsInput, {
  defaultTimezone = 'UTC',
  offPeakMinutes = DEFAULT_OFF_PEAK_MINUTES,
} = {}) {
  const list = Array.isArray(rawJobsInput)
    ? rawJobsInput
    : Array.isArray(rawJobsInput?.jobs)
      ? rawJobsInput.jobs
      : [];

  const schedules = [];
  const workspaceBoardTasks = [];

  for (let i = 0; i < list.length; i += 1) {
    const job = list[i];
    if (!job || typeof job !== 'object') continue;

    const originalId = String(job.id || job.name || `hermes-job-${i + 1}`);
    const title = String(job.title || job.name || originalId).trim().slice(0, 120) || `Migrated Routine ${i + 1}`;
    const rawPrompt = String(job.prompt || job.task || job.command || job.instructions || title);
    const cleanedPrompt = transformSoulMarkdown(rawPrompt).instructions || title;
    const l1Prompt = `[L1 DRAFT-ONLY GATE — Prepare draft/proposal only; do not execute external writes without QBAS approval]\n\n${cleanedPrompt}`.slice(0, 16_000);

    let timezone = String(job.timezone || job.tz || job.schedule?.timezone || defaultTimezone).trim() || 'UTC';
    try {
      new Intl.DateTimeFormat('en', { timeZone: timezone }).format();
    } catch {
      timezone = 'UTC';
    }

    const kindHint = String(job.kind || job.type || job.schedule?.kind || '').toLowerCase();
    const isOnce = Boolean(
      kindHint === 'once'
      || kindHint === 'one_off'
      || kindHint === 'one-off'
      || job.once === true
      || job.runAt
      || job.at
      || job.schedule?.at
      || job.schedule?.runAt,
    );

    if (isOnce) {
      workspaceBoardTasks.push({
        originalId,
        title,
        prompt: cleanedPrompt,
        dueAt: job.runAt || job.at || job.schedule?.runAt || job.schedule?.at || null,
        targetBoardId: NOTION_WORKSPACE_BOARD_ID,
        status: 'draft_board_task',
        disposition: 'converted_once_job_to_workspace_board_task',
      });
      continue;
    }

    const rawIntervalMinutes =
      typeof job.intervalMinutes === 'number'
        ? job.intervalMinutes
        : typeof job.everyMinutes === 'number'
          ? job.everyMinutes
          : typeof job.minutes === 'number'
            ? job.minutes
            : typeof job.schedule?.minutes === 'number'
              ? job.schedule.minutes
              : typeof job.intervalSeconds === 'number'
                ? job.intervalSeconds / 60
                : typeof job.intervalMs === 'number'
                  ? job.intervalMs / 60_000
                  : typeof job.schedule?.everyMs === 'number'
                    ? job.schedule.everyMs / 60_000
                    : null;

    if (kindHint === 'interval' || rawIntervalMinutes !== null) {
      const numericMinutes = Number.isFinite(rawIntervalMinutes) ? rawIntervalMinutes : 15;
      const clampedMinutes = Math.max(15, Math.min(10080, Math.round(numericMinutes)));
      const timing = validateTiming({
        kind: 'interval',
        minutes: clampedMinutes,
        timezone,
      });
      schedules.push({
        originalId,
        title,
        prompt: l1Prompt,
        timing,
        enabled: false,
        l1DraftRunsRemaining: 3,
        governanceMode: 'L1_DRAFT_ONLY',
        clampedFromMinutes: numericMinutes < 15 ? numericMinutes : null,
        offPeakShifted: false,
      });
      continue;
    }

    const cronExprRaw = String(
      job.cron
      || job.expression
      || (typeof job.schedule === 'string' ? job.schedule : job.schedule?.expression || job.schedule?.cron)
      || '0 9 * * *',
    )
      .trim()
      .replace(/\s+/g, ' ');

    const fields = cronExprRaw.split(' ');
    if (fields.length !== 5) {
      workspaceBoardTasks.push({
        originalId,
        title,
        prompt: cleanedPrompt,
        dueAt: null,
        targetBoardId: NOTION_WORKSPACE_BOARD_ID,
        status: 'manual_schedule_review',
        disposition: `unsupported_cron_field_count:${fields.length}`,
      });
      continue;
    }

    const [minField, hourField, domField, monthField, dowField] = fields;
    const stepMatch = minField.match(/^\*\/(\d+)$/);
    if (stepMatch && Number(stepMatch[1]) < 15 && hourField === '*' && domField === '*' && monthField === '*' && dowField === '*') {
      const timing = validateTiming({
        kind: 'interval',
        minutes: 15,
        timezone,
      });
      schedules.push({
        originalId,
        title,
        prompt: l1Prompt,
        timing,
        enabled: false,
        l1DraftRunsRemaining: 3,
        governanceMode: 'L1_DRAFT_ONLY',
        clampedFromMinutes: Number(stepMatch[1]),
        offPeakShifted: true,
      });
      continue;
    }

    let nextMinute = minField;
    let offPeakShifted = false;
    if (minField === '0' || minField === '00') {
      nextMinute = String(pickDeterministicOffPeakMinute(`${originalId}:${title}:${cronExprRaw}`, offPeakMinutes));
      offPeakShifted = true;
    } else if (stepMatch && Number(stepMatch[1]) < 15) {
      nextMinute = '*/15';
      offPeakShifted = true;
    }

    const rewrittenExpression = [nextMinute, hourField, domField, monthField, dowField].join(' ');
    const timing = validateTiming({
      kind: 'cron',
      expression: rewrittenExpression,
      timezone,
    });

    schedules.push({
      originalId,
      title,
      prompt: l1Prompt,
      timing,
      originalExpression: cronExprRaw,
      enabled: false,
      l1DraftRunsRemaining: 3,
      governanceMode: 'L1_DRAFT_ONLY',
      clampedFromMinutes: null,
      offPeakShifted,
    });
  }

  return { schedules, workspaceBoardTasks };
}

function inspectMemoryBlockPrivacy(blockText) {
  const normalized = String(blockText ?? '');
  const matchedPaths = [];
  const matchedMarkers = [];

  const slashNormalized = normalized.replace(/\\/g, '/');
  for (const seg of RESTRICTED_PRIVACY_PATHS) {
    const escaped = seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?:^|[/\\s'"(\`[:])${escaped}(?:[/\\s'")\`\\]:.,;]|$)`, 'i');
    if (regex.test(slashNormalized)) {
      matchedPaths.push(seg);
    }
  }

  if (/\bverbatim\s*:\s*true\b/i.test(normalized)) {
    matchedMarkers.push('verbatim: true');
  }

  for (const marker of ['private', 'family', 'spiritual', 'human-only']) {
    const escaped = marker.replace('-', '[-_\\s]');
    const tagOrMetaRegex = new RegExp(
      `(?:#${escaped}\\b|\\[${escaped}\\]|\\b(?:sensitivity|lane|category|scope|tag|tags|zone|classification)\\s*:\\s*[^\\n]*\\b${escaped}\\b|\\b${escaped}\\s*:\\s*true\\b|\\b${escaped}\\b)`,
      'i',
    );
    if (tagOrMetaRegex.test(normalized)) {
      matchedMarkers.push(marker);
    }
  }

  return {
    restricted: matchedPaths.length > 0 || matchedMarkers.length > 0,
    matchedPaths: [...new Set(matchedPaths)],
    matchedMarkers: [...new Set(matchedMarkers)],
  };
}

export function extractHermesMemories(rawText, { sourceFile = 'MEMORY.md' } = {}) {
  const blocks = String(rawText ?? '')
    .split(/§/g)
    .map(part => part.trim())
    .filter(Boolean);

  const proposals = [];
  const quarantined = [];
  const isUserFile = /user\.md$/i.test(sourceFile);

  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    const digest = sha256Hex(block);
    const privacy = inspectMemoryBlockPrivacy(block);

    if (privacy.restricted) {
      // Strictly omit block text/content so restricted material never enters target directory
      quarantined.push({
        id: `quarantine-${digest.slice(0, 16)}`,
        sourceFile,
        blockIndex: index,
        sha256: digest,
        matchedPaths: privacy.matchedPaths,
        matchedMarkers: privacy.matchedMarkers,
        quarantined: true,
      });
      continue;
    }

    const cleanedContent = transformSoulMarkdown(block).instructions;
    if (!cleanedContent) continue;

    const firstLine = cleanedContent.split('\n')[0].replace(/^#+\s*|^-+\s*/, '').trim();
    proposals.push({
      id: `proposal-${digest.slice(0, 16)}`,
      sourceFile,
      blockIndex: index,
      scope: isUserFile ? 'profile' : 'bot',
      category: isUserFile ? 'preferences' : 'fact',
      status: 'pending',
      requiresApprovalBy: 'C0ACH M3TA',
      title: (firstLine || `Imported ${sourceFile} #${index + 1}`).slice(0, 120),
      content: cleanedContent.slice(0, 4000),
      sha256: digest,
    });
  }

  return { proposals, quarantined };
}

function normalizeLoopbackEndpoint(rawUrl) {
  const trimmed = String(rawUrl || '').trim().replace(/^['"]|['"]$/g, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.toLowerCase() === 'localhost' || parsed.hostname === '[::1]') {
      parsed.hostname = '127.0.0.1';
    }
    parsed.username = '';
    parsed.password = '';
    // Strip query string in case an upstream config put api_key=... in query params
    parsed.search = '';
    return parsed.href;
  } catch {
    return trimmed.replace(/\/\/localhost(?=[:/]|$)/gi, '//127.0.0.1');
  }
}

export function extractMcpConfigFromYaml(rawYaml) {
  const content = String(rawYaml ?? '');
  if (!content.trim()) return [];

  // Handle JSON-formatted YAML files cleanly first
  try {
    const asJson = JSON.parse(content);
    const map = asJson?.mcp_servers || asJson?.mcpServers || {};
    return Object.entries(map).map(([name, cfg]) => {
      const envKeys = new Set(Object.keys(cfg?.env || {}));
      for (const val of Object.values(cfg?.headers || {})) {
        for (const m of String(val).matchAll(/\$\{([A-Z_][A-Z0-9_]*)\}/g)) envKeys.add(m[1]);
      }
      const rawUrl = cfg?.url || cfg?.endpoint || '';
      return {
        key: name,
        transport: rawUrl ? 'http' : 'stdio',
        ...(rawUrl ? { url: normalizeLoopbackEndpoint(rawUrl) } : {}),
        ...(cfg?.command ? { command: String(cfg.command) } : {}),
        ...(Array.isArray(cfg?.args) ? { args: cfg.args.map(String) } : {}),
        envVarNames: [...envKeys].sort(),
      };
    });
  } catch {
    // Parse line-oriented YAML
  }

  const lines = content.replace(/\r\n/g, '\n').split('\n');
  let inMcpSection = false;
  let mcpIndent = -1;
  let currentServer = null;
  let serverIndent = -1;
  let subSection = null;
  let subIndent = -1;
  const servers = new Map();

  for (const rawLine of lines) {
    const strippedComment = rawLine.replace(/^\s*#.*$/, '');
    if (!strippedComment.trim()) continue;

    const indent = rawLine.match(/^(\s*)/)[1].length;
    const trimmed = rawLine.trim();

    if (!inMcpSection) {
      if (/^(?:mcp_servers|mcpServers)\s*:\s*$/.test(trimmed)) {
        inMcpSection = true;
        mcpIndent = indent;
      }
      continue;
    }

    if (indent <= mcpIndent) {
      inMcpSection = false;
      currentServer = null;
      subSection = null;
      continue;
    }

    if (serverIndent === -1 || indent === serverIndent) {
      const serverMatch = trimmed.match(/^([a-zA-Z0-9._-]+)\s*:\s*$/);
      if (serverMatch) {
        serverIndent = indent;
        const key = serverMatch[1];
        currentServer = {
          key,
          url: '',
          command: '',
          args: [],
          envVarNames: new Set(),
        };
        servers.set(key, currentServer);
        subSection = null;
        subIndent = -1;
        continue;
      }
    }

    if (!currentServer || indent <= serverIndent) continue;

    if (subSection && indent <= subIndent) {
      subSection = null;
      subIndent = -1;
    }

    if (subSection === 'env') {
      const envKeyMatch = trimmed.match(/^['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?\s*:/);
      if (envKeyMatch) {
        currentServer.envVarNames.add(envKeyMatch[1]);
      }
      continue;
    }

    if (subSection === 'headers') {
      // Never copy header values; only record ${ENV_VAR} placeholder names if referenced
      for (const m of trimmed.matchAll(/\$\{([A-Z_][A-Z0-9_]*)\}/g)) {
        currentServer.envVarNames.add(m[1]);
      }
      continue;
    }

    if (subSection === 'args') {
      const itemMatch = trimmed.match(/^-\s*(.+)$/);
      if (itemMatch) {
        const argVal = itemMatch[1].trim().replace(/^['"]|['"]$/g, '');
        // Redact if an arg tries to inline a secret assignment like --api-key=...
        if (/^(?:--?(?:token|api[-_]?key|secret|password))=/i.test(argVal)) {
          currentServer.args.push(argVal.replace(/=.*/, '=[REDACTED_AT_IMPORT]'));
        } else {
          currentServer.args.push(argVal);
        }
      }
      continue;
    }

    const propMatch = trimmed.match(/^([a-zA-Z0-9_]+)\s*:\s*(.*)$/);
    if (!propMatch) continue;
    const prop = propMatch[1];
    const val = propMatch[2].trim();

    if ((prop === 'env' || prop === 'environment') && !val) {
      subSection = 'env';
      subIndent = indent;
      continue;
    }

    if (prop === 'headers' && !val) {
      subSection = 'headers';
      subIndent = indent;
      continue;
    }

    if (prop === 'args') {
      if (!val) {
        subSection = 'args';
        subIndent = indent;
      } else if (val.startsWith('[') && val.endsWith(']')) {
        const inner = val.slice(1, -1).trim();
        if (inner) {
          currentServer.args = inner
            .split(',')
            .map(s => s.trim().replace(/^['"]|['"]$/g, ''))
            .filter(Boolean);
        }
      }
      continue;
    }

    if (prop === 'url' || prop === 'endpoint' || prop === 'httpUrl') {
      const unquoted = val.replace(/\s+#.*$/, '').replace(/^['"]|['"]$/g, '');
      for (const m of unquoted.matchAll(/\$\{([A-Z_][A-Z0-9_]*)\}/g)) {
        currentServer.envVarNames.add(m[1]);
      }
      currentServer.url = normalizeLoopbackEndpoint(unquoted);
      continue;
    }

    if (prop === 'command') {
      currentServer.command = val.replace(/\s+#.*$/, '').replace(/^['"]|['"]$/g, '');
      continue;
    }

    // Any inline env object e.g. env: { NOTION_TOKEN: "secret" } -> extract keys only!
    if ((prop === 'env' || prop === 'environment') && val.startsWith('{') && val.endsWith('}')) {
      for (const keyMatch of val.matchAll(/['"]?([A-Za-z_][A-Za-z0-9_]*)['"]?\s*:/g)) {
        currentServer.envVarNames.add(keyMatch[1]);
      }
    }
  }

  return [...servers.values()].map(s => ({
    key: s.key,
    transport: s.url ? 'http' : 'stdio',
    ...(s.url ? { url: s.url } : {}),
    ...(s.command ? { command: s.command } : {}),
    ...(s.args.length ? { args: s.args } : {}),
    envVarNames: [...s.envVarNames].sort(),
  }));
}

async function findSkillFiles(skillsRoot) {
  if (!(await dirExists(skillsRoot))) return [];
  const entries = await readdir(skillsRoot, { withFileTypes: true });
  const found = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
    const skillMd = path.join(skillsRoot, entry.name, 'SKILL.md');
    if (await fileExists(skillMd)) {
      found.push({ slug: entry.name, path: skillMd });
    }
  }
  return found.sort((a, b) => a.slug.localeCompare(b.slug));
}

export async function inspectHermesDirectory(sourceDir) {
  const resolvedSource = path.resolve(String(sourceDir || ''));
  const exists = await dirExists(resolvedSource);
  if (!exists) {
    return {
      exists: false,
      sourceDir: resolvedSource,
      files: {
        soul: false,
        cronJobs: false,
        config: false,
        memoryFiles: [],
        skills: [],
      },
    };
  }

  const soulExists = await fileExists(path.join(resolvedSource, 'SOUL.md'));
  const cronExists = await fileExists(path.join(resolvedSource, 'cron', 'jobs.json'));
  const configYamlExists = await fileExists(path.join(resolvedSource, 'config.yaml'));
  const configYmlExists = !configYamlExists && await fileExists(path.join(resolvedSource, 'config.yml'));

  const memoryCandidates = [
    path.join(resolvedSource, 'memories', 'MEMORY.md'),
    path.join(resolvedSource, 'memories', 'USER.md'),
    path.join(resolvedSource, 'USER.md'),
  ];
  const memoryFiles = [];
  for (const candidate of memoryCandidates) {
    if (await fileExists(candidate)) {
      memoryFiles.push(path.relative(resolvedSource, candidate));
    }
  }

  const skills = await findSkillFiles(path.join(resolvedSource, 'skills'));

  return {
    exists: true,
    sourceDir: resolvedSource,
    files: {
      soul: soulExists,
      cronJobs: cronExists,
      config: configYamlExists ? 'config.yaml' : (configYmlExists ? 'config.yml' : false),
      memoryFiles,
      skills: skills.map(s => s.slug),
    },
  };
}

export async function migrateHermesOffline(options = {}) {
  const sourceDir = options.sourceDir || options.source;
  const targetDir = options.targetDir || options.target;
  const skillsOutDir = options.skillsOutDir || options.skillsOut || null;
  const dryRun = Boolean(options.dryRun);
  const defaultTimezone = options.defaultTimezone || 'UTC';

  if (!sourceDir || typeof sourceDir !== 'string') {
    throw new Error('migrateHermesOffline requires --source <dir>.');
  }
  if (!dryRun && (!targetDir || typeof targetDir !== 'string')) {
    throw new Error('migrateHermesOffline requires --target <gratisDataDir> unless --dry-run is set.');
  }

  const resolvedSource = await realpath(path.resolve(sourceDir));
  if (targetDir) {
    const resolvedTarget = path.resolve(targetDir);
    if (resolvedTarget === resolvedSource || resolvedTarget.startsWith(resolvedSource + path.sep)) {
      throw new Error('Target directory cannot be inside the read-only Hermes source directory.');
    }
  }

  const inspection = await inspectHermesDirectory(resolvedSource);
  if (!inspection.exists) {
    throw new Error(`Hermes source directory does not exist: ${resolvedSource}`);
  }

  // 1. Transform SOUL.md
  let soul = null;
  if (inspection.files.soul) {
    const rawSoul = await readFile(path.join(resolvedSource, 'SOUL.md'), 'utf8');
    soul = transformSoulMarkdown(rawSoul);
  }

  // 2. Transform cron/jobs.json
  let schedules = [];
  let workspaceBoardTasks = [];
  if (inspection.files.cronJobs) {
    const rawCron = JSON.parse(await readFile(path.join(resolvedSource, 'cron', 'jobs.json'), 'utf8'));
    ({ schedules, workspaceBoardTasks } = transformHermesCronJobs(rawCron, { defaultTimezone }));
  }

  // 3. Transform & quarantine memories/MEMORY.md & USER.md (§-delimited)
  const memoryProposals = [];
  const memoryQuarantine = [];
  for (const relMemPath of inspection.files.memoryFiles) {
    const rawMem = await readFile(path.join(resolvedSource, relMemPath), 'utf8');
    const { proposals, quarantined } = extractHermesMemories(rawMem, { sourceFile: relMemPath });
    memoryProposals.push(...proposals);
    memoryQuarantine.push(...quarantined);
  }

  // 4. Extract MCP endpoints & env var NAMES ONLY from config.yaml
  let mcpServers = [];
  if (inspection.files.config) {
    const rawConfig = await readFile(path.join(resolvedSource, inspection.files.config), 'utf8');
    mcpServers = extractMcpConfigFromYaml(rawConfig);
  }

  // 5. Transform skills/**/SKILL.md
  const migratedSkills = [];
  const skillEntries = await findSkillFiles(path.join(resolvedSource, 'skills'));
  for (const skillEntry of skillEntries) {
    const rawSkill = await readFile(skillEntry.path, 'utf8');
    const transformed = transformSoulMarkdown(rawSkill);
    const outPath = skillsOutDir ? path.join(path.resolve(skillsOutDir), skillEntry.slug, 'SKILL.md') : null;
    let skippedExisting = false;

    if (!dryRun && outPath) {
      if (await fileExists(outPath)) {
        skippedExisting = true;
      } else {
        await mkdir(path.dirname(outPath), { recursive: true, mode: 0o700 });
        await writeFile(outPath, `${transformed.instructions}\n`, { mode: 0o600 });
      }
    }

    migratedSkills.push({
      slug: skillEntry.slug,
      rewritesApplied: transformed.rewritesApplied,
      skippedExisting,
      ...(outPath ? { targetPath: outPath } : {}),
    });
  }

  const stagingDir = targetDir ? path.join(path.resolve(targetDir), 'hermes-import') : null;

  const summary = {
    migrationId: randomUUID(),
    migratedAt: new Date().toISOString(),
    dryRun,
    readOnlySourceVerified: true,
    sourceDir: resolvedSource,
    targetDir: targetDir ? path.resolve(targetDir) : null,
    stagingDir,
    counts: {
      soulMigrated: Boolean(soul),
      schedulesStaged: schedules.length,
      workspaceBoardTasks: workspaceBoardTasks.length,
      memoryProposalsPending: memoryProposals.length,
      memoryBlocksQuarantined: memoryQuarantine.length,
      mcpServersExtracted: mcpServers.length,
      skillsProcessed: migratedSkills.length,
    },
    soul,
    schedules,
    workspaceBoardTasks,
    memoryProposals,
    memoryQuarantine,
    mcpServers,
    skills: migratedSkills,
  };

  if (!dryRun && stagingDir) {
    await mkdir(stagingDir, { recursive: true, mode: 0o700 });
    if (soul) {
      await writeFile(path.join(stagingDir, 'soul-instructions.md'), `${soul.instructions}\n`, { mode: 0o600 });
    }
    await writeFile(path.join(stagingDir, 'schedules-staged.json'), JSON.stringify(schedules, null, 2), { mode: 0o600 });
    await writeFile(
      path.join(stagingDir, 'workspace-board-tasks.json'),
      JSON.stringify(workspaceBoardTasks, null, 2),
      { mode: 0o600 },
    );
    await writeFile(
      path.join(stagingDir, 'memory-proposals.json'),
      JSON.stringify(memoryProposals, null, 2),
      { mode: 0o600 },
    );
    await writeFile(
      path.join(stagingDir, 'memory-quarantine-manifest.json'),
      JSON.stringify(memoryQuarantine, null, 2),
      { mode: 0o600 },
    );
    await writeFile(
      path.join(stagingDir, 'mcp-servers-staged.json'),
      JSON.stringify(mcpServers, null, 2),
      { mode: 0o600 },
    );
    await writeFile(
      path.join(stagingDir, 'migration-report.json'),
      JSON.stringify(
        {
          migrationId: summary.migrationId,
          migratedAt: summary.migratedAt,
          dryRun: false,
          counts: summary.counts,
        },
        null,
        2,
      ),
      { mode: 0o600 },
    );
  }

  return summary;
}

function parseCliArgs(argv) {
  const opts = { dryRun: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--source' && argv[i + 1]) {
      opts.sourceDir = argv[++i];
    } else if (arg === '--target' && argv[i + 1]) {
      opts.targetDir = argv[++i];
    } else if (arg === '--skills-out' && argv[i + 1]) {
      opts.skillsOutDir = argv[++i];
    } else if (arg === '--timezone' && argv[i + 1]) {
      opts.defaultTimezone = argv[++i];
    }
  }
  return opts;
}

const isCliMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCliMain) {
  try {
    const cliOpts = parseCliArgs(process.argv.slice(2));
    const report = await migrateHermesOffline(cliOpts);
    process.stdout.write(`${JSON.stringify({ ok: true, counts: report.counts, dryRun: report.dryRun, stagingDir: report.stagingDir }, null, 2)}\n`);
  } catch (error) {
    process.stderr.write(`${error?.message || String(error)}\n`);
    process.exitCode = 1;
  }
}
