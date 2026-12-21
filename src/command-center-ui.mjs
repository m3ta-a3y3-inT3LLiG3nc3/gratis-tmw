// QB.ai · M3ta-OS Liquid Glass Command Center UI (8 Panels, Browser-Safe ESM).
import { QBAI_APP_SKILL_CONTEXTS } from './qbai-app-intelligence.mjs';
import { buildQbaiConvergenceSnapshot } from './qbai-convergence.mjs';
import { exportSharedToolRailSchemas } from './qbai-shared-rail-grader.mjs';
import { exportWillowStylePack } from './willow-styles.mjs';

const FALLBACK_LANES = [
  { id: '00', code: '00', name: '00-Inbox', restricted: true, cloudAllowed: false, affineAllowed: false },
  { id: '01', code: '01', name: 'life-ops', restricted: true, cloudAllowed: false, affineAllowed: false },
  { id: '02', code: '02', name: '12-Personal-Command', restricted: true, cloudAllowed: false, affineAllowed: false },
  { id: '03', code: '03', name: 'Research & Capture', restricted: false, cloudAllowed: true, affineAllowed: false },
  { id: '04', code: '04', name: 'Engineering & Build', restricted: false, cloudAllowed: true, affineAllowed: false },
  { id: '05', code: '05', name: '50-Private', restricted: true, cloudAllowed: false, affineAllowed: false },
  { id: '06', code: '06', name: '60-Archive', restricted: true, cloudAllowed: false, affineAllowed: false },
  { id: '07', code: '07', name: 'Partner & Brand Staging', restricted: false, cloudAllowed: true, affineAllowed: false },
  { id: '08', code: '08', name: 'Visual Canvas (AFFiNE)', restricted: false, cloudAllowed: true, affineAllowed: true },
];

const FALLBACK_TREES = [
  { id: 'th3-m3ta-way', name: 'Th3 M3ta Way' },
  { id: 'meta-lotus-group', name: 'Meta Lotus Group' },
];

const FALLBACK_WILLOW_PACK = exportWillowStylePack();
const FALLBACK_CONVERGENCE = buildQbaiConvergenceSnapshot();

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function pill(text, tone) {
  const badge = node('span', 'cc-pill', text);
  if (tone) badge.dataset.tone = tone;
  return badge;
}

function formatGb(bytes, fallbackGb) {
  if (typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0) {
    return (bytes / (1024 ** 3)).toFixed(1);
  }
  if (typeof fallbackGb === 'number' && Number.isFinite(fallbackGb)) {
    return fallbackGb.toFixed(1);
  }
  return '0.0';
}

export function setupCommandCenter({ api, getState, onSelectBot, onCloseWorkspace }) {
  if (!document.documentElement.dataset.edition) {
    document.documentElement.dataset.edition = 'qb-ai';
  }
  const drawer = document.getElementById('command-center-drawer');
  const sidebarBtn = document.getElementById('sidebar-command-center');
  const sidebarBadge = document.getElementById('sidebar-cc-badge');
  const headerBtn = document.getElementById('show-command-center');
  const homeHeaderBtn = document.getElementById('home-command-center');
  const main = document.querySelector('main');

  let open = false;
  let snapshot = null;
  let refreshSeq = 0;
  let feedback = null;
  let activeWillowTab = 'styles';

  function syncButtons() {
    const laneCode = String(snapshot?.activeContext?.laneId ?? '03').padStart(2, '0');
    const treeId = snapshot?.activeContext?.entityTree || snapshot?.entityTrees?.active || 'th3-m3ta-way';
    const treeShort = treeId === 'meta-lotus-group' ? 'MLG' : 'TMW';
    const pendingCount = Number(snapshot?.approvals?.pendingCount || 0);
    if (sidebarBadge) {
      sidebarBadge.textContent = pendingCount > 0 ? `L${laneCode} · ${pendingCount}!` : `L${laneCode} · ${treeShort}`;
    }
    for (const btn of [sidebarBtn, headerBtn, homeHeaderBtn]) {
      if (btn) btn.setAttribute('aria-pressed', String(open));
    }
    if (drawer) drawer.hidden = !open;
    if (main) main.classList.toggle('cc-open', open);
  }

  function setFeedback(message, tone = 'info') {
    feedback = message ? { message, tone } : null;
    if (open && snapshot) renderSnapshot(snapshot);
  }

  async function refresh(options = {}) {
    if (!api.commandCenterSnapshot) {
      snapshot ??= { activeContext: { laneId: '03', entityTree: 'th3-m3ta-way' } };
      syncButtons();
      if (open) renderSnapshot(snapshot);
      return snapshot;
    }
    const seq = ++refreshSeq;
    try {
      const next = await api.commandCenterSnapshot(options);
      if (next && seq === refreshSeq) {
        snapshot = next;
        syncButtons();
        if (open) renderSnapshot(snapshot);
      }
      return snapshot;
    } catch (error) {
      const msg = error?.message || String(error);
      if (/No handler registered/i.test(msg)) {
        snapshot ??= { activeContext: { laneId: '03', entityTree: 'th3-m3ta-way' } };
        syncButtons();
        if (open) renderSnapshot(snapshot);
        return snapshot;
      }
      if (seq === refreshSeq) setFeedback(msg, 'error');
      return null;
    }
  }

  function renderApprovalsPanel(data) {
    const panel = node('section', 'cc-panel');
    panel.dataset.ccPanel = 'approvals';

    const head = node('header', 'cc-panel-head');
    const titleWrap = node('div');
    titleWrap.append(node('span', 'cc-panel-kicker', '01 · Approval Control Plane'), node('h2', null, 'QB Approvals'));
    const pendingItems = (Array.isArray(data?.approvals?.items) ? data.approvals.items : []).filter(
      item => !item.status || item.status === 'pending',
    );
    head.append(
      titleWrap,
      pill(
        pendingItems.length ? `${pendingItems.length} Pending` : 'Queue Clean',
        pendingItems.length ? 'pending' : 'ok',
      ),
    );
    panel.append(head);

    const endpoints = node('div', 'cc-meta-list');
    endpoints.append(
      pill('QB (:9700)', 'gold'),
      pill('QBAS (:8765)'),
      pill('OpenFuse Approvals Inbox (:8797)'),
      pill(data?.approvals?.audit?.valid === false ? 'Audit Alert' : 'Audit Verified', data?.approvals?.audit?.valid === false ? 'hold' : 'ok'),
    );
    panel.append(endpoints);

    const holdsBox = node('div', 'cc-holds-banner');
    holdsBox.append(
      node('strong', null, 'Standing Holds Active'),
      node('span', null, 'No Revenue Deliverables · No Public Posts · No External Sends'),
    );
    const holdsList = Array.isArray(data?.standingHolds) && data.standingHolds.length
      ? data.standingHolds
      : ['revenue', 'posting', 'external_send', 'orbit', 'rerender'];
    const holdChips = node('div', 'cc-meta-list');
    for (const h of holdsList) holdChips.append(pill(`hold:${h}`, 'hold'));
    panel.append(holdsBox, holdChips);

    const riskRow = node('div', 'cc-risk-row');
    for (const lvl of ['L1', 'L2', 'L3', 'L4']) {
      const badge = node('span', 'cc-risk-badge', lvl);
      badge.dataset.risk = lvl;
      riskRow.append(badge);
    }
    riskRow.append(node('span', 'cc-row-sub', 'L3 & L4 require explicit visual tap'));
    panel.append(riskRow);

    const list = node('div', 'cc-approval-list');
    if (!pendingItems.length) {
      const armedCard = node('div', 'cc-approval-card');
      const rowTop = node('div', 'cc-row-top');
      rowTop.append(node('strong', null, '0 Pending Approvals'), pill('L3+ Gate Armed', 'gold'));
      const armedBtn = node('button', 'cc-visual-tap-btn', 'L3+ Visual Tap · Armed');
      armedBtn.type = 'button';
      armedBtn.disabled = true;
      armedBtn.dataset.testid = 'cc-visual-tap-armed';
      armedCard.append(
        rowTop,
        node('div', 'cc-row-sub', 'Every send, post, spend, push, or destructive action routes here and to OpenFuse (:8797).'),
        armedBtn,
      );
      list.append(armedCard);
    } else {
      for (const req of pendingItems.slice(0, 4)) {
        const reqId = req.requestId || req.id;
        const risk = String(req.riskLevel || req.risk_level || 'L3').toUpperCase();
        const holds = Array.isArray(req.holds) ? req.holds : [];
        const card = node('div', 'cc-approval-card');
        card.dataset.requestId = reqId;

        const top = node('div', 'cc-row-top');
        const riskBadge = node('span', 'cc-risk-badge', risk);
        riskBadge.dataset.risk = risk;
        top.append(node('strong', null, req.action || req.tool || reqId), riskBadge);

        const sub = node(
          'div',
          'cc-row-sub',
          `${req.surface || 'icm'} · ${holds.length ? `Holds: ${holds.join(', ')}` : 'No standing hold triggered'}`,
        );

        const controls = node('div', 'cc-override-controls');
        const reasonInput = node('input');
        reasonInput.type = 'text';
        reasonInput.placeholder = holds.length ? 'Reason required to override hold…' : 'Approval note (optional)…';
        reasonInput.setAttribute('aria-label', `Approval reason for ${req.action || reqId}`);

        let overrideBox = null;
        if (holds.length) {
          const checkLabel = node('label', 'cc-override-check');
          overrideBox = node('input');
          overrideBox.type = 'checkbox';
          checkLabel.append(overrideBox, node('span', null, 'Override hold'));
          controls.append(checkLabel);
        }
        controls.append(reasonInput);

        const btnRow = node('div', 'cc-override-controls');
        const tapBtn = node(
          'button',
          'cc-visual-tap-btn',
          ['L3', 'L4'].includes(risk) ? 'L3+ Visual Tap' : `Approve (${risk})`,
        );
        tapBtn.type = 'button';
        tapBtn.dataset.testid = 'cc-visual-tap-approve';
        tapBtn.onclick = async () => {
          tapBtn.disabled = true;
          try {
            await api.commandCenterVisualTapApprove({
              requestId: reqId,
              overrideHolds: overrideBox ? overrideBox.checked : false,
              reason: reasonInput.value.trim(),
            });
            feedback = { message: `Approved ${req.action || reqId} via L3+ Visual Tap.`, tone: 'info' };
            await refresh({ probeEndpoints: false });
          } catch (error) {
            setFeedback(error?.message || String(error), 'error');
          } finally {
            tapBtn.disabled = false;
          }
        };

        const denyBtn = node('button', 'cc-action-btn', 'Deny');
        denyBtn.type = 'button';
        denyBtn.dataset.testid = 'cc-deny-approval';
        denyBtn.onclick = async () => {
          denyBtn.disabled = true;
          try {
            await api.commandCenterDeny({
              requestId: reqId,
              reason: reasonInput.value.trim() || 'Denied in Command Center',
            });
            feedback = { message: `Denied ${req.action || reqId}.`, tone: 'info' };
            await refresh({ probeEndpoints: false });
          } catch (error) {
            setFeedback(error?.message || String(error), 'error');
          } finally {
            denyBtn.disabled = false;
          }
        };

        btnRow.append(tapBtn, denyBtn);
        card.append(top, sub, controls, btnRow);
        list.append(card);
      }
    }
    panel.append(list);
    return panel;
  }

  function renderRosterPanel(data) {
    const panel = node('section', 'cc-panel');
    panel.dataset.ccPanel = 'roster';

    const stateBots = getState()?.bots || [];
    const rosterBots = Array.isArray(data?.roster?.bots) && data.roster.bots.length ? data.roster.bots : stateBots;
    const compOnCount = rosterBots.filter(b => b?.computer === true || b?.capabilities?.computer === true).length;

    const head = node('header', 'cc-panel-head');
    const titleWrap = node('div');
    titleWrap.append(node('span', 'cc-panel-kicker', '02 · Execution Topology'), node('h2', null, 'Agent Roster'));
    head.append(
      titleWrap,
      pill(
        compOnCount === 0
          ? `${rosterBots.length} Specialists · Computer OFF`
          : `${rosterBots.length} Specialists · ${compOnCount} Computer ON`,
        compOnCount === 0 ? 'ok' : 'gold',
      ),
    );
    panel.append(head);

    const tiers = node('div', 'cc-row-list');

    const qbCard = node('div', 'cc-row-card');
    const qbTop = node('div', 'cc-row-top');
    qbTop.append(node('strong', null, 'QB (:9700) · Qu3bii (QB)'), pill('Brain & Sole Scheduler', 'gold'));
    qbCard.append(qbTop, node('div', 'cc-row-sub', `${data?.roster?.brain?.endpoint || 'http://127.0.0.1:9700'} · Sole Scheduler & Approval Authority`));

    const hermesCard = node('div', 'cc-row-card');
    const hermesTop = node('div', 'cc-row-top');
    hermesTop.append(node('strong', null, 'Hermes (:8642)'), pill('Workhorse Gateway', 'ok'));
    hermesCard.append(hermesTop, node('div', 'cc-row-sub', `${data?.roster?.workhorse?.endpoint || 'http://127.0.0.1:8642'} · Active Local Workhorse`));

    const hoverCard = node('div', 'cc-row-card');
    const hoverTop = node('div', 'cc-row-top');
    hoverTop.append(node('strong', null, 'Hover · Read-Only Auto-Bridge'), pill('Live · Freefall Retired', 'ok'));
    hoverCard.append(hoverTop, node('div', 'cc-row-sub', 'Desktop observation via Hover; Freefall retired; built-in Computer OFF by default.'));

    tiers.append(qbCard, hermesCard, hoverCard);
    panel.append(tiers);

    const grid = node('div', 'cc-specialist-grid');
    for (const bot of rosterBots) {
      const computerOn = bot?.computer === true || bot?.capabilities?.computer === true;
      const chip = node('button', 'cc-specialist-chip');
      chip.type = 'button';
      chip.append(
        node('span', null, bot.name),
        node('small', null, `${bot.provider || 'local'} · ${computerOn ? 'comp:on' : 'comp:off'}`),
      );
      chip.title = `${bot.name} (${bot.provider || 'workspace default'}) · capabilities.computer: ${String(computerOn)}`;
      const matchingBot = stateBots.find(b => b.id === bot.id || b.name === bot.name);
      if (matchingBot && onSelectBot) {
        chip.onclick = () => {
          close();
          onSelectBot(matchingBot.id);
        };
      }
      grid.append(chip);
    }
    panel.append(grid);
    return panel;
  }

  function renderLanesPanel(data) {
    const panel = node('section', 'cc-panel');
    panel.dataset.ccPanel = 'lanes';

    const activeLane = String(data?.activeContext?.laneId ?? '03').padStart(2, '0');
    const activeTree = data?.activeContext?.entityTree || data?.entityTrees?.active || 'th3-m3ta-way';
    const trees = Array.isArray(data?.entityTrees?.trees) && data.entityTrees.trees.length
      ? data.entityTrees.trees
      : FALLBACK_TREES;
    const lanes = Array.isArray(data?.lanes) && data.lanes.length ? data.lanes : FALLBACK_LANES;

    const head = node('header', 'cc-panel-head');
    const titleWrap = node('div');
    titleWrap.append(
      node('span', 'cc-panel-kicker', '03 · Lanes & Tree Fence'),
      node('h2', null, 'ICM Lanes 00–08 & Entity Tree'),
    );
    head.append(titleWrap, pill('Never Shared', 'gold'));
    panel.append(head);

    const switcher = node('div', 'cc-tree-switcher');
    switcher.setAttribute('role', 'group');
    switcher.setAttribute('aria-label', 'Entity Tree Switcher (Th3 M3ta Way vs Meta Lotus Group)');
    for (const tree of trees) {
      const btn = node('button', 'cc-tree-btn', tree.name);
      btn.type = 'button';
      btn.dataset.treeId = tree.id;
      const isSelected = tree.id === activeTree;
      btn.setAttribute('aria-pressed', String(isSelected));
      btn.onclick = async () => {
        if (isSelected) return;
        try {
          if (api.commandCenterSelectContext) {
            await api.commandCenterSelectContext({ entityTree: tree.id });
          } else {
            snapshot = { ...(snapshot || {}), activeContext: { ...(snapshot?.activeContext || { laneId: activeLane }), entityTree: tree.id } };
          }
          feedback = { message: `Switched isolated entity tree to ${tree.name}.`, tone: 'info' };
          await refresh({ probeEndpoints: false });
        } catch (error) {
          const msg = error?.message || String(error);
          if (/No handler registered/i.test(msg)) {
            snapshot = { ...(snapshot || {}), activeContext: { ...(snapshot?.activeContext || { laneId: activeLane }), entityTree: tree.id } };
            feedback = { message: `Switched isolated entity tree to ${tree.name}.`, tone: 'info' };
            syncButtons();
            if (open) renderSnapshot(snapshot);
            return;
          }
          setFeedback(msg, 'error');
        }
      };
      switcher.append(btn);
    }
    panel.append(switcher);

    const lanesGrid = node('div', 'cc-lanes-grid');
    lanesGrid.setAttribute('role', 'group');
    lanesGrid.setAttribute('aria-label', 'ICM Lanes 00 through 08');

    for (const lane of lanes) {
      const laneId = String(lane.id ?? lane.code ?? '00').padStart(2, '0');
      const restricted = Boolean(lane.restricted || lane.cloudAllowed === false);
      const affineAllowed = Boolean(lane.affineAllowed || laneId === '08');
      const isActive = lane.active !== undefined ? Boolean(lane.active) : laneId === activeLane;

      const btn = node('button', 'cc-lane-btn');
      btn.type = 'button';
      btn.dataset.laneId = laneId;
      if (restricted) btn.dataset.restricted = 'true';
      if (affineAllowed) btn.dataset.affine = 'true';
      btn.setAttribute('aria-pressed', String(isActive));

      const tagText = affineAllowed
        ? 'AFFiNE Unlocked'
        : restricted
          ? '🔒 Cloud Blocked'
          : 'Cloud Allowed';

      const displayLabel = lane.code && lane.code !== laneId ? lane.code : (lane.name || `Lane ${laneId}`);
      btn.append(
        node('span', 'cc-lane-code', `Lane ${laneId}`),
        node('span', 'cc-lane-name', displayLabel),
        node('span', 'cc-lane-tag', tagText),
      );
      btn.title = lane.description || `${lane.name || displayLabel} (${tagText})`;
      btn.onclick = async () => {
        if (laneId === activeLane) return;
        try {
          if (api.commandCenterSelectContext) {
            await api.commandCenterSelectContext({ laneId });
          } else {
            snapshot = { ...(snapshot || {}), activeContext: { ...(snapshot?.activeContext || { entityTree: activeTree }), laneId } };
          }
          feedback = { message: `Selected ICM Lane ${laneId} (${lane.name || displayLabel}).`, tone: 'info' };
          await refresh({ probeEndpoints: false });
        } catch (error) {
          const msg = error?.message || String(error);
          if (/No handler registered/i.test(msg)) {
            snapshot = { ...(snapshot || {}), activeContext: { ...(snapshot?.activeContext || { entityTree: activeTree }), laneId } };
            feedback = { message: `Selected ICM Lane ${laneId} (${lane.name || displayLabel}).`, tone: 'info' };
            syncButtons();
            if (open) renderSnapshot(snapshot);
            return;
          }
          setFeedback(msg, 'error');
        }
      };
      lanesGrid.append(btn);
    }
    panel.append(lanesGrid);

    panel.append(
      node(
        'div',
        'cc-row-sub',
        'Restricted cloud-block locks: life-ops · 00-Inbox · 12-Personal-Command · 50-Private · 60-Archive (AFFiNE Lane 08 only).',
      ),
    );
    return panel;
  }

  function renderBoardsPanel(data) {
    const panel = node('section', 'cc-panel');
    panel.dataset.ccPanel = 'boards';

    const activeLane = String(data?.activeContext?.laneId ?? '03').padStart(2, '0');
    const defaultBoards = [
      { id: 'paperclip', name: 'Paperclip (:3100)', endpoint: 'http://127.0.0.1:3100', detail: 'Execution & Agent Ops Board' },
      { id: 'tana', name: 'Tana', detail: 'Meeting Capture · Proposal-Gated Writes' },
      { id: 'notion', name: 'Notion', detail: 'Workspace Board · Tracker of Record' },
      { id: 'affine', name: 'AFFiNE (Lane 08 Only)', laneOnly: '08', enabledInCurrentLane: activeLane === '08', detail: 'Visual Canvas · Locked outside Lane 08' },
    ];
    const boards = Array.isArray(data?.boards) && data.boards.length ? data.boards : defaultBoards;

    const head = node('header', 'cc-panel-head');
    const titleWrap = node('div');
    titleWrap.append(node('span', 'cc-panel-kicker', '04 · Surface Trackers'), node('h2', null, 'Boards'));
    head.append(titleWrap, pill(`Lane ${activeLane}`, 'gold'));
    panel.append(head);

    const list = node('div', 'cc-row-list');
    for (const board of boards) {
      const isAffine = board.id === 'affine' || board.laneOnly === '08' || /affine/i.test(board.name || '');
      const unlocked = isAffine
        ? (board.enabledInCurrentLane !== undefined ? Boolean(board.enabledInCurrentLane) : activeLane === '08')
        : board.enabledInCurrentLane !== false;
      const card = node('div', `cc-row-card${unlocked ? '' : ' is-locked'}`);
      card.dataset.boardId = board.id;
      card.dataset.locked = String(!unlocked);
      if (!unlocked) card.setAttribute('aria-disabled', 'true');

      const top = node('div', 'cc-row-top');
      const displayName = board.id === 'paperclip' && !String(board.name).includes('3100')
        ? `${board.name} (:3100)`
        : isAffine && !/Lane 08/i.test(board.name || '')
          ? `${board.name} (Lane 08 Only)`
          : board.name;
      top.append(
        node('strong', null, displayName),
        isAffine
          ? pill(unlocked ? 'Unlocked · Lane 08' : 'Locked · Lane 08 Only', unlocked ? 'ok' : 'locked')
          : !unlocked
            ? pill('Blocked · Private Lane', 'locked')
            : pill(board.reachable === true ? 'Live' : 'Active Surface', 'ok'),
      );
      const subText = isAffine
        ? (unlocked ? 'AFFiNE visual board unlocked in ICM Lane 08.' : (board.lockedReason || 'Disabled outside ICM Lane 08 — switch to Lane 08 to unlock.'))
        : (!unlocked ? (board.lockedReason || 'Blocked in restricted private lane') : (board.role || board.endpoint || board.detail || 'QBAS proposal-gated board'));
      card.append(top, node('div', 'cc-row-sub', subText));
      list.append(card);
    }
    panel.append(list);
    return panel;
  }

  function renderResearchHubPanel(data) {
    const panel = node('section', 'cc-panel');
    panel.dataset.ccPanel = 'research-hub';

    const hub = data?.researchHub || {};
    const endpoint = hub.endpoint || 'http://127.0.0.1:62625';
    const readOnly = hub.readOnlyIndex !== false;

    const head = node('header', 'cc-panel-head');
    const titleWrap = node('div');
    titleWrap.append(node('span', 'cc-panel-kicker', '05 · Retrieval Gateway'), node('h2', null, 'Research Hub'));
    head.append(titleWrap, pill(readOnly ? 'Read-Only Enforced' : 'Check Policy', readOnly ? 'ok' : 'hold'));
    panel.append(head);

    const card = node('div', 'cc-row-card');
    const top = node('div', 'cc-row-top');
    top.append(
      node('strong', null, 'OpenKnowledge (:62625)'),
      pill(hub.reachable ? 'Index Online' : 'Loopback (:62625)', hub.reachable ? 'ok' : 'gold'),
    );
    card.append(
      top,
      node('div', 'cc-row-sub', `${endpoint} · Rebuildable search index over ~/M3TA-Vault & _os/ factory.`),
    );

    const boundaries = node('div', 'cc-meta-list');
    boundaries.append(
      pill('Zero Direct Writes', 'ok'),
      pill('Privacy Fence Pre-Filtered', 'gold'),
      pill('Obsidian Read-Only Archive'),
    );

    panel.append(
      card,
      boundaries,
      node('div', 'cc-row-sub', 'Restricted lanes & human-only records are quarantined before OpenKnowledge indexing.'),
    );
    return panel;
  }

  function renderModelFleetPanel(data) {
    const panel = node('section', 'cc-panel');
    panel.dataset.ccPanel = 'model-fleet';

    const head = node('header', 'cc-panel-head');
    const titleWrap = node('div');
    titleWrap.append(node('span', 'cc-panel-kicker', '06 · Subscription Fleet'), node('h2', null, 'Model Fleet'));
    head.append(titleWrap, pill('$0 PAYG Keys', 'gold'));
    panel.append(head);

    const rawProviders = Array.isArray(data?.modelFleet?.providers) && data.modelFleet.providers.length
      ? data.modelFleet.providers
      : [
          { id: 'gemini', label: 'Google AI Ultra (agy)', signedIn: false },
          { id: 'claude', label: 'Claude', signedIn: false, statusLabel: 'Claude Subscription' },
          { id: 'codex', label: 'ChatGPT / Codex', signedIn: false, statusLabel: 'ChatGPT Subscription' },
          { id: 'hermes-gateway', label: 'Hermes (:8642)', reachable: false, statusLabel: 'http://127.0.0.1:8642' },
          { id: 'omlx', label: 'oMLX (:8000)', reachable: false, statusLabel: 'http://127.0.0.1:8000/v1 · $0 PAYG' },
        ];

    // Enforce Google AI Ultra (agy) listed FIRST at index 0.
    const sorted = [...rawProviders].sort((a, b) => (a.id === 'gemini' ? -1 : b.id === 'gemini' ? 1 : 0));

    const list = node('div', 'cc-row-list');
    for (const provider of sorted) {
      const isGemini = provider.id === 'gemini' || /google ai ultra|agy|gemini/i.test(provider.label || '');
      const signedIn = provider.signedIn === true && !provider.billingBlocked;
      let statusText;
      let tone;
      if (isGemini) {
        // Non-negotiable honesty rule: NEVER mark Gemini Live unless signedIn === true && !billingBlocked!
        statusText = signedIn ? 'Live · Google AI Ultra' : 'Pending C0ach agy Sign-In';
        tone = signedIn ? 'ok' : 'pending';
      } else if (provider.signedIn === true || provider.reachable === true) {
        statusText = provider.statusLabel || 'Ready';
        tone = 'ok';
      } else {
        statusText = provider.statusLabel || 'Standby · $0 PAYG';
        tone = 'gold';
      }

      const card = node('div', 'cc-row-card');
      card.dataset.providerId = provider.id;
      const top = node('div', 'cc-row-top');
      top.append(
        node('strong', null, isGemini ? 'Google AI Ultra (agy)' : provider.label || provider.name || provider.id),
        pill(statusText, tone),
      );
      list.append(card);
      card.append(top);
    }
    panel.append(list);
    return panel;
  }

  function renderRamGuardPanel(data) {
    const panel = node('section', 'cc-panel');
    panel.dataset.ccPanel = 'ram-guard';

    const ram = data?.ramGuard || {};
    const targetTotalGb = Number(ram.targetTotalGb || 48);
    const ceilingGb = Number(ram.modelCeilingGb || 38);
    const minHeadroomGb = Number(ram.minOsHeadroomGb || 10);
    const usedGbNum = ram.hostUsedBytes
      ? ram.hostUsedBytes / (1024 ** 3)
      : Number(ram.usedGb || 18.4);
    const pct = typeof ram.usedPercent === 'number'
      ? Math.min(100, Math.max(4, ram.usedPercent))
      : Math.min(100, Math.max(4, (usedGbNum / targetTotalGb) * 100));
    const withinCeiling = typeof ram.withinCeiling === 'boolean' ? ram.withinCeiling : usedGbNum <= ceilingGb;
    const badgeLabel = !withinCeiling
      ? 'Ceiling Alert'
      : ram.status === 'warn'
        ? 'Headroom Warn'
        : 'Within 38 GB Ceiling';
    const badgeTone = !withinCeiling ? 'hold' : ram.status === 'warn' ? 'gold' : 'ok';

    const head = node('header', 'cc-panel-head');
    const titleWrap = node('div');
    titleWrap.append(
      node('span', 'cc-panel-kicker', '07 · Unified Memory Ceiling'),
      node('h2', null, 'M5 Max 48 GB RAM Guard'),
    );
    head.append(titleWrap, pill(badgeLabel, badgeTone));
    panel.append(head);

    const meter = node('div', 'cc-ram-meter');
    meter.setAttribute('role', 'progressbar');
    meter.setAttribute('aria-label', 'M5 Max 48 GB RAM Guard usage against 38 GB model ceiling');
    meter.setAttribute('aria-valuemin', '0');
    meter.setAttribute('aria-valuemax', String(targetTotalGb));
    meter.setAttribute('aria-valuenow', String(Math.round(usedGbNum * 10) / 10));

    const fill = node('div', 'cc-ram-fill');
    fill.style.width = `${pct.toFixed(1)}%`;
    const ceilingTick = node('span', 'cc-ram-ceiling-tick');
    ceilingTick.title = '38 GB Local Model Ceiling';
    meter.append(fill, ceilingTick);

    const legend = node('div', 'cc-ram-legend');
    legend.append(
      node('span', null, `${ceilingGb} GB Model Ceiling`),
      node('span', null, `${minHeadroomGb} GB OS/MCP Headroom`),
    );

    const stats = node('div', 'cc-row-card');
    const statsTop = node('div', 'cc-row-top');
    statsTop.append(
      node('strong', null, ram.machineProfile || 'M5 Max · 48 GB Unified Memory'),
      pill(`${targetTotalGb} GB Total`, 'gold'),
    );
    const hostLine = ram.hostTotalBytes
      ? `Host telemetry: ${formatGb(ram.hostUsedBytes)} GB used · ${formatGb(ram.hostFreeBytes)} GB free`
      : `Target envelope: <= ${ceilingGb} GB oMLX/Qwen4 · >= ${minHeadroomGb} GB macOS + MCP headroom`;
    stats.append(statsTop, node('div', 'cc-row-sub', hostLine));

    panel.append(meter, legend, stats);
    return panel;
  }

  const copyTimers = new WeakMap();

  function makeCopyButton(label, getText, copiedSummary) {
    const btn = node('button', 'cc-action-btn cc-copy-btn', label);
    btn.type = 'button';
    btn.onclick = async () => {
      clearTimeout(copyTimers.get(btn));
      try {
        await api.copyText(typeof getText === 'function' ? getText() : String(getText));
        btn.dataset.copied = 'true';
        btn.textContent = 'Copied!';
        setFeedback(copiedSummary, 'info');
        copyTimers.set(
          btn,
          setTimeout(() => {
            btn.dataset.copied = 'false';
            btn.textContent = label;
          }, 2000),
        );
      } catch (error) {
        setFeedback(String(error?.message || error), 'error');
      }
    };
    return btn;
  }

  function renderWillowConvergencePanel(data) {
    const willow = data?.willowStyles || FALLBACK_WILLOW_PACK;
    const conv = data?.convergence || FALLBACK_CONVERGENCE;
    const sharedRail = data?.sharedToolRail || exportSharedToolRailSchemas();
    const appContexts = Array.isArray(data?.appSkillContexts) ? data.appSkillContexts : QBAI_APP_SKILL_CONTEXTS;
    const releaseGates = data?.releaseGates || {
      mergeToMain: { status: 'not_staged' },
      macCutover: { status: 'not_staged' },
    };
    const targets = Array.isArray(willow.targets) ? willow.targets : FALLBACK_WILLOW_PACK.targets;
    const retired = Array.isArray(willow.retiredTargets) ? willow.retiredTargets : FALLBACK_WILLOW_PACK.retiredTargets;
    const dictionary = Array.isArray(willow.dictionary) ? willow.dictionary : FALLBACK_WILLOW_PACK.dictionary;
    const shortcuts = Array.isArray(willow.shortcuts) ? willow.shortcuts : FALLBACK_WILLOW_PACK.shortcuts;
    const sources = Array.isArray(conv.sources) ? conv.sources : FALLBACK_CONVERGENCE.sources;
    const pieceParts = Array.isArray(conv.pieceParts) ? conv.pieceParts : FALLBACK_CONVERGENCE.pieceParts;

    const panel = node('section', 'cc-panel');
    panel.dataset.ccPanel = 'willow-convergence';

    const head = node('header', 'cc-panel-head');
    const titleWrap = node('div');
    titleWrap.append(
      node('span', 'cc-panel-kicker', '08 · QB.ai Super-Assistant Upgrade & Willow Voice Engine'),
      node('h2', null, 'QB.ai Willow Styles & 5-App Convergence'),
    );
    const presenceLabel = data?.presence?.state?.label || 'Ready · Standing By';
    const mergeGateStatus = releaseGates.mergeToMain?.status || 'not_staged';
    const cutoverGateStatus = releaseGates.macCutover?.status || 'not_staged';
    const headRight = node('div', 'cc-banner-controls');
    headRight.append(
      pill(`Presence: ${presenceLabel}`, 'gold'),
      pill(`${targets.length} QB.ai Targets · ${targets.length * 2} Styles`, 'gold'),
      pill('Waves 1–6 Merged · OpenClicky/Roamies Retired', 'info'),
      pill(
        `Merge -> main: ${mergeGateStatus === 'approved' ? 'QBAS Approved' : 'QBAS L3 Required'}`,
        mergeGateStatus === 'approved' ? 'ok' : 'pending',
      ),
      pill(
        `Mac Cutover: ${cutoverGateStatus === 'approved' ? 'QBAS Approved' : 'QBAS L3 Required'}`,
        cutoverGateStatus === 'approved' ? 'ok' : 'pending',
      ),
    );
    if (typeof api.commandCenterStageReleaseCards === 'function') {
      const stageBtn = node('button', 'cc-action-btn', 'Stage Merge & Cutover QBAS Cards');
      stageBtn.type = 'button';
      stageBtn.id = 'cc-stage-release-cards';
      stageBtn.onclick = async () => {
        try {
          await api.commandCenterStageReleaseCards({ branch: 'feat/qb-ai-willow-styles-merge' });
          setFeedback(
            'Staged PENDING L3 QBAS cards for repo.merge_to_main and cutover.mac_m5_max in Panel 01 for C0ACH M3TA Visual Tap.',
            'info',
          );
          await refresh({ probeEndpoints: false });
        } catch (error) {
          setFeedback(String(error?.message || error), 'error');
        }
      };
      headRight.append(stageBtn);
    }
    headRight.append(
      makeCopyButton(
        'Copy Full Willow Pack JSON',
        () => JSON.stringify(willow, null, 2),
        'Copied complete QB.ai Willow Styles Pack JSON to clipboard.',
      ),
    );
    head.append(titleWrap, headRight);

    const tabDefs = [
      { id: 'styles', label: `QB.ai Willow Styles (${targets.length * 2})` },
      { id: 'convergence', label: `5-App Merge Matrix (${sources.length} Apps · ${pieceParts.length} Layers)` },
      { id: 'dictionary', label: `M3ta-OS Dictionary & Shortcuts (${dictionary.length + shortcuts.length})` },
      { id: 'rail', label: `Shared Rail & App Context (${sharedRail.toolCount} Tools · ${appContexts.length} Apps)` },
    ];
    const tablist = node('div', 'cc-tablist');
    tablist.setAttribute('role', 'tablist');
    tablist.setAttribute('aria-label', 'QB.ai Willow Styles and 5-app convergence views');

    const tabButtons = tabDefs.map((tab, idx) => {
      const btn = node('button', 'cc-tab', tab.label);
      btn.type = 'button';
      btn.id = `cc-willow-tab-${tab.id}`;
      btn.setAttribute('role', 'tab');
      const selected = activeWillowTab === tab.id;
      btn.setAttribute('aria-selected', String(selected));
      btn.tabIndex = selected ? 0 : -1;
      const activateTab = nextId => {
        activeWillowTab = nextId;
        renderSnapshot(snapshot || data || {});
        const nextEl = document.getElementById(`cc-willow-tab-${nextId}`);
        nextEl?.focus();
        nextEl?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
      };
      btn.onclick = () => activateTab(tab.id);
      btn.onkeydown = event => {
        let nextIdx = null;
        if (event.key === 'ArrowRight') nextIdx = (idx + 1) % tabDefs.length;
        else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + tabDefs.length) % tabDefs.length;
        else if (event.key === 'Home') nextIdx = 0;
        else if (event.key === 'End') nextIdx = tabDefs.length - 1;
        if (nextIdx !== null) {
          event.preventDefault();
          activateTab(tabDefs[nextIdx].id);
        }
      };
      return btn;
    });
    tablist.append(...tabButtons);

    const tabBody = node('div', 'cc-tabpanel');
    tabBody.id = `cc-willow-panel-${activeWillowTab}`;
    tabBody.setAttribute('role', 'tabpanel');
    tabBody.setAttribute('aria-labelledby', `cc-willow-tab-${activeWillowTab}`);
    tabBody.tabIndex = 0;

    if (activeWillowTab === 'styles') {
      const retiredBanner = node(
        'div',
        'cc-row-sub',
        `Target scope locked to QB.ai only — retired standalone Willow targets: ${retired.map(r => r.name).join(', ')} (merged into QB.ai).`,
      );
      const grid = node('div', 'cc-willow-grid');
      for (const target of targets) {
        const card = node('article', 'cc-row-card cc-willow-card');
        card.dataset.willowTarget = target.id;
        const top = node('div', 'cc-row-top');
        top.append(node('strong', null, target.name), pill(target.leadSeat, 'gold'));
        const sub = node('div', 'cc-row-sub', `${target.surface} — ${target.summary}`);

        const pairRow = node('div', 'cc-style-pair');
        for (const style of [target.promptStyle, target.editStyle].filter(Boolean)) {
          const box = node('div', 'cc-style-box');
          box.dataset.styleKind = style.kind;
          const boxTop = node('div', 'cc-row-top');
          boxTop.append(
            node('strong', null, style.kind === 'prompt' ? 'Prompt Style' : 'Edit Style'),
            pill(style.tonePreset, style.kind === 'edit' ? 'gold' : 'info'),
          );
          const hint = node('div', 'cc-row-sub', `${style.hotkeyHint} · "${style.calibrationExample?.output || ''}"`);
          const copyBtn = makeCopyButton(
            style.kind === 'prompt' ? 'Copy Prompt Style' : 'Copy Edit Style',
            () => style.willowStyleBlock,
            `Copied ${style.name} rules for Willow Voice.`,
          );
          box.append(boxTop, hint, copyBtn);
          pairRow.append(box);
        }
        card.append(top, sub, pairRow);
        grid.append(card);
      }
      tabBody.append(retiredBanner, grid);
    } else if (activeWillowTab === 'convergence') {
      const grid = node('div', 'cc-willow-grid');
      for (const src of sources) {
        const card = node('article', 'cc-row-card cc-willow-card');
        card.dataset.mergeSource = src.id;
        const top = node('div', 'cc-row-top');
        top.append(
          node('strong', null, `${src.name} -> QB.ai`),
          pill(src.status, src.id === 'freefall' ? 'muted' : 'gold'),
        );
        const repoSub = node('div', 'cc-row-sub', `Repo: ${src.repo} · Willow: ${src.willowTargetStatus}`);
        const list = node('div', 'cc-merge-bullets');
        for (const item of src.absorbedCapabilities) {
          list.append(node('div', 'cc-row-sub', `• ${item}`));
        }
        card.append(top, repoSub, list);
        grid.append(card);
      }
      const partsRow = node('div', 'cc-dict-chips');
      for (const part of pieceParts) {
        partsRow.append(pill(`P${part.part} · ${part.name} (${part.status})`, 'info'));
      }
      tabBody.append(grid, partsRow);
    } else if (activeWillowTab === 'rail') {
      const railGrid = node('div', 'cc-willow-grid');
      for (const tool of sharedRail.mcpJsonSchema || []) {
        const card = node('article', 'cc-row-card cc-willow-card');
        card.dataset.railTool = tool.name;
        const top = node('div', 'cc-row-top');
        top.append(
          node('strong', null, tool.name),
          pill(tool.annotations?.readOnlyHint ? 'Read-Only' : 'QBAS Gated', tool.annotations?.readOnlyHint ? 'info' : 'gold'),
        );
        card.append(top, node('div', 'cc-row-sub', tool.description));
        railGrid.append(card);
      }
      const appRow = node('div', 'cc-dict-chips');
      for (const app of appContexts) {
        appRow.append(pill(`${app.appName} (Rung ${app.preferredRung})`, 'gold'));
      }
      const blockedRow = node(
        'div',
        'cc-row-sub',
        `Inbound MCP -32602 Blocked Internal Tools: ${(sharedRail.mcpBlockedTools || []).join(', ')}`,
      );
      tabBody.append(railGrid, appRow, blockedRow);
    } else {
      const actionsRow = node('div', 'cc-row-top');
      actionsRow.append(
        node('strong', null, 'M3ta-OS Strict Written Naming Dictionary & Voice Shortcuts for Willow Voice'),
        makeCopyButton(
          'Copy Dictionary Terms',
          () => dictionary.map(d => d.term).join('\n'),
          `Copied ${dictionary.length} canonical M3ta-OS dictionary terms to clipboard.`,
        ),
      );
      const chips = node('div', 'cc-dict-chips');
      for (const entry of dictionary) {
        chips.append(pill(`${entry.term} (${entry.category})`, 'gold'));
      }
      const scGrid = node('div', 'cc-willow-grid');
      for (const sc of shortcuts) {
        const card = node('div', 'cc-row-card');
        const top = node('div', 'cc-row-top');
        top.append(node('strong', null, `Say: "${sc.trigger}"`), pill(sc.targetId, 'info'));
        card.append(top, node('div', 'cc-row-sub', sc.expansion));
        scGrid.append(card);
      }
      tabBody.append(actionsRow, chips, scGrid);
    }

    panel.append(head, tablist, tabBody);
    return panel;
  }

  function renderSnapshot(data) {
    if (!drawer) return;
    const laneCode = String(data?.activeContext?.laneId ?? '03').padStart(2, '0');
    const treeId = data?.activeContext?.entityTree || data?.entityTrees?.active || 'th3-m3ta-way';
    const treeLabel = treeId === 'meta-lotus-group' ? 'Meta Lotus Group' : 'Th3 M3ta Way';

    const banner = node('header', 'cc-banner');
    const titleBox = node('div', 'cc-banner-title');
    titleBox.append(
      node('span', 'cc-eyebrow', 'QB.ai · M3ta-OS Liquid Glass Command Center · Deep Navy #001635 · Gold-Orange #C58E33 · Titanium'),
      node('h1', null, 'QB.ai Command Center'),
      node('p', 'cc-banner-sub', 'Qu3bii (QB :9700) Super-Assistant & Sole Scheduler · QBAS (:8765) · OpenFuse (:8797) · Hermes (:8642) · Hover Bridge · Willow Styles'),
    );

    const controls = node('div', 'cc-banner-controls');
    controls.append(
      node('span', 'cc-context-chip', `Lane ${laneCode} · ${treeLabel}`),
    );
    const refreshBtn = node('button', 'cc-action-btn', 'Refresh Telemetry');
    refreshBtn.type = 'button';
    refreshBtn.id = 'cc-refresh-button';
    refreshBtn.onclick = () => void refresh({ probeEndpoints: true });

    const closeBtn = node('button', 'cc-action-btn', 'Back to Chat');
    closeBtn.type = 'button';
    closeBtn.id = 'close-command-center';
    closeBtn.setAttribute('aria-label', 'Close Command Center');
    closeBtn.onclick = () => close();

    controls.append(refreshBtn, closeBtn);
    banner.append(titleBox, controls);

    const children = [banner];
    if (feedback) {
      const alertBox = node('div', 'cc-feedback', feedback.message);
      alertBox.dataset.tone = feedback.tone;
      alertBox.setAttribute('role', feedback.tone === 'error' ? 'alert' : 'status');
      children.push(alertBox);
    }

    const grid = node('div', 'cc-grid');
    grid.append(
      renderApprovalsPanel(data),
      renderRosterPanel(data),
      renderLanesPanel(data),
      renderBoardsPanel(data),
      renderResearchHubPanel(data),
      renderModelFleetPanel(data),
      renderRamGuardPanel(data),
      renderWillowConvergencePanel(data),
    );
    children.push(grid);

    const prevScroll = drawer.scrollTop;
    drawer.replaceChildren(...children);
    drawer.scrollTop = prevScroll;
  }

  function close() {
    if (!open) return;
    open = false;
    syncButtons();
  }

  async function toggle(force) {
    const next = typeof force === 'boolean' ? force : !open;
    if (!next) {
      close();
      return;
    }
    onCloseWorkspace?.();
    open = true;
    syncButtons();
    renderSnapshot(snapshot || {});
    await refresh({ probeEndpoints: true });
  }

  for (const btn of [sidebarBtn, headerBtn, homeHeaderBtn]) {
    if (btn) btn.onclick = () => void toggle();
  }

  document.addEventListener('keydown', event => {
    if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      void toggle();
      return;
    }
    if (event.key === 'Escape' && open && !document.querySelector('dialog[open], .select-menu:popover-open')) {
      event.preventDefault();
      close();
    }
  });

  api.onCommandCenterChanged?.(next => {
    if (next) {
      ++refreshSeq;
      snapshot = next;
      syncButtons();
      if (open) renderSnapshot(snapshot);
    } else {
      void refresh({ probeEndpoints: false });
    }
  });

  // Prime badge state quietly in the background after boot.
  void refresh({ probeEndpoints: false });

  return {
    get isOpen() { return open; },
    open: () => toggle(true),
    close,
    toggle,
    refresh,
    sync() {
      syncButtons();
      if (open && snapshot) renderSnapshot(snapshot);
    },
  };
}
