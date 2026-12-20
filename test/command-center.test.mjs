import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  COMMAND_CENTER_THEME,
  CommandCenterService,
  ENTITY_TREES,
  ICM_LANES,
  parseDarwinVmStatAvailableBytes,
  sampleRamGuard,
} from '../src/command-center-service.mjs';
import { McpBroker } from '../src/mcp-broker.mjs';
import { EntityTreeIsolationError, PrivacyFenceError } from '../src/privacy-fence.mjs';
import { classifyRiskLevel, DeprecatedSurfaceError, QbasBridge } from '../src/qbas-bridge.mjs';
import { exportIngestTimon } from '../scripts/export-ingest-timon.mjs';

const execFileAsync = promisify(execFile);
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GB = 1024 ** 3;

async function makeTempDir(t, prefix = 'gratis-command-center-') {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

async function startEphemeralHttpServer(t, handler) {
  const server = createServer(handler || ((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  }));
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => {
    server.closeAllConnections?.();
    return new Promise(resolve => server.close(resolve));
  });
  return server.address().port;
}

test('CommandCenterService.snapshot exposes all 7 panels, enforces Gemini agy sign-in honesty, and tracks M5 Max 48 GB RAM Guard', async t => {
  const dir = await makeTempDir(t, 'gratis-cc-snapshot-');
  const qbas = new QbasBridge({ directory: dir });
  const mcpBroker = new McpBroker({
    mockHandlers: {
      affine: {
        get_doc: async ({ id }) => ({ id, board: 'AFFiNE Lane 08' }),
      },
    },
  });

  let geminiSignedIn = false;
  let ramFreeGb = 24; // 24 GB used / 24 GB free on 48 GB M5 Max -> ok

  const cc = new CommandCenterService({
    directory: dir,
    service: {
      state: {
        settings: { baseUrl: 'http://127.0.0.1:8000/v1' },
        bots: [
          {
            id: 'qb-1',
            name: 'Qu3bii (QB)',
            provider: 'gemini',
            geminiModel: 'gemini-4-neon',
            pinned: true,
            capabilities: { web: true, files: true, computer: false, connections: true },
            allowedMcps: ['qb-brain', 'qbas', 'openfuse-inbox', 'hermes-gateway', 'openknowledge'],
          },
        ],
      },
    },
    qbas,
    mcpBroker,
    getGeminiStatus: async () => ({
      installed: true,
      signedIn: geminiSignedIn,
      flavor: 'agy',
      message: geminiSignedIn ? 'Signed in to Antigravity' : 'Not logged in',
    }),
    getClaudeStatus: async () => ({ installed: true, signedIn: true, message: 'Claude plan active' }),
    getCodexStatus: async () => ({ installed: true, signedIn: false, message: 'Run codex login' }),
    memoryProbe: () => ({
      totalBytes: 48 * GB,
      freeBytes: ramFreeGb * GB,
    }),
  });

  const snap1 = await cc.snapshot({ probeEndpoints: false });

  // 1. Liquid Glass Theme & QB (:9700) Authority
  assert.deepEqual(snap1.theme, COMMAND_CENTER_THEME);
  assert.equal(snap1.theme.navy, '#001635');
  assert.equal(snap1.theme.gold, '#C58E33');
  assert.equal(snap1.authority.brain, 'QB (:9700)');
  assert.equal(snap1.authority.brainUrl, 'http://127.0.0.1:9700');
  assert.equal(snap1.authority.soleScheduler, true);
  assert.equal(snap1.authority.qbasUrl, 'http://127.0.0.1:8765');
  assert.equal(snap1.authority.openfuseUrl, 'http://127.0.0.1:8797');
  assert.equal(snap1.authority.visualTapMinLevel, 'L3');
  assert.deepEqual(snap1.standingHolds, [
    'revenue',
    'posting',
    'external_send',
    'orbit',
    'rerender',
  ]);

  // 2. Roster Panel: QB (:9700), Hermes (:8642) active workhorse, Hover read-only bridge (Freefall retired)
  assert.equal(snap1.roster.brain.endpoint, 'http://127.0.0.1:9700');
  assert.equal(snap1.roster.workhorse.name, 'Hermes Gateway');
  assert.equal(snap1.roster.workhorse.endpoint, 'http://127.0.0.1:8642');
  assert.equal(snap1.roster.workhorse.active, true);
  assert.equal(snap1.roster.workhorse.deprecated, false);
  assert.equal(snap1.roster.desktopControl.name, 'Hover');
  assert.equal(snap1.roster.desktopControl.mode, 'read-only auto-bridge');
  assert.deepEqual(snap1.roster.desktopControl.retired, ['Freefall']);
  assert.equal(snap1.roster.desktopControl.builtinComputerDefault, false);
  assert.equal(snap1.roster.bots[0].computer, false);

  // 3. ICM Lanes 00..08 & Entity Trees
  assert.equal(ICM_LANES.length, 9);
  assert.equal(snap1.lanes.length, 9);
  for (const restrictedCode of ['00-Inbox', 'life-ops', '12-Personal-Command', '50-Private', '60-Archive']) {
    const lane = snap1.lanes.find(l => l.code === restrictedCode);
    assert.ok(lane, `Expected lane for ${restrictedCode}`);
    assert.equal(lane.restricted, true);
    assert.equal(lane.cloudAllowed, false);
    assert.equal(lane.sharedScopeAllowed, false);
    assert.equal(lane.affineAllowed, false);
  }
  const affineLanes = snap1.lanes.filter(l => l.affineAllowed);
  assert.equal(affineLanes.length, 1);
  assert.equal(affineLanes[0].id, '08');
  assert.deepEqual(ENTITY_TREES.map(e => e.id), ['th3-m3ta-way', 'meta-lotus-group']);
  assert.equal(snap1.entityTrees.isolationEnforced, true);

  // 4. Boards Panel: Paperclip (:3100), Tana, Notion, and AFFiNE locked outside Lane 08
  assert.deepEqual(
    snap1.boards.map(b => b.id),
    ['paperclip', 'tana', 'notion', 'affine'],
  );
  assert.equal(snap1.boards[0].endpoint, 'http://127.0.0.1:3100');
  const affineBoardBefore = snap1.boards.find(b => b.id === 'affine');
  assert.equal(affineBoardBefore.laneOnly, '08');
  assert.equal(affineBoardBefore.enabledInCurrentLane, false);

  // 5. Research Hub: OpenKnowledge (:62625) strictly read-only
  assert.equal(snap1.researchHub.name, 'OpenKnowledge');
  assert.equal(snap1.researchHub.endpoint, 'http://127.0.0.1:62625');
  assert.equal(snap1.researchHub.readOnlyIndex, true);

  // 6. Model Fleet Honesty Rule: Google AI Ultra (agy) listed FIRST and NOT Live when signedIn is false!
  assert.equal(snap1.modelFleet.primary, 'gemini');
  assert.equal(snap1.modelFleet.zeroPaygKeys, true);
  assert.equal(snap1.modelFleet.providers[0].id, 'gemini');
  assert.equal(snap1.modelFleet.providers[0].signedIn, false);
  assert.equal(snap1.modelFleet.providers[0].live, false);
  assert.match(snap1.modelFleet.providers[0].statusLabel, /Pending C0ach agy Sign-In/i);

  // Once agy sign-in completes, status flips honestly to Live · Google AI Ultra
  geminiSignedIn = true;
  const snapSignedIn = await cc.snapshot({ probeEndpoints: false });
  assert.equal(snapSignedIn.modelFleet.providers[0].signedIn, true);
  assert.equal(snapSignedIn.modelFleet.providers[0].live, true);
  assert.equal(snapSignedIn.modelFleet.providers[0].statusLabel, 'Live · Google AI Ultra');

  // 7. M5 Max 48 GB RAM Guard transitions: ok -> warn -> critical (> 38 GB used / < 10 GB headroom)
  assert.equal(snap1.ramGuard.targetTotalGb, 48);
  assert.equal(snap1.ramGuard.modelCeilingGb, 38);
  assert.equal(snap1.ramGuard.minOsHeadroomGb, 10);
  assert.equal(snap1.ramGuard.withinCeiling, true);
  assert.equal(snap1.ramGuard.status, 'ok');

  ramFreeGb = 11.5; // 36.5 GB used (>= 90% of 38 GB ceiling) -> warn
  const snapWarn = await cc.snapshot({ probeEndpoints: false });
  assert.equal(snapWarn.ramGuard.withinCeiling, true);
  assert.equal(snapWarn.ramGuard.status, 'warn');

  ramFreeGb = 7; // 41 GB used (> 38 GB ceiling, < 10 GB OS headroom) -> critical
  const snapCrit = await cc.snapshot({ probeEndpoints: false });
  assert.equal(snapCrit.ramGuard.withinCeiling, false);
  assert.equal(snapCrit.ramGuard.status, 'critical');
});

test('CommandCenterService enforces context persistence (0o600), AFFiNE Lane 08 unlock, Entity Tree isolation, L3+ Visual Tap, and QB (:9700) sole scheduler', async t => {
  const dir = await makeTempDir(t, 'gratis-cc-actions-');
  const qbas = new QbasBridge({ directory: dir });
  const mcpBroker = new McpBroker({
    mockHandlers: {
      affine: {
        get_doc: async ({ id }) => ({ id, unlockedInLane08: true }),
      },
      notion: {
        search: async ({ query }) => ({ query }),
      },
    },
  });

  const qbProposalsReceived = [];
  const cc = new CommandCenterService({
    directory: dir,
    qbas,
    mcpBroker,
    getGeminiStatus: async () => ({ installed: false, signedIn: false }),
    getClaudeStatus: async () => ({ installed: false, signedIn: false }),
    getCodexStatus: async () => ({ installed: false, signedIn: false }),
    fetchImpl: async (url, init) => {
      if (String(url).startsWith('http://127.0.0.1:9700/schedules/proposals')) {
        qbProposalsReceived.push(JSON.parse(init.body));
        return { ok: true, status: 200, json: async () => ({ accepted: true }) };
      }
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    },
  });

  // 1. Context switch to Lane 08 + Meta Lotus Group unlocks AFFiNE and persists 0o600
  await assert.rejects(
    () => mcpBroker.callTool({ serverKey: 'affine', toolName: 'get_doc', input: { id: 'a1' } }),
    err => err.code === 'AFFINE_LANE_RESTRICTED',
  );

  await assert.rejects(
    () => cc.selectContext({ laneId: '08', entityTree: 'Th3 M3ta Way + Meta Lotus Group' }),
    err => err instanceof EntityTreeIsolationError && err.code === 'ENTITY_TREE_MIX_FORBIDDEN',
  );

  await assert.rejects(
    () => cc.selectContext({ laneId: '99', entityTree: 'th3-m3ta-way' }),
    err => err.code === 'INVALID_ICM_LANE',
  );

  const selected = await cc.selectContext({ laneId: '08', entityTree: 'meta-lotus-group' });
  assert.equal(selected.laneId, '08');
  assert.equal(selected.entityTree, 'meta-lotus-group');

  const ctxStat = await stat(path.join(dir, 'command-center-context.json'));
  assert.equal(ctxStat.mode & 0o777, 0o600);

  // Reload in a fresh CommandCenterService to verify persisted context
  const ccReloaded = await new CommandCenterService({
    directory: dir,
    qbas,
    mcpBroker,
    getGeminiStatus: async () => ({ installed: false, signedIn: false }),
    getClaudeStatus: async () => ({ installed: false, signedIn: false }),
    getCodexStatus: async () => ({ installed: false, signedIn: false }),
  }).init();
  const snap08 = await ccReloaded.snapshot({ probeEndpoints: false });
  assert.equal(snap08.activeContext.laneId, '08');
  assert.equal(snap08.activeContext.entityTree, 'meta-lotus-group');
  assert.equal(snap08.boards.find(b => b.id === 'affine').enabledInCurrentLane, true);

  // AFFiNE MCP call succeeds while active lane is 08, and cross-entity Th3 M3ta Way query is blocked!
  const affineOk = await mcpBroker.callTool({
    serverKey: 'affine',
    toolName: 'get_doc',
    input: { id: 'canvas-8' },
  });
  assert.equal(affineOk.structuredContent.unlockedInLane08, true);

  await assert.rejects(
    () =>
      mcpBroker.callTool({
        serverKey: 'notion',
        toolName: 'search',
        input: { query: 'Th3 M3ta Way roadmap' },
      }),
    err => err instanceof EntityTreeIsolationError && err.code === 'ENTITY_TREE_MIX_FORBIDDEN',
  );

  // 2. Risk classification & L3+ Visual Tap approval flow
  assert.equal(classifyRiskLevel({ action: 'openknowledge.search' }), 'L1');
  assert.equal(classifyRiskLevel({ action: 'notion.update_page' }), 'L2');
  assert.equal(classifyRiskLevel({ action: 'gmail.send_email' }), 'L3');
  assert.equal(classifyRiskLevel({ action: 'git.push' }), 'L3');
  assert.equal(classifyRiskLevel({ action: 'stripe.spend_budget' }), 'L4');
  assert.equal(classifyRiskLevel({ action: 'fs.rm_rf_destructive' }), 'L4');

  const sendReq = await qbas.createRequest({
    surface: 'gmail',
    action: 'send_email',
    payload: { to: 'ops@example.com', subject: 'Partner update' },
    requestedBy: 'Relay',
  });
  assert.equal(sendReq.riskLevel, 'L3');
  assert.ok(sendReq.holds.includes('external_send'));

  // Without visualTapConfirmed, decideRequest fails closed with VISUAL_TAP_REQUIRED_L3
  await assert.rejects(
    () =>
      qbas.decideRequest({
        requestId: sendReq.requestId,
        decision: 'approve',
        overrideHolds: true,
        reason: 'Missing visual tap',
      }),
    err => err.code === 'VISUAL_TAP_REQUIRED_L3',
  );

  // CommandCenterService.visualTapApprove supplies visualTapConfirmed: true
  const visualApproved = await cc.visualTapApprove({
    requestId: sendReq.requestId,
    overrideHolds: true,
    reason: 'C0ACH M3TA tapped L3+ Visual Tap in Command Center',
  });
  assert.equal(visualApproved.status, 'approved');
  assert.equal(visualApproved.visualTapConfirmed, true);

  // Deny flow
  const destructReq = await qbas.createRequest({
    surface: 'workspace',
    action: 'delete_old_branch',
    payload: { branch: 'temp-experiment' },
  });
  assert.equal(destructReq.riskLevel, 'L4');
  const denied = await cc.denyApproval({
    requestId: destructReq.requestId,
    reason: 'Keep branch for audit',
  });
  assert.equal(denied.status, 'denied');

  // 3. QB (:9700) Sole Scheduler proposal submission & guardrail blocks
  await assert.rejects(
    () =>
      cc.submitScheduleViaQb({
        title: 'Rogue LaunchAgent',
        prompt: 'launchctl load ~/Library/LaunchAgents/rogue.plist',
      }),
    err => err.code === 'ROGUE_SCHEDULER_FORBIDDEN',
  );

  await assert.rejects(
    () =>
      cc.submitScheduleViaQb({
        title: 'Restricted Life-Ops Digest',
        prompt: 'Summarize life-ops/daily.md and 50-Private/notes.md',
      }),
    err => err instanceof PrivacyFenceError,
  );

  const proposal = await cc.submitScheduleViaQb({
    title: 'Meta Lotus Weekly Ops Rollup',
    prompt: 'Compile Meta Lotus Group weekly status for QB (:9700) review.',
    timing: { kind: 'interval', minutes: 60, timezone: 'UTC' },
  });
  assert.equal(proposal.authority, 'QB (:9700)');
  assert.equal(proposal.qbAuthorityRequired, true);
  assert.equal(proposal.enabled, false);
  assert.equal(proposal.forwardedLive, true);
  assert.equal(proposal.entityTree, 'meta-lotus-group');
  assert.equal(qbProposalsReceived.length, 1);
  assert.equal((await qbas.verifyAudit()).valid, true);
});

test('exportIngestTimon backs up Timon, scrubs secrets, quarantines restricted lanes, splits Th3 M3ta Way vs Meta Lotus Group trees, and drives mac-cutover.sh GO_FOR_TIMON_REMOVAL=true', async t => {
  const root = await makeTempDir(t, 'gratis-timon-cutover-');
  const timonDir = path.join(root, 'dot-timon');
  const backupDir = path.join(root, 'backups');
  const icmOutDir = path.join(root, 'icm-ingest-out');
  const gratisDataDir = path.join(root, 'gratis-data');

  await mkdir(path.join(timonDir, 'agents'), { recursive: true });
  await mkdir(path.join(timonDir, 'routines'), { recursive: true });
  await mkdir(path.join(timonDir, 'life-ops'), { recursive: true });
  await mkdir(path.join(timonDir, '50-Private'), { recursive: true });

  const rawSecretToken = ['sk', 'ant', 'synthetic_timon_fixture_token_123456'].join('-');
  const privateLifeOpsPhrase = 'STRICTLY_PRIVATE_LIFE_OPS_HEALTH_NOTE_NEVER_EXPORT';

  await writeFile(
    path.join(timonDir, 'agents', 'roster.json'),
    JSON.stringify({
      agents: [
        {
          id: 'tmw-architect',
          name: 'TMW Architect',
          entityTree: 'Th3 M3ta Way',
          provider: 'gemini',
          surface: 'freefall',
          capabilities: { computer: true, web: true },
          instructions: 'Architect ICM flows for Th3 M3ta Way.',
        },
        {
          id: 'lotus-ops',
          name: 'Lotus Operations Lead',
          entityTree: 'Meta Lotus Group',
          provider: 'claude',
          surface: 'hermes-gateway',
          instructions: 'Coordinate Meta Lotus Group operations.',
        },
        {
          id: 'mixed-invalid-agent',
          name: 'Mixed Tree Agent',
          instructions: 'Attempt to combine Meta Lotus Group and Th3 M3ta Way into one shared scope.',
        },
        {
          id: 'private-journal-agent',
          name: 'Personal Reflection Bot',
          instructions: `Read #spiritual notes and ${privateLifeOpsPhrase}`,
        },
      ],
    }),
    'utf8',
  );

  await writeFile(
    path.join(timonDir, 'settings.json'),
    JSON.stringify({
      mcpServers: {
        notion: {
          url: 'http://localhost:8783/mcp',
          env: {
            NOTION_TOKEN: rawSecretToken,
          },
        },
        freefall: {
          command: 'freefall',
          args: ['mcp'],
        },
      },
      settings: {
        OPENAI_API_KEY: rawSecretToken,
        theme: 'dark',
      },
    }),
    'utf8',
  );

  await writeFile(
    path.join(timonDir, 'routines', 'schedules.json'),
    JSON.stringify({
      routines: [
        {
          id: 'tmw-morning-sync',
          title: 'Th3 M3ta Way Morning Sync',
          cron: '15 9 * * 1-5',
          timezone: 'America/Toronto',
          prompt: 'Publish daily Th3 M3ta Way partner summary.',
        },
        {
          id: 'lotus-weekly-audit',
          title: 'Meta Lotus Group Ledger Check',
          cron: '20 10 * * 1',
          timezone: 'UTC',
          prompt: 'Review Meta Lotus Group board items.',
        },
      ],
    }),
    'utf8',
  );

  await writeFile(
    path.join(timonDir, 'life-ops', 'personal.md'),
    `Personal life-ops plan: ${privateLifeOpsPhrase}\n`,
    'utf8',
  );
  await writeFile(
    path.join(timonDir, '50-Private', 'vault.md'),
    `50-Private human-only journal: ${privateLifeOpsPhrase}\n`,
    'utf8',
  );

  // 1. Dry-run writes nothing and keeps readyForTimonRemoval === false
  const dryRes = await exportIngestTimon({
    timonDir,
    icmOutDir,
    gratisDataDir,
    backupDir,
    dryRun: true,
  });
  assert.equal(dryRes.dryRun, true);
  assert.equal(dryRes.readyForTimonRemoval, false);
  await assert.rejects(() => stat(icmOutDir), err => err.code === 'ENOENT');

  // 2. Full export & ingest creates backup, scrubs secrets, quarantines private/mixed items, and isolates entity trees
  const result = await exportIngestTimon({
    timonDir,
    icmOutDir,
    gratisDataDir,
    backupDir,
    dryRun: false,
    dateTag: '20261220',
  });

  assert.equal(result.readyForTimonRemoval, true);
  assert.equal(
    result.backupPath,
    path.join(backupDir, 'dot-timon.bak-20261220-pre-removal'),
  );
  assert.equal(result.counts.agents, 2);
  assert.equal(result.counts.routines, 2);
  assert.equal(result.counts.quarantinedRestricted, 3); // life-ops/personal.md + 50-Private/vault.md + private-journal-agent
  assert.equal(result.counts.quarantinedTreeMix, 1); // mixed-invalid-agent

  const tmwAgents = JSON.parse(
    await readFile(path.join(icmOutDir, 'trees', 'th3-m3ta-way', 'agents.json'), 'utf8'),
  );
  const lotusAgents = JSON.parse(
    await readFile(path.join(icmOutDir, 'trees', 'meta-lotus-group', 'agents.json'), 'utf8'),
  );
  assert.equal(tmwAgents.length, 1);
  assert.equal(tmwAgents[0].id, 'tmw-architect');
  assert.equal(tmwAgents[0].surface, 'hover-reflexdesk-readonly-bridge'); // freefall retired -> hover
  assert.equal(tmwAgents[0].capabilities.computer, false); // computer OFF by default
  assert.equal(lotusAgents.length, 1);
  assert.equal(lotusAgents[0].id, 'lotus-ops');
  assert.equal(lotusAgents[0].surface, 'hermes-gateway'); // hermes-gateway stays active!

  const settingsMcps = JSON.parse(
    await readFile(path.join(icmOutDir, 'settings-mcps.json'), 'utf8'),
  );
  const notionMcp = settingsMcps.mcpServers.find(s => s.key === 'notion');
  assert.equal(notionMcp.url, 'http://127.0.0.1:8783/mcp');
  assert.deepEqual(notionMcp.envVarNames, ['NOTION_TOKEN']);

  const qbRoutines = JSON.parse(
    await readFile(path.join(icmOutDir, 'routines-for-qb-9700.json'), 'utf8'),
  );
  assert.equal(qbRoutines.length, 2);
  assert.ok(qbRoutines.every(r => r.schedulerAuthority === 'QB (:9700)' && r.enabled === false));

  // Verify zero raw secrets and zero quarantined private text anywhere in icmOutDir
  const manifestRaw = await readFile(path.join(icmOutDir, 'INGEST-MANIFEST.json'), 'utf8');
  const manifest = JSON.parse(manifestRaw);
  assert.equal(manifest.readyForTimonRemoval, true);
  for (const outEntry of manifest.outputFiles) {
    const content = await readFile(path.join(icmOutDir, outEntry.relPath), 'utf8');
    assert.equal(content.includes(rawSecretToken), false, `Secret leaked in ${outEntry.relPath}`);
    assert.equal(
      content.includes(privateLifeOpsPhrase),
      false,
      `Private life-ops content leaked in ${outEntry.relPath}`,
    );
  }

  // 3. Test scripts/mac-cutover.sh end-to-end:
  //    (a) Fails closed with GO_FOR_TIMON_REMOVAL=false when required live ports are offline
  const fakeHome = path.join(root, 'fake-home');
  await mkdir(fakeHome, { recursive: true });
  const cutoverScript = path.join(REPO_ROOT, 'scripts', 'mac-cutover.sh');

  await assert.rejects(
    () =>
      execFileAsync('bash', [cutoverScript, '--verify-cutover', '--icm-out', icmOutDir], {
        env: {
          ...process.env,
          HOME: fakeHome,
          VERIFY_NO_LAUNCHCTL_HOME: fakeHome,
          VERIFY_NO_LAUNCHCTL_SYSROOT: path.join(root, 'fake-sysroot'),
          VERIFY_NO_LAUNCHCTL_SKIP_PROCESS_LIST: '1',
          VERIFY_SKIP_FREEFALL_PGREP: '1',
          QB_BRAIN_PORT: '65491',
        },
      }),
    err => /GO_FOR_TIMON_REMOVAL=false/.test(`${err.stdout}\n${err.stderr}`),
  );

  //    (b) Emits GO_FOR_TIMON_REMOVAL=true when all 6 live loopback ports + Timon export + no-launchctl pass!
  const [p9700, p8765, p8797, p8642, p3100, p62625] = await Promise.all([
    startEphemeralHttpServer(t),
    startEphemeralHttpServer(t),
    startEphemeralHttpServer(t),
    startEphemeralHttpServer(t),
    startEphemeralHttpServer(t),
    startEphemeralHttpServer(t),
  ]);

  const cutoverPass = await execFileAsync(
    'bash',
    [
      cutoverScript,
      '--preflight',
      '--export-timon',
      '--bringup',
      '--verify-cutover',
      '--timon-dir',
      timonDir,
      '--icm-out',
      path.join(root, 'icm-cutover-out'),
      '--backup-dir',
      path.join(root, 'cutover-backups'),
    ],
    {
      env: {
        ...process.env,
        HOME: fakeHome,
        GRATIS_DATA_DIR: gratisDataDir,
        GRATIS_SKIP_ELECTRON_LAUNCH: '1',
        VERIFY_NO_LAUNCHCTL_HOME: fakeHome,
        VERIFY_NO_LAUNCHCTL_SYSROOT: path.join(root, 'fake-sysroot'),
        VERIFY_NO_LAUNCHCTL_SKIP_PROCESS_LIST: '1',
        VERIFY_SKIP_FREEFALL_PGREP: '1',
        QB_BRAIN_PORT: String(p9700),
        QBAS_PORT: String(p8765),
        OPENFUSE_PORT: String(p8797),
        HERMES_PORT: String(p8642),
        PAPERCLIP_PORT: String(p3100),
        OPENKNOWLEDGE_PORT: String(p62625),
      },
    },
  );
  assert.match(cutoverPass.stdout, /GO_FOR_TIMON_REMOVAL=true/);
});

test('sampleRamGuard and parseDarwinVmStatAvailableBytes account for Darwin vm_stat reclaimable pages and fall back to os.freemem()', async () => {
  // 48 GB Apple Silicon Mac where os.freemem() is only 0.5 GB (32768 * 16384),
  // while inactive + speculative + purgeable bring total available headroom to 30.0 GB (1,966,080 pages * 16384).
  const vmStat48GbHealthy = [
    'Mach Virtual Memory Statistics: (page size of 16384 bytes)',
    'Pages free:                               32768.',
    'Pages active:                            786432.',
    'Pages inactive:                         1638400.',
    'Pages speculative:                        32768.',
    'Pages throttled:                              0.',
    'Pages wired down:                        393216.',
    'Pages purgeable:                         262144.',
    '"Translation faults":                 184920123.',
  ].join('\n');

  const parsedAvailable = parseDarwinVmStatAvailableBytes(vmStat48GbHealthy, 48 * GB);
  assert.equal(parsedAvailable, 30 * GB);
  assert.equal(parseDarwinVmStatAvailableBytes('not vm_stat output', 48 * GB), null);

  const darwinOk = await sampleRamGuard({
    platform: 'darwin',
    totalmem: () => 48 * GB,
    freemem: () => 0.5 * GB,
    runVmStat: async () => vmStat48GbHealthy,
  });
  assert.equal(darwinOk.withinCeiling, true);
  assert.equal(darwinOk.status, 'ok');
  assert.equal(darwinOk.memorySource, 'vm_stat');
  assert.equal(darwinOk.hostFreeGb, 30);
  assert.equal(darwinOk.hostUsedGb, 18);

  // If vm_stat fails on Darwin, falls back cleanly to os.freemem()
  const darwinFallback = await sampleRamGuard({
    platform: 'darwin',
    totalmem: () => 48 * GB,
    freemem: () => 0.5 * GB,
    runVmStat: async () => {
      throw new Error('vm_stat unavailable');
    },
  });
  assert.equal(darwinFallback.memorySource, 'os.freemem');
  assert.equal(darwinFallback.withinCeiling, false);
  assert.equal(darwinFallback.status, 'critical');

  // On Linux, never calls runVmStat and uses os.freemem()
  let vmStatCalledOnLinux = false;
  const linuxSample = await sampleRamGuard({
    platform: 'linux',
    totalmem: () => 48 * GB,
    freemem: () => 22 * GB,
    runVmStat: async () => {
      vmStatCalledOnLinux = true;
      return vmStat48GbHealthy;
    },
  });
  assert.equal(vmStatCalledOnLinux, false);
  assert.equal(linuxSample.memorySource, 'os.freemem');
  assert.equal(linuxSample.withinCeiling, true);
  assert.equal(linuxSample.status, 'ok');
});

test('mac-cutover.sh handles Darwin vm_stat RAM Guard, package:mac + native binary bootstrap + app launch, and missing ~/.timon guidance', async t => {
  const root = await makeTempDir(t, 'gratis-mac-hotfix-');
  const cutoverScript = path.join(REPO_ROOT, 'scripts', 'mac-cutover.sh');

  // 1. Help output uses npm run package:mac (never dist:mac)
  const helpOut = await execFileAsync('bash', [cutoverScript, '--help']);
  assert.match(helpOut.stdout, /npm run package:mac/);
  assert.doesNotMatch(helpOut.stdout, /dist:mac/);

  // 2. Missing $HOME/.timon prints clear --timon-dir <path> instructions instead of an unhandled Node crash
  const emptyHome = path.join(root, 'home-without-timon');
  await mkdir(emptyHome, { recursive: true });
  await assert.rejects(
    () =>
      execFileAsync('bash', [cutoverScript, '--export-timon'], {
        env: {
          ...process.env,
          HOME: emptyHome,
        },
      }),
    err => {
      const combined = `${err.stdout}\n${err.stderr}`;
      assert.match(combined, /--timon-dir <path>/);
      assert.doesNotMatch(combined, /TIMON_DIR_NOT_FOUND/);
      return true;
    },
  );

  // 3. Darwin check_ram_guard passes on 48 GB Mac with 0.5 GB os.freemem() when vm_stat reports 30 GB cache headroom
  const mockBinDir = path.join(root, 'mock-bin');
  await mkdir(mockBinDir, { recursive: true });
  const mockVmStat = path.join(mockBinDir, 'vm_stat');
  await writeFile(
    mockVmStat,
    [
      '#!/usr/bin/env bash',
      'cat <<EOF',
      'Mach Virtual Memory Statistics: (page size of 16384 bytes)',
      'Pages free:                               32768.',
      'Pages active:                            786432.',
      'Pages inactive:                         1638400.',
      'Pages speculative:                        32768.',
      'Pages purgeable:                         262144.',
      'EOF',
      '',
    ].join('\n'),
    'utf8',
  );
  await chmod(mockVmStat, 0o755);

  const preflightDarwin = await execFileAsync('bash', [cutoverScript, '--preflight'], {
    env: {
      ...process.env,
      HOME: emptyHome,
      VERIFY_NO_LAUNCHCTL_HOME: emptyHome,
      VERIFY_NO_LAUNCHCTL_SYSROOT: path.join(root, 'fake-sysroot'),
      VERIFY_NO_LAUNCHCTL_SKIP_PROCESS_LIST: '1',
      VERIFY_SKIP_FREEFALL_PGREP: '1',
      MAC_CUTOVER_PLATFORM_OVERRIDE: 'darwin',
      MAC_CUTOVER_TOTALMEM_BYTES: String(48 * GB),
      MAC_CUTOVER_FREEMEM_BYTES: String(Math.floor(0.5 * GB)),
      MAC_CUTOVER_VM_STAT_BIN: mockVmStat,
      QB_BRAIN_PORT: '65491',
    },
  });
  assert.match(preflightDarwin.stdout, /\[RAM-GUARD\].*free=30\.00GB.*source=vm_stat.*within_ceiling=true/);

  // 4. --bringup --build-app bootstraps missing electron/path.txt and onnxruntime-node/bin,
  //    runs npm run package:mac, and opens release/M3ta-OS Gratis-darwin-<arch>/M3ta-OS Gratis.app on Darwin
  const fakeRepo = path.join(root, 'fake-repo');
  await mkdir(path.join(fakeRepo, 'scripts'), { recursive: true });
  await mkdir(path.join(fakeRepo, 'node_modules', 'electron'), { recursive: true });
  await mkdir(path.join(fakeRepo, 'node_modules', 'onnxruntime-node', 'script'), { recursive: true });

  await writeFile(
    path.join(fakeRepo, 'scripts', 'verify-public.mjs'),
    'console.log("verify-public ok");\n',
    'utf8',
  );
  await writeFile(
    path.join(fakeRepo, 'scripts', 'verify-no-launchctl.sh'),
    '#!/usr/bin/env bash\necho "[OK] no launchctl"\n',
    'utf8',
  );
  await chmod(path.join(fakeRepo, 'scripts', 'verify-no-launchctl.sh'), 0o755);

  await writeFile(
    path.join(fakeRepo, 'node_modules', 'electron', 'install.js'),
    'const fs = require("node:fs"); const path = require("node:path"); fs.writeFileSync(path.join(__dirname, "path.txt"), "Electron.app/Contents/MacOS/Electron");\n',
    'utf8',
  );
  await writeFile(
    path.join(fakeRepo, 'node_modules', 'onnxruntime-node', 'script', 'install.js'),
    'const fs = require("node:fs"); const path = require("node:path"); fs.mkdirSync(path.join(__dirname, "..", "bin"), { recursive: true });\n',
    'utf8',
  );

  const npmLogFile = path.join(root, 'npm-calls.log');
  const openLogFile = path.join(root, 'open-calls.log');
  const expectedBundleDir = path.join(
    fakeRepo,
    'release',
    `M3ta-OS Gratis-darwin-${process.arch}`,
    'M3ta-OS Gratis.app',
  );

  const mockNpm = path.join(mockBinDir, 'npm');
  await writeFile(
    mockNpm,
    [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      `printf '%s\\n' "$*" >> "${npmLogFile}"`,
      'if [[ "$*" == "run package:mac" ]]; then',
      `  mkdir -p "${expectedBundleDir}"`,
      '  exit 0',
      'fi',
      'echo "unexpected npm invocation: $*" >&2',
      'exit 1',
      '',
    ].join('\n'),
    'utf8',
  );
  await chmod(mockNpm, 0o755);

  const mockOpen = path.join(mockBinDir, 'open');
  await writeFile(
    mockOpen,
    [
      '#!/usr/bin/env bash',
      `printf '%s\\n' "$*" >> "${openLogFile}"`,
      '',
    ].join('\n'),
    'utf8',
  );
  await chmod(mockOpen, 0o755);

  const bringupOut = await execFileAsync(
    'bash',
    [cutoverScript, '--export-timon', '--bringup', '--build-app'],
    {
      env: {
        ...process.env,
        HOME: emptyHome,
        PATH: `${mockBinDir}:${process.env.PATH}`,
        MAC_CUTOVER_REPO_ROOT: fakeRepo,
        MAC_CUTOVER_UNAME_S: 'Darwin',
      },
    },
  );

  // Even when default ~/.timon was absent, turnkey --export-timon + --bringup printed --timon-dir notice AND completed packaging + launch!
  assert.match(`${bringupOut.stdout}\n${bringupOut.stderr}`, /--timon-dir <path>/);
  const electronPathTxt = await readFile(
    path.join(fakeRepo, 'node_modules', 'electron', 'path.txt'),
    'utf8',
  );
  assert.equal(electronPathTxt, 'Electron.app/Contents/MacOS/Electron');
  const onnxBinStat = await stat(path.join(fakeRepo, 'node_modules', 'onnxruntime-node', 'bin'));
  assert.equal(onnxBinStat.isDirectory(), true);

  const npmCalls = (await readFile(npmLogFile, 'utf8')).trim();
  assert.equal(npmCalls, 'run package:mac');

  const openCalls = (await readFile(openLogFile, 'utf8')).trim();
  assert.equal(openCalls, `-a ${expectedBundleDir}`);
});

test('exportIngestTimon skips heavy cache/runtime dirs and files > 10 MB, and auto-discovers macOS Application Support / .config fallbacks', async t => {
  const root = await makeTempDir(t, 'gratis-timon-walk-mac-');

  // 1. macOS fallback #1: ~/Library/Application Support/Timon when ~/.timon is absent
  const macHome1 = path.join(root, 'mac-home-1');
  const appSupportTimon = path.join(macHome1, 'Library', 'Application Support', 'Timon');
  await mkdir(path.join(appSupportTimon, 'agents'), { recursive: true });
  for (const skippedDir of [
    'node_modules',
    '.git',
    'logs',
    'cache',
    'Cache',
    'browser-data',
    'chromium',
    'tmp',
  ]) {
    const dir = path.join(appSupportTimon, skippedDir);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'ignored.json'), '{"shouldNotBeRead":true}\n', 'utf8');
  }

  await writeFile(
    path.join(appSupportTimon, 'agents', 'mac-specialist.json'),
    JSON.stringify({
      id: 'mac-specialist',
      name: 'Mac Cutover Specialist',
      entity: 'Th3 M3ta Way',
      provider: 'gemini',
    }),
    'utf8',
  );

  // Oversized > 10 MB archive/WAL file (10 MB + 64 bytes) must be skipped as metadata without failing readyForTimonRemoval
  const oversizedWalPath = path.join(appSupportTimon, 'state.sqlite-wal');
  await writeFile(oversizedWalPath, Buffer.alloc(10 * 1024 * 1024 + 64, 0x7a));

  const out1 = path.join(root, 'icm-out-1');
  const backup1 = path.join(root, 'backup-1');
  const res1 = await exportIngestTimon({
    homeDir: macHome1,
    platform: 'darwin',
    icmOutDir: out1,
    backupDir: backup1,
    dateTag: '20261220',
  });

  assert.equal(res1.timonDir, appSupportTimon);
  assert.equal(res1.readyForTimonRemoval, true);
  assert.equal(res1.counts.discoveredFiles, 1);
  assert.equal(res1.counts.skippedDirectories, 8);
  assert.equal(res1.counts.skippedLargeFiles, 1);
  assert.equal(res1.skippedFiles[0].relPath, 'state.sqlite-wal');
  assert.equal(res1.skippedFiles[0].reason, 'exceeds_10mb_limit');

  // 2. macOS fallback #2: ~/.config/timon when both ~/.timon and ~/Library/Application Support/Timon are absent
  const macHome2 = path.join(root, 'mac-home-2');
  const xdgTimon = path.join(macHome2, '.config', 'timon');
  await mkdir(xdgTimon, { recursive: true });
  await writeFile(
    path.join(xdgTimon, 'settings.json'),
    JSON.stringify({ theme: 'liquid-glass' }),
    'utf8',
  );

  const res2 = await exportIngestTimon({
    homeDir: macHome2,
    platform: 'darwin',
    icmOutDir: path.join(root, 'icm-out-2'),
    dryRun: true,
  });
  assert.equal(res2.timonDir, xdgTimon);
  assert.equal(res2.counts.discoveredFiles, 1);
});

