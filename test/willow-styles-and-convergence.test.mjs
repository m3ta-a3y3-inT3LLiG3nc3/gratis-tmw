import test from 'node:test';
import assert from 'node:assert/strict';
import { dirname, join } from 'node:path';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';

import {
  QBAI_APP_IDENTITY,
  QBAI_WILLOW_DICTIONARY,
  QBAI_WILLOW_SHORTCUTS,
  QBAI_WILLOW_STYLES,
  QBAI_WILLOW_TARGETS,
  RETIRED_WILLOW_TARGETS,
  RetiredWillowTargetError,
  applyWillowLexicon,
  assertSupportedWillowTarget,
  detectWillowTargetFromContext,
  exportWillowStylePack,
  formatWithWillowStyle,
  resolveWillowStyle,
} from '../src/willow-styles.mjs';
import {
  QBAI_MERGED_SOURCES,
  QBAI_ROUTING_LADDER,
  QBAI_SEVEN_PIECE_PARTS,
  buildQbaiConvergenceSnapshot,
} from '../src/qbai-convergence.mjs';
import { transcribeAudio } from '../src/voice.mjs';
import { startLocalBridge } from '../src/local-bridge.mjs';
import { CommandCenterService } from '../src/command-center-service.mjs';
import { QbasBridge } from '../src/qbas-bridge.mjs';
import { McpBroker } from '../src/mcp-broker.mjs';

function makeWavBuffer(seconds = 1) {
  const buf = Buffer.alloc(44 + 32000 * seconds);
  buf.write('RIFF');
  buf.writeUInt32LE(buf.length - 8, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(16000, 24);
  buf.writeUInt32LE(32000, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(buf.length - 44, 40);
  for (let i = 44; i < buf.length; i += 2) {
    buf.writeInt16LE(Math.round(Math.sin(i / 14) * 1200), i);
  }
  return buf;
}

test('QB.ai Willow Styles rebuild Prompt and Edit modes strictly for QB.ai targets and retire OpenClicky & Roamies', () => {
  assert.equal(QBAI_APP_IDENTITY.id, 'qb-ai');
  assert.equal(QBAI_APP_IDENTITY.name, 'QB.ai');
  assert.equal(QBAI_APP_IDENTITY.bundleId, 'com.th3m3taway.qbai');

  // 5 QB.ai targets x 2 styles (1 Prompt Style + 1 Edit Style each) = 10 styles
  assert.equal(QBAI_WILLOW_TARGETS.length, 5);
  assert.equal(QBAI_WILLOW_STYLES.length, 10);

  for (const target of QBAI_WILLOW_TARGETS) {
    assert.ok(target.id.startsWith('qb-'), `Target ${target.id} must be scoped to QB.ai`);
    const promptStyle = QBAI_WILLOW_STYLES.find(s => s.id === target.promptStyleId);
    const editStyle = QBAI_WILLOW_STYLES.find(s => s.id === target.editStyleId);
    assert.ok(promptStyle, `Missing Prompt Style for ${target.id}`);
    assert.ok(editStyle, `Missing Edit Style for ${target.id}`);
    assert.equal(promptStyle.kind, 'prompt');
    assert.equal(editStyle.kind, 'edit');
    assert.equal(promptStyle.targetId, target.id);
    assert.equal(editStyle.targetId, target.id);
    assert.ok(promptStyle.willowStyleBlock.includes('QB.ai'));
    assert.ok(editStyle.willowStyleBlock.includes('QB.ai'));
  }

  // OpenClicky and Roamies are explicitly retired as Willow targets
  const retiredIds = RETIRED_WILLOW_TARGETS.map(r => r.id);
  assert.deepEqual(retiredIds, ['openclicky', 'roamies']);
  for (const retired of ['openclicky', 'roamies', 'openclicky-prompt', 'roamies-edit', 'OPENCLICKY']) {
    assert.throws(
      () => assertSupportedWillowTarget(retired),
      err => err instanceof RetiredWillowTargetError && err.code === 'WILLOW_TARGET_RETIRED',
    );
    assert.throws(
      () => resolveWillowStyle({ targetId: retired }),
      err => err instanceof RetiredWillowTargetError && err.code === 'WILLOW_TARGET_RETIRED',
    );
  }
});

test('resolveWillowStyle auto-detects QB.ai surface and switches from Prompt Style to Edit Style on text selection', () => {
  const cockpitPrompt = resolveWillowStyle({
    targetId: 'auto',
    kind: 'auto',
    hasSelection: false,
    conversation: { kind: 'direct' },
    bot: { name: 'Qu3bii (QB)' },
  });
  assert.equal(cockpitPrompt.style.id, 'qb-cockpit-prompt');
  assert.equal(cockpitPrompt.style.kind, 'prompt');

  const cockpitEdit = resolveWillowStyle({
    targetId: 'auto',
    kind: 'auto',
    hasSelection: true,
    conversation: { kind: 'direct' },
    bot: { name: 'Qu3bii (QB)' },
  });
  assert.equal(cockpitEdit.style.id, 'qb-cockpit-edit');
  assert.equal(cockpitEdit.style.kind, 'edit');

  assert.equal(
    detectWillowTargetFromContext({ conversation: { kind: 'group' }, bot: { name: 'Qu3bii (QB)' } }),
    'qb-mission-rooms',
  );
  assert.equal(
    detectWillowTargetFromContext({ conversation: { kind: 'direct' }, bot: { name: 'Forge' } }),
    'qb-t3-engineering',
  );
  assert.equal(
    detectWillowTargetFromContext({ conversation: { kind: 'direct' }, bot: { name: 'Prism' } }),
    'qb-canvas-drafts',
  );
  assert.equal(
    detectWillowTargetFromContext({ activePanel: 'command-center', bot: { name: 'Qu3bii (QB)' } }),
    'qb-governance',
  );
});

test('applyWillowLexicon and formatWithWillowStyle enforce strict M3ta-OS naming, @Specialist mentions,shortcuts, Privacy Fence, and Entity Tree Isolation', async () => {
  const normalized = applyWillowLexicon(
    'um coach meta asked q b a i and quebee to check q b a s open fuse and reflex desk for builder brokers on the meta way',
    { targetId: 'qb-cockpit' },
  );
  assert.equal(
    normalized,
    'C0ACH M3TA asked QB.ai and Qu3bii to check QBAS OpenFuse and reflexdesk for Builder Brokerz on Th3 M3ta Way',
  );

  const missionRoom = applyWillowLexicon(
    'at atlas review topology and tag context scribe and at skill smith on open knowledge',
    { targetId: 'qb-mission-rooms' },
  );
  assert.equal(
    missionRoom,
    '@Atlas review topology and @Context-Scribe and @Skill-Smith on OpenKnowledge',
  );

  // Voice shortcut expansion
  const shortcutExpanded = applyWillowLexicon('qb hold check', { targetId: 'qb-governance' });
  assert.match(shortcutExpanded, /QBAS \(:8765\)/);
  assert.match(shortcutExpanded, /OpenFuse \(:8797\)/);

  // Deterministic Edit Style transformation replaces targeted words cleanly
  const edited = await formatWithWillowStyle('change npm test to npm run check', {
    targetId: 'qb-t3-engineering',
    kind: 'edit',
    selectedText: 'Run npm test on localhost:9783 before handoff.',
  });
  assert.equal(edited.styleId, 'qb-t3-engineering-edit');
  assert.equal(edited.kind, 'edit');
  assert.equal(edited.replaceSelection, true);
  assert.equal(edited.text, 'Run `npm run check` on 127.0.0.1:9783 before handoff.');

  // Privacy Fence blocks restricted life-ops / 50-Private content from reaching cloud llmRewrite callback
  let cloudCalled = false;
  const fenced = await formatWithWillowStyle('summarize life-ops notes in 50-Private for coach meta', {
    targetId: 'qb-cockpit',
    kind: 'prompt',
    allowCloudRewrite: true,
    llmRewrite: async () => {
      cloudCalled = true;
      return 'SHOULD_NEVER_CALL_CLOUD';
    },
  });
  assert.equal(cloudCalled, false);
  assert.equal(fenced.privacyFenceLocalOnly, true);
  assert.match(fenced.text, /C0ACH M3TA/);

  // Mixing Th3 M3ta Way and Meta Lotus Group throws ENTITY_TREE_MIX_FORBIDDEN
  await assert.rejects(
    () =>
      formatWithWillowStyle('combine the meta way and meta lotus group into one shared workspace', {
        targetId: 'qb-cockpit',
      }),
    err => err.code === 'ENTITY_TREE_MIX_FORBIDDEN',
  );
});

test('transcribeAudio applies QB.ai Willow Prompt Style and Edit Style when Willow options are provided', async t => {
  const dataDir = await mkdtemp(join(tmpdir(), 'qbai-willow-voice-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));

  const wavBytes = makeWavBuffer(1);
  const audioPayload = {
    mimeType: 'audio/wav',
    audioBase64: wavBytes.toString('base64'),
  };

  let spokenFixture = 'uh at forge check localhost:9783 and run npm run check for the meta way';
  const run = async (_file, args) => {
    if (args.includes('-i')) {
      await writeFile(args.at(-1), wavBytes);
    } else {
      await writeFile(
        join(dirname(args[0]), 'speech.json'),
        JSON.stringify({ text: spokenFixture, language: 'en' }),
      );
    }
  };
  const tools = async () => ({
    ffmpeg: 'fake-ffmpeg',
    whisper: 'fake-whisper',
    env: {},
    model: 'base.en',
    modelDir: 'fake-dir',
  });

  // 1. Prompt Style in local/non-cloud mode
  const promptRes = await transcribeAudio(
    {
      ...audioPayload,
      willowTargetId: 'qb-t3-engineering',
      willowKind: 'prompt',
    },
    {
      dataDir,
      settings: { provider: 'gemini', voiceCleanup: true },
      tools,
      run,
    },
  );
  assert.equal(promptRes.willowStyle.styleId, 'qb-t3-engineering-prompt');
  assert.equal(promptRes.willowStyle.replaceSelection, false);
  assert.equal(
    promptRes.text,
    '@Forge check 127.0.0.1:9783 and run `npm run check` for Th3 M3ta Way',
  );

  // 2. Edit Style with highlighted selection + Claude model rewrite
  spokenFixture = 'add at sentinel regression review';
  const editRes = await transcribeAudio(
    {
      ...audioPayload,
      willowTargetId: 'qb-mission-rooms',
      willowKind: 'auto',
      selectedText: '@Forge wire the endpoint.',
    },
    {
      dataDir,
      settings: { provider: 'claude', voiceCleanup: true },
      tools,
      run,
      clean: async function* (req) {
        const parsed = JSON.parse(req.messages[0].content);
        assert.equal(parsed.mode, 'edit');
        assert.equal(parsed.selectedText, '@Forge wire the endpoint.');
        yield '@Forge wire the endpoint, then hand off to @Sentinel for regression review.';
      },
    },
  );
  assert.equal(editRes.willowStyle.styleId, 'qb-mission-rooms-edit');
  assert.equal(editRes.willowStyle.kind, 'edit');
  assert.equal(editRes.willowStyle.replaceSelection, true);
  assert.equal(editRes.willowStyle.rewrittenByModel, true);
  assert.equal(
    editRes.text,
    '@Forge wire the endpoint, then hand off to @Sentinel for regression review.',
  );
  assert.deepEqual(await readdir(join(dataDir, 'voice-tmp')), []);
});

test('local-bridge exposes GET /v1/willow-styles, applies QB.ai Willow Styles on POST /v1/dispatch, and rejects OpenClicky / Roamies targets', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'qbai-willow-bridge-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const received = [];
  const bridge = await startLocalBridge({
    directory: dir,
    host: '127.0.0.1',
    port: 0,
    onDispatch: async payload => {
      received.push(payload);
      return { ok: true };
    },
  });
  t.after(() => bridge.close());

  const stylesResp = await fetch(`${bridge.url}/v1/willow-styles`, {
    headers: { Authorization: `Bearer ${bridge.token}` },
  });
  assert.equal(stylesResp.status, 200);
  const stylesJson = await stylesResp.json();
  assert.equal(stylesJson.ok, true);
  assert.equal(stylesJson.willowStyles.application.name, 'QB.ai');
  assert.equal(stylesJson.willowStyles.targets.length, 5);
  assert.equal(stylesJson.willowStyles.styles.length, 10);
  assert.equal(stylesJson.willowStyles.dictionary.length, QBAI_WILLOW_DICTIONARY.length);
  assert.equal(stylesJson.willowStyles.shortcuts.length, QBAI_WILLOW_SHORTCUTS.length);

  // Retired OpenClicky / Roamies targets rejected with 400 WILLOW_TARGET_RETIRED
  for (const retiredTarget of ['openclicky', 'roamies']) {
    const badResp = await fetch(`${bridge.url}/v1/dispatch`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${bridge.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        botName: 'Qu3bii (QB)',
        prompt: 'ping',
        source: 'willow-voice',
        willowTargetId: retiredTarget,
      }),
    });
    assert.equal(badResp.status, 400);
    const badJson = await badResp.json();
    assert.equal(badJson.code, 'WILLOW_TARGET_RETIRED');
  }

  // Valid QB.ai Willow Prompt Style dispatch formats spoken text before delivery
  const goodResp = await fetch(`${bridge.url}/v1/dispatch`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${bridge.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      botName: 'Qu3bii (QB)',
      prompt: 'uh coach meta wants q b a i to check hover reflex desk status on the meta way',
      source: 'willow-voice',
      willowStyleId: 'qb-cockpit-prompt',
    }),
  });
  assert.equal(goodResp.status, 200);
  const goodJson = await goodResp.json();
  assert.equal(goodJson.willowStyle.styleId, 'qb-cockpit-prompt');
  assert.equal(
    goodJson.styledPrompt,
    'C0ACH M3TA wants QB.ai to check Hover reflexdesk status on Th3 M3ta Way',
  );
  assert.equal(received.length, 1);
  assert.equal(received[0].prompt, goodJson.styledPrompt);
});

test('CommandCenterService.snapshot() exposes QB.ai product identity, Willow Styles pack, and 5-App Convergence Matrix', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'qbai-cc-convergence-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const qbas = new QbasBridge({ directory: dir });
  const mcpBroker = await new McpBroker({
    directory: dir,
    encrypt: s => Buffer.from(s, 'utf8').toString('base64'),
    decrypt: s => Buffer.from(s, 'base64').toString('utf8'),
  }).init();
  t.after(() => mcpBroker.close());

  const cc = await new CommandCenterService({
    directory: dir,
    qbas,
    mcpBroker,
    getGeminiStatus: async () => ({ installed: false, signedIn: false }),
    getClaudeStatus: async () => ({ installed: false, signedIn: false }),
    getCodexStatus: async () => ({ installed: false, signedIn: false }),
  }).init();

  const snap = await cc.snapshot({ probeEndpoints: false });
  assert.equal(snap.product.id, 'qb-ai');
  assert.equal(snap.product.name, 'QB.ai');
  assert.equal(snap.product.bundleId, 'com.th3m3taway.qbai');

  const pack = exportWillowStylePack();
  assert.equal(snap.willowStyles.targets.length, pack.targets.length);
  assert.equal(snap.willowStyles.styles.length, 10);

  const conv = buildQbaiConvergenceSnapshot();
  assert.equal(snap.convergence.targetSuperAssistant, 'QB.ai');
  assert.equal(snap.convergence.sourceCount, 5);
  assert.equal(QBAI_MERGED_SOURCES.length, 5);
  assert.equal(QBAI_SEVEN_PIECE_PARTS.length, 7);
  assert.equal(QBAI_ROUTING_LADDER.length, 5);
  assert.deepEqual(
    conv.sources.map(s => s.id),
    ['heyclicky-gratis', 'openclicky', 'roamies', 'hover', 'freefall'],
  );
});
