import { createHash, randomUUID } from 'node:crypto';
import { chmod, mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { assertPrivacyFence, PrivacyFenceError } from './privacy-fence.mjs';

export const GENESIS_HASH = '0'.repeat(64);
export const DEFAULT_QB_BRAIN_URL = 'http://127.0.0.1:9700';
export const DEFAULT_QBAS_URL = 'http://127.0.0.1:8765';
export const DEFAULT_OPENFUSE_INBOX_URL = 'http://127.0.0.1:8797';
export const DEFAULT_HERMES_GATEWAY_URL = 'http://127.0.0.1:8642';

export const DEPRECATED_SURFACES = Object.freeze({
  openclaw: 'copilotkit-openbot + openclicky',
  freefall: 'Hover (read-only auto-bridge)',
  orca: 'metaos-command-center (http://127.0.0.1:9782)',
  herdr: 'metaos-command-center (http://127.0.0.1:9782)',
  'gg-coder': 'metaos-command-center (http://127.0.0.1:9782)',
  ghostty: 'Native macOS Terminal',
  dart: 'notion + Workspace Board (4356a0f5-eb38-818c-b6e3-d2707f6e336f)',
  'obsidian-write': 'Global-Research-Hub/inbox + OpenKnowledge (read-only archive)',
});

export const STANDING_HOLDS = Object.freeze([
  'orbit',
  'posting',
  'revenue',
  'rerender',
  'external_send',
]);

export const RISK_LEVEL_ORDER = Object.freeze(['L1', 'L2', 'L3', 'L4']);

export class DeprecatedSurfaceError extends Error {
  constructor(surface, replacement) {
    super(
      `Surface "${surface}" is deprecated/retired under M3ta-OS ICM doctrine. Use "${replacement}" instead.`,
    );
    this.name = 'DeprecatedSurfaceError';
    this.code = 'DEPRECATED_SURFACE';
    this.surface = surface;
    this.replacement = replacement;
  }
}

export function assertActiveSurface(target) {
  if (target && typeof target === 'object') {
    const surfaceStr = String(target.surface ?? '').trim().toLowerCase().replace(/_/g, '-');
    const endpointStr = String(target.endpoint ?? target.url ?? '').trim().toLowerCase();
    const routedViaHermesGateway =
      surfaceStr === 'hermes-gateway' ||
      endpointStr.startsWith('http://127.0.0.1:8642');
    if (target.surface && !(routedViaHermesGateway && surfaceStr === 'hermes')) {
      assertActiveSurface(target.surface);
    }
    if (target.action) assertActiveSurface(target.action);
    if (target.tool) assertActiveSurface(target.tool);
    return target;
  }
  const raw = String(target ?? '').trim();
  if (!raw) return '';
  const normalized = raw.toLowerCase().replace(/_/g, '-');

  // Hermes is an active workhorse when routed via hermes-gateway (http://127.0.0.1:8642)
  if (
    normalized === 'hermes-gateway' ||
    normalized === 'hermes-8642' ||
    normalized === 'http://127.0.0.1:8642' ||
    normalized.startsWith('http://127.0.0.1:8642/') ||
    normalized.startsWith('hermes-gateway:') ||
    normalized.startsWith('hermes-gateway.') ||
    normalized.startsWith('hermes-gateway/')
  ) {
    return raw;
  }

  // Legacy un-gatewayed hermes daemon/launchctl invocations remain blocked
  if (/^hermes-(?:daemon|launchctl|cli|cron)(?:$|[-:/.\s])/.test(normalized)) {
    throw new DeprecatedSurfaceError(
      'hermes-daemon',
      `hermes-gateway (${DEFAULT_HERMES_GATEWAY_URL})`,
    );
  }

  if (Object.hasOwn(DEPRECATED_SURFACES, normalized)) {
    throw new DeprecatedSurfaceError(normalized, DEPRECATED_SURFACES[normalized]);
  }

  if (
    /^(?:obsidian[-:/](?:write|create|update|append|put|patch|delete|save)|write[-:/]obsidian)(?:$|[-:/.\s])/.test(
      normalized,
    )
  ) {
    throw new DeprecatedSurfaceError('obsidian-write', DEPRECATED_SURFACES['obsidian-write']);
  }

  for (const part of normalized.split(/[/:.\s]+/)) {
    if (!part) continue;
    if (part === 'hermes-gateway' || part === 'hermes-8642') continue;
    if (/^hermes-(?:daemon|launchctl|cli|cron)$/.test(part)) {
      throw new DeprecatedSurfaceError(
        'hermes-daemon',
        `hermes-gateway (${DEFAULT_HERMES_GATEWAY_URL})`,
      );
    }
    if (Object.hasOwn(DEPRECATED_SURFACES, part)) {
      throw new DeprecatedSurfaceError(part, DEPRECATED_SURFACES[part]);
    }
    const suffixMatch =
      /^(openclaw|freefall|orca|herdr|gg-coder|ghostty|dart)-(?:gateway|daemon|cli|bot|agent|service|import|plugin|mcp|runner|server|bridge)$/.exec(
        part,
      );
    if (suffixMatch) {
      const key = suffixMatch[1];
      throw new DeprecatedSurfaceError(key, DEPRECATED_SURFACES[key]);
    }
  }

  return raw;
}

function tokenizeActionIdentifier(value) {
  return String(value || '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

const POSTING_SURFACES = new Set([
  'posting',
  'social',
  'x',
  'twitter',
  'linkedin',
  'youtube',
  'instagram',
  'tiktok',
  'discord',
  'telegram',
]);

const POSTING_TOKENS = new Set([
  'post',
  'posting',
  'publish',
  'tweet',
  'retweet',
  'broadcast',
  'announce',
  'newsletter',
]);

const REVENUE_SURFACES = new Set([
  'revenue',
  'stripe',
  'billing',
  'payments',
  'payment',
  'checkout',
  'invoice',
  'finance',
]);

const REVENUE_TOKENS = new Set([
  'revenue',
  'spend',
  'billing',
  'charge',
  'invoice',
  'payout',
  'refund',
  'payment',
  'payments',
  'subscription',
  'checkout',
  'stripe',
  'pricing',
  'wire',
]);

const RERENDER_SURFACES = new Set([
  'rerender',
  'canva',
  'video-render',
  'media-render',
  'remotion',
  'elevenlabs',
]);

const RERENDER_TOKENS = new Set([
  'rerender',
  'transcode',
]);

const EXTERNAL_SEND_SURFACES = new Set([
  'external_send',
  'external-send',
  'gmail',
  'email',
  'email-send',
  'smtp',
  'slack-external',
  'webhook',
  'webhooks',
  'git-push',
  'github-push',
]);

const EXTERNAL_SEND_TOKENS = new Set([
  'gmail',
  'smtp',
  'webhook',
  'webhooks',
  'push',
]);

const L4_TOKENS = new Set([
  'spend',
  'revenue',
  'billing',
  'charge',
  'invoice',
  'payout',
  'refund',
  'payment',
  'payments',
  'stripe',
  'wire',
  'delete',
  'rm',
  'rmdir',
  'unlink',
  'drop',
  'truncate',
  'destroy',
  'destructive',
  'wipe',
  'purge',
  'uninstall',
]);

const L3_TOKENS = new Set([
  'send',
  'gmail',
  'email',
  'smtp',
  'webhook',
  'webhooks',
  'post',
  'posting',
  'publish',
  'tweet',
  'retweet',
  'broadcast',
  'announce',
  'newsletter',
  'push',
  'deploy',
  'release',
  'merge',
  'cutover',
  'orbit',
]);

const L2_TOKENS = new Set([
  'create',
  'update',
  'write',
  'edit',
  'patch',
  'put',
  'append',
  'upsert',
  'insert',
  'rerender',
  'transcode',
  'propose',
  'schedule',
  'save',
  'move',
  'rename',
]);

const L1_READONLY_TOKENS = new Set([
  'read',
  'get',
  'list',
  'search',
  'query',
  'status',
  'health',
  'verify',
  'inspect',
  'discover',
  'ping',
]);

export function detectStandingHolds({
  surface = '',
  action = '',
  tool = '',
  payload = {},
  explicitHolds = [],
} = {}) {
  const detected = new Set();

  const addExplicit = list => {
    if (!Array.isArray(list)) return;
    for (const item of list) {
      const norm = String(item || '').trim().toLowerCase().replace(/-/g, '_');
      if (norm) detected.add(norm);
    }
  };

  addExplicit(explicitHolds);
  if (payload && typeof payload === 'object') {
    addExplicit(payload.holds);
    addExplicit(payload.explicitHolds);
  }

  const surfaceNorm = String(surface || payload?.surface || '')
    .trim()
    .toLowerCase();
  const actionStr = [
    action,
    tool,
    payload?.action,
    payload?.tool,
    payload?.operation,
    payload?.channel,
  ]
    .filter(v => typeof v === 'string' && v)
    .join(' ');
  const actionLower = actionStr.toLowerCase();
  const tokens = new Set([
    ...tokenizeActionIdentifier(surfaceNorm),
    ...tokenizeActionIdentifier(actionStr),
  ]);

  if (
    surfaceNorm === 'orbit' ||
    surfaceNorm.startsWith('orbit-') ||
    surfaceNorm.startsWith('orbit/') ||
    tokens.has('orbit')
  ) {
    detected.add('orbit');
  }

  if (
    POSTING_SURFACES.has(surfaceNorm) ||
    [...POSTING_TOKENS].some(t => tokens.has(t)) ||
    /\b(?:public_post|publish_post|publish_announcement)\b/.test(actionLower)
  ) {
    detected.add('posting');
  }

  if (
    REVENUE_SURFACES.has(surfaceNorm) ||
    [...REVENUE_TOKENS].some(t => tokens.has(t)) ||
    /\b(?:transfer_funds|update_price|create_charge|issue_refund)\b/.test(actionLower)
  ) {
    detected.add('revenue');
  }

  if (
    RERENDER_SURFACES.has(surfaceNorm) ||
    [...RERENDER_TOKENS].some(t => tokens.has(t)) ||
    /\b(?:re[-_]?render|render[-_](?:video|asset|design|audio|deck|media)|regenerate[-_](?:media|video|image|audio)|export[-_]video)\b/.test(
      actionLower,
    )
  ) {
    detected.add('rerender');
  }

  if (
    EXTERNAL_SEND_SURFACES.has(surfaceNorm) ||
    [...EXTERNAL_SEND_TOKENS].some(t => tokens.has(t)) ||
    /\b(?:send[-_]?email|email[-_]?send|send[-_]?message|slack[-_]?post|share[-_]?external|campaign[-_]?send|external[-_]?send|git[-_]?push|send[-_]?dm|send[-_]?sms)\b/.test(
      actionLower,
    )
  ) {
    detected.add('external_send');
  }

  const ordered = [];
  for (const canonical of STANDING_HOLDS) {
    if (detected.has(canonical)) {
      ordered.push(canonical);
      detected.delete(canonical);
    }
  }
  for (const extra of [...detected].sort()) {
    ordered.push(extra);
  }
  return ordered;
}

export function classifyRiskLevel({
  action = '',
  tool = '',
  surface = '',
  payload = {},
  holds = undefined,
} = {}) {
  const effectiveHolds = Array.isArray(holds)
    ? holds
    : detectStandingHolds({ surface, action, tool, payload });
  const surfaceNorm = String(surface || payload?.surface || '')
    .trim()
    .toLowerCase();
  const actionStr = [
    action,
    tool,
    payload?.action,
    payload?.tool,
    payload?.operation,
  ]
    .filter(v => typeof v === 'string' && v)
    .join(' ');
  const actionLower = actionStr.toLowerCase();
  const tokens = new Set([
    ...tokenizeActionIdentifier(surfaceNorm),
    ...tokenizeActionIdentifier(actionStr),
  ]);

  let computedIdx = 1; // Default L2 for mutating QBAS requests

  if (
    effectiveHolds.includes('revenue') ||
    [...L4_TOKENS].some(t => tokens.has(t)) ||
    /\b(?:transfer[-_]?funds|create[-_]?charge|issue[-_]?refund|force[-_]?push|rm[-_]?rf)\b/.test(
      actionLower,
    )
  ) {
    computedIdx = 3; // L4
  } else if (
    effectiveHolds.includes('posting') ||
    effectiveHolds.includes('external_send') ||
    effectiveHolds.includes('orbit') ||
    [...L3_TOKENS].some(t => tokens.has(t)) ||
    /\b(?:send[-_]?email|slack[-_]?post|git[-_]?push|run[-_]?desktop[-_]?task|external[-_]?send)\b/.test(
      actionLower,
    )
  ) {
    computedIdx = 2; // L3
  } else if (
    effectiveHolds.includes('rerender') ||
    [...L2_TOKENS].some(t => tokens.has(t))
  ) {
    computedIdx = 1; // L2
  } else if (
    effectiveHolds.length === 0 &&
    [...tokens].some(t => L1_READONLY_TOKENS.has(t))
  ) {
    computedIdx = 0; // L1
  }

  const explicitLevel = String(payload?.riskLevel || '').trim().toUpperCase();
  const explicitIdx = RISK_LEVEL_ORDER.indexOf(explicitLevel);
  const finalIdx = Math.max(computedIdx, explicitIdx);
  return RISK_LEVEL_ORDER[finalIdx];
}

export function isVisualTapRequired(riskLevel) {
  return riskLevel === 'L3' || riskLevel === 'L4';
}

export function canonicalJson(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 'null';
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return '[' + value.map(item => canonicalJson(item === undefined ? null : item)).join(',') + ']';
  }
  if (typeof value === 'object') {
    const keys = Object.keys(value)
      .filter(k => value[k] !== undefined)
      .sort();
    return (
      '{' +
      keys.map(k => JSON.stringify(k) + ':' + canonicalJson(value[k])).join(',') +
      '}'
    );
  }
  return JSON.stringify(String(value));
}

function sha256Hex(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

export function computePayloadHash({
  action,
  payload = {},
  surface = 'gratis',
  layer = 'agents',
  riskTier = 'consequential',
  holds = [],
} = {}) {
  const normalizedHolds = [...new Set((Array.isArray(holds) ? holds : []).map(h => String(h).trim().toLowerCase()).filter(Boolean))].sort();
  const envelope = {
    action: String(action || ''),
    holds: normalizedHolds,
    layer: String(layer || 'agents'),
    payload: payload === undefined ? null : payload,
    riskTier: String(riskTier || 'consequential'),
    surface: String(surface || 'gratis'),
  };
  return sha256Hex(canonicalJson(envelope));
}

function computeEventHash(event) {
  const {
    event_hash: _ignored,
    ...core
  } = event;
  return sha256Hex(canonicalJson(core));
}

async function atomicWriteSecure(filePath, content) {
  const dir = dirname(filePath);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  let handle = null;
  try {
    handle = await open(tempPath, 'wx', 0o600);
    await handle.writeFile(content, 'utf8');
    await handle.sync();
    await handle.close();
    handle = null;
    await rename(tempPath, filePath);
    await chmod(filePath, 0o600).catch(() => {});
  } finally {
    if (handle) await handle.close().catch(() => {});
    await unlink(tempPath).catch(() => {});
  }
}

function emptyLedger() {
  return {
    version: 1,
    genesisHash: GENESIS_HASH,
    headHash: GENESIS_HASH,
    requests: {},
    openfuse_inbox: {},
    events: [],
    execution_sink: {},
  };
}

function normalizeDecision(decision) {
  const d = String(decision || '').trim().toLowerCase();
  if (d === 'approve' || d === 'approved') return 'approved';
  if (d === 'deny' || d === 'denied') return 'denied';
  throw Object.assign(new Error(`Invalid QBAS decision "${decision}". Expected "approve" or "deny".`), {
    code: 'INVALID_DECISION',
    decision,
  });
}

function qbasUnavailableError(endpoint, cause) {
  return Object.assign(
    new Error(
      `QBAS control plane at ${endpoint} is unreachable; failing closed on mutating operation.`,
    ),
    {
      code: 'QBAS_UNAVAILABLE',
      endpoint,
      cause,
    },
  );
}

export class QbasBridge {
  constructor({
    directory,
    endpoint = process.env.GRATIS_QBAS_URL || DEFAULT_QBAS_URL,
    openfuseEndpoint = process.env.GRATIS_OPENFUSE_URL || DEFAULT_OPENFUSE_INBOX_URL,
    qbBrainEndpoint = process.env.GRATIS_QB_BRAIN_URL || DEFAULT_QB_BRAIN_URL,
    mode = process.env.GRATIS_QBAS_MODE || 'shadow',
    defaultTtlMs = 300_000,
    fetchImpl = globalThis.fetch,
    mirrorLiveEndpoints = true,
  } = {}) {
    if (mode !== 'shadow' && mode !== 'remote') {
      throw new Error(`Unsupported QBAS mode "${mode}". Expected "shadow" or "remote".`);
    }
    if (mode === 'shadow' && !directory) {
      throw new Error('QbasBridge in "shadow" mode requires a directory path.');
    }
    this.directory = directory || null;
    this.ledgerPath = directory ? join(directory, 'qbas-shadow-ledger.json') : null;
    this.endpoint = String(endpoint || DEFAULT_QBAS_URL).replace(/\/+$/, '');
    this.openfuseEndpoint = String(openfuseEndpoint || DEFAULT_OPENFUSE_INBOX_URL).replace(/\/+$/, '');
    this.qbBrainEndpoint = String(qbBrainEndpoint || DEFAULT_QB_BRAIN_URL).replace(/\/+$/, '');
    this.mode = mode;
    this.defaultTtlMs = Number.isFinite(defaultTtlMs) && defaultTtlMs > 0 ? defaultTtlMs : 300_000;
    this.fetchImpl = fetchImpl;
    this.mirrorLiveEndpoints = mirrorLiveEndpoints !== false;
    this._tail = Promise.resolve();
  }

  _enqueue(fn) {
    const run = this._tail.then(fn, fn);
    this._tail = run.catch(() => {});
    return run;
  }

  async _tryMirrorHttp(url, body, { method = 'POST', timeoutMs = 250 } = {}) {
    if (!this.mirrorLiveEndpoints || typeof this.fetchImpl !== 'function') {
      return { mirrored: false, mode: 'shadow-only' };
    }
    try {
      const response = await this.fetchImpl(url, {
        method,
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      return {
        mirrored: Boolean(response && response.ok),
        status: response?.status ?? 0,
        mode: response && response.ok ? 'live' : 'shadow-fallback',
      };
    } catch {
      return { mirrored: false, mode: 'shadow-fallback' };
    }
  }

  async _readLedgerUnlocked() {
    try {
      const raw = await readFile(this.ledgerPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || parsed.version !== 1) {
        throw new Error('Unsupported or corrupted QBAS shadow ledger format.');
      }
      parsed.requests ??= {};
      parsed.openfuse_inbox ??= {};
      parsed.events ??= [];
      parsed.execution_sink ??= {};
      parsed.headHash ??= GENESIS_HASH;
      return parsed;
    } catch (err) {
      if (err?.code === 'ENOENT') return emptyLedger();
      throw err;
    }
  }

  async _writeLedgerUnlocked(ledger) {
    await atomicWriteSecure(this.ledgerPath, JSON.stringify(ledger, null, 2) + '\n');
  }

  _appendEventUnlocked(ledger, {
    type,
    requestId,
    payload_hash,
    status,
    riskLevel = 'L2',
    visualTapConfirmed = false,
    holds = [],
    actor = 'Qu3bii (QB)',
    overrideHolds = false,
    reason = '',
    idempotencyKey = null,
    timestamp = Date.now(),
  }) {
    const seq = ledger.events.length + 1;
    const prev_event_hash = ledger.headHash || GENESIS_HASH;
    const eventCore = {
      seq,
      eventId: randomUUID(),
      type,
      requestId,
      payload_hash,
      status,
      riskLevel,
      visualTapConfirmed: Boolean(visualTapConfirmed),
      holds: [...holds],
      actor,
      overrideHolds: Boolean(overrideHolds),
      reason: String(reason || ''),
      idempotencyKey: idempotencyKey || null,
      timestamp,
      prev_event_hash,
    };
    const event_hash = computeEventHash(eventCore);
    const fullEvent = { ...eventCore, event_hash };
    ledger.events.push(fullEvent);
    ledger.headHash = event_hash;
    return fullEvent;
  }

  _sweepLedgerUnlocked(ledger, now = Date.now()) {
    const candidates = Object.values(ledger.requests)
      .filter(req => req && req.status === 'pending' && now >= req.expiresAt)
      .sort((a, b) => (a.createdAt - b.createdAt) || String(a.requestId).localeCompare(String(b.requestId)));

    const expiredIds = [];
    for (const req of candidates) {
      req.status = 'timed_out';
      req.decision = 'timed_out';
      req.decidedAt = now;
      req.decidedBy = 'system:ttl';
      if (ledger.openfuse_inbox?.[req.requestId]) {
        ledger.openfuse_inbox[req.requestId].status = 'timed_out';
        ledger.openfuse_inbox[req.requestId].decidedAt = now;
      }
      this._appendEventUnlocked(ledger, {
        type: 'timed_out',
        requestId: req.requestId,
        payload_hash: req.payload_hash,
        status: 'timed_out',
        riskLevel: req.riskLevel || 'L2',
        visualTapConfirmed: false,
        holds: req.holds || [],
        actor: 'system:ttl',
        overrideHolds: false,
        reason: 'TTL expired before approval',
        idempotencyKey: null,
        timestamp: now,
      });
      expiredIds.push(req.requestId);
    }
    return expiredIds;
  }

  _verifyLedgerObject(ledger) {
    if (!ledger || typeof ledger !== 'object' || ledger.version !== 1) {
      return {
        valid: false,
        eventCount: 0,
        headHash: '',
        error: 'Invalid or unsupported ledger version',
      };
    }
    if (!Array.isArray(ledger.events) || typeof ledger.requests !== 'object' || typeof ledger.execution_sink !== 'object') {
      return {
        valid: false,
        eventCount: 0,
        headHash: String(ledger.headHash || ''),
        error: 'Ledger missing events, requests, or execution_sink structure',
      };
    }

    let expectedPrev = GENESIS_HASH;
    const latestEventByRequest = new Map();
    const approvedEventsByRequest = new Map();

    for (let i = 0; i < ledger.events.length; i++) {
      const event = ledger.events[i];
      if (!event || typeof event !== 'object') {
        return {
          valid: false,
          eventCount: ledger.events.length,
          headHash: String(ledger.headHash || ''),
          error: `Event at index ${i} is not an object`,
        };
      }
      if (event.seq !== i + 1) {
        return {
          valid: false,
          eventCount: ledger.events.length,
          headHash: String(ledger.headHash || ''),
          error: `Event sequence gap at index ${i}: expected seq ${i + 1}, got ${event.seq}`,
        };
      }
      if (event.prev_event_hash !== expectedPrev) {
        return {
          valid: false,
          eventCount: ledger.events.length,
          headHash: String(ledger.headHash || ''),
          error: `Broken prev_event_hash link at seq ${event.seq}`,
        };
      }
      const recomputed = computeEventHash(event);
      if (event.event_hash !== recomputed) {
        return {
          valid: false,
          eventCount: ledger.events.length,
          headHash: String(ledger.headHash || ''),
          error: `Tampered event_hash at seq ${event.seq}`,
        };
      }
      latestEventByRequest.set(event.requestId, event);
      if (event.type === 'approved') {
        approvedEventsByRequest.set(event.requestId, event);
      }
      expectedPrev = event.event_hash;
    }

    if (ledger.headHash !== expectedPrev) {
      return {
        valid: false,
        eventCount: ledger.events.length,
        headHash: String(ledger.headHash || ''),
        error: `Ledger headHash mismatch: expected ${expectedPrev}, got ${ledger.headHash}`,
      };
    }

    for (const [requestId, req] of Object.entries(ledger.requests)) {
      if (!req || req.requestId !== requestId) {
        return {
          valid: false,
          eventCount: ledger.events.length,
          headHash: expectedPrev,
          error: `Request record key mismatch for "${requestId}"`,
        };
      }
      const expectedPayloadHash = computePayloadHash({
        action: req.action,
        payload: req.payload,
        surface: req.surface,
        layer: req.layer,
        riskTier: req.riskTier,
        holds: req.holds,
      });
      if (req.payload_hash !== expectedPayloadHash) {
        return {
          valid: false,
          eventCount: ledger.events.length,
          headHash: expectedPrev,
          error: `Tampered request payload or payload_hash on "${requestId}"`,
        };
      }
      const latestEvent = latestEventByRequest.get(requestId);
      if (!latestEvent) {
        return {
          valid: false,
          eventCount: ledger.events.length,
          headHash: expectedPrev,
          error: `Request "${requestId}" has no corresponding hash-chained audit event`,
        };
      }
      if (latestEvent.status !== req.status || latestEvent.payload_hash !== req.payload_hash) {
        return {
          valid: false,
          eventCount: ledger.events.length,
          headHash: expectedPrev,
          error: `Request "${requestId}" status ("${req.status}") diverges from audit chain ("${latestEvent.status}")`,
        };
      }
    }

    for (const [sinkKey, receipt] of Object.entries(ledger.execution_sink)) {
      if (!receipt || receipt.idempotencyKey !== sinkKey) {
        return {
          valid: false,
          eventCount: ledger.events.length,
          headHash: expectedPrev,
          error: `Execution sink entry "${sinkKey}" has mismatched idempotencyKey`,
        };
      }
      const approvedEvent = approvedEventsByRequest.get(receipt.requestId);
      const req = ledger.requests[receipt.requestId];
      if (!approvedEvent || !req || req.status !== 'approved') {
        return {
          valid: false,
          eventCount: ledger.events.length,
          headHash: expectedPrev,
          error: `Execution sink entry "${sinkKey}" does not trace back to an approved request`,
        };
      }
      if (receipt.payload_hash !== approvedEvent.payload_hash) {
        return {
          valid: false,
          eventCount: ledger.events.length,
          headHash: expectedPrev,
          error: `Execution sink entry "${sinkKey}" payload_hash does not match approved event`,
        };
      }
    }

    return {
      valid: true,
      eventCount: ledger.events.length,
      headHash: expectedPrev,
    };
  }

  async _remoteJson(path, { method = 'GET', body = undefined } = {}) {
    if (typeof this.fetchImpl !== 'function') {
      throw qbasUnavailableError(this.endpoint, new Error('fetch implementation unavailable'));
    }
    let response;
    try {
      response = await this.fetchImpl(`${this.endpoint}${path}`, {
        method,
        headers: {
          Accept: 'application/json',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (err) {
      throw qbasUnavailableError(this.endpoint, err);
    }

    if (response.status >= 500) {
      throw qbasUnavailableError(
        this.endpoint,
        new Error(`HTTP ${response.status} from QBAS server`),
      );
    }

    let data = null;
    try {
      data = await response.json();
    } catch {
      if (!response.ok) {
        throw qbasUnavailableError(
          this.endpoint,
          new Error(`Non-JSON HTTP ${response.status} from QBAS server`),
        );
      }
    }

    if (!response.ok) {
      const err = new Error(data?.error || data?.message || `QBAS request failed (${response.status})`);
      err.code = data?.code || 'QBAS_REJECTED';
      if (Array.isArray(data?.holds)) err.holds = data.holds;
      if (data?.status) err.status = data.status;
      throw err;
    }

    return data;
  }

  async createRequest({
    action,
    payload = {},
    surface = 'gratis',
    layer = 'agents',
    riskTier = 'consequential',
    explicitHolds = [],
    requestedBy = 'Qu3bii (QB)',
    ttlMs,
    parentRequestId = null,
    metadata = null,
    filePaths = [],
    activeEntityTree = undefined,
    now = Date.now(),
  } = {}) {
    if (typeof action !== 'string' || !action.trim()) {
      throw new Error('QbasBridge.createRequest requires a non-empty action string.');
    }

    assertActiveSurface(surface);
    assertActiveSurface(action);
    if (payload && typeof payload === 'object') {
      if (payload.surface) assertActiveSurface(payload.surface);
      if (payload.tool) assertActiveSurface(payload.tool);
    }
    if (
      String(surface).trim().toLowerCase() === 'obsidian' &&
      /\b(?:write|create|update|append|delete|patch|put|save|edit)\b/i.test(action)
    ) {
      assertActiveSurface('obsidian-write');
    }

    await assertPrivacyFence({
      text: action,
      filePaths,
      metadata,
      payload,
      surface,
      ...(activeEntityTree !== undefined ? { activeEntityTree } : {}),
    });

    const tool = typeof payload?.tool === 'string' ? payload.tool : '';
    const holds = detectStandingHolds({
      surface,
      action,
      tool,
      payload,
      explicitHolds,
    });

    const riskLevel = classifyRiskLevel({
      action,
      tool,
      surface,
      payload,
      holds,
    });
    const visualTapRequired = isVisualTapRequired(riskLevel);

    const payload_hash = computePayloadHash({
      action,
      payload,
      surface,
      layer,
      riskTier,
      holds,
    });

    const effectiveTtlMs =
      Number.isFinite(ttlMs) && ttlMs > 0 ? Math.floor(ttlMs) : this.defaultTtlMs;

    if (this.mode === 'remote') {
      const created = await this._remoteJson('/requests', {
        method: 'POST',
        body: {
          action,
          payload,
          surface,
          layer,
          riskTier,
          riskLevel,
          visualTapRequired,
          holds,
          payload_hash,
          requestedBy,
          ttlMs: effectiveTtlMs,
          parentRequestId,
        },
      });
      await this._tryMirrorHttp(`${this.openfuseEndpoint}/inbox/approvals`, {
        ...(created && typeof created === 'object' ? created : {}),
        action,
        surface,
        riskLevel,
        visualTapRequired,
        holds,
        payload_hash,
        requestedBy,
      });
      return created;
    }

    return this._enqueue(async () => {
      const ledger = await this._readLedgerUnlocked();
      const requestId = randomUUID();
      const createdAt = now;
      const expiresAt = createdAt + effectiveTtlMs;
      const mirrorEnvelope = {
        requestId,
        parentRequestId: parentRequestId || null,
        authority: 'QB (:9700)',
        qbBrainEndpoint: this.qbBrainEndpoint,
        qbasEndpoint: this.endpoint,
        openfuseEndpoint: this.openfuseEndpoint,
        action,
        payload: structuredClone(payload),
        surface,
        layer,
        riskTier,
        riskLevel,
        visualTapRequired,
        holds,
        payload_hash,
        status: 'pending',
        requestedBy,
        createdAt,
        expiresAt,
      };

      const [qbasMirror, openfuseMirror] = await Promise.all([
        this._tryMirrorHttp(`${this.endpoint}/requests`, mirrorEnvelope),
        this._tryMirrorHttp(`${this.openfuseEndpoint}/inbox/approvals`, mirrorEnvelope),
      ]);

      const request = {
        requestId,
        parentRequestId: parentRequestId || null,
        authority: 'QB (:9700)',
        action,
        payload: structuredClone(payload),
        surface,
        layer,
        riskTier,
        riskLevel,
        visualTapRequired,
        visualTapConfirmed: false,
        holds,
        payload_hash,
        payloadHash: payload_hash,
        status: 'pending',
        requestedBy,
        createdAt,
        expiresAt,
        ttlMs: effectiveTtlMs,
        decidedAt: null,
        decidedBy: null,
        decision: null,
        overrideHolds: false,
        reason: '',
        idempotencyKey: null,
        mirrors: {
          qbas: {
            endpoint: this.endpoint,
            liveMirrored: qbasMirror.mirrored,
            mode: qbasMirror.mode,
            shadowPersisted: true,
          },
          openfuseInbox: {
            endpoint: this.openfuseEndpoint,
            liveMirrored: openfuseMirror.mirrored,
            mode: openfuseMirror.mode,
            shadowPersisted: true,
          },
        },
      };

      ledger.requests[requestId] = request;
      ledger.openfuse_inbox[requestId] = {
        inboxId: `openfuse_${requestId}`,
        requestId,
        endpoint: this.openfuseEndpoint,
        qbasEndpoint: this.endpoint,
        qbBrainEndpoint: this.qbBrainEndpoint,
        action,
        surface,
        riskLevel,
        visualTapRequired,
        holds: [...holds],
        payload_hash,
        status: 'pending',
        requestedBy,
        createdAt,
        expiresAt,
        liveMirrored: openfuseMirror.mirrored,
      };

      this._appendEventUnlocked(ledger, {
        type: 'created',
        requestId,
        payload_hash,
        status: 'pending',
        riskLevel,
        visualTapConfirmed: false,
        holds,
        actor: requestedBy,
        overrideHolds: false,
        reason: '',
        idempotencyKey: null,
        timestamp: createdAt,
      });

      await this._writeLedgerUnlocked(ledger);
      return structuredClone(request);
    });
  }

  async sweepExpired(now = Date.now()) {
    if (this.mode === 'remote') {
      return this._remoteJson('/requests/sweep', {
        method: 'POST',
        body: { now },
      });
    }

    return this._enqueue(async () => {
      const ledger = await this._readLedgerUnlocked();
      const expiredIds = this._sweepLedgerUnlocked(ledger, now);
      if (expiredIds.length > 0) {
        await this._writeLedgerUnlocked(ledger);
      }
      return {
        expiredCount: expiredIds.length,
        expiredIds,
      };
    });
  }

  async decideRequest({
    requestId,
    decision,
    visualTapConfirmed = false,
    overrideHolds = false,
    reason = '',
    decidedBy = 'C0ACH M3TA',
    source = 'ui',
    now = Date.now(),
  } = {}) {
    if (typeof requestId !== 'string' || !requestId.trim()) {
      throw new Error('QbasBridge.decideRequest requires a requestId.');
    }
    const normalizedDecision = normalizeDecision(decision);
    const trimmedReason = String(reason ?? '').trim();

    if (this.mode === 'remote') {
      const remoteRes = await this._remoteJson(`/requests/${encodeURIComponent(requestId)}/decide`, {
        method: 'POST',
        body: {
          decision: normalizedDecision,
          visualTapConfirmed: Boolean(visualTapConfirmed),
          overrideHolds: Boolean(overrideHolds),
          reason: trimmedReason,
          decidedBy,
          source,
          now,
        },
      });
      await this._tryMirrorHttp(
        `${this.openfuseEndpoint}/inbox/approvals/${encodeURIComponent(requestId)}/decide`,
        {
          requestId,
          decision: normalizedDecision,
          visualTapConfirmed: Boolean(visualTapConfirmed),
          decidedBy,
          source,
          now,
        },
      );
      return remoteRes;
    }

    return this._enqueue(async () => {
      const ledger = await this._readLedgerUnlocked();
      const expiredIds = this._sweepLedgerUnlocked(ledger, now);
      if (expiredIds.length > 0) {
        await this._writeLedgerUnlocked(ledger);
      }

      const request = ledger.requests[requestId];
      if (!request) {
        throw Object.assign(new Error(`QBAS request "${requestId}" not found.`), {
          code: 'REQUEST_NOT_FOUND',
          requestId,
        });
      }

      if (request.status === 'denied' || request.status === 'timed_out') {
        throw Object.assign(
          new Error(
            `QBAS request "${requestId}" is in immutable terminal state "${request.status}". Submit a new request linked via parentRequestId.`,
          ),
          {
            code: 'IMMUTABLE_TERMINAL_STATE',
            status: request.status,
            requestId,
          },
        );
      }

      if (request.status === 'approved') {
        if (normalizedDecision === 'approved') {
          return {
            ...structuredClone(request),
            replayed: true,
          };
        }
        throw Object.assign(
          new Error(`QBAS request "${requestId}" is already approved and cannot be mutated to "${normalizedDecision}".`),
          {
            code: 'IMMUTABLE_TERMINAL_STATE',
            status: request.status,
            requestId,
          },
        );
      }

      const riskLevel =
        request.riskLevel ||
        classifyRiskLevel({
          action: request.action,
          surface: request.surface,
          tool: typeof request.payload?.tool === 'string' ? request.payload.tool : '',
          payload: request.payload,
          holds: request.holds,
        });
      const isSlackSource = String(source || '').trim().toLowerCase() === 'slack';

      if (normalizedDecision === 'approved' && request.holds.length > 0) {
        if (isSlackSource) {
          throw Object.assign(
            new Error('Standing hold active: Slack remote approval is blocked for held actions'),
            {
              code: 'HOLD_ACTIVE',
              holds: [...request.holds],
              requestId,
            },
          );
        }
        if (!overrideHolds || !trimmedReason) {
          throw Object.assign(new Error('Standing hold active'), {
            code: 'HOLD_ACTIVE',
            holds: [...request.holds],
            requestId,
          });
        }
      }

      if (normalizedDecision === 'approved' && isVisualTapRequired(riskLevel)) {
        if (isSlackSource || visualTapConfirmed !== true) {
          throw Object.assign(
            new Error(
              `Explicit visual tap confirmation in QBAS (:8765) / OpenFuse Approvals Inbox (:8797) is required to approve ${riskLevel} action "${request.action}".`,
            ),
            {
              code: 'VISUAL_TAP_REQUIRED_L3',
              riskLevel,
              requestId,
            },
          );
        }
      }

      if (normalizedDecision === 'approved') {
        const idempotencyKey = `qbas_${requestId}_${request.payload_hash.slice(0, 16)}`;
        request.status = 'approved';
        request.decision = 'approved';
        request.riskLevel = riskLevel;
        request.visualTapConfirmed = Boolean(visualTapConfirmed);
        request.source = source;
        request.decidedAt = now;
        request.decidedBy = decidedBy;
        request.overrideHolds = Boolean(overrideHolds);
        request.reason = trimmedReason;
        request.idempotencyKey = idempotencyKey;

        this._appendEventUnlocked(ledger, {
          type: 'approved',
          requestId,
          payload_hash: request.payload_hash,
          status: 'approved',
          riskLevel,
          visualTapConfirmed: Boolean(visualTapConfirmed),
          holds: request.holds,
          actor: decidedBy,
          overrideHolds: Boolean(overrideHolds),
          reason: trimmedReason,
          idempotencyKey,
          timestamp: now,
        });
      } else {
        request.status = 'denied';
        request.decision = 'denied';
        request.riskLevel = riskLevel;
        request.visualTapConfirmed = false;
        request.source = source;
        request.decidedAt = now;
        request.decidedBy = decidedBy;
        request.overrideHolds = false;
        request.reason = trimmedReason;
        request.idempotencyKey = null;

        this._appendEventUnlocked(ledger, {
          type: 'denied',
          requestId,
          payload_hash: request.payload_hash,
          status: 'denied',
          riskLevel,
          visualTapConfirmed: false,
          holds: request.holds,
          actor: decidedBy,
          overrideHolds: false,
          reason: trimmedReason,
          idempotencyKey: null,
          timestamp: now,
        });
      }

      if (ledger.openfuse_inbox?.[requestId]) {
        ledger.openfuse_inbox[requestId].status = request.status;
        ledger.openfuse_inbox[requestId].decidedAt = now;
        ledger.openfuse_inbox[requestId].decidedBy = decidedBy;
        ledger.openfuse_inbox[requestId].visualTapConfirmed = request.visualTapConfirmed;
      }

      await Promise.all([
        this._tryMirrorHttp(
          `${this.endpoint}/requests/${encodeURIComponent(requestId)}/decide`,
          {
            requestId,
            decision: request.decision,
            visualTapConfirmed: request.visualTapConfirmed,
            overrideHolds: request.overrideHolds,
            reason: trimmedReason,
            decidedBy,
            source,
            now,
          },
        ),
        this._tryMirrorHttp(
          `${this.openfuseEndpoint}/inbox/approvals/${encodeURIComponent(requestId)}/decide`,
          {
            requestId,
            decision: request.decision,
            visualTapConfirmed: request.visualTapConfirmed,
            overrideHolds: request.overrideHolds,
            reason: trimmedReason,
            decidedBy,
            source,
            now,
          },
        ),
      ]);

      await this._writeLedgerUnlocked(ledger);
      return {
        ...structuredClone(request),
        replayed: false,
      };
    });
  }

  async recordExecution({
    requestId,
    idempotencyKey,
    maxAttempts = 2,
    execute,
  } = {}) {
    if (typeof requestId !== 'string' || !requestId.trim()) {
      throw new Error('QbasBridge.recordExecution requires a requestId.');
    }
    if (typeof execute !== 'function') {
      throw new Error('QbasBridge.recordExecution requires an execute callback function.');
    }
    const attemptLimit = Math.max(1, Math.floor(Number(maxAttempts) || 2));

    if (this.mode === 'remote') {
      const audit = await this._remoteJson('/audit/verify', { method: 'GET' });
      if (!audit?.valid) {
        throw Object.assign(new Error(`Remote QBAS audit chain invalid: ${audit?.error || 'unknown'}`), {
          code: 'AUDIT_CHAIN_INVALID',
          audit,
        });
      }
      const remoteReq = await this._remoteJson(`/requests/${encodeURIComponent(requestId)}`, {
        method: 'GET',
      });
      if (remoteReq?.status !== 'approved') {
        throw Object.assign(
          new Error(`QBAS request "${requestId}" is not approved (status: "${remoteReq?.status}")`),
          { code: 'REQUEST_NOT_APPROVED', status: remoteReq?.status, requestId },
        );
      }
      const key = idempotencyKey || remoteReq.idempotencyKey;
      if (remoteReq.executionReceipt?.status === 'succeeded') {
        return {
          result: remoteReq.executionReceipt.result,
          replayed: true,
          attempts: remoteReq.executionReceipt.attempts || 1,
          idempotencyKey: key,
          requestId,
          payload_hash: remoteReq.payload_hash,
        };
      }
      let attempts = 0;
      let lastError = null;
      let value;
      let succeeded = false;
      for (let attempt = 1; attempt <= attemptLimit; attempt++) {
        attempts = attempt;
        try {
          value = await execute({ request: remoteReq, idempotencyKey: key, attempt });
          succeeded = true;
          break;
        } catch (err) {
          lastError = err;
          if (err?.nonRetryable || err instanceof PrivacyFenceError || err instanceof DeprecatedSurfaceError) {
            break;
          }
        }
      }
      if (!succeeded) throw lastError;
      await this._remoteJson('/executions', {
        method: 'POST',
        body: {
          requestId,
          idempotencyKey: key,
          payload_hash: remoteReq.payload_hash,
          attempts,
          result: value === undefined ? null : value,
        },
      });
      return {
        result: value,
        replayed: false,
        attempts,
        idempotencyKey: key,
        requestId,
        payload_hash: remoteReq.payload_hash,
      };
    }

    const preflight = await this._enqueue(async () => {
      let ledger;
      try {
        ledger = await this._readLedgerUnlocked();
      } catch (err) {
        throw Object.assign(new Error(`QBAS audit ledger unreadable: ${err.message}`), {
          code: 'AUDIT_CHAIN_INVALID',
          cause: err,
        });
      }
      const audit = this._verifyLedgerObject(ledger);
      if (!audit.valid) {
        throw Object.assign(new Error(`QBAS audit verification failed: ${audit.error}`), {
          code: 'AUDIT_CHAIN_INVALID',
          audit,
        });
      }
      const request = ledger.requests[requestId];
      if (!request) {
        throw Object.assign(new Error(`QBAS request "${requestId}" not found.`), {
          code: 'REQUEST_NOT_FOUND',
          requestId,
        });
      }
      if (request.status !== 'approved') {
        throw Object.assign(
          new Error(`QBAS request "${requestId}" is not approved (status: "${request.status}").`),
          {
            code: 'REQUEST_NOT_APPROVED',
            status: request.status,
            requestId,
          },
        );
      }

      const key = String(idempotencyKey || request.idempotencyKey || '').trim();
      if (!key) {
        throw Object.assign(new Error(`Missing idempotencyKey for request "${requestId}".`), {
          code: 'MISSING_IDEMPOTENCY_KEY',
          requestId,
        });
      }

      const existing = ledger.execution_sink[key];
      if (existing) {
        if (existing.requestId !== requestId) {
          throw Object.assign(
            new Error(`Idempotency key "${key}" is already bound to another QBAS request.`),
            {
              code: 'IDEMPOTENCY_KEY_CONFLICT',
              idempotencyKey: key,
              requestId,
            },
          );
        }
        if (existing.status === 'succeeded') {
          return {
            cached: true,
            response: {
              result: structuredClone(existing.result),
              replayed: true,
              attempts: existing.attempts,
              idempotencyKey: key,
              requestId,
              payload_hash: request.payload_hash,
            },
          };
        }
      }

      return {
        cached: false,
        key,
        request: structuredClone(request),
      };
    });

    if (preflight.cached) return preflight.response;

    let attempts = 0;
    let lastError = null;
    let executionResult;
    let succeeded = false;

    for (let attempt = 1; attempt <= attemptLimit; attempt++) {
      attempts = attempt;
      try {
        executionResult = await execute({
          request: structuredClone(preflight.request),
          idempotencyKey: preflight.key,
          attempt,
        });
        succeeded = true;
        break;
      } catch (err) {
        lastError = err;
        if (
          err?.nonRetryable === true ||
          err instanceof PrivacyFenceError ||
          err instanceof DeprecatedSurfaceError
        ) {
          break;
        }
      }
    }

    if (!succeeded) throw lastError;

    return this._enqueue(async () => {
      const ledger = await this._readLedgerUnlocked();
      const audit = this._verifyLedgerObject(ledger);
      if (!audit.valid) {
        throw Object.assign(new Error(`QBAS audit verification failed before sink commit: ${audit.error}`), {
          code: 'AUDIT_CHAIN_INVALID',
          audit,
        });
      }
      const existing = ledger.execution_sink[preflight.key];
      if (existing && existing.requestId === requestId && existing.status === 'succeeded') {
        return {
          result: structuredClone(existing.result),
          replayed: true,
          attempts: existing.attempts,
          idempotencyKey: preflight.key,
          requestId,
          payload_hash: preflight.request.payload_hash,
        };
      }

      const storedResult = executionResult === undefined ? null : executionResult;
      ledger.execution_sink[preflight.key] = {
        idempotencyKey: preflight.key,
        requestId,
        payload_hash: preflight.request.payload_hash,
        status: 'succeeded',
        attempts,
        completedAt: Date.now(),
        result: storedResult,
      };
      await this._writeLedgerUnlocked(ledger);

      return {
        result: executionResult,
        replayed: false,
        attempts,
        idempotencyKey: preflight.key,
        requestId,
        payload_hash: preflight.request.payload_hash,
      };
    });
  }

  async verifyAudit() {
    if (this.mode === 'remote') {
      try {
        const result = await this._remoteJson('/audit/verify', { method: 'GET' });
        return {
          valid: Boolean(result?.valid),
          eventCount: Number(result?.eventCount || 0),
          headHash: String(result?.headHash || ''),
          ...(result?.error ? { error: String(result.error) } : {}),
        };
      } catch (err) {
        return {
          valid: false,
          eventCount: 0,
          headHash: '',
          error: `${err.code || 'QBAS_UNAVAILABLE'}: ${err.message}`,
        };
      }
    }

    return this._enqueue(async () => {
      let ledger;
      try {
        ledger = await this._readLedgerUnlocked();
      } catch (err) {
        return {
          valid: false,
          eventCount: 0,
          headHash: '',
          error: `Ledger parse/read failure: ${err.message}`,
        };
      }
      return this._verifyLedgerObject(ledger);
    });
  }

  async getRequest(requestId) {
    if (this.mode === 'remote') {
      return this._remoteJson(`/requests/${encodeURIComponent(requestId)}`, { method: 'GET' });
    }
    return this._enqueue(async () => {
      const ledger = await this._readLedgerUnlocked();
      const req = ledger.requests[requestId];
      return req ? structuredClone(req) : null;
    });
  }

  async listRequests({ status = '' } = {}) {
    if (this.mode === 'remote') {
      const query = status ? `?status=${encodeURIComponent(status)}` : '';
      return this._remoteJson(`/requests${query}`, { method: 'GET' });
    }
    return this._enqueue(async () => {
      const ledger = await this._readLedgerUnlocked();
      const all = Object.values(ledger.requests).sort((a, b) => a.createdAt - b.createdAt);
      const filtered = status ? all.filter(r => r.status === status) : all;
      return structuredClone(filtered);
    });
  }

  async listOpenFuseInbox({ status = '' } = {}) {
    return this._enqueue(async () => {
      const ledger = await this._readLedgerUnlocked();
      const all = Object.values(ledger.openfuse_inbox || {}).sort(
        (a, b) => a.createdAt - b.createdAt,
      );
      const filtered = status ? all.filter(r => r.status === status) : all;
      return structuredClone(filtered);
    });
  }
}
