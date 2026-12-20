#!/usr/bin/env node
import { createHash, randomUUID } from 'node:crypto';
import { chmod, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  detectEntityTrees,
  inspectPrivacyFence,
} from '../src/privacy-fence.mjs';
import {
  classifyRiskLevel,
  DEFAULT_HERMES_GATEWAY_URL,
  DEFAULT_OPENFUSE_INBOX_URL,
  DEFAULT_QB_BRAIN_URL,
  DEFAULT_QBAS_URL,
} from '../src/qbas-bridge.mjs';

const SECRET_KEY_NAME_RE =
  /(?:api[-_]?key|secret|token|password|passwd|private[-_]?key|client[-_]?secret|access[-_]?key|refresh[-_]?token|authorization|bearer|credential)/i;

const INLINE_SECRET_VALUE_RE =
  /(?:sk-ant-[A-Za-z0-9_-]{16,}|sk-proj-[A-Za-z0-9_-]{16,}|sk-[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|AIza[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16}|xox[baprs]-[A-Za-z0-9-]{16,})/g;

function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function sha256Text(text) {
  return createHash('sha256').update(String(text ?? ''), 'utf8').digest('hex');
}

function currentDateTag() {
  const now = new Date();
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  return `${yyyy}${mm}${dd}`;
}

export const MAX_INGEST_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export const SKIPPED_TIMON_DIRS = new Set([
  'node_modules',
  '.git',
  'logs',
  'Logs',
  'cache',
  'Cache',
  '.cache',
  'Caches',
  'Code Cache',
  'GPUCache',
  'DawnCache',
  'ShaderCache',
  'browser-data',
  'chromium',
  'tmp',
  'Tmp',
]);

async function walkFiles(
  rootDir,
  currentDir = rootDir,
  state = {
    files: [],
    skippedDirectories: [],
    skippedFiles: [],
    maxFileBytes: MAX_INGEST_FILE_BYTES,
  },
) {
  const entries = await readdir(currentDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name === '.DS_Store') continue;
    const absPath = path.join(currentDir, entry.name);
    const relPath = path.relative(rootDir, absPath).replace(/\\/g, '/');
    if (entry.isDirectory()) {
      if (SKIPPED_TIMON_DIRS.has(entry.name)) {
        state.skippedDirectories.push({
          relPath,
          reason: 'skipped_cache_or_runtime_dir',
        });
        continue;
      }
      await walkFiles(rootDir, absPath, state);
    } else if (entry.isFile()) {
      const fileStat = await stat(absPath);
      if (fileStat.size > state.maxFileBytes) {
        state.skippedFiles.push({
          relPath,
          sizeBytes: fileStat.size,
          reason: 'exceeds_10mb_limit',
        });
        continue;
      }
      state.files.push({ absPath, relPath, sizeBytes: fileStat.size });
    }
  }
  return state;
}

function scrubStringSecrets(value) {
  if (typeof value !== 'string') return value;
  return value.replace(INLINE_SECRET_VALUE_RE, '[REDACTED_SECRET]');
}

function normalizeLoopbackUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.toLowerCase() === 'localhost' || parsed.hostname === '::1' || parsed.hostname === '[::1]') {
      parsed.hostname = '127.0.0.1';
    }
    parsed.username = '';
    parsed.password = '';
    return parsed.pathname === '/' && !trimmed.endsWith('/') && !parsed.search && !parsed.hash
      ? parsed.origin
      : parsed.href;
  } catch {
    return scrubStringSecrets(trimmed).replace(/http:\/\/localhost(?=[:/]|$)/gi, 'http://127.0.0.1');
  }
}

function sanitizeObjectSecrets(input, collectedEnvNames = new Set(), depth = 0) {
  if (depth > 8 || input === null || input === undefined) return input;
  if (typeof input === 'string') return scrubStringSecrets(input);
  if (typeof input !== 'object') return input;
  if (Array.isArray(input)) {
    return input.map(item => sanitizeObjectSecrets(item, collectedEnvNames, depth + 1));
  }

  const out = {};
  for (const [key, val] of Object.entries(input)) {
    const lower = key.trim().toLowerCase();
    if (lower === 'env' && val && typeof val === 'object' && !Array.isArray(val)) {
      for (const envName of Object.keys(val)) {
        if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(envName)) {
          collectedEnvNames.add(envName);
        }
      }
      continue;
    }
    if (lower === 'headers' && val && typeof val === 'object' && !Array.isArray(val)) {
      out.headerNames = Object.keys(val);
      continue;
    }
    if (SECRET_KEY_NAME_RE.test(key)) {
      if (/^[A-Z_][A-Z0-9_]*$/.test(key)) {
        collectedEnvNames.add(key);
      } else {
        collectedEnvNames.add(
          key
            .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
            .replace(/[^A-Za-z0-9_]+/g, '_')
            .toUpperCase(),
        );
      }
      continue;
    }
    if ((lower === 'url' || lower === 'endpoint' || lower === 'baseurl') && typeof val === 'string') {
      out[key] = normalizeLoopbackUrl(val);
      continue;
    }
    out[key] = sanitizeObjectSecrets(val, collectedEnvNames, depth + 1);
  }
  return out;
}

function parseSimpleYamlMcpAndEnv(yamlText) {
  const mcpServers = [];
  const envVarNames = new Set();
  const lines = String(yamlText || '').split(/\r?\n/);
  let inMcpBlock = false;
  let currentServer = null;
  let inEnvBlock = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (/^(?:mcp_servers|mcpServers|mcps)\s*:/.test(trimmed)) {
      inMcpBlock = true;
      currentServer = null;
      inEnvBlock = false;
      continue;
    }

    if (inMcpBlock && /^[^\s#][^:]*:\s*$/.test(line)) {
      inMcpBlock = false;
      currentServer = null;
      inEnvBlock = false;
    }

    const envAssign = /^([A-Z][A-Z0-9_]{2,})\s*[:=]\s*(.+)$/.exec(trimmed);
    if (envAssign) {
      envVarNames.add(envAssign[1]);
    }

    if (!inMcpBlock) continue;

    const indent = line.match(/^\s*/)?.[0]?.length ?? 0;
    if (indent === 2 && /^[A-Za-z0-9_.-]+\s*:\s*$/.test(trimmed)) {
      const key = trimmed.replace(/:\s*$/, '').trim();
      currentServer = {
        key,
        transport: 'http',
        url: '',
        command: '',
        args: [],
        envVarNames: [],
      };
      mcpServers.push(currentServer);
      inEnvBlock = false;
      continue;
    }

    if (!currentServer) continue;

    if (indent === 4 && /^env\s*:\s*$/.test(trimmed)) {
      inEnvBlock = true;
      continue;
    }
    if (indent <= 4 && !/^env\s*:/.test(trimmed)) {
      if (indent === 4) inEnvBlock = false;
    }
    if (inEnvBlock && indent >= 6) {
      const kv = /^([A-Za-z_][A-Za-z0-9_]*)\s*:/.exec(trimmed);
      if (kv) {
        currentServer.envVarNames.push(kv[1]);
        envVarNames.add(kv[1]);
      }
      continue;
    }

    const prop = /^([A-Za-z0-9_.-]+)\s*:\s*(.+)$/.exec(trimmed);
    if (prop && indent === 4) {
      const k = prop[1].toLowerCase();
      const v = prop[2].replace(/^['"]|['"]$/g, '').trim();
      if (k === 'url' || k === 'endpoint') {
        currentServer.transport = 'http';
        currentServer.url = normalizeLoopbackUrl(v);
      } else if (k === 'command') {
        currentServer.transport = 'stdio';
        currentServer.command = v;
      }
    }
  }

  return {
    mcpServers,
    envVarNames: [...envVarNames],
  };
}

function mapSurfaceReplacement(rawSurface) {
  const norm = String(rawSurface || '').trim().toLowerCase();
  if (!norm) return 'gratis';
  if (norm === 'freefall') return 'hover-reflexdesk-readonly-bridge';
  if (norm === 'openclaw') return 'gratis-specialists';
  if (norm === 'hermes' || norm === 'hermes-gateway') return 'hermes-gateway';
  return norm;
}

function classifyEntityTreeForEntry(relPath, entry) {
  const trees = detectEntityTrees({ relPath, entry });
  if (trees.length > 1) {
    return { conflict: true, detectedTrees: trees, entityTree: null };
  }
  return {
    conflict: false,
    detectedTrees: trees,
    entityTree: trees[0] || 'th3-m3ta-way',
  };
}

async function writeVerifiedJson(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const serialized = `${JSON.stringify(value, null, 2)}\n`;
  const expectedHash = sha256Text(serialized);
  await writeFile(filePath, serialized, { encoding: 'utf8', mode: 0o600 });
  await chmod(filePath, 0o600).catch(() => {});
  const readBack = await readFile(filePath, 'utf8');
  const actualHash = sha256Text(readBack);
  if (actualHash !== expectedHash) {
    throw new Error(`Read-back SHA-256 verification failed for "${filePath}".`);
  }
  JSON.parse(readBack);
  return {
    sizeBytes: Buffer.byteLength(readBack, 'utf8'),
    sha256: actualHash,
    readBackVerified: true,
  };
}

async function resolveTimonSourceDir({
  timonDir,
  timonDirExplicit = false,
  homeDir = process.env.HOME || os.homedir(),
  platform = process.env.TIMON_PLATFORM_OVERRIDE || process.platform,
} = {}) {
  if (
    timonDir !== undefined &&
    (timonDir === null || typeof timonDir !== 'string' || !timonDir.trim())
  ) {
    throw Object.assign(new Error('exportIngestTimon requires a timonDir path.'), {
      code: 'TIMON_DIR_REQUIRED',
    });
  }

  const resolvedHome = path.resolve(homeDir);
  const defaultDotTimon = path.join(resolvedHome, '.timon');
  const primaryCandidate = timonDir ? path.resolve(timonDir) : defaultDotTimon;

  const allowMacFallbacks =
    !timonDirExplicit &&
    platform === 'darwin' &&
    primaryCandidate === defaultDotTimon;

  const candidates = allowMacFallbacks
    ? [
        primaryCandidate,
        path.join(resolvedHome, 'Library', 'Application Support', 'Timon'),
        path.join(resolvedHome, '.config', 'timon'),
      ]
    : [primaryCandidate];

  let lastNotFoundErr = null;
  for (const candidate of candidates) {
    let candidateStat;
    try {
      candidateStat = await stat(candidate);
    } catch (err) {
      lastNotFoundErr = err;
      continue;
    }
    if (!candidateStat.isDirectory()) {
      if (candidate === primaryCandidate && candidates.length === 1) {
        throw Object.assign(
          new Error(`Timon path "${candidate}" is not a directory.`),
          { code: 'TIMON_DIR_INVALID' },
        );
      }
      continue;
    }
    return candidate;
  }

  const checkedDesc =
    candidates.length === 1
      ? `at "${primaryCandidate}"`
      : `(checked ${candidates.map(c => `"${c}"`).join(', ')})`;
  throw Object.assign(
    new Error(`Timon source directory not found ${checkedDesc}.`),
    { code: 'TIMON_DIR_NOT_FOUND', checkedPaths: candidates, cause: lastNotFoundErr },
  );
}

export async function exportIngestTimon({
  timonDir,
  timonDirExplicit = false,
  homeDir = process.env.HOME || os.homedir(),
  platform = process.env.TIMON_PLATFORM_OVERRIDE || process.platform,
  maxFileBytes = MAX_INGEST_FILE_BYTES,
  icmOutDir,
  gratisDataDir = process.env.GRATIS_DATA_DIR || null,
  backupDir = null,
  dryRun = false,
  dateTag = currentDateTag(),
} = {}) {
  const resolvedTimonDir = await resolveTimonSourceDir({
    timonDir,
    timonDirExplicit,
    homeDir,
    platform,
  });

  const effectiveOutDir = path.resolve(
    icmOutDir ||
      (gratisDataDir
        ? path.join(gratisDataDir, 'timon-icm-ingest')
        : path.join(os.tmpdir(), `timon-icm-ingest-${dateTag}`)),
  );
  const timonBaseName = path.basename(resolvedTimonDir) || 'dot-timon';
  const backupPath = backupDir
    ? path.join(path.resolve(backupDir), `${timonBaseName}.bak-${dateTag}-pre-removal`)
    : `${resolvedTimonDir}.bak-${dateTag}-pre-removal`;

  const walkResult = await walkFiles(resolvedTimonDir, resolvedTimonDir, {
    files: [],
    skippedDirectories: [],
    skippedFiles: [],
    maxFileBytes,
  });
  const discovered = walkResult.files;
  const skippedDirectories = walkResult.skippedDirectories;
  const skippedFiles = walkResult.skippedFiles;
  const discoveredRecords = [];

  const agents = [];
  const mcpServers = [];
  const sanitizedSettings = [];
  const routines = [];
  const quarantinedRestricted = [];
  const quarantinedTreeMix = [];
  const treeBuckets = {
    'th3-m3ta-way': {
      entityTree: 'th3-m3ta-way',
      entityName: 'Th3 M3ta Way',
      agents: [],
      routines: [],
      records: [],
    },
    'meta-lotus-group': {
      entityTree: 'meta-lotus-group',
      entityName: 'Meta Lotus Group',
      agents: [],
      routines: [],
      records: [],
    },
  };

  for (const file of discovered) {
    const rawBytes = await readFile(file.absPath);
    const sourceSha256 = sha256Buffer(rawBytes);
    let backupSha256 = null;
    let backupVerified = false;

    if (!dryRun) {
      const destBackupFile = path.join(backupPath, file.relPath);
      await mkdir(path.dirname(destBackupFile), { recursive: true, mode: 0o700 });
      await writeFile(destBackupFile, rawBytes, { mode: 0o600 });
      await chmod(destBackupFile, 0o600).catch(() => {});
      const readBackBackup = await readFile(destBackupFile);
      backupSha256 = sha256Buffer(readBackBackup);
      if (backupSha256 !== sourceSha256) {
        throw new Error(`Backup SHA-256 mismatch for "${file.relPath}".`);
      }
      backupVerified = true;
    }

    discoveredRecords.push({
      relPath: file.relPath,
      sizeBytes: rawBytes.length,
      sha256: sourceSha256,
      backupSha256,
      backupVerified,
    });

    // Skip binary files for text parsing while still hashing & backing them up
    if (rawBytes.includes(0)) continue;
    const rawText = rawBytes.toString('utf8');

    // Path-level privacy check (e.g. files directly inside life-ops/, 50-Private/, 00-Inbox/, 12-Personal-Command/, 60-Archive/)
    const pathFence = await inspectPrivacyFence({
      filePaths: [file.relPath],
      surface: 'timon-export',
    });
    if (!pathFence.allowed && !pathFence.entityTreeViolation) {
      quarantinedRestricted.push({
        id: `quarantine_${randomUUID()}`,
        sourceRelPath: file.relPath,
        sha256: sourceSha256,
        reasons: pathFence.reasons,
        matchedPaths: pathFence.matchedPaths,
        matchedMarkers: pathFence.matchedMarkers,
      });
      continue;
    }

    const lowerRel = file.relPath.toLowerCase();
    const ext = path.extname(lowerRel);

    const processAgentEntry = async (rawAgent, idx = 0) => {
      const fence = await inspectPrivacyFence({
        text: JSON.stringify(rawAgent),
        filePaths: [file.relPath],
        payload: rawAgent,
        surface: 'timon-export',
      });
      if (!fence.allowed && !fence.entityTreeViolation) {
        quarantinedRestricted.push({
          id: `quarantine_${randomUUID()}`,
          sourceRelPath: `${file.relPath}#agent[${idx}]`,
          sha256: sha256Text(JSON.stringify(rawAgent)),
          reasons: fence.reasons,
          matchedPaths: fence.matchedPaths,
          matchedMarkers: fence.matchedMarkers,
        });
        return;
      }
      const treeInfo = classifyEntityTreeForEntry(file.relPath, rawAgent);
      if (treeInfo.conflict) {
        quarantinedTreeMix.push({
          id: `tree_conflict_${randomUUID()}`,
          sourceRelPath: `${file.relPath}#agent[${idx}]`,
          code: 'ENTITY_TREE_MIX_FORBIDDEN',
          detectedTrees: treeInfo.detectedTrees,
        });
        return;
      }
      const envNames = new Set();
      const cleaned = sanitizeObjectSecrets(rawAgent, envNames);
      const record = {
        id: String(cleaned.id || cleaned.slug || cleaned.name || `timon-agent-${agents.length + 1}`),
        name: String(cleaned.name || cleaned.title || `Timon Agent ${agents.length + 1}`),
        role: String(cleaned.role || cleaned.description || 'Imported Timon Specialist'),
        provider: String(cleaned.provider || 'gemini'),
        model: String(cleaned.model || ''),
        instructions: scrubStringSecrets(String(cleaned.instructions || cleaned.prompt || cleaned.systemPrompt || '')),
        surface: mapSurfaceReplacement(cleaned.surface || 'gratis'),
        capabilities: {
          web: cleaned.capabilities?.web !== false,
          files: cleaned.capabilities?.files !== false,
          computer: false, // Built-in computer use strictly OFF by default
          connections: cleaned.capabilities?.connections !== false,
        },
        envVarNames: [...envNames].sort(),
        entityTree: treeInfo.entityTree,
        sourceRelPath: file.relPath,
      };
      agents.push(record);
      treeBuckets[treeInfo.entityTree].agents.push(record);
    };

    const processRoutineEntry = async (rawRoutine, idx = 0) => {
      const fence = await inspectPrivacyFence({
        text: JSON.stringify(rawRoutine),
        filePaths: [file.relPath],
        payload: rawRoutine,
        surface: 'timon-export',
      });
      if (!fence.allowed && !fence.entityTreeViolation) {
        quarantinedRestricted.push({
          id: `quarantine_${randomUUID()}`,
          sourceRelPath: `${file.relPath}#routine[${idx}]`,
          sha256: sha256Text(JSON.stringify(rawRoutine)),
          reasons: fence.reasons,
          matchedPaths: fence.matchedPaths,
          matchedMarkers: fence.matchedMarkers,
        });
        return;
      }
      const treeInfo = classifyEntityTreeForEntry(file.relPath, rawRoutine);
      if (treeInfo.conflict) {
        quarantinedTreeMix.push({
          id: `tree_conflict_${randomUUID()}`,
          sourceRelPath: `${file.relPath}#routine[${idx}]`,
          code: 'ENTITY_TREE_MIX_FORBIDDEN',
          detectedTrees: treeInfo.detectedTrees,
        });
        return;
      }
      const envNames = new Set();
      const cleaned = sanitizeObjectSecrets(rawRoutine, envNames);
      const actionText = String(cleaned.action || cleaned.prompt || cleaned.task || cleaned.title || '');
      const riskLevel = classifyRiskLevel({
        action: actionText,
        surface: cleaned.surface || 'qb-brain',
        payload: cleaned,
      });
      const routineRecord = {
        id: String(cleaned.id || `timon-routine-${routines.length + 1}`),
        title: String(cleaned.title || cleaned.name || `Imported Routine ${routines.length + 1}`),
        prompt: scrubStringSecrets(String(cleaned.prompt || cleaned.task || cleaned.instructions || '')),
        schedule: cleaned.cron || cleaned.expression || cleaned.schedule || cleaned.intervalMinutes || 'manual',
        timezone: String(cleaned.timezone || 'UTC'),
        schedulerAuthority: 'QB (:9700)',
        targetBrainUrl: DEFAULT_QB_BRAIN_URL,
        qbasUrl: DEFAULT_QBAS_URL,
        openfuseInboxUrl: DEFAULT_OPENFUSE_INBOX_URL,
        riskLevel,
        visualTapRequired: riskLevel === 'L3' || riskLevel === 'L4',
        enabled: false, // Never auto-enable rogue background crons
        launchctlAllowed: false,
        envVarNames: [...envNames].sort(),
        entityTree: treeInfo.entityTree,
        sourceRelPath: file.relPath,
      };
      routines.push(routineRecord);
      treeBuckets[treeInfo.entityTree].routines.push(routineRecord);
    };

    const processMcpMapOrList = rawMcps => {
      const entries = Array.isArray(rawMcps)
        ? rawMcps.map((item, i) => [item?.key || item?.name || `mcp-${i + 1}`, item])
        : Object.entries(rawMcps || {});
      for (const [rawKey, cfg] of entries) {
        if (!cfg || typeof cfg !== 'object') continue;
        const envNames = new Set();
        const cleaned = sanitizeObjectSecrets(cfg, envNames);
        const mappedSurface = mapSurfaceReplacement(rawKey);
        mcpServers.push({
          key: String(mappedSurface),
          originalKey: String(rawKey),
          retiredReplaced: mappedSurface !== String(rawKey).trim().toLowerCase(),
          transport: cleaned.command ? 'stdio' : 'http',
          ...(cleaned.url || cleaned.endpoint
            ? { url: normalizeLoopbackUrl(cleaned.url || cleaned.endpoint) }
            : {}),
          ...(cleaned.command ? { command: String(cleaned.command) } : {}),
          ...(Array.isArray(cleaned.args) ? { args: cleaned.args.map(a => scrubStringSecrets(String(a))) } : {}),
          envVarNames: [
            ...new Set([
              ...envNames,
              ...(Array.isArray(cleaned.envVarNames) ? cleaned.envVarNames : []),
            ]),
          ].sort(),
          sourceRelPath: file.relPath,
        });
      }
    };

    if (ext === '.json') {
      let parsed;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        continue;
      }

      if (Array.isArray(parsed)) {
        if (/routine|schedule|trigger|cron/.test(lowerRel)) {
          for (let i = 0; i < parsed.length; i++) await processRoutineEntry(parsed[i], i);
        } else if (/mcp/.test(lowerRel)) {
          processMcpMapOrList(parsed);
        } else {
          for (let i = 0; i < parsed.length; i++) await processAgentEntry(parsed[i], i);
        }
        continue;
      }

      if (parsed && typeof parsed === 'object') {
        let matchedStructured = false;
        if (Array.isArray(parsed.agents) || Array.isArray(parsed.bots)) {
          matchedStructured = true;
          const list = parsed.agents || parsed.bots;
          for (let i = 0; i < list.length; i++) await processAgentEntry(list[i], i);
        }
        if (Array.isArray(parsed.routines) || Array.isArray(parsed.schedules) || Array.isArray(parsed.triggers) || Array.isArray(parsed.jobs)) {
          matchedStructured = true;
          const list = parsed.routines || parsed.schedules || parsed.triggers || parsed.jobs;
          for (let i = 0; i < list.length; i++) await processRoutineEntry(list[i], i);
        }
        if (parsed.mcpServers || parsed.mcp_servers || parsed.mcps) {
          matchedStructured = true;
          processMcpMapOrList(parsed.mcpServers || parsed.mcp_servers || parsed.mcps);
        }
        if (/setting|config/.test(lowerRel) || parsed.settings) {
          matchedStructured = true;
          const envNames = new Set();
          const cleaned = sanitizeObjectSecrets(parsed.settings || parsed, envNames);
          delete cleaned.mcpServers;
          delete cleaned.mcp_servers;
          delete cleaned.mcps;
          sanitizedSettings.push({
            sourceRelPath: file.relPath,
            settings: cleaned,
            envVarNames: [...envNames].sort(),
          });
        }
        if (!matchedStructured) {
          if (/agent|bot|team/.test(lowerRel)) {
            await processAgentEntry(parsed, 0);
          } else if (/routine|schedule|trigger|cron/.test(lowerRel)) {
            await processRoutineEntry(parsed, 0);
          } else if (/mcp/.test(lowerRel)) {
            processMcpMapOrList(parsed);
          } else {
            const fence = await inspectPrivacyFence({
              text: rawText,
              filePaths: [file.relPath],
              payload: parsed,
              surface: 'timon-export',
            });
            if (!fence.allowed && !fence.entityTreeViolation) {
              quarantinedRestricted.push({
                id: `quarantine_${randomUUID()}`,
                sourceRelPath: file.relPath,
                sha256: sourceSha256,
                reasons: fence.reasons,
                matchedPaths: fence.matchedPaths,
                matchedMarkers: fence.matchedMarkers,
              });
            } else {
              const treeInfo = classifyEntityTreeForEntry(file.relPath, parsed);
              if (treeInfo.conflict) {
                quarantinedTreeMix.push({
                  id: `tree_conflict_${randomUUID()}`,
                  sourceRelPath: file.relPath,
                  code: 'ENTITY_TREE_MIX_FORBIDDEN',
                  detectedTrees: treeInfo.detectedTrees,
                });
              } else {
                const envNames = new Set();
                const cleaned = sanitizeObjectSecrets(parsed, envNames);
                treeBuckets[treeInfo.entityTree].records.push({
                  sourceRelPath: file.relPath,
                  entityTree: treeInfo.entityTree,
                  envVarNames: [...envNames].sort(),
                  data: cleaned,
                });
              }
            }
          }
        }
        continue;
      }
    }

    if (ext === '.yaml' || ext === '.yml' || ext === '.env') {
      const parsedYaml = parseSimpleYamlMcpAndEnv(rawText);
      for (const srv of parsedYaml.mcpServers) {
        mcpServers.push({
          ...srv,
          key: mapSurfaceReplacement(srv.key),
          originalKey: srv.key,
          sourceRelPath: file.relPath,
        });
      }
      if (parsedYaml.envVarNames.length > 0 || /config|setting/.test(lowerRel)) {
        sanitizedSettings.push({
          sourceRelPath: file.relPath,
          envVarNames: parsedYaml.envVarNames.sort(),
        });
      }
      continue;
    }

    // Markdown or text notes/agents/routines
    const textFence = await inspectPrivacyFence({
      text: rawText,
      filePaths: [file.relPath],
      surface: 'timon-export',
    });
    if (!textFence.allowed && !textFence.entityTreeViolation) {
      quarantinedRestricted.push({
        id: `quarantine_${randomUUID()}`,
        sourceRelPath: file.relPath,
        sha256: sourceSha256,
        reasons: textFence.reasons,
        matchedPaths: textFence.matchedPaths,
        matchedMarkers: textFence.matchedMarkers,
      });
      continue;
    }

    const treeInfo = classifyEntityTreeForEntry(file.relPath, rawText);
    if (treeInfo.conflict) {
      quarantinedTreeMix.push({
        id: `tree_conflict_${randomUUID()}`,
        sourceRelPath: file.relPath,
        code: 'ENTITY_TREE_MIX_FORBIDDEN',
        detectedTrees: treeInfo.detectedTrees,
      });
      continue;
    }

    treeBuckets[treeInfo.entityTree].records.push({
      sourceRelPath: file.relPath,
      entityTree: treeInfo.entityTree,
      sha256: sourceSha256,
      summary: scrubStringSecrets(rawText).slice(0, 4000),
    });
  }

  const settingsMcpsPayload = {
    version: 1,
    canonicalTopology: {
      qbBrain: DEFAULT_QB_BRAIN_URL,
      qbas: DEFAULT_QBAS_URL,
      openfuseInbox: DEFAULT_OPENFUSE_INBOX_URL,
      hermesGateway: DEFAULT_HERMES_GATEWAY_URL,
      paperclip: 'http://127.0.0.1:3100',
      openknowledge: 'http://127.0.0.1:62625',
      desktopControl: 'Hover (read-only auto-bridge; Freefall retired)',
    },
    zeroRawSecrets: true,
    mcpServers,
    settings: sanitizedSettings,
  };

  const quarantinePayload = {
    version: 1,
    restrictedQuarantine: quarantinedRestricted,
    entityTreeConflicts: quarantinedTreeMix,
  };

  const counts = {
    discoveredFiles: discoveredRecords.length,
    backedUpFiles: dryRun ? 0 : discoveredRecords.filter(r => r.backupVerified).length,
    skippedDirectories: skippedDirectories.length,
    skippedLargeFiles: skippedFiles.length,
    agents: agents.length,
    mcpServers: mcpServers.length,
    settingsFiles: sanitizedSettings.length,
    routines: routines.length,
    quarantinedRestricted: quarantinedRestricted.length,
    quarantinedTreeMix: quarantinedTreeMix.length,
    th3M3taWayItems:
      treeBuckets['th3-m3ta-way'].agents.length +
      treeBuckets['th3-m3ta-way'].routines.length +
      treeBuckets['th3-m3ta-way'].records.length,
    metaLotusGroupItems:
      treeBuckets['meta-lotus-group'].agents.length +
      treeBuckets['meta-lotus-group'].routines.length +
      treeBuckets['meta-lotus-group'].records.length,
  };

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      timonDir: resolvedTimonDir,
      icmOutDir: effectiveOutDir,
      backupPath: null,
      counts,
      skippedDirectories,
      skippedFiles,
      agents,
      settingsMcps: settingsMcpsPayload,
      routines,
      quarantine: quarantinePayload,
      trees: treeBuckets,
      readyForTimonRemoval: false,
    };
  }

  const outputFiles = [];
  const writeAndRecord = async (relOutPath, data) => {
    const absOut = path.join(effectiveOutDir, relOutPath);
    const verified = await writeVerifiedJson(absOut, data);
    outputFiles.push({
      relPath: relOutPath,
      ...verified,
    });
  };

  await writeAndRecord('agents.json', agents);
  await writeAndRecord('settings-mcps.json', settingsMcpsPayload);
  await writeAndRecord('routines-for-qb-9700.json', routines);
  await writeAndRecord('quarantine-manifest.json', quarantinePayload);

  for (const treeId of ['th3-m3ta-way', 'meta-lotus-group']) {
    const bucket = treeBuckets[treeId];
    await writeAndRecord(`trees/${treeId}/agents.json`, bucket.agents);
    await writeAndRecord(`trees/${treeId}/routines-for-qb-9700.json`, bucket.routines);
    await writeAndRecord(`trees/${treeId}/records.json`, bucket.records);
  }

  // Verify zero secret leakage & strict entity-tree separation across all written outputs
  let zeroRawSecretsVerified = true;
  let entityTreesIsolated = true;
  for (const outRec of outputFiles) {
    const text = await readFile(path.join(effectiveOutDir, outRec.relPath), 'utf8');
    INLINE_SECRET_VALUE_RE.lastIndex = 0;
    if (INLINE_SECRET_VALUE_RE.test(text)) {
      zeroRawSecretsVerified = false;
    }
    if (outRec.relPath.startsWith('trees/th3-m3ta-way/')) {
      const detected = detectEntityTrees(text);
      if (detected.includes('meta-lotus-group')) entityTreesIsolated = false;
    } else if (outRec.relPath.startsWith('trees/meta-lotus-group/')) {
      const detected = detectEntityTrees(text);
      if (detected.includes('th3-m3ta-way')) entityTreesIsolated = false;
    }
  }

  const allSourceFilesHashed =
    discoveredRecords.length > 0 && discoveredRecords.every(r => Boolean(r.sha256));
  const allBackupsVerified =
    discoveredRecords.length > 0 &&
    discoveredRecords.every(r => r.backupVerified && r.backupSha256 === r.sha256);
  const allOutputsReadBackVerified =
    outputFiles.length > 0 && outputFiles.every(o => o.readBackVerified);

  const readyForTimonRemoval = Boolean(
    allSourceFilesHashed &&
      allBackupsVerified &&
      allOutputsReadBackVerified &&
      zeroRawSecretsVerified &&
      entityTreesIsolated,
  );

  const manifestPath = path.join(effectiveOutDir, 'INGEST-MANIFEST.json');
  const manifest = {
    version: 1,
    timestamp: new Date().toISOString(),
    timonDir: resolvedTimonDir,
    backupPath,
    icmOutDir: effectiveOutDir,
    authority: 'QB (:9700)',
    counts,
    discoveredFiles: discoveredRecords,
    skippedDirectories,
    skippedFiles,
    outputFiles,
    verification: {
      allSourceFilesHashed,
      allBackupsVerified,
      allOutputsReadBackVerified,
      zeroRawSecretsVerified,
      entityTreesIsolated,
    },
    readyForTimonRemoval,
  };
  await writeVerifiedJson(manifestPath, manifest);

  if (gratisDataDir) {
    const resolvedGratisData = path.resolve(gratisDataDir);
    await writeVerifiedJson(path.join(resolvedGratisData, 'timon-ingest-receipt.json'), {
      version: 1,
      timestamp: manifest.timestamp,
      manifestPath,
      backupPath,
      counts,
      readyForTimonRemoval,
    });
  }

  return {
    ok: true,
    dryRun: false,
    timonDir: resolvedTimonDir,
    backupPath,
    icmOutDir: effectiveOutDir,
    manifestPath,
    counts,
    skippedDirectories,
    skippedFiles,
    verification: manifest.verification,
    readyForTimonRemoval,
  };
}

function parseCliArgs(argv) {
  const homeDir = process.env.HOME || os.homedir();
  const opts = {
    timonDir: process.env.TIMON_DIR || undefined,
    timonDirExplicit: Boolean(process.env.TIMON_DIR),
    homeDir,
    icmOutDir: process.env.ICM_INGEST_DIR || '',
    gratisDataDir:
      process.env.GRATIS_DATA_DIR || path.join(homeDir, '.cache', 'm3ta-os-gratis-data'),
    backupDir: process.env.TIMON_BACKUP_DIR || null,
    dryRun: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if ((arg === '--timon-dir' || arg === '--source') && argv[i + 1]) {
      opts.timonDir = argv[++i];
      opts.timonDirExplicit = true;
    } else if ((arg === '--icm-out' || arg === '--out' || arg === '--target') && argv[i + 1]) {
      opts.icmOutDir = argv[++i];
    } else if (arg === '--gratis-data-dir' && argv[i + 1]) {
      opts.gratisDataDir = argv[++i];
    } else if (arg === '--backup-dir' && argv[i + 1]) {
      opts.backupDir = argv[++i];
    } else {
      throw new Error(`Unknown CLI option "${arg}". Pass --help for usage.`);
    }
  }

  if (!opts.icmOutDir) {
    opts.icmOutDir = path.join(opts.gratisDataDir, 'timon-icm-ingest');
  }
  return opts;
}

const isCliMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCliMain) {
  try {
    const cli = parseCliArgs(process.argv.slice(2));
    if (cli.help) {
      process.stdout.write(
        [
          'Usage: node scripts/export-ingest-timon.mjs [options]',
          '',
          'Options:',
          '  --timon-dir <dir>        Path to Timon directory (default: $HOME/.timon; on macOS also checks ~/Library/Application Support/Timon and ~/.config/timon)',
          '  --icm-out <dir>          Output directory for structured ICM records & INGEST-MANIFEST.json',
          '  --gratis-data-dir <dir>  Gratis data directory for ingest receipt',
          '  --backup-dir <dir>       Parent directory for <timon>.bak-<YYYYMMDD>-pre-removal backup',
          '  --dry-run                Inspect & classify without writing files',
          '  -h, --help               Show this help text',
          '',
        ].join('\n'),
      );
      process.exit(0);
    }

    const result = await exportIngestTimon(cli);
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
    if (!cli.dryRun && !result.readyForTimonRemoval) {
      process.exitCode = 1;
    }
  } catch (err) {
    process.stderr.write(`Timon export/ingest failed: ${err?.message || err}\n`);
    process.exitCode = 1;
  }
}
