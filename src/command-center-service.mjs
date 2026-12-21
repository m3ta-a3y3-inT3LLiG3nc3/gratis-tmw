import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmod, mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import os from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { getClaudeStatus as defaultGetClaudeStatus } from './claude-backend.mjs';
import { getCodexStatus as defaultGetCodexStatus } from './codex-client.mjs';
import { getGeminiStatus as defaultGetGeminiStatus } from './gemini-client.mjs';
import { normalizeIcmLaneId } from './mcp-broker.mjs';
import {
  assertEntityTreeIsolation,
  assertPrivacyFence,
  EntityTreeIsolationError,
  normalizeEntityTreeId,
} from './privacy-fence.mjs';
import {
  DEFAULT_HERMES_GATEWAY_URL,
  DEFAULT_OPENFUSE_INBOX_URL,
  DEFAULT_QB_BRAIN_URL,
  DEFAULT_QBAS_URL,
  GENESIS_HASH,
} from './qbas-bridge.mjs';
import { validateTiming } from './schedules.mjs';
import { QBAI_APP_SKILL_CONTEXTS } from './qbai-app-intelligence.mjs';
import { buildQbaiConvergenceSnapshot } from './qbai-convergence.mjs';
import { buildWave2PresenceSnapshot } from './qbai-presence-notch.mjs';
import {
  QBAI_RELEASE_APPROVAL_CARDS,
  exportSharedToolRailSchemas,
} from './qbai-shared-rail-grader.mjs';
import { exportWillowStylePack } from './willow-styles.mjs';

const BYTES_PER_GB = 1024 ** 3;

export const COMMAND_CENTER_THEME = Object.freeze({
  id: 'liquid-glass',
  navy: '#001635',
  gold: '#C58E33',
  material: 'titanium',
});

export const COMMAND_CENTER_STANDING_HOLDS = Object.freeze([
  'revenue',
  'posting',
  'external_send',
  'orbit',
  'rerender',
]);

export const M5_MAX_RAM_PROFILE = Object.freeze({
  machineProfile: 'M5 Max · 48 GB Unified Memory',
  targetTotalGb: 48,
  modelCeilingGb: 38,
  minOsHeadroomGb: 10,
});

export const ICM_LANES = Object.freeze([
  Object.freeze({
    id: '00',
    code: '00-Inbox',
    number: 0,
    name: '00 · 00-Inbox & Raw Capture',
    restrictedSegments: Object.freeze(['00-Inbox', '01-Inbox']),
    restricted: true,
    cloudAllowed: false,
    sharedScopeAllowed: false,
    affineAllowed: false,
    description: 'Human-only raw inbox (00-Inbox / 01-Inbox); never routed to cloud models or shared scopes.',
  }),
  Object.freeze({
    id: '01',
    code: 'life-ops',
    number: 1,
    name: '01 · life-ops',
    restrictedSegments: Object.freeze(['life-ops']),
    restricted: true,
    cloudAllowed: false,
    sharedScopeAllowed: false,
    affineAllowed: false,
    description: 'Restricted life-ops lane; strictly local and human-only.',
  }),
  Object.freeze({
    id: '02',
    code: '12-Personal-Command',
    number: 2,
    name: '02 · 12-Personal-Command',
    restrictedSegments: Object.freeze(['12-Personal-Command']),
    restricted: true,
    cloudAllowed: false,
    sharedScopeAllowed: false,
    affineAllowed: false,
    description: 'Restricted 12-Personal-Command lane; never sent to cloud models or shared scopes.',
  }),
  Object.freeze({
    id: '03',
    code: '03-Research-Hub',
    number: 3,
    name: '03 · Research Hub & Knowledge Triad',
    restrictedSegments: Object.freeze([]),
    restricted: false,
    cloudAllowed: true,
    sharedScopeAllowed: true,
    affineAllowed: false,
    description: 'OpenKnowledge (:62625) read-only retrieval, Tana meeting context, and Notion staging.',
  }),
  Object.freeze({
    id: '04',
    code: '04-Engineering-Workhorse',
    number: 4,
    name: '04 · Engineering, T3 & Hermes Workhorse',
    restrictedSegments: Object.freeze([]),
    restricted: false,
    cloudAllowed: true,
    sharedScopeAllowed: true,
    affineAllowed: false,
    description: 'Hermes (:8642) active workhorse gateway, Forge T3 --worktree builds, and Sentinel 2nd-model audits.',
  }),
  Object.freeze({
    id: '05',
    code: '50-Private',
    number: 5,
    name: '05 · 50-Private & Daily Records',
    restrictedSegments: Object.freeze(['50-Private', '50-Records/Daily']),
    restricted: true,
    cloudAllowed: false,
    sharedScopeAllowed: false,
    affineAllowed: false,
    description: 'Restricted 50-Private & 50-Records/Daily records; zero cloud model or shared brain routing.',
  }),
  Object.freeze({
    id: '06',
    code: '60-Archive',
    number: 6,
    name: '06 · 60-Archive',
    restrictedSegments: Object.freeze(['60-Archive']),
    restricted: true,
    cloudAllowed: false,
    sharedScopeAllowed: false,
    affineAllowed: false,
    description: 'Restricted 60-Archive historical vault; excluded from cloud models and shared scopes.',
  }),
  Object.freeze({
    id: '07',
    code: '07-Partner-Staging',
    number: 7,
    name: '07 · Narrative, Partner & Growth Staging',
    restrictedSegments: Object.freeze([]),
    restricted: false,
    cloudAllowed: true,
    sharedScopeAllowed: true,
    affineAllowed: false,
    description: 'Draft-only narrative and partner staging governed by QBAS standing holds.',
  }),
  Object.freeze({
    id: '08',
    code: '08-AFFiNE-Studio',
    number: 8,
    name: '08 · Visual Canvas (AFFiNE)',
    restrictedSegments: Object.freeze([]),
    restricted: false,
    cloudAllowed: true,
    sharedScopeAllowed: true,
    affineAllowed: true,
    description: 'Sole ICM lane authorized for AFFiNE spatial canvas and board operations.',
  }),
]);

export const ENTITY_TREES = Object.freeze([
  Object.freeze({ id: 'th3-m3ta-way', name: 'Th3 M3ta Way' }),
  Object.freeze({ id: 'meta-lotus-group', name: 'Meta Lotus Group' }),
]);

const VALID_LANE_IDS = new Set(ICM_LANES.map(l => l.id));

async function atomicWriteJsonSecure(filePath, data) {
  const dir = dirname(filePath);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tmpPath = `${filePath}.${randomUUID()}.tmp`;
  let handle = null;
  try {
    handle = await open(tmpPath, 'wx', 0o600);
    await handle.writeFile(`${JSON.stringify(data, null, 2)}\n`, 'utf8');
    await handle.sync();
    await handle.close();
    handle = null;
    await rename(tmpPath, filePath);
    await chmod(filePath, 0o600).catch(() => {});
  } finally {
    if (handle) await handle.close().catch(() => {});
    await unlink(tmpPath).catch(() => {});
  }
}

const execFileAsync = promisify(execFile);

async function defaultRunVmStat(vmStatPath = '/usr/bin/vm_stat') {
  const { stdout } = await execFileAsync(vmStatPath, [], {
    encoding: 'utf8',
    timeout: 1500,
    maxBuffer: 256 * 1024,
  });
  return stdout;
}

export function parseDarwinVmStatAvailableBytes(vmStatText, totalBytes = Infinity) {
  if (typeof vmStatText !== 'string' || !vmStatText.trim()) return null;
  const pageSizeMatch = /page size of\s+(\d+)\s+bytes/i.exec(vmStatText);
  if (!pageSizeMatch) return null;
  const pageSize = Number(pageSizeMatch[1]);
  if (!Number.isFinite(pageSize) || pageSize <= 0) return null;

  const pagesByKind = {
    free: 0,
    inactive: 0,
    speculative: 0,
    purgeable: 0,
  };
  const matchedKinds = new Set();
  for (const line of vmStatText.split(/\r?\n/)) {
    const match = /^\s*Pages\s+(free|inactive|speculative|purgeable)\s*:\s*(\d+)/i.exec(line);
    if (match) {
      const kind = match[1].toLowerCase();
      const count = Number(match[2]);
      if (Number.isFinite(count) && count >= 0) {
        pagesByKind[kind] = count;
        matchedKinds.add(kind);
      }
    }
  }
  if (!matchedKinds.has('free')) return null;

  const availableBytes =
    (pagesByKind.free +
      pagesByKind.inactive +
      pagesByKind.speculative +
      pagesByKind.purgeable) *
    pageSize;
  if (!Number.isFinite(availableBytes) || availableBytes < 0) return null;
  return Number.isFinite(totalBytes) && totalBytes > 0
    ? Math.min(totalBytes, availableBytes)
    : availableBytes;
}

export async function defaultHostMemoryProbe({
  platform = process.platform,
  totalmem = () => os.totalmem(),
  freemem = () => os.freemem(),
  runVmStat = defaultRunVmStat,
} = {}) {
  const totalBytes = totalmem();
  const rawFreeBytes = freemem();
  if (platform === 'darwin') {
    try {
      const vmStatOutput = await runVmStat();
      const availableBytes = parseDarwinVmStatAvailableBytes(vmStatOutput, totalBytes);
      if (availableBytes !== null) {
        return {
          totalBytes,
          freeBytes: availableBytes,
          rawFreeBytes,
          source: 'vm_stat',
        };
      }
    } catch {
      // Fall back to os.freemem() when /usr/bin/vm_stat is unavailable or fails
    }
  }
  return {
    totalBytes,
    freeBytes: rawFreeBytes,
    rawFreeBytes,
    source: 'os.freemem',
  };
}

export function evaluateRamGuard({ totalBytes, freeBytes, rawFreeBytes, source } = {}) {
  const safeTotal = Math.max(1, Number(totalBytes) || 0);
  const safeFree = Math.max(0, Math.min(safeTotal, Number(freeBytes) || 0));
  const hostUsedBytes = Math.max(0, safeTotal - safeFree);

  const hostTotalGb = Number((safeTotal / BYTES_PER_GB).toFixed(2));
  const hostUsedGb = Number((hostUsedBytes / BYTES_PER_GB).toFixed(2));
  const hostFreeGb = Number((safeFree / BYTES_PER_GB).toFixed(2));

  const modelCeilingBytes = M5_MAX_RAM_PROFILE.modelCeilingGb * BYTES_PER_GB;
  const minOsHeadroomBytes = M5_MAX_RAM_PROFILE.minOsHeadroomGb * BYTES_PER_GB;

  const isFull48GbClass = safeTotal >= 44 * BYTES_PER_GB;
  const effectiveCeilingBytes = isFull48GbClass
    ? modelCeilingBytes
    : Math.min(modelCeilingBytes, Math.floor(safeTotal * (38 / 48)));
  const effectiveMinFreeBytes = isFull48GbClass
    ? minOsHeadroomBytes
    : Math.floor(safeTotal * (10 / 48));

  const withinCeiling =
    hostUsedBytes <= effectiveCeilingBytes && safeFree >= effectiveMinFreeBytes;

  let status = 'ok';
  if (!withinCeiling) {
    status = 'critical';
  } else if (
    hostUsedBytes >= effectiveCeilingBytes * 0.9 ||
    safeFree <= effectiveMinFreeBytes * 1.2
  ) {
    status = 'warn';
  }

  return {
    ...M5_MAX_RAM_PROFILE,
    hostTotalBytes: safeTotal,
    hostUsedBytes,
    hostFreeBytes: safeFree,
    ...(Number.isFinite(rawFreeBytes)
      ? { hostRawFreeBytes: Math.max(0, Number(rawFreeBytes)) }
      : {}),
    ...(source ? { memorySource: source } : {}),
    hostTotalGb,
    hostUsedGb,
    hostFreeGb,
    usedPercent: Math.min(100, Math.round((hostUsedBytes / safeTotal) * 100)),
    ceilingPercent: Math.round(
      (M5_MAX_RAM_PROFILE.modelCeilingGb / M5_MAX_RAM_PROFILE.targetTotalGb) * 100,
    ),
    withinCeiling,
    status,
  };
}

export async function sampleRamGuard({
  memoryProbe,
  platform = process.platform,
  totalmem = () => os.totalmem(),
  freemem = () => os.freemem(),
  runVmStat = defaultRunVmStat,
} = {}) {
  const sample =
    typeof memoryProbe === 'function'
      ? await memoryProbe()
      : await defaultHostMemoryProbe({ platform, totalmem, freemem, runVmStat });
  return evaluateRamGuard(sample);
}

function coerceLaneSelection(rawLaneId) {
  if (typeof rawLaneId === 'string') {
    const byCode = ICM_LANES.find(
      l =>
        l.code.toLowerCase() === rawLaneId.trim().toLowerCase() ||
        l.restrictedSegments.some(s => s.toLowerCase() === rawLaneId.trim().toLowerCase()),
    );
    if (byCode) return byCode.id;
  }
  const normalized = normalizeIcmLaneId(rawLaneId);
  if (!VALID_LANE_IDS.has(normalized)) {
    throw Object.assign(
      new Error(`Invalid ICM lane "${String(rawLaneId)}". Expected lane "00" through "08".`),
      {
        code: 'INVALID_ICM_LANE',
        laneId: rawLaneId,
      },
    );
  }
  return normalized;
}

function coerceEntityTreeSelection(rawEntityTree) {
  if (rawEntityTree === undefined || rawEntityTree === null || String(rawEntityTree).trim() === '') {
    throw Object.assign(
      new Error('Entity tree is required ("th3-m3ta-way" or "meta-lotus-group").'),
      { code: 'INVALID_ENTITY_TREE' },
    );
  }
  // Reject any mixed string containing both trees before normalizing
  assertEntityTreeIsolation(String(rawEntityTree), { surface: 'command-center' });
  const normalized = normalizeEntityTreeId(rawEntityTree);
  if (!normalized) {
    throw Object.assign(
      new Error(
        `Invalid entity tree "${String(rawEntityTree)}". Expected "th3-m3ta-way" or "meta-lotus-group".`,
      ),
      {
        code: 'INVALID_ENTITY_TREE',
        entityTree: rawEntityTree,
      },
    );
  }
  return normalized;
}

export class CommandCenterService {
  constructor({
    directory,
    service = null,
    qbas = null,
    mcpBroker = null,
    schedules = null,
    getGeminiStatus = defaultGetGeminiStatus,
    getClaudeStatus = defaultGetClaudeStatus,
    getCodexStatus = defaultGetCodexStatus,
    fetchImpl = globalThis.fetch,
    memoryProbe = defaultHostMemoryProbe,
    initialLaneId = '03',
    initialEntityTree = 'th3-m3ta-way',
  } = {}) {
    this.directory = directory || null;
    this.contextPath = directory ? join(directory, 'command-center-context.json') : null;
    this.qbScheduleQueuePath = directory ? join(directory, 'qb-9700-schedule-proposals.json') : null;
    this.service = service;
    this.qbas = qbas;
    this.mcpBroker = mcpBroker;
    this.schedules = schedules;
    this.getGeminiStatus = getGeminiStatus;
    this.getClaudeStatus = getClaudeStatus;
    this.getCodexStatus = getCodexStatus;
    this.fetchImpl = fetchImpl;
    this.memoryProbe = memoryProbe;
    this.laneId = coerceLaneSelection(initialLaneId);
    this.entityTree = coerceEntityTreeSelection(initialEntityTree);
    this._loaded = false;
  }

  async init() {
    await this._ensureLoaded();
    return this;
  }

  async _ensureLoaded() {
    if (this._loaded) return;
    this._loaded = true;
    if (this.contextPath) {
      try {
        const raw = await readFile(this.contextPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.laneId !== undefined) {
            this.laneId = coerceLaneSelection(parsed.laneId);
          }
          if (parsed.entityTree !== undefined) {
            this.entityTree = coerceEntityTreeSelection(parsed.entityTree);
          }
        }
      } catch (err) {
        if (err?.code !== 'ENOENT') {
          // Keep clean defaults if saved file was unreadable, unless it's an isolation error
          if (err instanceof EntityTreeIsolationError) throw err;
        }
      }
    }
    this.mcpBroker?.setActiveContext?.({
      laneId: this.laneId,
      entityTree: this.entityTree,
    });
  }

  async _probeUrl(url, { timeoutMs = 300 } = {}) {
    if (typeof this.fetchImpl !== 'function') return false;
    try {
      const response = await this.fetchImpl(url, {
        method: 'GET',
        headers: { Accept: 'application/json, text/plain, */*' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      return Boolean(response && response.status < 500);
    } catch {
      return false;
    }
  }

  async _probeTopology(probeEndpoints) {
    if (!probeEndpoints) {
      return {
        qb9700: false,
        qbas8765: false,
        openfuse8797: false,
        hermes8642: false,
        paperclip3100: false,
        openknowledge62625: false,
        omlx8000: false,
      };
    }
    const omlxBase = (
      this.service?.state?.settings?.baseUrl || 'http://127.0.0.1:8000/v1'
    ).replace(/\/+$/, '');
    const [
      qb9700,
      qbas8765,
      openfuse8797,
      hermes8642,
      paperclip3100,
      openknowledge62625,
      omlx8000,
    ] = await Promise.all([
      this._probeUrl(`${DEFAULT_QB_BRAIN_URL}/health`),
      this._probeUrl(`${DEFAULT_QBAS_URL}/health`),
      this._probeUrl(`${DEFAULT_OPENFUSE_INBOX_URL}/health`),
      this._probeUrl(`${DEFAULT_HERMES_GATEWAY_URL}/health`),
      this._probeUrl('http://127.0.0.1:3100'),
      this._probeUrl('http://127.0.0.1:62625'),
      this._probeUrl(`${omlxBase}/models`),
    ]);
    return {
      qb9700,
      qbas8765,
      openfuse8797,
      hermes8642,
      paperclip3100,
      openknowledge62625,
      omlx8000,
    };
  }

  async _safeStatusCall(fn) {
    if (typeof fn !== 'function') {
      return { installed: false, signedIn: false, message: 'Status probe not configured.' };
    }
    try {
      const res = await fn();
      return res && typeof res === 'object'
        ? res
        : { installed: false, signedIn: false, message: '' };
    } catch (err) {
      return {
        installed: false,
        signedIn: false,
        message: String(err?.message || err),
      };
    }
  }

  async snapshot({ probeEndpoints = true } = {}) {
    await this._ensureLoaded();

    const [probes, gem, claude, codex, approvalItems, openfuseInbox, audit] = await Promise.all([
      this._probeTopology(probeEndpoints),
      this._safeStatusCall(this.getGeminiStatus),
      this._safeStatusCall(this.getClaudeStatus),
      this._safeStatusCall(this.getCodexStatus),
      this.qbas ? this.qbas.listRequests().catch(() => []) : Promise.resolve([]),
      this.qbas && typeof this.qbas.listOpenFuseInbox === 'function'
        ? this.qbas.listOpenFuseInbox().catch(() => [])
        : Promise.resolve([]),
      this.qbas
        ? this.qbas.verifyAudit()
        : Promise.resolve({ valid: true, eventCount: 0, headHash: GENESIS_HASH }),
    ]);

    const currentLane = ICM_LANES.find(l => l.id === this.laneId) || ICM_LANES[2];
    const currentTree = ENTITY_TREES.find(t => t.id === this.entityTree) || ENTITY_TREES[0];

    const pendingItems = approvalItems.filter(item => item.status === 'pending');
    const l3VisualTapCount = pendingItems.filter(
      item => item.riskLevel === 'L3' || item.riskLevel === 'L4' || item.visualTapRequired === true,
    ).length;

    const rawBots =
      this.service?.state?.bots ||
      (typeof this.service?.snapshot === 'function' ? this.service.snapshot()?.bots : []) ||
      [];
    const bots = rawBots.map(b => ({
      id: b.id,
      name: b.name,
      provider: b.provider || 'demo',
      model: b.geminiModel || b.codexModel || b.localModel || b.model || '',
      avatarShape: b.avatarShape || 'hex',
      avatarColor: b.avatarColor || 'cyan',
      pinned: Boolean(b.pinned),
      computer: Boolean(b.capabilities?.computer === true),
      allowedMcps: Array.isArray(b.allowedMcps) ? [...b.allowedMcps] : [],
    }));

    // CRITICAL HONESTY GUARDRAIL: Gemini is NEVER marked live unless agy sign-in is genuinely completed
    const gemSignedIn = Boolean(gem?.signedIn === true && !gem?.billingBlocked);
    const claudeSignedIn = Boolean(claude?.signedIn === true);
    const codexSignedIn = Boolean(codex?.signedIn === true);

    const omlxEndpoint = (
      this.service?.state?.settings?.baseUrl || 'http://127.0.0.1:8000/v1'
    ).replace(/\/+$/, '');

    const ramGuard = await sampleRamGuard({ memoryProbe: this.memoryProbe });

    return {
      theme: COMMAND_CENTER_THEME,
      authority: {
        brain: 'QB (:9700)',
        brainUrl: DEFAULT_QB_BRAIN_URL,
        soleScheduler: true,
        qbasUrl: DEFAULT_QBAS_URL,
        openfuseUrl: DEFAULT_OPENFUSE_INBOX_URL,
        visualTapMinLevel: 'L3',
      },
      activeContext: {
        laneId: this.laneId,
        laneCode: currentLane.code,
        laneName: currentLane.name,
        restricted: currentLane.restricted,
        cloudAllowed: currentLane.cloudAllowed,
        sharedScopeAllowed: currentLane.sharedScopeAllowed,
        affineAllowed: currentLane.affineAllowed,
        entityTree: this.entityTree,
        entityTreeName: currentTree.name,
      },
      standingHolds: [...COMMAND_CENTER_STANDING_HOLDS],
      approvals: {
        pendingCount: pendingItems.length,
        l3VisualTapCount,
        items: approvalItems,
        pendingItems,
        openfuseInbox,
        audit,
        openfuseUrl: DEFAULT_OPENFUSE_INBOX_URL,
        qbasUrl: DEFAULT_QBAS_URL,
        brainUrl: DEFAULT_QB_BRAIN_URL,
        visualTapMinLevel: 'L3',
        qbasReachable: probes.qbas8765,
        openfuseReachable: probes.openfuse8797,
        qbBrainReachable: probes.qb9700,
      },
      roster: {
        brain: {
          name: 'Qu3bii (QB)',
          endpoint: DEFAULT_QB_BRAIN_URL,
          role: 'Brain · Sole Scheduler & Approval Authority',
          reachable: probes.qb9700,
        },
        workhorse: {
          name: 'Hermes Gateway',
          endpoint: DEFAULT_HERMES_GATEWAY_URL,
          role: 'Active Workhorse',
          active: true,
          deprecated: false,
          reachable: probes.hermes8642,
        },
        desktopControl: {
          name: 'Hover',
          mode: 'read-only auto-bridge',
          live: true,
          retired: ['Freefall'],
          builtinComputerDefault: false,
        },
        bots,
      },
      lanes: ICM_LANES.map(lane => ({
        ...lane,
        restrictedSegments: [...lane.restrictedSegments],
        active: lane.id === this.laneId,
      })),
      entityTrees: {
        active: this.entityTree,
        activeName: currentTree.name,
        trees: ENTITY_TREES.map(t => ({ ...t })),
        isolationEnforced: true,
      },
      boards: [
        {
          id: 'paperclip',
          name: 'Paperclip',
          endpoint: 'http://127.0.0.1:3100',
          role: 'Local Operations & Agent Board',
          enabledInCurrentLane: true,
          reachable: probes.paperclip3100,
        },
        {
          id: 'tana',
          name: 'Tana',
          endpoint: this.mcpBroker?.getServer?.('tana')?.url || 'http://127.0.0.1:8782/mcp',
          role: 'Meeting & Capture Context (Proposal-Gated)',
          enabledInCurrentLane: currentLane.sharedScopeAllowed,
          lockedReason: currentLane.sharedScopeAllowed ? null : 'Blocked in restricted private lane',
        },
        {
          id: 'notion',
          name: 'Notion',
          endpoint: this.mcpBroker?.getServer?.('notion')?.url || 'http://127.0.0.1:8783/mcp',
          workspaceBoardId: '4356a0f5-eb38-818c-b6e3-d2707f6e336f',
          role: 'Workspace Board Tracker of Record',
          enabledInCurrentLane: currentLane.sharedScopeAllowed,
          lockedReason: currentLane.sharedScopeAllowed ? null : 'Blocked in restricted private lane',
        },
        {
          id: 'affine',
          name: 'AFFiNE (Lane 08 Only)',
          endpoint: this.mcpBroker?.getServer?.('affine')?.url || 'http://127.0.0.1:3010/mcp',
          role: 'Visual Canvas & Spatial Studio',
          laneOnly: '08',
          enabledInCurrentLane: this.laneId === '08',
          lockedReason: this.laneId === '08' ? null : 'Locked outside ICM Lane 08',
        },
      ],
      researchHub: {
        name: 'OpenKnowledge',
        mcpId: 'ok-mcp-v2',
        endpoint: 'http://127.0.0.1:62625',
        readOnlyIndex: true,
        captureInbox: 'Global-Research-Hub/inbox/',
        enabledInCurrentLane: currentLane.sharedScopeAllowed,
        reachable: probes.openknowledge62625,
      },
      modelFleet: {
        primary: 'gemini',
        zeroPaygKeys: true,
        cloudAllowedInCurrentLane: currentLane.cloudAllowed,
        scrubbedEnvKeys: [
          'GEMINI_API_KEY',
          'GOOGLE_API_KEY',
          'ANTHROPIC_API_KEY',
          'OPENAI_API_KEY',
        ],
        providers: [
          {
            id: 'gemini',
            label: 'Google AI Ultra (agy)',
            priority: 1,
            installed: Boolean(gem?.installed),
            signedIn: gemSignedIn,
            live: gemSignedIn,
            flavor: gem?.flavor || 'agy',
            billingBlocked: Boolean(gem?.billingBlocked),
            statusLabel: gemSignedIn
              ? 'Live · Google AI Ultra'
              : 'Pending C0ach agy Sign-In (Not Live Yet)',
            message: gem?.message || '',
            zeroPayg: true,
          },
          {
            id: 'claude',
            label: 'Claude Code',
            priority: 2,
            installed: Boolean(claude?.installed),
            signedIn: claudeSignedIn,
            live: claudeSignedIn,
            statusLabel: claudeSignedIn ? 'Live · Claude Plan' : 'Pending Claude Sign-In',
            message: claude?.message || '',
            zeroPayg: true,
          },
          {
            id: 'codex',
            label: 'ChatGPT / Codex',
            priority: 3,
            installed: Boolean(codex?.installed),
            signedIn: codexSignedIn,
            live: codexSignedIn,
            statusLabel: codexSignedIn ? 'Live · ChatGPT Plan' : 'Pending Codex Sign-In',
            message: codex?.message || '',
            zeroPayg: true,
          },
          {
            id: 'hermes-gateway',
            label: 'Hermes Workhorse (:8642)',
            priority: 4,
            endpoint: DEFAULT_HERMES_GATEWAY_URL,
            installed: true,
            signedIn: probes.hermes8642,
            live: probes.hermes8642,
            reachable: probes.hermes8642,
            statusLabel: probes.hermes8642
              ? 'Live · Hermes Gateway (:8642)'
              : 'Standby · Local Gateway (:8642)',
            zeroPayg: true,
          },
          {
            id: 'omlx',
            label: 'oMLX Local Inference (:8000)',
            priority: 5,
            endpoint: omlxEndpoint,
            installed: true,
            signedIn: probes.omlx8000,
            live: probes.omlx8000,
            reachable: probes.omlx8000,
            statusLabel: probes.omlx8000
              ? 'Live · oMLX <= 38 GB (:8000)'
              : 'Standby · Local oMLX (:8000)',
            zeroPayg: true,
          },
        ],
      },
      ramGuard,
      product: {
        id: 'qb-ai',
        name: 'QB.ai',
        assistant: 'Qu3bii (QB)',
        bundleId: 'com.th3m3taway.qbai',
      },
      presence: buildWave2PresenceSnapshot({
        pendingL3Approvals: l3VisualTapCount,
        streaming: Boolean(this.service?.tasks?.size),
        dueCommitments: await (async () => {
          if (!this.qbScheduleQueuePath) return 0;
          try {
            const parsed = JSON.parse(await readFile(this.qbScheduleQueuePath, 'utf8'));
            return Array.isArray(parsed?.proposals)
              ? parsed.proposals.filter(p => p && p.enabled === false).length
              : 0;
          } catch {
            return 0;
          }
        })(),
      }),
      willowStyles: exportWillowStylePack(),
      convergence: buildQbaiConvergenceSnapshot(),
      sharedToolRail: exportSharedToolRailSchemas(),
      appSkillContexts: QBAI_APP_SKILL_CONTEXTS.map(ctx => ({
        id: ctx.id,
        appName: ctx.appName,
        bundleId: ctx.bundleId,
        preferredRung: ctx.preferredRung,
        tagline: ctx.tagline,
      })),
      releaseGates: (() => {
        const resolveCardState = actionName => {
          const matching = approvalItems.filter(item => item.action === actionName);
          const approved = matching.find(
            item => item.status === 'approved' && (item.visualTapConfirmed === true || item.visualTap === true),
          );
          if (approved) {
            return {
              action: actionName,
              status: 'approved',
              requestId: approved.requestId,
              visualTapRequired: true,
              approvedBy: approved.decidedBy || 'C0ACH M3TA',
            };
          }
          const pending = matching.find(item => item.status === 'pending');
          if (pending) {
            return {
              action: actionName,
              status: 'pending_c0ach_visual_tap',
              requestId: pending.requestId,
              riskLevel: pending.riskLevel,
              visualTapRequired: true,
            };
          }
          return {
            action: actionName,
            status: 'not_staged',
            requestId: null,
            visualTapRequired: true,
          };
        };
        return {
          mergeToMain: resolveCardState(QBAI_RELEASE_APPROVAL_CARDS.mergeToMain.action),
          macCutover: resolveCardState(QBAI_RELEASE_APPROVAL_CARDS.macCutover.action),
        };
      })(),
    };
  }

  async visualTapApprove({ requestId, overrideHolds = false, reason = '' } = {}) {
    await this._ensureLoaded();
    if (!this.qbas) {
      throw new Error('CommandCenterService requires a configured QbasBridge.');
    }
    return this.qbas.decideRequest({
      requestId,
      decision: 'approve',
      visualTapConfirmed: true,
      overrideHolds,
      reason,
      decidedBy: 'C0ACH M3TA (Visual Tap)',
      source: 'ui-visual-tap',
    });
  }

  async denyApproval({ requestId, reason = '' } = {}) {
    await this._ensureLoaded();
    if (!this.qbas) {
      throw new Error('CommandCenterService requires a configured QbasBridge.');
    }
    return this.qbas.decideRequest({
      requestId,
      decision: 'deny',
      reason,
      decidedBy: 'C0ACH M3TA',
      source: 'ui-command-center',
    });
  }

  async selectContext({ laneId, entityTree } = {}) {
    await this._ensureLoaded();
    const nextLaneId = laneId !== undefined ? coerceLaneSelection(laneId) : this.laneId;
    const nextEntityTree =
      entityTree !== undefined ? coerceEntityTreeSelection(entityTree) : this.entityTree;

    this.laneId = nextLaneId;
    this.entityTree = nextEntityTree;

    this.mcpBroker?.setActiveContext?.({
      laneId: this.laneId,
      entityTree: this.entityTree,
    });

    const record = {
      version: 1,
      laneId: this.laneId,
      entityTree: this.entityTree,
      updatedAt: Date.now(),
    };
    if (this.contextPath) {
      await atomicWriteJsonSecure(this.contextPath, record);
    }

    const currentLane = ICM_LANES.find(l => l.id === this.laneId) || ICM_LANES[2];
    const currentTree = ENTITY_TREES.find(t => t.id === this.entityTree) || ENTITY_TREES[0];

    return {
      laneId: this.laneId,
      entityTree: this.entityTree,
      lane: { ...currentLane, restrictedSegments: [...currentLane.restrictedSegments] },
      tree: { ...currentTree },
    };
  }

  async submitScheduleViaQb(scheduleInput = {}) {
    await this._ensureLoaded();
    if (!scheduleInput || typeof scheduleInput !== 'object') {
      throw new Error('Schedule proposal must be an object.');
    }

    const title = String(scheduleInput.title || scheduleInput.name || '').trim();
    const prompt = String(scheduleInput.prompt || scheduleInput.task || '').trim();
    if (!title || !prompt) {
      throw new Error('QB (:9700) schedule proposal requires non-empty title and prompt.');
    }

    if (/\blaunchctl\s+(?:load|bootstrap|enable|start|submit|kickstart)\b/i.test(`${title}\n${prompt}`)) {
      throw Object.assign(
        new Error('Rogue launchctl background daemon schedules are forbidden; QB (:9700) is the sole scheduler.'),
        { code: 'ROGUE_SCHEDULER_FORBIDDEN' },
      );
    }

    await assertPrivacyFence({
      text: `${title}\n${prompt}`,
      payload: scheduleInput,
      activeEntityTree: this.entityTree,
      surface: 'qb-scheduler',
    });

    const validatedTiming = scheduleInput.timing
      ? validateTiming(scheduleInput.timing)
      : {
          kind: 'interval',
          minutes: 60,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        };

    const proposalId = `qb_sched_${randomUUID()}`;
    const createdAt = Date.now();

    let qbasRequestId = null;
    if (this.qbas) {
      const qbasReq = await this.qbas.createRequest({
        action: 'qb_brain.register_schedule',
        surface: 'qb-brain',
        layer: 'routines',
        requestedBy: scheduleInput.requestedBy || 'CommandCenter',
        activeEntityTree: this.entityTree,
        payload: {
          proposalId,
          title,
          prompt,
          timing: validatedTiming,
          laneId: this.laneId,
          entityTree: this.entityTree,
          qbAuthorityRequired: true,
        },
        now: createdAt,
      });
      qbasRequestId = qbasReq.requestId;
    }

    let forwardedLive = false;
    if (typeof this.fetchImpl === 'function') {
      try {
        const res = await this.fetchImpl(`${DEFAULT_QB_BRAIN_URL}/schedules/proposals`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            proposalId,
            title,
            prompt,
            timing: validatedTiming,
            laneId: this.laneId,
            entityTree: this.entityTree,
            qbasRequestId,
            qbAuthorityRequired: true,
            enabled: false,
            createdAt,
          }),
          signal: AbortSignal.timeout(300),
        });
        forwardedLive = Boolean(res && res.ok);
      } catch {
        forwardedLive = false;
      }
    }

    const proposal = {
      proposalId,
      authority: 'QB (:9700)',
      brainUrl: DEFAULT_QB_BRAIN_URL,
      soleScheduler: true,
      qbAuthorityRequired: true,
      enabled: false,
      launchctlAllowed: false,
      forwardedLive,
      status: forwardedLive ? 'submitted_to_qb_9700' : 'staged_for_qb_9700',
      laneId: this.laneId,
      entityTree: this.entityTree,
      title,
      prompt,
      timing: validatedTiming,
      qbasRequestId,
      createdAt,
    };

    if (this.qbScheduleQueuePath) {
      let existing = [];
      try {
        const parsed = JSON.parse(await readFile(this.qbScheduleQueuePath, 'utf8'));
        if (Array.isArray(parsed?.proposals)) existing = parsed.proposals;
      } catch {}
      existing.push(proposal);
      await atomicWriteJsonSecure(this.qbScheduleQueuePath, {
        version: 1,
        authority: 'QB (:9700)',
        brainUrl: DEFAULT_QB_BRAIN_URL,
        proposals: existing,
      });
    }

    return proposal;
  }

  async stageReleaseApprovalCards({
    branch = 'feat/qb-ai-willow-styles-merge',
    headCommit = '',
  } = {}) {
    await this._ensureLoaded();
    if (!this.qbas) {
      throw new Error('CommandCenterService requires a configured QbasBridge.');
    }
    const existing = await this.qbas.listRequests();
    const results = {};

    for (const [key, spec] of Object.entries(QBAI_RELEASE_APPROVAL_CARDS)) {
      const reusable = existing.find(
        req =>
          req.action === spec.action
          && req.entityTree === this.entityTree
          && (req.status === 'pending' || (req.status === 'approved' && req.decision?.visualTap === true)),
      );
      if (reusable) {
        results[key] = reusable;
        continue;
      }
      const created = await this.qbas.createRequest({
        action: spec.action,
        surface: spec.surface,
        layer: spec.layer,
        requestedBy: 'Qu3bii (QB)',
        activeEntityTree: this.entityTree,
        payload: {
          title: spec.title,
          description: spec.description,
          sourceBranch: String(branch || 'feat/qb-ai-willow-styles-merge').trim(),
          targetBranch: 'main',
          ...(headCommit ? { headCommit: String(headCommit).trim() } : {}),
          visualTapRequired: true,
        },
      });
      results[key] = created;
    }

    const audit = await this.qbas.verifyAudit();
    return {
      staged: true,
      neverSelfApproved: true,
      mergeToMain: results.mergeToMain,
      macCutover: results.macCutover,
      audit,
    };
  }

  async verifyReleaseApproval({ action, requestId = '' } = {}) {
    await this._ensureLoaded();
    if (!this.qbas) {
      throw new Error('CommandCenterService requires a configured QbasBridge.');
    }
    const cleanAction = String(action || '').trim();
    if (!cleanAction) {
      throw new Error('verifyReleaseApproval requires an action identifier.');
    }
    const audit = await this.qbas.verifyAudit();
    if (!audit.valid) {
      const err = new Error('QBAS SHA-256 audit chain failed verification; refusing release/cutover.');
      err.code = 'QBAS_AUDIT_INVALID';
      throw err;
    }
    const all = await this.qbas.listRequests({ status: 'approved' });
    const match = all.find(
      req =>
        req.action === cleanAction
        && (!requestId || req.requestId === requestId)
        && (req.visualTapConfirmed === true || req.decision?.visualTap === true),
    );
    if (!match) {
      const err = new Error(
        `Action "${cleanAction}" requires an APPROVED QBAS (:8765) L3+ Visual Tap card from C0ACH M3TA first.`,
      );
      err.code = 'QBAS_RELEASE_APPROVAL_REQUIRED';
      throw err;
    }
    return {
      approved: true,
      action: cleanAction,
      requestId: match.requestId,
      decidedBy: match.decidedBy || match.decision?.actor || 'C0ACH M3TA',
      decidedAt: match.decidedAt || match.decision?.decidedAt || null,
      audit,
    };
  }
}
