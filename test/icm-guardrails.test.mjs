import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises';

import {
  EntityTreeIsolationError,
  PrivacyFenceError,
  RESTRICTED_MARKERS,
  RESTRICTED_VAULT_SEGMENTS,
  assertEntityTreeIsolation,
  assertPrivacyFence,
  detectEntityTrees,
  inspectPrivacyFence,
} from '../src/privacy-fence.mjs';

import {
  DEPRECATED_SURFACES,
  DeprecatedSurfaceError,
  GENESIS_HASH,
  QbasBridge,
  STANDING_HOLDS,
  assertActiveSurface,
  classifyRiskLevel,
  computePayloadHash,
  detectStandingHolds,
} from '../src/qbas-bridge.mjs';

const execFileAsync = promisify(execFile);
const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function makeTempDir(t, prefix = 'gratis-icm-guardrails-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('Privacy Fence blocks all 7 restricted vault folders directly, in text, and via symlinks', async t => {
  assert.deepEqual(RESTRICTED_VAULT_SEGMENTS, [
    'life-ops',
    '00-Inbox',
    '01-Inbox',
    '12-Personal-Command',
    '50-Private',
    '50-Records/Daily',
    '60-Archive',
  ]);
  assert.deepEqual(RESTRICTED_MARKERS, [
    'private',
    'family',
    'spiritual',
    'human-only',
    'life-ops',
    'verbatim: true',
  ]);

  const sandbox = await makeTempDir(t, 'gratis-fence-paths-');

  for (const segment of RESTRICTED_VAULT_SEGMENTS) {
    const folder = join(sandbox, 'vault', segment);
    await mkdir(folder, { recursive: true });
    const notePath = join(folder, 'entry.md');
    await writeFile(notePath, 'Plain body without hashtags.', 'utf8');

    const fileResult = await inspectPrivacyFence({
      filePaths: [notePath],
      surface: 'openknowledge',
    });
    assert.equal(fileResult.allowed, false, `Expected ${segment} file path to be blocked`);
    assert.ok(fileResult.matchedPaths.includes(notePath));

    await assert.rejects(
      () => assertPrivacyFence({ filePaths: [notePath], surface: 'notion' }),
      err =>
        err instanceof PrivacyFenceError &&
        err.code === 'PRIVACY_FENCE_BLOCKED' &&
        err.matchedPaths.includes(notePath),
    );

    const textResult = await inspectPrivacyFence({
      text: `Please summarize notes from ${segment}/2026-12-20.md for the team board.`,
      surface: 'notion',
    });
    assert.equal(textResult.allowed, false, `Expected ${segment} text reference to be blocked`);
    assert.ok(textResult.matchedPaths.some(p => p.includes(segment)));
  }

  // Symlink escape into 00-Inbox (file symlink + directory symlink + text reference to symlink)
  const publicDir = join(sandbox, 'public-share');
  await mkdir(publicDir, { recursive: true });
  const secretTarget = join(sandbox, 'vault', '00-Inbox', 'entry.md');
  const benignSymlink = join(publicDir, 'totally-safe-summary.md');
  await symlink(secretTarget, benignSymlink);

  const symlinkResult = await inspectPrivacyFence({
    filePaths: [benignSymlink],
    surface: 'gratis',
  });
  assert.equal(symlinkResult.allowed, false);
  assert.ok(symlinkResult.matchedPaths.includes(benignSymlink));
  assert.match(symlinkResult.reasons.join(' '), /symlink/i);

  const dirSymlink = join(publicDir, 'linked-folder');
  await symlink(join(sandbox, 'vault', '00-Inbox'), dirSymlink);
  const prospectiveChild = join(dirSymlink, 'uncreated-draft.md');
  await assert.rejects(
    () => assertPrivacyFence({ filePaths: [prospectiveChild] }),
    err => err instanceof PrivacyFenceError && err.code === 'PRIVACY_FENCE_BLOCKED',
  );

  const textSymlinkResult = await inspectPrivacyFence({
    text: `Read the local file ${benignSymlink} before replying.`,
    surface: 'claude',
  });
  assert.equal(textSymlinkResult.allowed, false);
  assert.ok(textSymlinkResult.matchedPaths.includes(benignSymlink));
});

test('Privacy Fence blocks hashtags, bracket tags, inline verbatim: true, YAML frontmatter, and metadata markers', async () => {
  for (const tag of ['#private', '#family', '#spiritual', '#human-only', '#life-ops']) {
    const res = await inspectPrivacyFence({
      text: `Morning reflection note ${tag} for personal contemplation.`,
      surface: 'gemini',
    });
    assert.equal(res.allowed, false, `Hashtag ${tag} should be blocked`);
    assert.ok(res.matchedMarkers.length >= 1);
  }

  for (const bracket of ['[private]', '[family]', '[spiritual]', '[human-only]', '[life-ops]']) {
    const res = await inspectPrivacyFence({
      text: `${bracket} Session notes from evening walk.`,
      surface: 'tana',
    });
    assert.equal(res.allowed, false, `Bracket tag ${bracket} should be blocked`);
  }

  const verbatimInline = await inspectPrivacyFence({
    text: 'Capture directive: verbatim: true — do not send to cloud index.',
    surface: 'screenmind',
  });
  assert.equal(verbatimInline.allowed, false);
  assert.ok(verbatimInline.matchedMarkers.includes('verbatim: true'));

  const frontmatterSensitivity = await inspectPrivacyFence({
    text: [
      '---',
      'title: Command Journal',
      'sensitivity: private',
      '---',
      ' Ordinary body paragraph with no hashtags.',
    ].join('\n'),
    surface: 'openknowledge',
  });
  assert.equal(frontmatterSensitivity.allowed, false);
  assert.ok(frontmatterSensitivity.matchedMarkers.includes('private'));

  const frontmatterListAndFlags = [
    ['---\nverbatim: true\n---\nNote', 'verbatim: true'],
    ['---\nhuman_only: true\n---\nNote', 'human-only'],
    ['---\nhuman-only: true\n---\nNote', 'human-only'],
    ['---\nprivate: true\n---\nNote', 'private'],
    ['---\nlane: spiritual\n---\nNote', 'spiritual'],
    ['---\ntags: [architecture, family]\n---\nNote', 'family'],
    ['---\ncategory:\n  - research\n  - human-only\n---\nNote', 'human-only'],
  ];

  for (const [doc, expectedMarker] of frontmatterListAndFlags) {
    const res = await inspectPrivacyFence({ text: doc });
    assert.equal(res.allowed, false, `Expected frontmatter to block: ${doc}`);
    assert.ok(res.matchedMarkers.includes(expectedMarker));
  }

  const metaBlocked = await inspectPrivacyFence({
    text: 'Clean text body',
    metadata: { sensitivity: 'spiritual', verbatim: true },
  });
  assert.equal(metaBlocked.allowed, false);
  assert.ok(metaBlocked.matchedMarkers.includes('spiritual'));
  assert.ok(metaBlocked.matchedMarkers.includes('verbatim: true'));
});

test('Privacy Fence produces zero false positives on ordinary technical code and prose', async () => {
  const safeSnippets = [
    'class TokenVault { private readonly secretKey: string; #privateField = 42; #privateHelper() { return this.#privateField; } }',
    'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }',
    '{"name": "gratis-core", "version": "0.4.2", "private": true, "type": "module"}',
    'Gratis Core is the spiritual successor to a family of local-first private-key desktop tools.',
    'See MDN docs on [family](https://developer.mozilla.org/en-US/docs/Web/CSS/font-family) and human-only OAuth browser steps.',
  ];

  for (const snippet of safeSnippets) {
    const res = await inspectPrivacyFence({ text: snippet, surface: 'codex' });
    assert.equal(res.allowed, true, `Unexpected false positive on: ${snippet} (${res.reasons.join('; ')})`);
    assert.deepEqual(res.reasons, []);
    assert.deepEqual(res.matchedPaths, []);
    assert.deepEqual(res.matchedMarkers, []);
  }
});

test('EntityTreeIsolationError enforces strict separation between Meta Lotus Group and Th3 M3ta Way across paths, payloads, scopes, and symlinks', async t => {
  assert.deepEqual(detectEntityTrees('Project brief for Th3 M3ta Way'), ['th3-m3ta-way']);
  assert.deepEqual(detectEntityTrees('/vault/trees/meta-lotus-group/ops.md'), ['meta-lotus-group']);
  assert.deepEqual(detectEntityTrees('Cross-entity sync: Meta Lotus Group + Th3 M3ta Way'), [
    'th3-m3ta-way',
    'meta-lotus-group',
  ]);
  // Bundle IDs & email domains do not false-positive
  assert.deepEqual(detectEntityTrees('com.th3m3taway.m3taos.gratis'), []);

  assert.throws(
    () => assertEntityTreeIsolation({ path: '/trees/th3-m3ta-way/doc.md', scope: 'Meta Lotus Group' }),
    err => err instanceof EntityTreeIsolationError && err.code === 'ENTITY_TREE_MIX_FORBIDDEN',
  );

  assert.throws(
    () =>
      assertEntityTreeIsolation(
        { text: 'Prepare Meta Lotus Group board memo' },
        { activeEntityTree: 'th3-m3ta-way' },
      ),
    err => err instanceof EntityTreeIsolationError && err.code === 'ENTITY_TREE_MIX_FORBIDDEN',
  );

  await assert.rejects(
    () =>
      assertPrivacyFence({
        text: 'Update Th3 M3ta Way tracker',
        activeEntityTree: 'meta-lotus-group',
        surface: 'notion',
      }),
    err => err instanceof EntityTreeIsolationError && err.code === 'ENTITY_TREE_MIX_FORBIDDEN',
  );

  // Symlink crossing from Th3 M3ta Way folder into Meta Lotus Group folder
  const sandbox = await makeTempDir(t, 'gratis-entity-symlink-');
  const lotusDir = join(sandbox, 'Meta Lotus Group');
  const tmwDir = join(sandbox, 'Th3 M3ta Way');
  await mkdir(lotusDir, { recursive: true });
  await mkdir(tmwDir, { recursive: true });
  const lotusTarget = join(lotusDir, 'partner.md');
  await writeFile(lotusTarget, 'Clean text.', 'utf8');
  const crossedLink = join(tmwDir, 'linked.md');
  await symlink(lotusTarget, crossedLink);

  await assert.rejects(
    () => assertPrivacyFence({ filePaths: [crossedLink], surface: 'gratis' }),
    err => err instanceof EntityTreeIsolationError && err.code === 'ENTITY_TREE_MIX_FORBIDDEN',
  );
});

test('DeprecatedSurfaceError allows active hermes-gateway (:8642) while blocking freefall, openclaw, obsidian-write, and retired ICM surfaces', async t => {
  const dir = await makeTempDir(t, 'gratis-qbas-deprecated-');
  const qbas = new QbasBridge({ directory: dir });

  assert.equal(assertActiveSurface('hermes-gateway'), 'hermes-gateway');
  assert.equal(assertActiveSurface('http://127.0.0.1:8642'), 'http://127.0.0.1:8642');
  assert.equal(DEPRECATED_SURFACES.hermes, undefined);
  assert.equal(DEPRECATED_SURFACES.freefall, 'Hover (read-only auto-bridge)');

  for (const retired of [
    'openclaw',
    'freefall',
    'orca',
    'herdr',
    'gg-coder',
    'ghostty',
    'dart',
    'obsidian-write',
  ]) {
    assert.ok(DEPRECATED_SURFACES[retired], `Missing replacement mapping for ${retired}`);
    assert.throws(
      () => assertActiveSurface(retired),
      err =>
        err instanceof DeprecatedSurfaceError &&
        err.code === 'DEPRECATED_SURFACE' &&
        err.surface === retired &&
        err.replacement === DEPRECATED_SURFACES[retired],
    );
  }

  assert.throws(
    () => assertActiveSurface('hermes-daemon'),
    err => err instanceof DeprecatedSurfaceError && err.code === 'DEPRECATED_SURFACE',
  );

  // Active hermes-gateway request is allowed by QBAS
  const hermesGatewayReq = await qbas.createRequest({
    surface: 'hermes-gateway',
    action: 'workhorse.dispatch_batch',
    payload: { endpoint: 'http://127.0.0.1:8642', batchId: 'b-1' },
  });
  assert.equal(hermesGatewayReq.status, 'pending');

  await assert.rejects(
    () =>
      qbas.createRequest({
        surface: 'freefall',
        action: 'desktop.click',
        payload: { x: 100, y: 200 },
      }),
    err =>
      err instanceof DeprecatedSurfaceError &&
      err.code === 'DEPRECATED_SURFACE' &&
      err.surface === 'freefall' &&
      err.replacement === 'Hover (read-only auto-bridge)',
  );

  await assert.rejects(
    () =>
      qbas.createRequest({
        surface: 'obsidian-write',
        action: 'vault.appendNote',
        payload: { title: 'Raw capture' },
      }),
    err =>
      err instanceof DeprecatedSurfaceError &&
      err.code === 'DEPRECATED_SURFACE' &&
      err.surface === 'obsidian-write',
  );

  await assert.rejects(
    () =>
      qbas.createRequest({
        surface: 'notion',
        action: 'pages.create',
        payload: { content: 'Reflection #spiritual from morning practice' },
      }),
    err => err instanceof PrivacyFenceError && err.code === 'PRIVACY_FENCE_BLOCKED',
  );

  const audit = await qbas.verifyAudit();
  assert.equal(audit.valid, true);
  assert.equal(audit.eventCount, 1);
});

test('computePayloadHash is deterministic across key permutations and hold ordering', () => {
  const hashA = computePayloadHash({
    action: 'notion.publishDraft',
    surface: 'notion',
    layer: 'workflows',
    riskTier: 'external',
    holds: ['rerender', 'posting'],
    payload: { b: 2, a: { z: true, y: [1, { d: 4, c: 3 }] } },
  });
  const hashB = computePayloadHash({
    action: 'notion.publishDraft',
    surface: 'notion',
    layer: 'workflows',
    riskTier: 'external',
    holds: ['posting', 'rerender'],
    payload: { a: { y: [1, { c: 3, d: 4 }], z: true }, b: 2 },
  });
  assert.equal(hashA, hashB);
  assert.match(hashA, /^[a-f0-9]{64}$/);
});

test('QBAS enforces HOLD_ACTIVE across orbit, posting, revenue, rerender, and external_send plus VISUAL_TAP_REQUIRED_L3 for L3/L4 actions', async t => {
  assert.deepEqual(STANDING_HOLDS, ['orbit', 'posting', 'revenue', 'rerender', 'external_send']);

  const mirroredCalls = [];
  const dir = await makeTempDir(t, 'gratis-qbas-holds-');
  const qbas = new QbasBridge({
    directory: dir,
    fetchImpl: async (url, init) => {
      mirroredCalls.push({ url, method: init?.method || 'GET', body: JSON.parse(init.body) });
      return { ok: true, status: 200, json: async () => ({ ok: true }) };
    },
  });

  const holdScenarios = [
    { expectedHold: 'orbit', expectedRisk: 'L3', surface: 'orbit', action: 'agent.runCampaign', payload: { capUsd: 10 } },
    { expectedHold: 'posting', expectedRisk: 'L3', surface: 'social', action: 'publish_post', payload: { channel: 'x' } },
    { expectedHold: 'revenue', expectedRisk: 'L4', surface: 'stripe', action: 'billing.createInvoice', payload: { amountCents: 5000 } },
    { expectedHold: 'rerender', expectedRisk: 'L2', surface: 'canva', action: 'media.rerender_video', payload: { assetId: 'deck-1' } },
    { expectedHold: 'external_send', expectedRisk: 'L3', surface: 'gmail', action: 'send_email', payload: { to: 'partner@example.com' } },
  ];

  for (const scenario of holdScenarios) {
    const detected = detectStandingHolds(scenario);
    assert.ok(
      detected.includes(scenario.expectedHold),
      `Expected detectStandingHolds to tag ${scenario.expectedHold}, got ${detected.join(',')}`,
    );
    assert.equal(classifyRiskLevel(scenario), scenario.expectedRisk);

    const created = await qbas.createRequest({
      surface: scenario.surface,
      action: scenario.action,
      payload: scenario.payload,
      requestedBy: 'Prism',
    });
    assert.equal(created.status, 'pending');
    assert.equal(created.riskLevel, scenario.expectedRisk);
    assert.ok(created.holds.includes(scenario.expectedHold));
    assert.equal(created.mirrors.qbas.liveMirrored, true);
    assert.equal(created.mirrors.openfuseInbox.liveMirrored, true);

    // 1. Plain approve without override must fail with HOLD_ACTIVE
    await assert.rejects(
      () => qbas.decideRequest({ requestId: created.requestId, decision: 'approve' }),
      err => err.code === 'HOLD_ACTIVE' && err.holds.includes(scenario.expectedHold),
    );

    // 2. overrideHolds: true without non-empty reason must fail with HOLD_ACTIVE
    await assert.rejects(
      () =>
        qbas.decideRequest({
          requestId: created.requestId,
          decision: 'approve',
          visualTapConfirmed: true,
          overrideHolds: true,
          reason: '   ',
        }),
      err => err.code === 'HOLD_ACTIVE' && err.holds.includes(scenario.expectedHold),
    );

    // 3. Slack remote approval on held request must fail with HOLD_ACTIVE even with override flags
    await assert.rejects(
      () =>
        qbas.decideRequest({
          requestId: created.requestId,
          decision: 'approve',
          visualTapConfirmed: true,
          overrideHolds: true,
          reason: 'Remote tap',
          source: 'slack',
        }),
      err => err.code === 'HOLD_ACTIVE' && err.holds.includes(scenario.expectedHold),
    );

    // 4. L3/L4 requests without visualTapConfirmed MUST fail closed with VISUAL_TAP_REQUIRED_L3
    if (scenario.expectedRisk === 'L3' || scenario.expectedRisk === 'L4') {
      await assert.rejects(
        () =>
          qbas.decideRequest({
            requestId: created.requestId,
            decision: 'approve',
            overrideHolds: true,
            reason: 'Override provided without visual tap',
            decidedBy: 'C0ACH M3TA',
          }),
        err => err.code === 'VISUAL_TAP_REQUIRED_L3' && err.riskLevel === scenario.expectedRisk,
      );
    }

    // 5. Explicit visualTapConfirmed + overrideHolds + non-empty reason from C0ACH M3TA succeeds
    const approved = await qbas.decideRequest({
      requestId: created.requestId,
      decision: 'approve',
      visualTapConfirmed: scenario.expectedRisk === 'L3' || scenario.expectedRisk === 'L4',
      overrideHolds: true,
      reason: `C0ACH M3TA verified ${scenario.expectedHold} hold release in shadow test`,
      decidedBy: 'C0ACH M3TA (Visual Tap)',
      source: 'ui-visual-tap',
    });
    assert.equal(approved.status, 'approved');
    assert.equal(approved.replayed, false);
    assert.ok(approved.idempotencyKey);

    // 6. Duplicate approve replays idempotently without appending another event
    const auditBeforeReplay = await qbas.verifyAudit();
    const replay = await qbas.decideRequest({
      requestId: created.requestId,
      decision: 'approve',
      visualTapConfirmed: true,
      overrideHolds: true,
      reason: 'Duplicate click',
    });
    const auditAfterReplay = await qbas.verifyAudit();

    assert.equal(replay.replayed, true);
    assert.equal(replay.idempotencyKey, approved.idempotencyKey);
    assert.equal(auditAfterReplay.eventCount, auditBeforeReplay.eventCount);
    assert.equal(auditAfterReplay.headHash, auditBeforeReplay.headHash);
  }

  assert.ok(mirroredCalls.some(c => c.url === 'http://127.0.0.1:8765/requests'));
  assert.ok(mirroredCalls.some(c => c.url === 'http://127.0.0.1:8797/inbox/approvals'));

  // Verify ledger permissions are 0o600
  const info = await stat(join(dir, 'qbas-shadow-ledger.json'));
  assert.equal(info.mode & 0o777, 0o600);
});

test('QBAS enforces immutability on denied and timed_out terminal states (lazy and active TTL sweeps)', async t => {
  const dir = await makeTempDir(t, 'gratis-qbas-ttl-');
  const qbas = new QbasBridge({ directory: dir, defaultTtlMs: 1000 });
  const t0 = 1_797_740_000_000;

  // Denied immutability
  const reqDenied = await qbas.createRequest({
    action: 'notion.updateRow',
    payload: { rowId: 'row-1' },
    now: t0,
  });
  const denied = await qbas.decideRequest({
    requestId: reqDenied.requestId,
    decision: 'deny',
    reason: 'Draft needs revision',
    now: t0 + 100,
  });
  assert.equal(denied.status, 'denied');

  await assert.rejects(
    () => qbas.decideRequest({ requestId: reqDenied.requestId, decision: 'approve', now: t0 + 200 }),
    err => err.code === 'IMMUTABLE_TERMINAL_STATE' && err.status === 'denied',
  );

  // Lazy TTL expiration before late approval
  const reqLazy = await qbas.createRequest({
    action: 'tana.proposeNode',
    payload: { title: 'Meeting sync' },
    ttlMs: 500,
    now: t0,
  });
  await assert.rejects(
    () => qbas.decideRequest({ requestId: reqLazy.requestId, decision: 'approve', now: t0 + 500 }),
    err => err.code === 'IMMUTABLE_TERMINAL_STATE' && err.status === 'timed_out',
  );
  const persistedLazy = await qbas.getRequest(reqLazy.requestId);
  assert.equal(persistedLazy.status, 'timed_out');

  // Active TTL sweep
  const reqActive = await qbas.createRequest({
    action: 'tana.proposeFollowup',
    payload: { title: 'Action item' },
    ttlMs: 250,
    now: t0,
  });
  const sweepResult = await qbas.sweepExpired(t0 + 300);
  assert.equal(sweepResult.expiredCount, 1);
  assert.deepEqual(sweepResult.expiredIds, [reqActive.requestId]);

  await assert.rejects(
    () => qbas.decideRequest({ requestId: reqActive.requestId, decision: 'approve', now: t0 + 350 }),
    err => err.code === 'IMMUTABLE_TERMINAL_STATE' && err.status === 'timed_out',
  );

  const audit = await qbas.verifyAudit();
  assert.equal(audit.valid, true);
  assert.equal(audit.eventCount, 6); // 3 created + 1 denied + 2 timed_out
});

test('QBAS recordExecution retries transient failures without re-approval, caches sink receipts, and detects ledger tampering', async t => {
  const dir = await makeTempDir(t, 'gratis-qbas-exec-');
  const qbas = new QbasBridge({ directory: dir });

  const req = await qbas.createRequest({
    surface: 'notion',
    action: 'workspaceBoard.createTask',
    payload: { projectId: '4356a0f5-eb38-818c-b6e3-d2707f6e336f', title: 'Shadow proof gate' },
  });

  // Unapproved request cannot execute
  await assert.rejects(
    () => qbas.recordExecution({ requestId: req.requestId, execute: async () => ({ ok: true }) }),
    err => err.code === 'REQUEST_NOT_APPROVED',
  );

  const approved = await qbas.decideRequest({
    requestId: req.requestId,
    decision: 'approve',
    decidedBy: 'C0ACH M3TA',
  });

  let callCount = 0;
  const firstRun = await qbas.recordExecution({
    requestId: req.requestId,
    idempotencyKey: approved.idempotencyKey,
    maxAttempts: 3,
    execute: async ({ attempt }) => {
      callCount++;
      if (attempt === 1) {
        throw new Error('ECONNRESET transient local MCP socket hiccup');
      }
      return { pageId: 'notion-page-123', synced: true };
    },
  });

  assert.equal(callCount, 2);
  assert.equal(firstRun.replayed, false);
  assert.equal(firstRun.attempts, 2);
  assert.deepEqual(firstRun.result, { pageId: 'notion-page-123', synced: true });

  // Second call with same idempotencyKey replays from execution_sink without invoking execute
  const secondRun = await qbas.recordExecution({
    requestId: req.requestId,
    idempotencyKey: approved.idempotencyKey,
    execute: async () => {
      callCount++;
      throw new Error('Should never run on idempotent replay');
    },
  });
  assert.equal(callCount, 2);
  assert.equal(secondRun.replayed, true);
  assert.deepEqual(secondRun.result, { pageId: 'notion-page-123', synced: true });

  const validAudit = await qbas.verifyAudit();
  assert.equal(validAudit.valid, true);
  assert.equal(validAudit.eventCount, 2);
  assert.match(validAudit.headHash, /^[a-f0-9]{64}$/);

  // Tamper test 1: modify an event field in qbas-shadow-ledger.json
  const ledgerPath = join(dir, 'qbas-shadow-ledger.json');
  const originalRaw = await readFile(ledgerPath, 'utf8');
  const tamperedEventLedger = JSON.parse(originalRaw);
  tamperedEventLedger.events[1].reason = 'forged reason';
  await writeFile(ledgerPath, JSON.stringify(tamperedEventLedger, null, 2), 'utf8');

  const tamperedAudit1 = await qbas.verifyAudit();
  assert.equal(tamperedAudit1.valid, false);
  assert.match(tamperedAudit1.error, /Tampered event_hash/i);

  // recordExecution must fail closed when audit chain is invalid
  await assert.rejects(
    () =>
      qbas.recordExecution({
        requestId: req.requestId,
        idempotencyKey: approved.idempotencyKey,
        execute: async () => ({ ok: true }),
      }),
    err => err.code === 'AUDIT_CHAIN_INVALID',
  );

  // Tamper test 2: restore events, then tamper directly with request payload
  const tamperedReqLedger = JSON.parse(originalRaw);
  tamperedReqLedger.requests[req.requestId].payload.title = 'Silently altered payload';
  await writeFile(ledgerPath, JSON.stringify(tamperedReqLedger, null, 2), 'utf8');

  const tamperedAudit2 = await qbas.verifyAudit();
  assert.equal(tamperedAudit2.valid, false);
  assert.match(tamperedAudit2.error, /Tampered request payload/i);

  // Restore original ledger and confirm valid again
  await writeFile(ledgerPath, originalRaw, 'utf8');
  assert.equal((await qbas.verifyAudit()).valid, true);
});

test('QBAS remote mode fails closed with QBAS_UNAVAILABLE when 127.0.0.1:8765 is unreachable', async () => {
  const remoteQbas = new QbasBridge({
    mode: 'remote',
    endpoint: 'http://127.0.0.1:8765',
    fetchImpl: async () => {
      const err = new TypeError('fetch failed');
      err.cause = { code: 'ECONNREFUSED' };
      throw err;
    },
  });

  await assert.rejects(
    () =>
      remoteQbas.createRequest({
        surface: 'notion',
        action: 'pages.update',
        payload: { id: 'p-1' },
      }),
    err => err.code === 'QBAS_UNAVAILABLE',
  );

  await assert.rejects(
    () =>
      remoteQbas.decideRequest({
        requestId: 'req-123',
        decision: 'approve',
      }),
    err => err.code === 'QBAS_UNAVAILABLE',
  );

  const remoteAudit = await remoteQbas.verifyAudit();
  assert.equal(remoteAudit.valid, false);
  assert.match(remoteAudit.error, /QBAS_UNAVAILABLE/);
});

test('scripts/verify-no-launchctl.sh passes clean snapshot/verify and real-Mac pre-removal entries while failing on --require-timon-removed or rogue Gratis/Freefall/OpenClaw/T3 daemons', async t => {
  const sandbox = await makeTempDir(t, 'gratis-no-launchctl-');
  const fakeHome = join(sandbox, 'home');
  const fakeSysroot = join(sandbox, 'sysroot');
  const baselineFile = join(sandbox, 'baseline.snapshot');
  const mockLaunchctl = join(sandbox, 'mock-launchctl');
  const launchAgentsDir = join(fakeHome, 'Library', 'LaunchAgents');
  const launchDaemonsDir = join(fakeSysroot, 'Library', 'LaunchDaemons');
  await mkdir(launchAgentsDir, { recursive: true });
  await mkdir(join(fakeHome, '.config', 'systemd', 'user'), { recursive: true });
  await mkdir(join(fakeHome, '.config', 'autostart'), { recursive: true });
  await mkdir(launchDaemonsDir, { recursive: true });

  // Populate real-Mac legitimate entries from C0achs-MacBook-Pro:
  // - ratified ai.hermes.gateway.plist
  // - retired/disabled/bak backup plists (not loaded by launchd)
  // - pre-removal com.timon.daemon.plist
  // - WindowServer foreground GUI session labels (application.*)
  await writeFile(join(launchAgentsDir, 'ai.hermes.gateway.plist'), '<plist></plist>', 'utf8');
  await writeFile(
    join(launchAgentsDir, 'ai.m3ta.freefall-brain.plist.retired-2026-12-19'),
    '<plist></plist>',
    'utf8',
  );
  await writeFile(join(launchAgentsDir, 'ai.openclaw.agent.plist.disabled'), '<plist></plist>', 'utf8');
  await writeFile(join(launchAgentsDir, 'com.gratis.legacy.plist.bak'), '<plist></plist>', 'utf8');
  await writeFile(join(launchDaemonsDir, 'com.timon.daemon.plist'), '<plist></plist>', 'utf8');

  await writeFile(
    mockLaunchctl,
    [
      '#!/usr/bin/env bash',
      'cat <<EOF',
      'PID\tStatus\tLabel',
      '412\t0\tai.hermes.gateway',
      '519\t0\tcom.timon.daemon',
      '881\t0\tapplication.ai.nousresearch.hermes.mobile.71189266.71188763',
      '902\t0\tapplication.com.t3tools.t3code.70254638.70254644',
      '944\t0\tapplication.com.th3m3taway.m3taos.gratis.991122.991133',
      'EOF',
      '',
    ].join('\n'),
    { encoding: 'utf8', mode: 0o755 },
  );

  const scriptPath = join(REPO_ROOT, 'scripts', 'verify-no-launchctl.sh');
  const baseEnv = {
    ...process.env,
    VERIFY_NO_LAUNCHCTL_HOME: fakeHome,
    VERIFY_NO_LAUNCHCTL_SYSROOT: fakeSysroot,
    VERIFY_NO_LAUNCHCTL_SKIP_PROCESS_LIST: '0',
    VERIFY_NO_LAUNCHCTL_SKIP_SYSTEMCTL: '1',
    VERIFY_NO_LAUNCHCTL_BIN: mockLaunchctl,
  };

  // 1. Default pre-removal audit passes with Hermes gateway, retired Freefall backup, pre-removal Timon, and application.* GUI apps
  const standalone = await execFileAsync('bash', [scriptPath, '--repo', REPO_ROOT], { env: baseEnv });
  assert.match(standalone.stdout, /\[OK\]/);

  // 2. Capture baseline snapshot and verify clean diff
  await execFileAsync('bash', [scriptPath, '--snapshot', baselineFile, '--repo', REPO_ROOT], {
    env: baseEnv,
  });
  const verifiedClean = await execFileAsync(
    'bash',
    [scriptPath, '--verify', baselineFile, '--repo', REPO_ROOT],
    { env: baseEnv },
  );
  assert.match(verifiedClean.stdout, /\[OK\]/);

  // 3. Post-uninstall --require-timon-removed flags com.timon.* entries
  await assert.rejects(
    () =>
      execFileAsync('bash', [scriptPath, '--repo', REPO_ROOT, '--require-timon-removed'], {
        env: baseEnv,
      }),
    err => /com\.timon\.daemon/.test(`${err.stdout}\n${err.stderr}`),
  );

  // 4. Plant active Gratis or active Freefall LaunchAgent plist and confirm both --verify and standalone fail closed
  for (const forbiddenName of ['com.gratis.agent.plist', 'ai.m3ta.freefall-brain.plist']) {
    const roguePlist = join(launchAgentsDir, forbiddenName);
    await writeFile(roguePlist, '<plist></plist>', 'utf8');
    try {
      await assert.rejects(() =>
        execFileAsync('bash', [scriptPath, '--verify', baselineFile, '--repo', REPO_ROOT], {
          env: baseEnv,
        }),
      );
      await assert.rejects(
        () => execFileAsync('bash', [scriptPath, '--repo', REPO_ROOT], { env: baseEnv }),
        err => `${err.stdout}\n${err.stderr}`.includes(forbiddenName),
      );
    } finally {
      await rm(roguePlist, { force: true });
    }
  }
});
