import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseHTML } from 'linkedom';

import {
  QBAI_PRESENCE_LOOKS,
  QBAI_PRESENCE_STATES,
  appKitYFromAxY,
  buildWave2PresenceSnapshot,
  circleSelectPathContains,
  computePathBounds,
  derivePresenceState,
  extractCommitmentsForQb,
  prepareNotchQuickAsk,
  resolveCircleSelectSnap,
  resolvePresenceDockMode,
  scoreCircleSelectCandidate,
} from '../src/qbai-presence-notch.mjs';
import {
  FRAME_GATE_COLS,
  FRAME_GATE_ROWS,
  FrameGate,
  buildNumberedVisualGuide,
  chooseOwnWindowFilter,
  classifyRoutingLadderRung,
  evaluateDesktopPrivacyShields,
  extractHoverInspectionReceipt,
  ownWindowFilterShows,
  placeCalloutCard,
  playSoundfieldReceipt,
  renderVisualGuideSvg,
  sampleFrameLumaGrid,
} from '../src/qbai-visual-guide.mjs';
import { buildQbaiConvergenceSnapshot } from '../src/qbai-convergence.mjs';
import { startLocalBridge } from '../src/local-bridge.mjs';
import { CommandCenterService } from '../src/command-center-service.mjs';
import { setupCommandCenter } from '../src/command-center-ui.mjs';
import { setupXray, xrayEvents } from '../src/xray.mjs';
import { QbasBridge } from '../src/qbas-bridge.mjs';
import { McpBroker } from '../src/mcp-broker.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('Wave 2: Living Presence state machine, 4 Hologram looks, and Roamies Game-Mode dock policy', () => {
  assert.equal(Object.keys(QBAI_PRESENCE_STATES).length, 7);
  assert.equal(QBAI_PRESENCE_LOOKS.length, 4);

  assert.equal(derivePresenceState({}).id, 'idle');
  assert.equal(derivePresenceState({ dueCommitments: 2 }).id, 'commitment-due');
  assert.equal(derivePresenceState({ activeVisualCallouts: 3, dueCommitments: 2 }).id, 'guiding');
  assert.equal(derivePresenceState({ streaming: true, activeVisualCallouts: 3 }).id, 'thinking');
  assert.equal(derivePresenceState({ pendingL3Approvals: 1, streaming: true }).id, 'awaiting-visual-tap');
  assert.equal(derivePresenceState({ voiceActive: true, pendingL3Approvals: 2 }).id, 'listening');

  assert.equal(resolvePresenceDockMode({ preferredDock: 'notch' }), 'notch');
  assert.equal(resolvePresenceDockMode({ preferredDock: 'notch', fullscreenExclusiveApp: true }), 'sidebar-game-mode');
  assert.equal(resolvePresenceDockMode({ preferredDock: 'cockpit', pointerLocked: true }), 'sidebar-game-mode');
  assert.equal(resolvePresenceDockMode({ commandCenterOpen: true, fullscreenExclusiveApp: true }), 'command-center');

  const snap = buildWave2PresenceSnapshot({
    lookId: 'jarvis-orb',
    pendingL3Approvals: 1,
    fullscreenExclusiveApp: true,
  });
  assert.equal(snap.look.id, 'jarvis-orb');
  assert.equal(snap.state.id, 'awaiting-visual-tap');
  assert.equal(snap.dockMode, 'sidebar-game-mode');
  assert.equal(snap.foregroundOnly, true);
  assert.equal(snap.zeroLaunchctlDaemons, true);
});

test('Wave 2: Notch Quick-Ask formats via QB.ai Willow Styles, flags Privacy Fence, and blocks mixed Entity Trees', () => {
  const prepared = prepareNotchQuickAsk(
    'uh at forge verify localhost:9783 and run npm run check for the meta way',
    {
      targetSeat: 'Forge',
      entityTree: 'th3-m3ta-way',
    },
  );
  assert.equal(prepared.targetSeat, 'Forge');
  assert.equal(prepared.willowTargetId, 'qb-t3-engineering');
  assert.equal(prepared.willowStyleId, 'qb-t3-engineering-prompt');
  assert.equal(prepared.privacyFenceLocalOnly, false);
  assert.equal(prepared.foregroundOnly, true);
  assert.match(prepared.styledPrompt, /@Forge/);
  assert.match(prepared.styledPrompt, /127\.0\.0\.1:9783/);
  assert.match(prepared.styledPrompt, /Th3 M3ta Way/);

  const fenced = prepareNotchQuickAsk('review 50-Private life-ops journal notes for coach meta', {
    targetSeat: 'Qu3bii (QB)',
  });
  assert.equal(fenced.privacyFenceLocalOnly, true);
  assert.match(fenced.styledPrompt, /C0ACH M3TA/);

  assert.throws(
    () => prepareNotchQuickAsk('   '),
    err => err.code === 'QUICK_ASK_EMPTY',
  );
  assert.throws(
    () => prepareNotchQuickAsk('merge th3 m3ta way with meta lotus group boards'),
    err => err.code === 'ENTITY_TREE_MIX_FORBIDDEN',
  );
});

test('Wave 2: OpenClicky CircleSelect ray-cast polygon containment, speech boost, and AX snap geometry', () => {
  const lasso = [
    { x: 100, y: 100 },
    { x: 260, y: 100 },
    { x: 260, y: 220 },
    { x: 100, y: 220 },
  ];
  assert.deepEqual(computePathBounds(lasso), { x: 100, y: 100, width: 160, height: 120 });
  assert.equal(circleSelectPathContains({ x: 180, y: 160 }, lasso), true);
  assert.equal(circleSelectPathContains({ x: 40, y: 40 }, lasso), false);
  assert.equal(appKitYFromAxY(120, 40, 900), 740);

  const candidates = [
    // Oversized background window (>92% of screen) must score 0
    {
      role: 'AXWindow',
      title: 'Workspace Window',
      rect: { x: 0, y: 0, width: 1260, height: 790 },
    },
    // Tiny icon (<18px) must score 0
    {
      role: 'AXImage',
      title: 'Tiny Dot',
      rect: { x: 150, y: 150, width: 10, height: 10 },
    },
    // Overlapping generic group
    {
      role: 'AXGroup',
      title: 'Toolbar Container',
      rect: { x: 110, y: 115, width: 140, height: 95 },
    },
    // Target button matching spoken words "Approve Visual Tap"
    {
      role: 'AXButton',
      title: 'Approve Visual Tap',
      rect: { x: 125, y: 130, width: 110, height: 48 },
    },
  ];

  const screenBounds = { x: 0, y: 0, width: 1280, height: 800 };
  assert.equal(
    scoreCircleSelectCandidate({
      frame: candidates[0].rect,
      pathPoints: lasso,
      role: candidates[0].role,
      screenBounds,
    }),
    0,
  );

  const snapped = resolveCircleSelectSnap({
    pathPoints: lasso,
    candidates,
    speechText: 'click the approve visual tap button',
    screenBounds,
  });
  assert.ok(snapped);
  assert.equal(snapped.label, 'Approve Visual Tap');
  assert.equal(snapped.role, 'AXButton');
  // Padded by snapPadding = 6 on each side
  assert.deepEqual(snapped.rect, { x: 119, y: 124, width: 122, height: 60 });
});

test('Wave 2: Roamies Commitment Extractor stages disabled QB (:9700) proposals and honors Privacy Fence & Entity Tree Isolation', async t => {
  const proposals = extractCommitmentsForQb(
    "I'll review the Builder Brokerz partner brief tomorrow. Also remind me to verify QBAS audit logs on the meta way!",
    { entityTree: 'th3-m3ta-way', defaultTimezone: 'America/Toronto' },
  );
  assert.equal(proposals.length, 2);
  for (const item of proposals) {
    assert.equal(item.enabled, false);
    assert.equal(item.schedulerAuthority, 'QB (:9700)');
    assert.equal(item.qbAuthorityRequired, true);
    assert.equal(item.entityTree, 'th3-m3ta-way');
    assert.equal(item.timing.timezone, 'America/Toronto');
  }
  assert.match(proposals[0].action, /Builder Brokerz/);
  assert.match(proposals[1].action, /Th3 M3ta Way/);

  // Restricted Privacy Fence content yields zero extracted commitments
  assert.deepEqual(
    extractCommitmentsForQb("Remind me to update 50-Private life-ops medical log tonight."),
    [],
  );

  // Mixed Entity Trees rejected
  assert.throws(
    () => extractCommitmentsForQb("Remind me to sync Th3 M3ta Way with Meta Lotus Group tomorrow."),
    err => err.code === 'ENTITY_TREE_MIX_FORBIDDEN',
  );

  // Verify proposals submit cleanly into CommandCenterService.submitScheduleViaQb as disabled drafts
  const dir = await mkdtemp(join(tmpdir(), 'qbai-wave2-commitments-'));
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

  const staged = await cc.submitScheduleViaQb({
    title: proposals[0].title,
    prompt: proposals[0].prompt,
    entityTree: proposals[0].entityTree,
    timing: proposals[0].timing,
    enabled: false,
    qbAuthorized: true,
    source: 'qbai-commitment-extractor',
  });
  assert.equal(staged.enabled, false);
  const snap = await cc.snapshot({ probeEndpoints: false });
  assert.ok(snap.presence);
  assert.equal(snap.presence.state.id, 'commitment-due');
});

test('Wave 2: local-bridge exposes GET /v1/presence and POST /v1/circle-select-snap on 127.0.0.1 with Origin CSRF rejection', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'qbai-wave2-bridge-'));
  t.after(() => rm(dir, { recursive: true, force: true }));

  const bridge = await startLocalBridge({
    directory: dir,
    host: '127.0.0.1',
    port: 0,
    getHealth: async () => ({ activeTasks: 0, pendingL3Approvals: 2 }),
  });
  t.after(() => bridge.close());

  // Browser Origin header rejected with 403
  const csrfResp = await fetch(`${bridge.url}/v1/presence`, {
    headers: {
      Authorization: `Bearer ${bridge.token}`,
      Origin: 'https://evil.example',
    },
  });
  assert.equal(csrfResp.status, 403);

  const presResp = await fetch(`${bridge.url}/v1/presence`, {
    headers: { Authorization: `Bearer ${bridge.token}` },
  });
  assert.equal(presResp.status, 200);
  const presJson = await presResp.json();
  assert.equal(presJson.ok, true);
  assert.equal(presJson.presence.state.id, 'awaiting-visual-tap');

  const snapResp = await fetch(`${bridge.url}/v1/circle-select-snap`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${bridge.token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      pathPoints: [
        { x: 40, y: 40 },
        { x: 180, y: 40 },
        { x: 180, y: 120 },
        { x: 40, y: 120 },
      ],
      candidates: [
        { role: 'AXButton', title: 'Run Ship Check', rect: { x: 60, y: 55, width: 110, height: 36 } },
      ],
      speechText: 'run ship check',
    }),
  });
  assert.equal(snapResp.status, 200);
  const snapJson = await snapResp.json();
  assert.equal(snapJson.ok, true);
  assert.equal(snapJson.snap.label, 'Run Ship Check');
});

test('Wave 3: Freefall FrameGate 256x160 luma delta detector and OwnWindowFilter self-exclusion policy', () => {
  const width = 512;
  const height = 320;
  const rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < rgba.length; i += 4) {
    rgba[i] = 20;
    rgba[i + 1] = 30;
    rgba[i + 2] = 40;
    rgba[i + 3] = 255;
  }

  const gate = new FrameGate({ threshold: 6 });
  const grid1 = sampleFrameLumaGrid(rgba, width, height);
  assert.equal(grid1.length, FRAME_GATE_COLS * FRAME_GATE_ROWS);
  // First frame always emits full bounds
  assert.deepEqual(gate.feed(grid1, width, height), [0, 0, width, height]);
  // Identical frame emits null
  assert.equal(gate.feed(grid1, width, height), null);

  // Sub-threshold noise (+3 luma) keeps baseline and emits null
  const noisy = new Uint8Array(rgba);
  noisy[0] = 23;
  noisy[1] = 33;
  noisy[2] = 43;
  assert.equal(gate.feed(sampleFrameLumaGrid(noisy, width, height), width, height), null);

  // Localized bright patch in [200..240, 100..140] emits bounded delta rectangle
  const changed = new Uint8Array(rgba);
  for (let y = 100; y < 140; y += 1) {
    for (let x = 200; x < 240; x += 1) {
      const idx = (y * width + x) * 4;
      changed[idx] = 240;
      changed[idx + 1] = 240;
      changed[idx + 2] = 240;
    }
  }
  const delta = gate.feed(sampleFrameLumaGrid(changed, width, height), width, height);
  assert.ok(Array.isArray(delta));
  const [dx, dy, dw, dh] = delta;
  assert.ok(dx >= 196 && dx <= 204);
  assert.ok(dy >= 96 && dy <= 104);
  assert.ok(dw >= 36 && dw <= 46);
  assert.ok(dh >= 36 && dh <= 46);

  // OwnWindowFilter 4-mode matrix
  const f1 = chooseOwnWindowFilter({ includeOwn: false, drawVisible: true, drawWindows: [77] });
  assert.equal(ownWindowFilterShows(f1, 10, true), false);
  assert.equal(ownWindowFilterShows(f1, 77, true), true);
  assert.equal(ownWindowFilterShows(f1, 99, false), true);

  const f2 = chooseOwnWindowFilter({ includeOwn: false, drawVisible: false, drawWindows: [77] });
  assert.equal(ownWindowFilterShows(f2, 77, true), false);

  const f3 = chooseOwnWindowFilter({ includeOwn: true, drawVisible: true, drawWindows: [77] });
  assert.equal(ownWindowFilterShows(f3, 10, true), true);
  assert.equal(ownWindowFilterShows(f3, 77, true), true);

  const f4 = chooseOwnWindowFilter({ includeOwn: true, drawVisible: false, drawWindows: [77] });
  assert.equal(ownWindowFilterShows(f4, 10, true), true);
  assert.equal(ownWindowFilterShows(f4, 77, true), false);
});

test('Wave 3: Hover & Freefall Desktop Privacy Shields, 5-Rung Receipts, XSS-safe SVG Visual Guide, and Opt-In Soundfield', () => {
  // 1. Password Vault & Incognito shields block capture completely
  const vaultShield = evaluateDesktopPrivacyShields({
    bundleId: 'com.1password.1password',
    windowTitle: '1Password — Vault',
  });
  assert.equal(vaultShield.captureBlocked, true);
  assert.equal(vaultShield.vaultShieldTripped, true);

  const incognitoShield = evaluateDesktopPrivacyShields({
    bundleId: 'com.google.Chrome',
    windowTitle: 'New Tab - Incognito',
  });
  assert.equal(incognitoShield.captureBlocked, true);
  assert.equal(incognitoShield.incognitoShieldTripped, true);

  // 2. Secure fields are redacted while safe controls get numbered callout cards
  const receipt = extractHoverInspectionReceipt({
    toolName: 'reflexdesk_inspect_tree',
    status: 'complete',
    result: {
      appName: 'Safari',
      bundleId: 'com.apple.Safari',
      windowTitle: 'Builder Brokerz Portal <script>alert(1)</script>',
      bounds: { x: 0, y: 0, width: 1280, height: 800 },
      elements: [
        {
          role: 'AXButton',
          title: 'Continue <img src=x onerror=alert(1)>',
          rect: { x: 1120, y: 120, width: 120, height: 40 },
        },
        {
          role: 'AXSecureTextField',
          title: 'Account Password',
          rect: { x: 400, y: 260, width: 280, height: 36 },
        },
      ],
    },
  });

  assert.equal(receipt.ladder.rung, 4);
  assert.equal(receipt.shields.captureBlocked, false);
  assert.equal(receipt.shields.maskedCount, 1);
  assert.equal(receipt.visualGuide.badges.length, 1);
  assert.equal(receipt.visualGuide.redactedRects.length, 1);
  assert.equal(receipt.hasVisualOverlay, true);

  // Right-edge anchor at x=1120 flips callout card to the left so it never clips off the 1280px screen
  const placedLeft = placeCalloutCard({
    size: { width: 210, height: 46 },
    anchor: { x: 1120, y: 120, width: 120, height: 40 },
    bounds: { x: 0, y: 0, width: 1280, height: 800 },
  });
  assert.ok(placedLeft.x < 1120);

  const svg = renderVisualGuideSvg(receipt.visualGuide);
  assert.match(svg, /REDACTED · SECURE FIELD/);
  assert.match(svg, /data-guide-step="1"/);
  assert.ok(!svg.includes('<img'), 'SVG renderer must XML-escape untrusted element labels');
  assert.match(svg, /&lt;img/);

  // 3. 5-Rung classifier covers all 5 rungs
  assert.equal(classifyRoutingLadderRung({ toolName: 'run_command' }).rung, 1);
  assert.equal(classifyRoutingLadderRung({ toolName: 'notion_query' }).rung, 2);
  assert.equal(classifyRoutingLadderRung({ toolName: 'ok-mcp-v2_search' }).rung, 3);
  assert.equal(classifyRoutingLadderRung({ toolName: 'reflexdesk_get_ax_tree' }).rung, 4);
  assert.equal(classifyRoutingLadderRung({ toolName: 'computer', input: { action: 'click_element' } }).rung, 5);

  // 4. Opt-in Web Audio soundfield is muted by default and plays chords when opted in
  assert.deepEqual(playSoundfieldReceipt('chime-guide'), {
    played: false,
    reason: 'muted-by-default',
  });
  let startedOscillators = 0;
  const mockAudioFactory = () => ({
    currentTime: 0,
    destination: {},
    createOscillator() {
      return {
        type: 'sine',
        frequency: { setValueAtTime() {} },
        connect() {},
        start() { startedOscillators += 1; },
        stop() {},
      };
    },
    createGain() {
      return {
        gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
        connect() {},
      };
    },
    close: async () => {},
  });
  const played = playSoundfieldReceipt('chime-approval', {
    enabled: true,
    audioContextFactory: mockAudioFactory,
  });
  assert.equal(played.played, true);
  assert.equal(startedOscillators, 3);
});

test('DOM UI Verification (linkedom): index.html Quick-Ask capsule, 8-panel Command Center tabs, and X-ray Multi-Badge Visual Guide', async t => {
  const indexHtml = await readFile(join(REPO_ROOT, 'src', 'index.html'), 'utf8');
  const { document, window } = parseHTML(indexHtml);

  const prevDoc = globalThis.document;
  const prevNav = globalThis.navigator;
  let copiedText = '';
  globalThis.document = document;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      clipboard: {
        writeText: async text => {
          copiedText = text;
        },
      },
    },
  });
  t.after(() => {
    globalThis.document = prevDoc;
    if (prevNav === undefined) {
      delete globalThis.navigator;
    } else {
      Object.defineProperty(globalThis, 'navigator', {
        configurable: true,
        value: prevNav,
      });
    }
  });

  // 1. Verify Composer Willow Bar & Quick-Ask Dialog markup invariants
  const quickAskBtn = document.getElementById('show-quick-ask');
  const stageCommitmentsBtn = document.getElementById('willow-stage-commitments');
  const quickAskDialog = document.getElementById('quick-ask-dialog');
  const quickAskInput = document.getElementById('quick-ask-input');
  assert.ok(quickAskBtn);
  assert.ok(stageCommitmentsBtn);
  assert.ok(quickAskDialog);
  assert.ok(quickAskInput.hasAttribute('autofocus'));
  assert.equal(quickAskDialog.hasAttribute('role'), false, 'Native <dialog> must not duplicate role="dialog"');

  // 2. Mount 8-Panel Command Center and verify data-edition="qb-ai", Panel 08 Presence, WAI-ARIA tabs & Copy button
  const convergence = buildQbaiConvergenceSnapshot();
  assert.equal(convergence.completedWaves.length, 3);

  const mockSnapshot = {
    activeContext: { laneId: '03', entityTree: 'th3-m3ta-way' },
    presence: buildWave2PresenceSnapshot({ pendingL3Approvals: 1 }),
    convergence,
  };
  const ccUi = setupCommandCenter({
    api: {
      commandCenterSnapshot: async () => mockSnapshot,
      onCommandCenterChanged: () => {},
      copyText: async text => {
        copiedText = text;
      },
    },
    getState: () => ({ bots: [] }),
    onSelectBot: () => {},
    onCloseWorkspace: () => {},
  });
  assert.equal(document.documentElement.dataset.edition, 'qb-ai');
  await ccUi.open();

  const drawer = document.getElementById('command-center-drawer');
  assert.equal(drawer.hidden, false);
  const panels = [...drawer.querySelectorAll('.cc-panel')];
  assert.equal(panels.length, 8);
  assert.equal(panels.at(-1).dataset.ccPanel, 'willow-convergence');
  assert.match(drawer.textContent, /QB\.ai Command Center/);
  assert.match(drawer.textContent, /Presence: Awaiting C0ACH M3TA L3\+ Visual Tap/);
  assert.match(drawer.textContent, /Waves 1–3 Merged/);

  // Test copy button and WAI-ARIA tab switching across styles -> convergence -> dictionary
  const copyPackBtn = [...panels.at(-1).querySelectorAll('button')].find(b =>
    b.textContent.includes('Copy Full Willow Pack JSON'),
  );
  assert.ok(copyPackBtn);
  await copyPackBtn.onclick();
  assert.ok(copiedText.includes('"qb-cockpit-prompt"'));

  const convergenceTab = document.getElementById('cc-willow-tab-convergence');
  assert.ok(convergenceTab);
  convergenceTab.onclick();
  assert.equal(
    document.getElementById('cc-willow-tab-convergence').getAttribute('aria-selected'),
    'true',
  );
  assert.equal(drawer.querySelectorAll('[data-merge-source]').length, 5);

  const dictTab = document.getElementById('cc-willow-tab-dictionary');
  dictTab.onclick();
  assert.equal(
    document.getElementById('cc-willow-tab-dictionary').getAttribute('aria-selected'),
    'true',
  );
  assert.match(drawer.textContent, /qb ship check/);

  // 3. Mount X-ray UI and verify 5-Rung Hover Receipt chips + CSP-safe SVG Visual Guide rendering
  const xrayHost = document.createElement('div');
  document.body.append(xrayHost);
  const xrayState = {
    activeConversationId: 'conv-1',
    bots: [{ id: 'qb', name: 'Qu3bii (QB)' }],
    conversations: [
      {
        id: 'conv-1',
        botId: 'qb',
        messages: [
          {
            createdAt: 1000,
            activities: [
              {
                id: 'ev-hover-1',
                name: 'reflexdesk_inspect',
                status: 'complete',
                startedAt: 1000,
                input: { appName: 'Safari' },
                result: {
                  bundleId: 'com.apple.Safari',
                  bounds: { x: 0, y: 0, width: 1280, height: 800 },
                  elements: [
                    { role: 'AXButton', title: 'Review Proposal', rect: { x: 200, y: 160, width: 140, height: 42 } },
                    { role: 'AXSecureTextField', title: 'API Key', rect: { x: 200, y: 240, width: 220, height: 36 } },
                  ],
                },
              },
            ],
          },
        ],
      },
    ],
  };

  const events = xrayEvents(xrayState, 'conv-1');
  assert.equal(events.length, 1);
  assert.equal(events[0].receipt.ladder.rung, 4);
  assert.equal(events[0].receipt.hasVisualOverlay, true);

  const xrayUi = setupXray({
    container: xrayHost,
    getState: () => xrayState,
    avatar: bot => {
      const span = document.createElement('span');
      span.textContent = bot.name[0];
      return span;
    },
    onOpenComputer: () => {},
    onApproval: async () => {},
  });
  xrayUi.render();

  assert.match(xrayHost.textContent, /Rung 4 · Hover AX-Tree Read-Only Observation/);
  assert.match(xrayHost.textContent, /Own-Window Excluded/);
  assert.match(xrayHost.textContent, /1 Secure Field\(s\) Masked/);
  const guideImg = xrayHost.querySelector('img.xray-visual-guide-img');
  assert.ok(guideImg, 'X-ray must render CSP-safe data:image/svg+xml Multi-Badge Visual Guide');
  assert.ok(guideImg.src.startsWith('data:image/svg+xml;charset=utf-8,'));
  const decodedSvg = decodeURIComponent(guideImg.src.split(',')[1]);
  assert.match(decodedSvg, /Review Proposal/);
  assert.match(decodedSvg, /REDACTED · SECURE FIELD/);
  void window;
});
