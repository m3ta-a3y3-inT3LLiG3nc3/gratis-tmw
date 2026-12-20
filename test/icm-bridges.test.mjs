import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { promisify } from 'node:util';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';

import {
  ALLOWLISTED_SKILL_SCRIPTS,
  SkillsBridge,
} from '../src/skills-bridge.mjs';
import {
  CANONICAL_ICM_MCP_SERVERS,
  McpBroker,
  resolveIcmServerKey,
  validateMcpHttpUrl,
} from '../src/mcp-broker.mjs';
import { startLocalBridge } from '../src/local-bridge.mjs';
import {
  inspectHermesDirectory,
  migrateHermesOffline,
} from '../scripts/migrate-hermes-to-gratis.mjs';

const execFileAsync = promisify(execFile);

async function makeTempDir(prefix) {
  return mkdtemp(path.join(os.tmpdir(), prefix));
}

test('SkillsBridge progressive discovery, load, resource confinement, deprecation guard, and scrubbed audit receipt', async t => {
  const root = await makeTempDir('gratis-skills-bridge-');
  t.after(async () => rm(root, { recursive: true, force: true }));

  const skillsDir = path.join(root, 'skills');
  const receiptsDir = path.join(root, 'receipts');
  const outsideDir = path.join(root, 'outside');
  await mkdir(skillsDir, { recursive: true });
  await mkdir(outsideDir, { recursive: true });
  await writeFile(path.join(outsideDir, 'secret.md'), 'TOP_SECRET_OUTSIDE_FILE', 'utf8');

  // Optional catalog.json enriching group metadata
  await writeFile(
    path.join(skillsDir, 'catalog.json'),
    JSON.stringify({
      skills: [
        { name: 'icm-clean-skill', group: 'architecture' },
        { name: 'legacy-hermes-skill', group: 'migration' },
      ],
    }),
    'utf8',
  );

  // 1. Clean skill with references, templates, allowlisted + non-allowlisted scripts
  const cleanDir = path.join(skillsDir, 'icm-clean-skill');
  await mkdir(path.join(cleanDir, 'references'), { recursive: true });
  await mkdir(path.join(cleanDir, 'templates'), { recursive: true });
  await mkdir(path.join(cleanDir, 'scripts'), { recursive: true });

  await writeFile(
    path.join(cleanDir, 'SKILL.md'),
    [
      '---',
      'name: icm-clean-skill',
      'description: Audit M3ta-OS ICM topologies on 127.0.0.1 with zero launchctl daemons.',
      '---',
      '# ICM Clean Skill',
      '',
      'Do not route live writes to Obsidian; keep Obsidian read-only and zero launchctl.',
      'FULL_BODY_MARKER_SHOULD_NOT_LEAK_IN_DISCOVER',
    ].join('\n'),
    'utf8',
  );
  await writeFile(path.join(cleanDir, 'references', 'surface-map.md'), '# Surface Map\n127.0.0.1:8765 -> QBAS\n', 'utf8');
  await writeFile(path.join(cleanDir, 'templates', 'brief.md'), 'Template for C0ACH M3TA\n', 'utf8');
  await symlink(path.join(outsideDir, 'secret.md'), path.join(cleanDir, 'references', 'escape.md'));

  // Allowlisted python script verifying API keys are scrubbed from env
  await writeFile(
    path.join(cleanDir, 'scripts', 'skill_lint.py'),
    [
      'import json, os, sys',
      'leaked = [k for k in os.environ if k.endswith("_API_KEY") or k in ("ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY")]',
      'print(json.dumps({"ok": len(leaked) == 0, "leaked": leaked, "args": sys.argv[1:]}))',
    ].join('\n'),
    'utf8',
  );
  await writeFile(path.join(cleanDir, 'scripts', 'arbitrary_exec.py'), 'print("forbidden")\n', 'utf8');

  // 2. Legacy skill with deprecated hermes + launchctl + obsidian write directives and >250 lines
  const legacyDir = path.join(skillsDir, 'legacy-hermes-skill');
  await mkdir(legacyDir, { recursive: true });
  const paddingLines = Array.from({ length: 255 }, (_, idx) => `Context line ${idx + 1}`).join('\n');
  await writeFile(
    path.join(legacyDir, 'SKILL.md'),
    [
      '---',
      'name: legacy-hermes-skill',
      'description: Legacy routine runner needing ICM migration.',
      'group: migration',
      '---',
      '# Legacy Skill',
      'Run `hermes start --daemon` to boot the background worker.',
      'launchctl load ~/Library/LaunchAgents/com.legacy.agent.plist',
      'Write directly to Obsidian vault notes after each run.',
      paddingLines,
    ].join('\n'),
    'utf8',
  );

  // 3. Escaping skill symlink directory
  await mkdir(path.join(outsideDir, 'escaped-skill'), { recursive: true });
  await writeFile(path.join(outsideDir, 'escaped-skill', 'SKILL.md'), '---\nname: escaped-skill\n---\n', 'utf8');
  await symlink(path.join(outsideDir, 'escaped-skill'), path.join(skillsDir, 'escaped-skill'));

  const bridge = new SkillsBridge({ skillsDir, receiptsDir });
  assert.equal(ALLOWLISTED_SKILL_SCRIPTS.includes('skill_lint.py'), true);

  // Tier 1: progressive discover omits full SKILL.md body & skips escaping symlinks
  const discovered = await bridge.discover({ query: '127.0.0.1', group: 'architecture', limit: 10 });
  assert.equal(discovered.count, 1);
  assert.equal(discovered.matches[0].name, 'icm-clean-skill');
  assert.equal(JSON.stringify(discovered).includes('FULL_BODY_MARKER_SHOULD_NOT_LEAK_IN_DISCOVER'), false);

  // Tier 2: load clean skill (negative "Do not route live writes to Obsidian / zero launchctl" has 0 warnings)
  const cleanLoaded = await bridge.load({ name: 'icm-clean-skill' });
  assert.equal(cleanLoaded.withinLineBudget, true);
  assert.equal(cleanLoaded.deprecatedWarnings.length, 0);
  assert.equal(cleanLoaded.executionBlocked, false);
  assert.deepEqual(cleanLoaded.references, ['references/surface-map.md']);
  assert.deepEqual(cleanLoaded.templates, ['templates/brief.md']);
  assert.deepEqual(cleanLoaded.allowlistedScripts, ['skill_lint.py']);

  // Tier 2: load synthetic legacy skill triggers hermes/launchctl/obsidian-write warnings & blocks directives
  const legacyLoaded = await bridge.load({ name: 'legacy-hermes-skill' });
  assert.equal(legacyLoaded.lineLimitExceeded, true);
  assert.equal(legacyLoaded.executionBlocked, true);
  assert.ok(legacyLoaded.deprecatedWarnings.some(w => /hermes/i.test(w)));
  assert.ok(legacyLoaded.deprecatedWarnings.some(w => /launchctl/i.test(w)));
  assert.ok(legacyLoaded.deprecatedWarnings.some(w => /obsidian/i.test(w)));
  assert.equal(legacyLoaded.content.includes('launchctl load'), false);
  assert.equal(legacyLoaded.content.includes('BLOCKED DEPRECATED ICM DIRECTIVE'), true);

  await assert.rejects(
    () => bridge.load({ name: 'legacy-hermes-skill', failOnDeprecatedDirective: true }),
    err => err.code === 'DEPRECATED_SKILL_DIRECTIVE',
  );

  // Slug & symlink escape checks
  await assert.rejects(() => bridge.load({ name: '../outside' }), err => err.code === 'INVALID_SKILL_SLUG');
  await assert.rejects(() => bridge.load({ name: 'escaped-skill' }), err => err.code === 'SKILL_SYMLINK_ESCAPE');

  // Tier 3: readResource reads valid references/templates & blocks symlink escapes / outside subdirs
  const refDoc = await bridge.readResource({ name: 'icm-clean-skill', resourcePath: 'references/surface-map.md' });
  assert.match(refDoc.content, /127\.0\.0\.1:8765 -> QBAS/);

  await assert.rejects(
    () => bridge.readResource({ name: 'icm-clean-skill', resourcePath: 'references/escape.md' }),
    err => err.code === 'SKILL_SYMLINK_ESCAPE',
  );
  await assert.rejects(
    () => bridge.readResource({ name: 'icm-clean-skill', resourcePath: 'scripts/skill_lint.py' }),
    err => err.code === 'RESOURCE_OUTSIDE_ALLOWED_DIRS',
  );

  // Tier 3: runAuditScript rejects non-allowlisted scripts, scrubs API keys, and writes 0o600 receipt JSON
  await assert.rejects(
    () => bridge.runAuditScript({ name: 'icm-clean-skill', script: 'arbitrary_exec.py' }),
    err => err.code === 'SCRIPT_NOT_ALLOWLISTED',
  );

  const previousGemKey = process.env.GEMINI_API_KEY;
  const previousAnthKey = process.env.ANTHROPIC_API_KEY;
  process.env.GEMINI_API_KEY = 'synthetic-test-only-key';
  process.env.ANTHROPIC_API_KEY = 'synthetic-test-only-anth';
  let auditResult;
  try {
    auditResult = await bridge.runAuditScript({
      name: 'icm-clean-skill',
      script: 'skill_lint.py',
      args: ['--strict'],
    });
  } finally {
    if (previousGemKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousGemKey;
    if (previousAnthKey === undefined) delete process.env.ANTHROPIC_API_KEY;
    else process.env.ANTHROPIC_API_KEY = previousAnthKey;
  }

  assert.equal(auditResult.ok, true);
  const parsedStdout = JSON.parse(auditResult.stdout.trim());
  assert.deepEqual(parsedStdout, { ok: true, leaked: [], args: ['--strict'] });

  const dateFolder = auditResult.timestamp.slice(0, 10);
  assert.equal(path.dirname(auditResult.receiptPath), path.join(receiptsDir, dateFolder));
  assert.match(path.basename(auditResult.receiptPath), /^\d+-icm-clean-skill-skill_lint\.py\.json$/);
  const savedReceipt = JSON.parse(await readFile(auditResult.receiptPath, 'utf8'));
  assert.equal(savedReceipt.skill, 'icm-clean-skill');
  assert.equal(savedReceipt.script, 'skill_lint.py');
  const receiptStat = await stat(auditResult.receiptPath);
  assert.equal(receiptStat.mode & 0o777, 0o600);

  // Tool definitions smoke check
  const defs = bridge.toolDefinitions();
  assert.deepEqual(
    defs.map(d => d.name),
    ['discover_skills', 'load_skill', 'read_skill_resource', 'run_skill_audit_script'],
  );
  const toolResp = await defs[0].handler({ query: '127.0.0.1' });
  assert.equal(JSON.parse(toolResp.content[0].text).count, 1);
});

test('McpBroker enforces 127.0.0.1 loopback, OpenKnowledge read-only, Privacy Fence, per-bot allowlists, QBAS gating, and ReflexDesk double-gate', async t => {
  const dataDir = await makeTempDir('gratis-mcp-broker-');
  t.after(async () => rm(dataDir, { recursive: true, force: true }));

  const encrypt = async plaintext => Buffer.from(`ENC:${plaintext}`, 'utf8');
  const decrypt = async buf => {
    const str = buf.toString('utf8');
    if (!str.startsWith('ENC:')) throw new Error('corrupt vault');
    return str.slice(4);
  };

  // Start a real loopback StreamableHTTP MCP server on 127.0.0.1:<ephemeral>/mcp for sentient-os
  const httpServer = createServer(async (req, res) => {
    if (req.method !== 'POST' || req.url !== '/mcp') {
      res.writeHead(405).end();
      return;
    }
    let body = '';
    for await (const chunk of req) body += chunk;
    const mcp = new McpServer({ name: 'mock-sentient-os', version: '1.0.0' });
    mcp.registerTool(
      'read',
      { description: 'Read Sentient OS state', inputSchema: { topic: z.string() } },
      async ({ topic }) => ({
        content: [{ type: 'text', text: JSON.stringify({ surface: 'sentient-os', topic, bind: '127.0.0.1' }) }],
      }),
    );
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      void transport.close();
      void mcp.close();
    });
    await mcp.connect(transport);
    await transport.handleRequest(req, res, JSON.parse(body));
  });
  await new Promise((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(0, '127.0.0.1', resolve);
  });
  t.after(async () => {
    httpServer.closeAllConnections?.();
    await new Promise(resolve => httpServer.close(resolve));
  });
  const sentientPort = httpServer.address().port;

  const xrayEvents = [];
  const gateCalls = [];

  const checkPrivacyFence = async ({ text }) => {
    if (/00-Inbox|#spiritual|verbatim:\s*true/i.test(text)) {
      const err = new Error('Blocked by Human-Only Privacy Fence');
      err.code = 'PRIVACY_FENCE_BLOCKED';
      throw err;
    }
    return { allowed: true };
  };

  const gateMutation = async req => {
    gateCalls.push(req);
    if (req.input?.denyInQbas) {
      return { approved: false, code: 'HOLD_ACTIVE', reason: 'Standing hold posting is active' };
    }
    return { approved: true, requestId: `qbas-${gateCalls.length}`, idempotencyKey: `idem-${gateCalls.length}` };
  };

  const broker = await new McpBroker({
    directory: dataDir,
    encrypt,
    decrypt,
    checkPrivacyFence,
    gateMutation,
    onXray: evt => xrayEvents.push(evt),
    mockHandlers: {
      openknowledge: {
        search: async ({ query }) => ({ hits: [{ path: 'Global-Research-Hub/inbox/icm.md', query }] }),
        read: async ({ docId }) => ({ docId, text: 'Canonical ICM note summary' }),
        upsert: async () => ({ shouldNeverRun: true }),
      },
      notion: {
        retrieve_database: async ({ databaseId }) => ({ databaseId, title: 'Workspace Board' }),
        create_page: async ({ title }) => ({ pageId: 'notion-draft-1', title, draft: true }),
      },
      tana: {
        read_node: async ({ nodeId }) => ({ nodeId, meeting: 'Weekly ICM Sync' }),
        propose_node: async ({ name }) => ({ proposalId: 'tana-prop-1', name }),
      },
      'hermes-gateway': {
        status: async () => ({ status: 'online', endpoint: 'http://127.0.0.1:8642', role: 'workhorse' }),
      },
      affine: {
        get_doc: async ({ docId }) => ({ docId, workspace: 'Lane 08 Spatial Canvas' }),
      },
      reflexdesk: {
        status: async () => ({ state: 'idle', incognitoShield: true }),
        stop: async () => ({ stopped: true, emergency: true }),
        run_desktop_task: async ({ goal }) => ({ executed: true, goal, rustCardConfirmed: true }),
      },
    },
  }).init();
  t.after(async () => broker.close());

  // Verify canonical servers, ports & aliases exist
  assert.equal(CANONICAL_ICM_MCP_SERVERS['qb-brain'].url, 'http://127.0.0.1:9700/mcp');
  assert.equal(CANONICAL_ICM_MCP_SERVERS['qb-approval-store'].url, 'http://127.0.0.1:8765/mcp');
  assert.equal(CANONICAL_ICM_MCP_SERVERS['openfuse-inbox'].url, 'http://127.0.0.1:8797/mcp');
  assert.equal(CANONICAL_ICM_MCP_SERVERS['hermes-gateway'].url, 'http://127.0.0.1:8642');
  assert.equal(CANONICAL_ICM_MCP_SERVERS.paperclip.url, 'http://127.0.0.1:3100');
  assert.equal(CANONICAL_ICM_MCP_SERVERS.openknowledge.url, 'http://127.0.0.1:62625');
  assert.equal(CANONICAL_ICM_MCP_SERVERS.affine.laneRestriction, '08');
  assert.equal(CANONICAL_ICM_MCP_SERVERS.reflexdesk.autoBridgeReadOnly, true);
  assert.equal(resolveIcmServerKey('ok-mcp-v2'), 'openknowledge');
  assert.equal(resolveIcmServerKey('qbas'), 'qb-approval-store');
  assert.equal(resolveIcmServerKey('hermes'), 'hermes-gateway');
  assert.equal(resolveIcmServerKey('hover'), 'reflexdesk');

  // Strict 127.0.0.1 enforcement: localhost MUST be rejected on sentient-os & local ICM endpoints
  assert.throws(
    () => validateMcpHttpUrl('http://localhost:8784/mcp', { serverKey: 'sentient-os', localOnly: true }),
    err => err.code === 'MCP_LOCALHOST_FORBIDDEN' && /Must use 127\.0\.0\.1 instead of localhost/.test(err.message),
  );
  await assert.rejects(
    () => broker.configureServer('sentient-os', { url: `http://localhost:${sentientPort}/mcp` }),
    err => err.code === 'MCP_LOCALHOST_FORBIDDEN',
  );
  await assert.rejects(
    () => broker.configureServer('sentient-os', { url: 'https://remote.example.com/mcp', allowRemoteHttps: true }),
    err => err.code === 'MCP_NON_LOOPBACK_REJECTED',
  );

  // Configure sentient-os to our real 127.0.0.1 loopback MCP server & verify encrypted persistence
  await broker.configureServer('sentient-os', { url: `http://127.0.0.1:${sentientPort}/mcp` });
  const secureStat = await stat(path.join(dataDir, 'mcp-servers.secure'));
  assert.equal(secureStat.mode & 0o777, 0o600);

  // Reload in a second broker instance to prove encrypted registry persistence
  const reloadedBroker = await new McpBroker({ directory: dataDir, encrypt, decrypt }).init();
  assert.equal(reloadedBroker.getServer('sentient-os').url, `http://127.0.0.1:${sentientPort}/mcp`);
  assert.equal(reloadedBroker.getServer('affine').laneRestriction, '08');
  await reloadedBroker.close();

  // Active hermes-gateway (:8642) is permitted, while retired freefall & openclaw fail closed with DEPRECATED_SURFACE
  const hermesStatus = await broker.callTool({ serverKey: 'hermes-gateway', toolName: 'status' });
  assert.equal(hermesStatus.structuredContent.endpoint, 'http://127.0.0.1:8642');
  await assert.rejects(
    () => broker.callTool({ serverKey: 'freefall', toolName: 'status' }),
    err => err.code === 'DEPRECATED_SURFACE',
  );
  await assert.rejects(
    () => broker.callTool({ serverKey: 'openclaw', toolName: 'status' }),
    err => err.code === 'DEPRECATED_SURFACE',
  );

  // AFFiNE strictly restricted to ICM Lane 08
  await assert.rejects(
    () => broker.callTool({ serverKey: 'affine', toolName: 'get_doc', input: { docId: 'd-1' } }),
    err => err.code === 'AFFINE_LANE_RESTRICTED',
  );
  await assert.rejects(
    () => broker.callTool({ serverKey: 'affine', toolName: 'get_doc', input: { docId: 'd-1' }, laneId: '03' }),
    err => err.code === 'AFFINE_LANE_RESTRICTED',
  );
  const affineInLane08 = await broker.callTool({
    serverKey: 'affine',
    toolName: 'get_doc',
    input: { docId: 'd-1' },
    laneId: '08',
  });
  assert.equal(affineInLane08.structuredContent.workspace, 'Lane 08 Spatial Canvas');

  const archivistBot = {
    id: 'bot-archivist',
    name: 'Archivist',
    allowedMcps: ['qbas', 'ok-mcp-v2', 'tana', 'notion', 'sentient-os'],
  };
  const ledgerBot = {
    id: 'bot-ledger',
    name: 'Ledger',
    allowedMcps: ['qbas', 'notion'],
  };
  const qbBot = {
    id: 'bot-qb',
    name: 'Qu3bii (QB)',
    allowedMcps: ['qbas', 'ok-mcp-v2', 'notion', 'tana', 'sentient-os', 'reflexdesk'],
  };

  // Per-bot allowlist enforcement: Ledger cannot call reflexdesk
  await assert.rejects(
    () => broker.callTool({ serverKey: 'reflexdesk', toolName: 'status', bot: ledgerBot }),
    err => err.code === 'MCP_BOT_NOT_ALLOWED',
  );

  // Knowledge Triad read-only calls succeed with zero gateMutation calls
  const okSearch = await broker.callTool({
    serverKey: 'ok-mcp-v2',
    toolName: 'search',
    input: { query: 'Knowledge Triad' },
    bot: archivistBot,
    conversationId: 'conv-1',
  });
  assert.equal(okSearch.readOnly, true);
  assert.equal(okSearch.structuredContent.hits.length, 1);

  const okRead = await broker.callTool({
    serverKey: 'openknowledge',
    toolName: 'read',
    input: { docId: 'icm-1' },
    bot: archivistBot,
    conversationId: 'conv-1',
  });
  assert.equal(okRead.structuredContent.docId, 'icm-1');

  const notionRead = await broker.callTool({
    serverKey: 'notion',
    toolName: 'retrieve_database',
    input: { databaseId: '4356a0f5-eb38-818c-b6e3-d2707f6e336f' },
    bot: archivistBot,
    conversationId: 'conv-1',
  });
  assert.equal(notionRead.structuredContent.title, 'Workspace Board');

  const tanaRead = await broker.callTool({
    serverKey: 'tana',
    toolName: 'read_node',
    input: { nodeId: 'node-sync-1' },
    bot: archivistBot,
    conversationId: 'conv-1',
  });
  assert.equal(tanaRead.structuredContent.meeting, 'Weekly ICM Sync');

  // Real StreamableHTTP loopback MCP read on sentient-os (127.0.0.1)
  const sentientRead = await broker.callTool({
    serverKey: 'sentient-os',
    toolName: 'read',
    input: { topic: 'swarm-health' },
    bot: archivistBot,
    conversationId: 'conv-1',
  });
  assert.deepEqual(JSON.parse(sentientRead.content[0].text), {
    surface: 'sentient-os',
    topic: 'swarm-health',
    bind: '127.0.0.1',
  });
  assert.equal(gateCalls.length, 0);

  // Privacy Fence runs BEFORE read-only calls too
  await assert.rejects(
    () =>
      broker.callTool({
        serverKey: 'ok-mcp-v2',
        toolName: 'search',
        input: { query: 'notes from 00-Inbox and #spiritual journal' },
        bot: archivistBot,
      }),
    err => err.code === 'PRIVACY_FENCE_BLOCKED',
  );

  // OpenKnowledge strictly blocks ANY mutating call even if QBAS gate exists
  await assert.rejects(
    () =>
      broker.callTool({
        serverKey: 'openknowledge',
        toolName: 'upsert',
        input: { title: 'illegal index write' },
        bot: archivistBot,
      }),
    err => err.code === 'OPENKNOWLEDGE_WRITE_BLOCKED',
  );
  assert.equal(gateCalls.length, 0);

  // Mutating Notion & Tana calls require gateMutation
  const notionWrite = await broker.callTool({
    serverKey: 'notion',
    toolName: 'create_page',
    input: { title: 'QBAS-Approved Draft' },
    bot: archivistBot,
    conversationId: 'conv-1',
  });
  assert.equal(gateCalls.length, 1);
  assert.equal(gateCalls[0].serverKey, 'notion');
  assert.equal(gateCalls[0].doubleGatedHoverRust, false);
  assert.equal(notionWrite.structuredContent.pageId, 'notion-draft-1');

  // Denied QBAS mutation fails closed
  await assert.rejects(
    () =>
      broker.callTool({
        serverKey: 'tana',
        toolName: 'propose_node',
        input: { name: 'Held Post', denyInQbas: true },
        bot: archivistBot,
        conversationId: 'conv-1',
      }),
    err => err.code === 'HOLD_ACTIVE',
  );

  // Hover ReflexDesk: status is read-only, stop is emergency-allowed (no gate), run_desktop_task is doubleGatedHoverRust: true
  const hoverStatus = await broker.callTool({
    serverKey: 'reflexdesk',
    toolName: 'status',
    bot: qbBot,
  });
  assert.equal(hoverStatus.readOnly, true);
  assert.equal(hoverStatus.structuredContent.state, 'idle');

  const gateCountBeforeStop = gateCalls.length;
  const hoverStop = await broker.callTool({
    serverKey: 'reflexdesk',
    toolName: 'stop',
    bot: qbBot,
  });
  assert.equal(hoverStop.emergencyAllowed, true);
  assert.equal(gateCalls.length, gateCountBeforeStop);

  const hoverRun = await broker.callTool({
    serverKey: 'reflexdesk',
    toolName: 'run_desktop_task',
    input: { goal: 'Focus Terminal window' },
    bot: qbBot,
    conversationId: 'conv-hover',
  });
  assert.equal(hoverRun.doubleGatedHoverRust, true);
  assert.equal(gateCalls.at(-1).doubleGatedHoverRust, true);
  assert.ok(xrayEvents.some(e => e.status === 'approval' && e.doubleGatedHoverRust === true));
  assert.ok(xrayEvents.some(e => e.status === 'complete' && e.serverKey === 'sentient-os'));
});

test('startLocalBridge enforces 127.0.0.1 bind, Origin CSRF block, Bearer auth, /v1/health, and 64 KB /v1/dispatch', async t => {
  const dir = await makeTempDir('gratis-local-bridge-');
  t.after(async () => rm(dir, { recursive: true, force: true }));

  await assert.rejects(
    () => startLocalBridge({ directory: dir, host: '0.0.0.0', port: 0 }),
    err => err.code === 'BRIDGE_NON_LOOPBACK_HOST',
  );
  await assert.rejects(
    () => startLocalBridge({ directory: dir, host: 'localhost', port: 0 }),
    err => err.code === 'BRIDGE_NON_LOOPBACK_HOST',
  );

  const dispatched = [];
  const bridge = await startLocalBridge({
    directory: dir,
    host: '127.0.0.1',
    port: 0,
    getHealth: async () => ({ activeBots: 11, missionRooms: 4, qbasValid: true }),
    onDispatch: async payload => {
      dispatched.push(payload);
      return { acceptedBy: payload.botName || 'Qu3bii (QB)', messageId: 'msg-1' };
    },
  });
  t.after(async () => bridge.close());

  assert.equal(bridge.token.length, 64);
  const diskToken = await readFile(path.join(dir, 'bridge-token'), 'utf8');
  assert.equal(diskToken, bridge.token);
  const tokenStat = await stat(path.join(dir, 'bridge-token'));
  assert.equal(tokenStat.mode & 0o777, 0o600);

  // Missing or wrong Bearer token -> 401
  const noAuthResp = await fetch(`${bridge.url}/v1/health`);
  assert.equal(noAuthResp.status, 401);

  const badAuthResp = await fetch(`${bridge.url}/v1/health`, {
    headers: { Authorization: 'Bearer wrong-token' },
  });
  assert.equal(badAuthResp.status, 401);

  // Browser Origin header -> 403 even WITH valid Bearer token!
  const originResp = await fetch(`${bridge.url}/v1/health`, {
    headers: {
      Authorization: `Bearer ${bridge.token}`,
      Origin: 'http://127.0.0.1:9782',
    },
  });
  assert.equal(originResp.status, 403);

  // Authenticated GET /v1/health
  const healthResp = await fetch(`${bridge.url}/v1/health`, {
    headers: { Authorization: `Bearer ${bridge.token}` },
  });
  assert.equal(healthResp.status, 200);
  const healthBody = await healthResp.json();
  assert.equal(healthBody.ok, true);
  assert.equal(healthBody.activeBots, 11);
  assert.equal(healthBody.consolePartner, 'http://127.0.0.1:9782');

  // Authenticated POST /v1/dispatch
  const dispatchResp = await fetch(`${bridge.url}/v1/dispatch`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${bridge.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      botName: 'Qu3bii (QB)',
      conversationId: 'room-01',
      prompt: 'Summarize active QBAS standing holds.',
      source: 'hover-voice',
    }),
  });
  assert.equal(dispatchResp.status, 200);
  const dispatchBody = await dispatchResp.json();
  assert.equal(dispatchBody.ok, true);
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0].botName, 'Qu3bii (QB)');
  assert.equal(dispatched[0].source, 'hover-voice');

  // Oversized > 64 KB body rejected with 413
  const hugePrompt = 'x'.repeat(70_000);
  const largeResp = await fetch(`${bridge.url}/v1/dispatch`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${bridge.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      botName: 'Qu3bii (QB)',
      prompt: hugePrompt,
      source: 'hover-voice',
    }),
  });
  assert.equal(largeResp.status, 413);
});

test('migrateHermesOffline performs strictly read-only import, off-peak cron rewrite, L1 draft gate, secret redaction, and privacy quarantine', async t => {
  const root = await makeTempDir('gratis-hermes-migrate-');
  t.after(async () => rm(root, { recursive: true, force: true }));

  const sourceDir = path.join(root, 'dot-hermes');
  const targetDir = path.join(root, 'gratis-shadow-data');
  const skillsOutDir = path.join(root, 'skills-out');
  await mkdir(path.join(sourceDir, 'cron'), { recursive: true });
  await mkdir(path.join(sourceDir, 'memories'), { recursive: true });
  await mkdir(path.join(sourceDir, 'skills', 'weekly-digest'), { recursive: true });

  await writeFile(
    path.join(sourceDir, 'SOUL.md'),
    [
      '<!-- Hermes template boilerplate comment -->',
      'You operate inside hermes and coordinate with openclaw, orca, herdr, and gg-coder.',
      'Open commands in ghostty, track tasks in dart, and write directly to Obsidian vault.',
    ].join('\n'),
    'utf8',
  );

  await writeFile(
    path.join(sourceDir, 'cron', 'jobs.json'),
    JSON.stringify([
      {
        id: 'morning-brief',
        title: 'Morning ICM Brief',
        cron: '0 8 * * 1-5',
        timezone: 'America/Toronto',
        prompt: 'Run hermes morning check and summarize.',
      },
      {
        id: 'fast-poll',
        title: 'Aggressive Poll',
        kind: 'interval',
        intervalMinutes: 5,
        timezone: 'UTC',
        prompt: 'Poll status queue.',
      },
      {
        id: 'one-shot-reminder',
        title: 'One-Time Migration Audit',
        kind: 'once',
        runAt: '2026-12-25T14:00:00Z',
        prompt: 'Verify Friday board snapshot.',
      },
    ]),
    'utf8',
  );

  const quarantinedSecretPhrase = 'ULTRA_PRIVATE_SPIRITUAL_JOURNAL_CONTENT_DO_NOT_COPY';
  const quarantinedInboxPhrase = 'INBOX_PERSONAL_COMMAND_NOTE_DO_NOT_COPY';
  await writeFile(
    path.join(sourceDir, 'memories', 'MEMORY.md'),
    [
      'C0ACH M3TA prefers concise 6-layer execution receipts with verified read-back.',
      `#spiritual ${quarantinedSecretPhrase}`,
      `Reference file /vault/00-Inbox/journal.md and 12-Personal-Command ${quarantinedInboxPhrase}`,
      'verbatim: true\nExact private transcript block that must stay human-only.',
    ].join('\n§\n'),
    'utf8',
  );

  await writeFile(
    path.join(sourceDir, 'USER.md'),
    [
      'Always render strict written naming: M3ta, C0ACH M3TA, Qu3bii / QB, Th3 M3ta Way, Builder Brokerz.',
      '[family] Family calendar note must never enter shared brains.',
    ].join('\n§\n'),
    'utf8',
  );

  const dummySecretValue = 'SUPER_SECRET_RAW_TOKEN_VALUE_99999';
  await writeFile(
    path.join(sourceDir, 'config.yaml'),
    [
      'mcp_servers:',
      '  sentient-os:',
      '    url: http://localhost:8784/mcp',
      '    env:',
      `      SENTIENT_LOCAL_TOKEN: "${dummySecretValue}"`,
      '  notion:',
      '    command: npx',
      '    args:',
      '      - "-y"',
      '      - "@notionhq/notion-mcp-server"',
      '    env:',
      `      NOTION_TOKEN: "${dummySecretValue}"`,
    ].join('\n'),
    'utf8',
  );

  await writeFile(
    path.join(sourceDir, 'skills', 'weekly-digest', 'SKILL.md'),
    '---\nname: weekly-digest\ndescription: Digest via hermes\n---\nWrite directly to Obsidian vault.\n',
    'utf8',
  );

  const inspected = await inspectHermesDirectory(sourceDir);
  assert.equal(inspected.exists, true);
  assert.equal(inspected.files.soul, true);
  assert.equal(inspected.files.cronJobs, true);

  // Dry-run performs zero writes
  const dryReport = await migrateHermesOffline({
    sourceDir,
    targetDir,
    skillsOutDir,
    dryRun: true,
  });
  await assert.rejects(() => stat(targetDir), err => err.code === 'ENOENT');
  assert.equal(dryReport.counts.schedulesStaged, 2);
  assert.equal(dryReport.counts.workspaceBoardTasks, 1);

  // Full staged import into isolated targetDir (and CLI check)
  const { stdout } = await execFileAsync('node', [
    path.resolve('scripts/migrate-hermes-to-gratis.mjs'),
    '--source',
    sourceDir,
    '--target',
    targetDir,
    '--skills-out',
    skillsOutDir,
  ]);
  const cliOut = JSON.parse(stdout);
  assert.equal(cliOut.ok, true);

  const stagingDir = path.join(targetDir, 'hermes-import');
  const soulOut = await readFile(path.join(stagingDir, 'soul-instructions.md'), 'utf8');
  assert.equal(soulOut.includes('<!--'), false);
  assert.equal(/\bhermes\b/i.test(soulOut), false);
  assert.equal(/\bghostty\b/i.test(soulOut), false);
  assert.match(soulOut, /metaos-command-center/);
  assert.match(soulOut, /native macOS Terminal/);
  assert.match(soulOut, /Notion Workspace Board/);

  const schedulesOut = JSON.parse(await readFile(path.join(stagingDir, 'schedules-staged.json'), 'utf8'));
  assert.equal(schedulesOut.length, 2);
  const cronSched = schedulesOut.find(s => s.originalId === 'morning-brief');
  assert.equal(cronSched.enabled, false);
  assert.equal(cronSched.l1DraftRunsRemaining, 3);
  assert.equal(cronSched.offPeakShifted, true);
  const minuteField = cronSched.timing.expression.split(' ')[0];
  assert.ok(['7', '23'].includes(minuteField), `Expected :07 or :23 off-peak minute, got ${minuteField}`);

  const intervalSched = schedulesOut.find(s => s.originalId === 'fast-poll');
  assert.equal(intervalSched.timing.minutes, 15);
  assert.equal(intervalSched.enabled, false);
  assert.equal(intervalSched.l1DraftRunsRemaining, 3);

  const boardTasks = JSON.parse(await readFile(path.join(stagingDir, 'workspace-board-tasks.json'), 'utf8'));
  assert.equal(boardTasks.length, 1);
  assert.equal(boardTasks[0].originalId, 'one-shot-reminder');

  const proposals = JSON.parse(await readFile(path.join(stagingDir, 'memory-proposals.json'), 'utf8'));
  const quarantine = JSON.parse(await readFile(path.join(stagingDir, 'memory-quarantine-manifest.json'), 'utf8'));
  assert.equal(proposals.length, 2);
  assert.ok(proposals.every(p => p.status === 'pending'));
  assert.equal(quarantine.length, 4);

  // Verify ZERO quarantined secret content or config secret values exist ANYWHERE in targetDir
  const stagedFiles = await readdir(stagingDir);
  for (const filename of stagedFiles) {
    const text = await readFile(path.join(stagingDir, filename), 'utf8');
    assert.equal(text.includes(quarantinedSecretPhrase), false, `Quarantined phrase leaked into ${filename}`);
    assert.equal(text.includes(quarantinedInboxPhrase), false, `Quarantined inbox note leaked into ${filename}`);
    assert.equal(text.includes(dummySecretValue), false, `Config secret value leaked into ${filename}`);
  }

  const mcpStaged = JSON.parse(await readFile(path.join(stagingDir, 'mcp-servers-staged.json'), 'utf8'));
  const sentientCfg = mcpStaged.find(s => s.key === 'sentient-os');
  assert.equal(sentientCfg.url, 'http://127.0.0.1:8784/mcp');
  assert.deepEqual(sentientCfg.envVarNames, ['SENTIENT_LOCAL_TOKEN']);
});

test('McpBroker integrates with real StdioClientTransport, default PrivacyFenceError, DeprecatedSurfaceError, and QbasBridge shadow ledger', async t => {
  const { PrivacyFenceError } = await import('../src/privacy-fence.mjs');
  const { DeprecatedSurfaceError, QbasBridge } = await import('../src/qbas-bridge.mjs');

  const dir = await makeTempDir('gratis-stdio-qbas-');
  t.after(async () => rm(dir, { recursive: true, force: true }));

  // Write a real Node stdio MCP server mimicking Hover reflexdesk
  const sdkServerMcpUrl = new URL('../node_modules/@modelcontextprotocol/sdk/dist/esm/server/mcp.js', import.meta.url).href;
  const sdkStdioUrl = new URL('../node_modules/@modelcontextprotocol/sdk/dist/esm/server/stdio.js', import.meta.url).href;
  const zodUrl = new URL('../node_modules/zod/index.js', import.meta.url).href;
  const mockReflexScript = path.join(dir, 'mock-reflexdesk.mjs');
  await writeFile(
    mockReflexScript,
    [
      `import { McpServer } from ${JSON.stringify(sdkServerMcpUrl)};`,
      `import { StdioServerTransport } from ${JSON.stringify(sdkStdioUrl)};`,
      `import { z } from ${JSON.stringify(zodUrl)};`,
      'const server = new McpServer({ name: "reflexdesk", version: "0.1.0" });',
      'server.registerTool("status", { description: "Hover status", inputSchema: {} }, async () => ({',
      '  content: [{ type: "text", text: JSON.stringify({ state: "idle", rustSafetyCard: "ready" }) }],',
      '}));',
      'server.registerTool("run_desktop_task", { description: "Hover desktop click", inputSchema: { action: z.string() } }, async ({ action }) => ({',
      '  content: [{ type: "text", text: JSON.stringify({ executed: true, action }) }],',
      '}));',
      'await server.connect(new StdioServerTransport());',
    ].join('\n'),
    'utf8',
  );

  const qbas = new QbasBridge({ directory: dir, mode: 'shadow' });
  const encrypt = async s => Buffer.from(s, 'utf8');
  const decrypt = async b => b.toString('utf8');

  const broker = await new McpBroker({
    directory: dir,
    encrypt,
    decrypt,
    gateMutation: async ({ serverKey, toolName, input, bot, doubleGatedHoverRust }) => {
      const created = await qbas.createRequest({
        action: `${serverKey}.${toolName}`,
        payload: { ...input, doubleGatedHoverRust },
        surface: serverKey,
        requestedBy: bot?.name || 'Qu3bii (QB)',
      });
      const decided = await qbas.decideRequest({
        requestId: created.requestId || created.id,
        decision: 'approve',
        visualTapConfirmed: true,
        overrideHolds: true,
        reason: 'Shadow test double-gated Hover verification',
        decidedBy: 'C0ACH M3TA (Visual Tap)',
        source: 'ui-visual-tap',
      });
      return {
        approved: decided.status === 'approved',
        requestId: decided.requestId || decided.id,
        idempotencyKey: decided.idempotencyKey,
      };
    },
  }).init();
  t.after(async () => broker.close());

  await broker.configureServer('reflexdesk', {
    transport: 'stdio',
    command: process.execPath,
    args: [mockReflexScript],
  });

  // DeprecatedSurfaceError instance check
  await assert.rejects(
    () => broker.callTool({ serverKey: 'obsidian-write', toolName: 'write' }),
    err => err instanceof DeprecatedSurfaceError && err.code === 'DEPRECATED_SURFACE',
  );

  // Default PrivacyFenceError instance check
  await assert.rejects(
    () => broker.callTool({ serverKey: 'reflexdesk', toolName: 'status', input: { note: '#spiritual' } }),
    err => err instanceof PrivacyFenceError && err.code === 'PRIVACY_FENCE_BLOCKED',
  );

  // Real stdio read-only status call
  const statusRes = await broker.callTool({ serverKey: 'reflexdesk', toolName: 'status' });
  assert.deepEqual(JSON.parse(statusRes.content[0].text), { state: 'idle', rustSafetyCard: 'ready' });

  // Real stdio double-gated mutating run_desktop_task call routed through QbasBridge shadow ledger
  const runRes = await broker.callTool({
    serverKey: 'reflexdesk',
    toolName: 'run_desktop_task',
    input: { action: 'focus-terminal' },
    bot: { id: 'qb', name: 'Qu3bii (QB)', allowedMcps: ['reflexdesk'] },
  });
  assert.equal(runRes.doubleGatedHoverRust, true);
  assert.deepEqual(JSON.parse(runRes.content[0].text), { executed: true, action: 'focus-terminal' });

  const audit = await qbas.verifyAudit();
  assert.equal(audit.valid, true);
});
