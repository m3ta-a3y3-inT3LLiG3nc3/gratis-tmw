import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { z } from 'zod';
import { assertPrivacyFence, EntityTreeIsolationError } from './privacy-fence.mjs';
import { assertActiveSurface, DeprecatedSurfaceError } from './qbas-bridge.mjs';

export { DeprecatedSurfaceError, EntityTreeIsolationError };

export function normalizeIcmLaneId(rawLane) {
  if (rawLane === undefined || rawLane === null || rawLane === '') return '';
  if (typeof rawLane === 'number' && Number.isInteger(rawLane) && rawLane >= 0 && rawLane <= 8) {
    return String(rawLane).padStart(2, '0');
  }
  const str = String(rawLane).trim().toLowerCase();
  if (!str) return '';
  const match = /^(?:lane[-_\s]*)?0*([0-8])(?=$|[-_:\s.])/.exec(str);
  if (match) return match[1].padStart(2, '0');
  return str;
}

export const CANONICAL_ICM_MCP_SERVERS = Object.freeze({
  'qb-brain': Object.freeze({
    key: 'qb-brain',
    aliases: Object.freeze(['qb', 'qu3bii', 'qb-scheduler']),
    label: 'Qu3bii (QB) Brain · Sole Scheduler & Approval Authority (:9700)',
    transport: 'http',
    url: 'http://127.0.0.1:9700/mcp',
    localOnly: true,
    strictReadOnlyServer: false,
    readOnlyTools: Object.freeze([
      'status',
      'health',
      'list_schedules',
      'get_schedule',
      'list_approvals',
      'get_topology',
    ]),
    emergencyAllowedTools: Object.freeze([]),
    doubleGatedTools: Object.freeze([]),
    envVarNames: Object.freeze([]),
  }),
  'qb-approval-store': Object.freeze({
    key: 'qb-approval-store',
    aliases: Object.freeze(['qbas']),
    label: 'QBAS Approval Control Plane (:8765)',
    transport: 'http',
    url: 'http://127.0.0.1:8765/mcp',
    localOnly: true,
    strictReadOnlyServer: false,
    readOnlyTools: Object.freeze([
      'status',
      'health',
      'get_request',
      'list_requests',
      'verify_audit',
      'get_holds',
      'list_holds',
    ]),
    emergencyAllowedTools: Object.freeze([]),
    doubleGatedTools: Object.freeze([]),
    envVarNames: Object.freeze([]),
  }),
  'openfuse-inbox': Object.freeze({
    key: 'openfuse-inbox',
    aliases: Object.freeze(['openfuse', 'approvals-inbox']),
    label: 'OpenFuse Approvals Inbox (:8797)',
    transport: 'http',
    url: 'http://127.0.0.1:8797/mcp',
    localOnly: true,
    strictReadOnlyServer: false,
    readOnlyTools: Object.freeze([
      'status',
      'health',
      'list_inbox',
      'list_pending',
      'get_approval',
    ]),
    emergencyAllowedTools: Object.freeze([]),
    doubleGatedTools: Object.freeze([]),
    envVarNames: Object.freeze([]),
  }),
  'hermes-gateway': Object.freeze({
    key: 'hermes-gateway',
    aliases: Object.freeze(['hermes', 'hermes-8642', 'hermes-workhorse']),
    label: 'Hermes Active Workhorse Gateway (:8642)',
    transport: 'http',
    url: 'http://127.0.0.1:8642',
    localOnly: true,
    strictReadOnlyServer: false,
    readOnlyTools: Object.freeze([
      'status',
      'health',
      'ping',
      'list_models',
      'list_workers',
      'get_job',
    ]),
    emergencyAllowedTools: Object.freeze([]),
    doubleGatedTools: Object.freeze([]),
    envVarNames: Object.freeze([]),
  }),
  paperclip: Object.freeze({
    key: 'paperclip',
    aliases: Object.freeze(['paperclip-board']),
    label: 'Paperclip Operations Board (:3100)',
    transport: 'http',
    url: 'http://127.0.0.1:3100',
    localOnly: true,
    strictReadOnlyServer: false,
    readOnlyTools: Object.freeze([
      'status',
      'health',
      'search',
      'read',
      'list_boards',
      'get_board',
      'list_cards',
      'get_card',
    ]),
    emergencyAllowedTools: Object.freeze([]),
    doubleGatedTools: Object.freeze([]),
    envVarNames: Object.freeze([]),
  }),
  openknowledge: Object.freeze({
    key: 'openknowledge',
    mcpId: 'ok-mcp-v2',
    aliases: Object.freeze(['ok-mcp-v2', 'ok', 'research-hub']),
    label: 'Research Hub · OpenKnowledge Retrieval Gateway (:62625)',
    transport: 'http',
    url: 'http://127.0.0.1:62625',
    localOnly: true,
    strictReadOnlyServer: true,
    readOnlyTools: Object.freeze([
      'search',
      'read',
      'ok_search',
      'ok_read',
      'search_notes',
      'read_note',
      'get_document',
      'list_collections',
      'query',
      'status',
      'health',
    ]),
    emergencyAllowedTools: Object.freeze([]),
    doubleGatedTools: Object.freeze([]),
    envVarNames: Object.freeze([]),
  }),
  tana: Object.freeze({
    key: 'tana',
    aliases: Object.freeze(['tana-mcp']),
    label: 'Tana Meeting & Capture Context MCP',
    transport: 'http',
    url: 'http://127.0.0.1:8782/mcp',
    localOnly: false,
    strictReadOnlyServer: false,
    readOnlyTools: Object.freeze([
      'search',
      'read',
      'search_nodes',
      'read_node',
      'get_node',
      'list_workspaces',
      'get_schema',
      'get_transcript',
      'status',
    ]),
    emergencyAllowedTools: Object.freeze([]),
    doubleGatedTools: Object.freeze([]),
    envVarNames: Object.freeze([]),
  }),
  notion: Object.freeze({
    key: 'notion',
    aliases: Object.freeze(['notion-mcp']),
    label: 'Notion Workspace Board & Draft Mirror MCP',
    transport: 'http',
    url: 'http://127.0.0.1:8783/mcp',
    localOnly: false,
    strictReadOnlyServer: false,
    metadata: Object.freeze({
      workspaceBoardId: '4356a0f5-eb38-818c-b6e3-d2707f6e336f',
    }),
    readOnlyTools: Object.freeze([
      'search',
      'read',
      'retrieve_page',
      'retrieve_database',
      'query_database',
      'retrieve_block_children',
      'get_board',
      'read_page',
      'get_self',
      'list_comments',
      'status',
    ]),
    emergencyAllowedTools: Object.freeze([]),
    doubleGatedTools: Object.freeze([]),
    envVarNames: Object.freeze(['NOTION_TOKEN']),
  }),
  affine: Object.freeze({
    key: 'affine',
    aliases: Object.freeze(['affine-board', 'affine-mcp']),
    label: 'AFFiNE Visual Workspace Board (ICM Lane 08 Only)',
    transport: 'http',
    url: 'http://127.0.0.1:3010/mcp',
    localOnly: false,
    strictReadOnlyServer: false,
    laneRestriction: '08',
    readOnlyTools: Object.freeze([
      'status',
      'health',
      'search',
      'read',
      'get_doc',
      'list_docs',
      'get_workspace',
    ]),
    emergencyAllowedTools: Object.freeze([]),
    doubleGatedTools: Object.freeze([]),
    envVarNames: Object.freeze([]),
  }),
  'sentient-os': Object.freeze({
    key: 'sentient-os',
    aliases: Object.freeze(['sentient']),
    label: 'Sentient OS Loopback MCP',
    transport: 'http',
    url: 'http://127.0.0.1/mcp',
    localOnly: true,
    strictReadOnlyServer: false,
    readOnlyTools: Object.freeze([
      'search',
      'read',
      'status',
      'health',
      'get_state',
      'get_context',
      'list_agents',
    ]),
    emergencyAllowedTools: Object.freeze([]),
    doubleGatedTools: Object.freeze([]),
    envVarNames: Object.freeze([]),
  }),
  reflexdesk: Object.freeze({
    key: 'reflexdesk',
    aliases: Object.freeze(['hover', 'hover-reflexdesk', 'hover-bridge']),
    label: 'Hover Read-Only Auto-Bridge (reflexdesk)',
    transport: 'stdio',
    command: 'reflexdesk',
    args: Object.freeze(['mcp']),
    localOnly: true,
    strictReadOnlyServer: false,
    autoBridgeReadOnly: true,
    metadata: Object.freeze({
      mode: 'read-only auto-bridge',
      live: true,
      replaces: 'freefall',
    }),
    readOnlyTools: Object.freeze([
      'status',
      'health',
      'observe',
      'get_active_window',
      'capture_context',
      'read_screen_state',
    ]),
    emergencyAllowedTools: Object.freeze(['stop']),
    doubleGatedTools: Object.freeze(['run_desktop_task']),
    envVarNames: Object.freeze([]),
  }),
});

const ALIAS_LOOKUP = (() => {
  const map = new Map();
  for (const [canonicalKey, profile] of Object.entries(CANONICAL_ICM_MCP_SERVERS)) {
    map.set(canonicalKey, canonicalKey);
    if (profile.mcpId) map.set(profile.mcpId, canonicalKey);
    for (const alias of profile.aliases || []) {
      map.set(alias, canonicalKey);
    }
  }
  return map;
})();

export function resolveIcmServerKey(rawKey) {
  const normalized = String(rawKey || '').trim().toLowerCase();
  if (!normalized) {
    const err = new Error('MCP serverKey is required.');
    err.code = 'INVALID_MCP_SERVER_KEY';
    throw err;
  }
  const mapped = ALIAS_LOOKUP.get(normalized);
  if (mapped) return mapped;
  assertActiveSurface(normalized);
  return normalized;
}

export function validateMcpHttpUrl(rawUrl, { serverKey = '', allowRemoteHttps = false, localOnly = false } = {}) {
  const trimmedInput = String(rawUrl || '').trim();
  let parsed;
  try {
    parsed = new URL(trimmedInput);
  } catch {
    const err = new Error(`Invalid MCP HTTP URL for "${serverKey || 'server'}".`);
    err.code = 'INVALID_MCP_URL';
    throw err;
  }

  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password) {
    const err = new Error(`MCP URL for "${serverKey || 'server'}" must use HTTP(S) without embedded credentials.`);
    err.code = 'INVALID_MCP_URL';
    throw err;
  }

  const formatHref = () =>
    parsed.pathname === '/' && !trimmedInput.endsWith('/') && !parsed.search && !parsed.hash
      ? parsed.origin
      : parsed.href;

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host === '[::1]' || host === '::1') {
    const err = new Error(
      `Rejected MCP URL "${parsed.origin}" for "${serverKey || 'local-mcp'}": Must use 127.0.0.1 instead of localhost to prevent IPv6 ::1 404s.`,
    );
    err.code = 'MCP_LOCALHOST_FORBIDDEN';
    throw err;
  }

  if (host === '127.0.0.1') {
    return formatHref();
  }

  if (localOnly || !allowRemoteHttps) {
    const err = new Error(
      `Non-loopback MCP URL "${parsed.origin}" rejected for "${serverKey || 'server'}": local ICM endpoints must bind strictly to 127.0.0.1.`,
    );
    err.code = 'MCP_NON_LOOPBACK_REJECTED';
    throw err;
  }

  if (parsed.protocol !== 'https:') {
    const err = new Error(`Remote MCP URL for "${serverKey || 'server'}" must use HTTPS.`);
    err.code = 'MCP_INSECURE_REMOTE_URL';
    throw err;
  }

  return formatHref();
}

function collectCandidatePaths(value, out = []) {
  if (!value || out.length >= 32) return out;
  if (typeof value === 'string') {
    if (value.includes('/') || value.includes('\\')) out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectCandidatePaths(item, out);
    return out;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (typeof v === 'string' && (/path|file|dir|folder|vault|uri/i.test(k) || v.includes('/'))) {
        out.push(v);
      } else if (v && typeof v === 'object') {
        collectCandidatePaths(v, out);
      }
    }
  }
  return out;
}

function buildStdioEnv(envVarNames = []) {
  const safe = {
    PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
    HOME: os.homedir(),
    TMPDIR: os.tmpdir(),
    LANG: process.env.LANG || 'C.UTF-8',
  };
  const forbiddenApiKeys = new Set([
    'ANTHROPIC_API_KEY',
    'OPENAI_API_KEY',
    'GEMINI_API_KEY',
    'GOOGLE_API_KEY',
    'GOOGLE_APPLICATION_CREDENTIALS',
  ]);
  for (const name of envVarNames) {
    if (typeof name === 'string' && /^[A-Z_][A-Z0-9_]*$/.test(name) && !forbiddenApiKeys.has(name)) {
      if (process.env[name] !== undefined) {
        safe[name] = process.env[name];
      }
    }
  }
  return safe;
}

function cloneProfile(profile) {
  return {
    key: profile.key,
    ...(profile.mcpId ? { mcpId: profile.mcpId } : {}),
    aliases: [...(profile.aliases || [])],
    label: profile.label || profile.key,
    transport: profile.transport,
    ...(profile.url ? { url: profile.url } : {}),
    ...(profile.command ? { command: profile.command } : {}),
    ...(profile.args ? { args: [...profile.args] } : {}),
    localOnly: Boolean(profile.localOnly),
    allowRemoteHttps: Boolean(profile.allowRemoteHttps),
    strictReadOnlyServer: Boolean(profile.strictReadOnlyServer),
    ...(profile.laneRestriction ? { laneRestriction: String(profile.laneRestriction) } : {}),
    ...(profile.autoBridgeReadOnly ? { autoBridgeReadOnly: true } : {}),
    readOnlyTools: [...(profile.readOnlyTools || [])],
    emergencyAllowedTools: [...(profile.emergencyAllowedTools || [])],
    doubleGatedTools: [...(profile.doubleGatedTools || [])],
    envVarNames: [...(profile.envVarNames || [])],
    ...(profile.metadata ? { metadata: { ...profile.metadata } } : {}),
    enabled: profile.enabled !== false,
  };
}

function normalizeMcpResult(raw) {
  if (raw && typeof raw === 'object' && Array.isArray(raw.content)) {
    return raw;
  }
  return {
    content: [
      {
        type: 'text',
        text: typeof raw === 'string' ? raw : JSON.stringify(raw ?? null),
      },
    ],
    structuredContent: raw && typeof raw === 'object' ? raw : undefined,
  };
}

export class McpBroker {
  constructor({
    directory,
    encrypt,
    decrypt,
    checkPrivacyFence,
    gateMutation,
    onXray,
    activeLaneId = null,
    activeEntityTree = null,
    mockHandlers = {},
    clientFactory = () => new Client({ name: 'm3ta-os-gratis-mcp-broker', version: '0.4.2' }),
    httpTransportFactory = (url, options) => new StreamableHTTPClientTransport(new URL(url), options),
    stdioTransportFactory = params => new StdioClientTransport(params),
    timeoutMs = 20_000,
  } = {}) {
    this.directory = directory;
    this.encrypt = encrypt;
    this.decrypt = decrypt;
    this.checkPrivacyFence = checkPrivacyFence === undefined ? assertPrivacyFence : checkPrivacyFence;
    this.gateMutation = gateMutation;
    this.onXray = onXray;
    this.activeLaneId = activeLaneId ? normalizeIcmLaneId(activeLaneId) : null;
    this.activeEntityTree = activeEntityTree || null;
    this.clientFactory = clientFactory;
    this.httpTransportFactory = httpTransportFactory;
    this.stdioTransportFactory = stdioTransportFactory;
    this.timeoutMs = timeoutMs;
    this.persistQueue = Promise.resolve();
    this.clients = new Map();
    this.mockHandlers = new Map();
    this.servers = new Map();

    for (const [key, profile] of Object.entries(CANONICAL_ICM_MCP_SERVERS)) {
      this.servers.set(key, cloneProfile(profile));
    }
    for (const [rawKey, handler] of Object.entries(mockHandlers || {})) {
      this.setMockHandler(rawKey, handler);
    }
  }

  setActiveContext({ laneId = undefined, entityTree = undefined } = {}) {
    if (laneId !== undefined) {
      this.activeLaneId = laneId ? normalizeIcmLaneId(laneId) : null;
    }
    if (entityTree !== undefined) {
      this.activeEntityTree = entityTree || null;
    }
    return {
      laneId: this.activeLaneId,
      entityTree: this.activeEntityTree,
    };
  }

  _requireVaultCallbacks() {
    if (!this.directory || typeof this.encrypt !== 'function' || typeof this.decrypt !== 'function') {
      throw new Error('McpBroker persistence requires directory, encrypt, and decrypt.');
    }
  }

  async init() {
    this._requireVaultCallbacks();
    await mkdir(this.directory, { recursive: true, mode: 0o700 });
    const vaultFile = path.join(this.directory, 'mcp-servers.secure');
    try {
      const ciphertext = await readFile(vaultFile);
      const parsed = JSON.parse(await this.decrypt(ciphertext));
      if (!parsed || parsed.version !== 1 || typeof parsed.servers !== 'object') {
        throw new Error('Invalid mcp-servers.secure format.');
      }
      for (const [rawKey, saved] of Object.entries(parsed.servers)) {
        this._applyServerConfig(rawKey, saved);
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        throw new Error(`Could not unlock saved MCP server registry: ${error.message}`);
      }
    }
    return this;
  }

  async save() {
    this._requireVaultCallbacks();
    const serializableServers = {};
    for (const [key, server] of this.servers.entries()) {
      serializableServers[key] = {
        key: server.key,
        ...(server.mcpId ? { mcpId: server.mcpId } : {}),
        aliases: server.aliases,
        label: server.label,
        transport: server.transport,
        ...(server.url ? { url: server.url } : {}),
        ...(server.command ? { command: server.command } : {}),
        ...(server.args ? { args: server.args } : {}),
        localOnly: server.localOnly,
        allowRemoteHttps: server.allowRemoteHttps,
        strictReadOnlyServer: server.strictReadOnlyServer,
        ...(server.laneRestriction ? { laneRestriction: server.laneRestriction } : {}),
        ...(server.autoBridgeReadOnly ? { autoBridgeReadOnly: true } : {}),
        readOnlyTools: server.readOnlyTools,
        emergencyAllowedTools: server.emergencyAllowedTools,
        doubleGatedTools: server.doubleGatedTools,
        envVarNames: server.envVarNames,
        ...(server.metadata ? { metadata: server.metadata } : {}),
        enabled: server.enabled !== false,
      };
    }
    const payload = JSON.stringify({ version: 1, servers: serializableServers });
    const writeOp = async () => {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      const tmp = path.join(this.directory, `.mcp-servers-${randomUUID()}`);
      const encrypted = await this.encrypt(payload);
      await writeFile(tmp, encrypted, { mode: 0o600 });
      await rename(tmp, path.join(this.directory, 'mcp-servers.secure'));
    };
    this.persistQueue = this.persistQueue.then(writeOp, writeOp);
    return this.persistQueue;
  }

  _applyServerConfig(rawKey, patch = {}) {
    const key = resolveIcmServerKey(rawKey);
    const canonical = CANONICAL_ICM_MCP_SERVERS[key];
    const existing = this.servers.get(key) || (canonical ? cloneProfile(canonical) : {
      key,
      aliases: [],
      label: patch.label || key,
      transport: patch.transport || 'http',
      localOnly: patch.localOnly !== false,
      allowRemoteHttps: Boolean(patch.allowRemoteHttps),
      strictReadOnlyServer: Boolean(patch.strictReadOnlyServer),
      readOnlyTools: [],
      emergencyAllowedTools: [],
      doubleGatedTools: [],
      envVarNames: [],
      enabled: true,
    });

    const nextTransport = patch.transport || existing.transport;
    if (!['http', 'stdio'].includes(nextTransport)) {
      throw new Error(`Unsupported MCP transport "${nextTransport}" for "${key}".`);
    }

    const localOnly = canonical ? Boolean(canonical.localOnly) : (patch.localOnly ?? existing.localOnly);
    const allowRemoteHttps = localOnly ? false : Boolean(patch.allowRemoteHttps ?? existing.allowRemoteHttps);
    const strictReadOnlyServer = canonical?.strictReadOnlyServer
      ? true
      : Boolean(patch.strictReadOnlyServer ?? existing.strictReadOnlyServer);
    const laneRestriction = canonical?.laneRestriction
      ? String(canonical.laneRestriction)
      : (patch.laneRestriction ?? existing.laneRestriction);
    const autoBridgeReadOnly = canonical?.autoBridgeReadOnly
      ? true
      : Boolean(patch.autoBridgeReadOnly ?? existing.autoBridgeReadOnly);

    let nextUrl = patch.url ?? existing.url;
    if (nextTransport === 'http') {
      nextUrl = validateMcpHttpUrl(nextUrl, {
        serverKey: key,
        allowRemoteHttps,
        localOnly,
      });
    }

    const nextCommand = nextTransport === 'stdio' ? String(patch.command ?? existing.command ?? '').trim() : undefined;
    if (nextTransport === 'stdio' && !nextCommand) {
      throw new Error(`Stdio MCP server "${key}" requires a command.`);
    }

    const envVarNames = Array.isArray(patch.envVarNames)
      ? patch.envVarNames.filter(n => typeof n === 'string' && /^[A-Z_][A-Z0-9_]*$/.test(n))
      : existing.envVarNames;

    const merged = {
      ...existing,
      key,
      label: typeof patch.label === 'string' && patch.label.trim() ? patch.label.trim() : existing.label,
      transport: nextTransport,
      ...(nextTransport === 'http' ? { url: nextUrl } : {}),
      ...(nextTransport === 'stdio'
        ? {
            command: nextCommand,
            args: Array.isArray(patch.args) ? patch.args.map(String) : [...(existing.args || [])],
          }
        : {}),
      localOnly,
      allowRemoteHttps,
      strictReadOnlyServer,
      ...(laneRestriction ? { laneRestriction: String(laneRestriction) } : {}),
      ...(autoBridgeReadOnly ? { autoBridgeReadOnly: true } : {}),
      readOnlyTools: Array.isArray(patch.readOnlyTools)
        ? [...new Set(patch.readOnlyTools.map(String))]
        : existing.readOnlyTools,
      emergencyAllowedTools: canonical
        ? [...canonical.emergencyAllowedTools]
        : Array.isArray(patch.emergencyAllowedTools)
          ? [...new Set(patch.emergencyAllowedTools.map(String))]
          : existing.emergencyAllowedTools,
      doubleGatedTools: canonical?.doubleGatedTools?.length
        ? [...new Set([...canonical.doubleGatedTools, ...(patch.doubleGatedTools || [])])]
        : Array.isArray(patch.doubleGatedTools)
          ? [...new Set(patch.doubleGatedTools.map(String))]
          : existing.doubleGatedTools,
      envVarNames,
      enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : existing.enabled !== false,
    };

    if (patch.handler) {
      this.setMockHandler(key, patch.handler);
    }

    this.servers.set(key, merged);
    return cloneProfile(merged);
  }

  async configureServer(rawKey, patch = {}, { persist = Boolean(this.directory && this.encrypt) } = {}) {
    const key = resolveIcmServerKey(rawKey);
    await this._closeClient(key);
    const updated = this._applyServerConfig(key, patch);
    if (persist) {
      await this.save();
    }
    return updated;
  }

  setMockHandler(rawKey, handlerOrMap) {
    const key = resolveIcmServerKey(rawKey);
    if (!handlerOrMap) {
      this.mockHandlers.delete(key);
      return;
    }
    this.mockHandlers.set(key, handlerOrMap);
  }

  getServer(rawKey) {
    const key = resolveIcmServerKey(rawKey);
    const server = this.servers.get(key);
    if (!server) {
      const err = new Error(`Unknown MCP server "${rawKey}".`);
      err.code = 'UNKNOWN_MCP_SERVER';
      throw err;
    }
    return cloneProfile(server);
  }

  listServers({ bot } = {}) {
    const allowedSet = this._allowedSetForBot(bot);
    const items = [];
    for (const server of this.servers.values()) {
      if (allowedSet && !allowedSet.has(server.key)) continue;
      items.push(cloneProfile(server));
    }
    return items;
  }

  _allowedSetForBot(bot) {
    if (!bot || !Array.isArray(bot.allowedMcps)) return null;
    const set = new Set();
    for (const entry of bot.allowedMcps) {
      try {
        set.add(resolveIcmServerKey(entry));
      } catch {
        // Ignore unrecognized non-broker keys such as 't3' or 'composio'
      }
    }
    return set;
  }

  _assertBotAllowed(bot, canonicalKey) {
    const allowedSet = this._allowedSetForBot(bot);
    if (allowedSet && !allowedSet.has(canonicalKey)) {
      const err = new Error(
        `Bot "${bot?.name || bot?.id || 'assistant'}" is not authorized to use MCP server "${canonicalKey}".`,
      );
      err.code = 'MCP_BOT_NOT_ALLOWED';
      throw err;
    }
  }

  async _getClient(canonicalKey, server) {
    let existing = this.clients.get(canonicalKey);
    if (existing) return existing;

    const connectPromise = (async () => {
      let transport;
      if (server.transport === 'http') {
        const verifiedUrl = validateMcpHttpUrl(server.url, {
          serverKey: canonicalKey,
          allowRemoteHttps: server.allowRemoteHttps,
          localOnly: server.localOnly,
        });
        transport = this.httpTransportFactory(verifiedUrl, {
          reconnectionOptions: { maxRetries: 0 },
        });
      } else {
        transport = this.stdioTransportFactory({
          command: server.command,
          args: server.args || [],
          env: buildStdioEnv(server.envVarNames || []),
          stderr: 'pipe',
        });
      }
      const client = this.clientFactory();
      await client.connect(transport, { timeout: this.timeoutMs });
      return client;
    })().catch(error => {
      this.clients.delete(canonicalKey);
      throw error;
    });

    this.clients.set(canonicalKey, connectPromise);
    return connectPromise;
  }

  async _closeClient(canonicalKey) {
    const pending = this.clients.get(canonicalKey);
    this.clients.delete(canonicalKey);
    if (!pending) return;
    try {
      const client = await pending;
      await client.close();
    } catch {
      // Ignore close errors
    }
  }

  async close() {
    const keys = [...this.clients.keys()];
    await Promise.allSettled(keys.map(k => this._closeClient(k)));
    await this.persistQueue;
  }

  async callTool({
    serverKey,
    toolName,
    input = {},
    bot,
    conversationId,
    laneId,
    lane,
    activeEntityTree,
    checkPrivacyFence,
    gateMutation,
    onXray,
  } = {}) {
    const canonicalKey = resolveIcmServerKey(serverKey);
    if (typeof toolName !== 'string' || !toolName.trim() || toolName.length > 160) {
      const err = new Error('MCP toolName must be a non-empty string.');
      err.code = 'INVALID_MCP_TOOL_NAME';
      throw err;
    }
    const cleanTool = toolName.trim();
    const server = this.servers.get(canonicalKey);
    if (!server || server.enabled === false) {
      const err = new Error(`MCP server "${canonicalKey}" is not configured or is disabled.`);
      err.code = 'MCP_SERVER_UNAVAILABLE';
      throw err;
    }

    if (server.transport === 'http') {
      validateMcpHttpUrl(server.url, {
        serverKey: canonicalKey,
        allowRemoteHttps: server.allowRemoteHttps,
        localOnly: server.localOnly,
      });
    }

    // Enforce ICM Lane restrictions (e.g., AFFiNE strictly restricted to Lane 08)
    if (server.laneRestriction) {
      const rawLane =
        laneId !== undefined
          ? laneId
          : lane !== undefined
            ? lane
            : input?.laneId !== undefined
              ? input.laneId
              : input?.lane !== undefined
                ? input.lane
                : this.activeLaneId;
      const effectiveLane = normalizeIcmLaneId(rawLane);
      if (effectiveLane !== server.laneRestriction) {
        throw Object.assign(
          new Error(`AFFiNE is restricted strictly to ICM Lane ${server.laneRestriction}.`),
          {
            code: 'AFFINE_LANE_RESTRICTED',
            laneRestriction: server.laneRestriction,
            laneId: effectiveLane || null,
          },
        );
      }
    }

    const emitXray = onXray || this.onXray || (() => {});
    const traceId = randomUUID();
    const activityName = `mcp_${canonicalKey}_${cleanTool}`;
    const startedAt = Date.now();

    this._assertBotAllowed(bot, canonicalKey);

    const isReadOnly = server.readOnlyTools.includes(cleanTool);
    const isEmergencyAllowed = server.emergencyAllowedTools.includes(cleanTool);
    const doubleGatedHoverRust = Boolean(
      canonicalKey === 'reflexdesk'
      && (server.doubleGatedTools.includes(cleanTool) || (!isReadOnly && !isEmergencyAllowed)),
    );

    emitXray({
      id: traceId,
      kind: 'mcp',
      name: activityName,
      serverKey: canonicalKey,
      toolName: cleanTool,
      botId: bot?.id,
      botName: bot?.name,
      conversationId,
      readOnly: isReadOnly,
      emergencyAllowed: isEmergencyAllowed,
      doubleGatedHoverRust,
      input,
      status: 'running',
      startedAt,
    });

    try {
      // 1. Mandatory Privacy Fence + Entity Tree Isolation inspection BEFORE any read or write call
      const fence = checkPrivacyFence || this.checkPrivacyFence;
      if (typeof fence === 'function') {
        const serializedInput = JSON.stringify(input ?? {});
        const filePaths = collectCandidatePaths(input);
        const effectiveEntityTree =
          activeEntityTree !== undefined ? activeEntityTree : (this.activeEntityTree || undefined);
        const fenceOutcome = await fence({
          text: `${canonicalKey}.${cleanTool}\n${serializedInput}`,
          filePaths,
          toolName: cleanTool,
          serverKey: canonicalKey,
          input,
          payload: input,
          surface: canonicalKey,
          ...(effectiveEntityTree ? { activeEntityTree: effectiveEntityTree } : {}),
        });
        if (fenceOutcome && fenceOutcome.allowed === false) {
          if (fenceOutcome.entityTreeViolation) {
            throw new EntityTreeIsolationError(
              `Entity Tree Isolation blocked MCP call "${canonicalKey}.${cleanTool}": ${(fenceOutcome.reasons || ['mixed entity trees']).join('; ')}`,
              {
                detectedTrees: fenceOutcome.detectedEntityTrees || [],
                activeEntityTree: fenceOutcome.activeEntityTree || effectiveEntityTree || null,
                reasons: fenceOutcome.reasons || [],
                surface: canonicalKey,
              },
            );
          }
          const fenceErr = new Error(
            `Privacy Fence blocked MCP call "${canonicalKey}.${cleanTool}": ${(fenceOutcome.reasons || ['restricted content']).join('; ')}`,
          );
          fenceErr.code = 'PRIVACY_FENCE_BLOCKED';
          fenceErr.reasons = fenceOutcome.reasons || [];
          fenceErr.matchedPaths = fenceOutcome.matchedPaths || [];
          fenceErr.matchedMarkers = fenceOutcome.matchedMarkers || [];
          throw fenceErr;
        }
      }

      // 2. OpenKnowledge (:62625 / ok-mcp-v2) is strictly a read-only retrieval gateway
      if ((canonicalKey === 'openknowledge' || server.strictReadOnlyServer) && !isReadOnly) {
        const roErr = new Error(
          `OpenKnowledge (ok-mcp-v2) is a read-only retrieval gateway; mutating tool "${cleanTool}" is forbidden. Route knowledge captures through Global-Research-Hub/inbox/.`,
        );
        roErr.code = 'OPENKNOWLEDGE_WRITE_BLOCKED';
        throw roErr;
      }

      // 3. Mandatory QBAS mutation preflight gate for any non-read-only, non-emergency tool
      let gateReceipt = null;
      if (!isReadOnly && !isEmergencyAllowed) {
        const gate = gateMutation || this.gateMutation;
        if (typeof gate !== 'function') {
          const gateMissingErr = new Error(
            `Mutating MCP call "${canonicalKey}.${cleanTool}" requires a QBAS gateMutation handler (fail-closed).`,
          );
          gateMissingErr.code = 'QBAS_GATE_REQUIRED';
          throw gateMissingErr;
        }

        emitXray({
          id: traceId,
          kind: 'mcp',
          name: activityName,
          serverKey: canonicalKey,
          toolName: cleanTool,
          botId: bot?.id,
          botName: bot?.name,
          conversationId,
          doubleGatedHoverRust,
          input,
          status: 'approval',
          startedAt,
        });

        const decision = await gate({
          serverKey: canonicalKey,
          requestedServerKey: serverKey,
          toolName: cleanTool,
          input,
          bot,
          conversationId,
          doubleGatedHoverRust,
        });

        const approved = Boolean(
          decision === true
          || (decision && typeof decision === 'object' && decision.approved !== false && decision.allowed !== false),
        );
        if (!approved) {
          emitXray({
            id: traceId,
            kind: 'mcp',
            name: activityName,
            serverKey: canonicalKey,
            toolName: cleanTool,
            botId: bot?.id,
            botName: bot?.name,
            conversationId,
            doubleGatedHoverRust,
            status: 'denied',
            finishedAt: Date.now(),
          });
          const deniedErr = new Error(
            decision?.reason || `QBAS approval gate denied mutating MCP call "${canonicalKey}.${cleanTool}".`,
          );
          deniedErr.code = decision?.code || 'QBAS_MUTATION_DENIED';
          throw deniedErr;
        }
        gateReceipt = typeof decision === 'object' ? decision : { approved: true };
      }

      // 4. Dispatch to injected mock handler (for deterministic shadow tests) or real MCP transport
      let rawResult;
      const mock = this.mockHandlers.get(canonicalKey);
      if (mock) {
        if (typeof mock === 'function') {
          rawResult = await mock({
            serverKey: canonicalKey,
            toolName: cleanTool,
            input,
            bot,
            conversationId,
            doubleGatedHoverRust,
            gateReceipt,
          });
        } else if (typeof mock === 'object' && typeof mock[cleanTool] === 'function') {
          rawResult = await mock[cleanTool](input, {
            serverKey: canonicalKey,
            toolName: cleanTool,
            bot,
            conversationId,
            doubleGatedHoverRust,
            gateReceipt,
          });
        } else {
          const missingToolErr = new Error(`Mock MCP server "${canonicalKey}" does not expose tool "${cleanTool}".`);
          missingToolErr.code = 'MCP_TOOL_NOT_FOUND';
          throw missingToolErr;
        }
      } else {
        const client = await this._getClient(canonicalKey, server);
        rawResult = await client.callTool(
          { name: cleanTool, arguments: input || {} },
          undefined,
          { timeout: this.timeoutMs },
        );
      }

      const normalized = normalizeMcpResult(rawResult);
      const finishedAt = Date.now();
      emitXray({
        id: traceId,
        kind: 'mcp',
        name: activityName,
        serverKey: canonicalKey,
        toolName: cleanTool,
        botId: bot?.id,
        botName: bot?.name,
        conversationId,
        readOnly: isReadOnly,
        emergencyAllowed: isEmergencyAllowed,
        doubleGatedHoverRust,
        gateReceipt,
        result: normalized,
        status: normalized.isError ? 'error' : 'complete',
        startedAt,
        finishedAt,
      });

      return {
        ...normalized,
        serverKey: canonicalKey,
        toolName: cleanTool,
        readOnly: isReadOnly,
        emergencyAllowed: isEmergencyAllowed,
        doubleGatedHoverRust,
        ...(gateReceipt ? { gateReceipt } : {}),
      };
    } catch (error) {
      emitXray({
        id: traceId,
        kind: 'mcp',
        name: activityName,
        serverKey: canonicalKey,
        toolName: cleanTool,
        botId: bot?.id,
        botName: bot?.name,
        conversationId,
        doubleGatedHoverRust,
        status: error?.code === 'QBAS_MUTATION_DENIED' ? 'denied' : 'error',
        detail: String(error?.message || error).slice(0, 500),
        startedAt,
        finishedAt: Date.now(),
      });
      throw error;
    }
  }

  toolDefinitions({ bot, conversationId, checkPrivacyFence, gateMutation, onXray } = {}) {
    const asText = value => ({
      content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }],
    });

    const listShape = {};
    const callShape = {
      serverKey: z.string().min(1).max(80),
      toolName: z.string().min(1).max(160),
      input: z.record(z.string(), z.unknown()).optional(),
      laneId: z.union([z.string(), z.number()]).optional(),
    };

    return [
      {
        name: 'list_local_mcps',
        description: 'List local M3ta-OS ICM MCP servers (127.0.0.1 HTTP & stdio) permitted for this bot, including read-only and QBAS-gated tools.',
        inputShape: listShape,
        schema: z.object(listShape),
        execute: async () => this.listServers({ bot }),
        handler: async () => asText(this.listServers({ bot })),
      },
      {
        name: 'call_local_mcp',
        description: 'Call a tool on an allowed local M3ta-OS ICM MCP server (qb-brain :9700, qb-approval-store :8765, openfuse-inbox :8797, hermes-gateway :8642, paperclip :3100, openknowledge :62625, tana, notion, affine [Lane 08 only], sentient-os, reflexdesk / hover). Enforces Human-Only Privacy Fence, Entity Tree Isolation, and QBAS preflight on mutations.',
        inputShape: callShape,
        schema: z.object(callShape),
        execute: async ({ serverKey, toolName, input = {}, laneId }) =>
          this.callTool({ serverKey, toolName, input, laneId, bot, conversationId, checkPrivacyFence, gateMutation, onXray }),
        handler: async ({ serverKey, toolName, input = {}, laneId }) =>
          this.callTool({ serverKey, toolName, input, laneId, bot, conversationId, checkPrivacyFence, gateMutation, onXray }),
      },
    ];
  }
}
