// QB.ai Wave 2 Convergence Engine:
// Reverse-engineered & upgraded from Roamies + OpenClicky into QB.ai (universal browser + Node ESM):
// 1. Living JARVIS / Qu3bii Presence State Machine, Hologram Looks & Fullscreen/Game-Mode Dock Policy (Roamies)
// 2. Dynamic Notch Quick-Ask Capsule & Willow-Styled Instant Dispatch Model (Roamies + OpenClicky)
// 3. CircleSelect Freehand Ray-Cast & AX Candidate Snap Geometry (OpenClicky OCComputerUseCore)
// 4. Proactive Commitment & Follow-Through Extractor routed via QB (:9700) Sole Scheduler (Roamies)

import {
  applyWillowLexicon,
  containsRestrictedWillowContent,
  detectMixedWillowEntityTrees,
  resolveWillowStyle,
} from './willow-styles.mjs';

export const QBAI_PRESENCE_STATES = Object.freeze({
  idle: Object.freeze({
    id: 'idle',
    label: 'Ready · Standing By',
    auraHex: '#4FC3F7',
    ringPulseHz: 0.35,
    soundCue: null,
  }),
  listening: Object.freeze({
    id: 'listening',
    label: 'Listening · Willow Voice Active',
    auraHex: '#E5B159',
    ringPulseHz: 1.6,
    soundCue: 'chime-listen',
  }),
  thinking: Object.freeze({
    id: 'thinking',
    label: 'Synthesizing · 6-Layer ICM',
    auraHex: '#C58E33',
    ringPulseHz: 1.25,
    soundCue: null,
  }),
  speaking: Object.freeze({
    id: 'speaking',
    label: 'Responding · Qu3bii (QB)',
    auraHex: '#63E6BE',
    ringPulseHz: 1.8,
    soundCue: null,
  }),
  guiding: Object.freeze({
    id: 'guiding',
    label: 'Visual Guide · Callouts Active',
    auraHex: '#74C0FC',
    ringPulseHz: 0.9,
    soundCue: 'chime-guide',
  }),
  'awaiting-visual-tap': Object.freeze({
    id: 'awaiting-visual-tap',
    label: 'Awaiting C0ACH M3TA L3+ Visual Tap',
    auraHex: '#FFA94D',
    ringPulseHz: 1.4,
    soundCue: 'chime-approval',
  }),
  'commitment-due': Object.freeze({
    id: 'commitment-due',
    label: 'Commitment Review Staged (QB :9700)',
    auraHex: '#FFD43B',
    ringPulseHz: 0.8,
    soundCue: 'chime-reminder',
  }),
});

export const QBAI_PRESENCE_LOOKS = Object.freeze([
  Object.freeze({
    id: 'titanium-hex',
    name: 'Qu3bii Titanium Hex',
    origin: 'QB.ai + HeyClicky Liquid Glass',
    primaryHex: '#C58E33',
    coreHex: '#001635',
    glyph: 'hex',
  }),
  Object.freeze({
    id: 'jarvis-orb',
    name: 'JARVIS Hologram Globe',
    origin: 'Roamies (jarvis.js)',
    primaryHex: '#4FC3F7',
    coreHex: '#031D44',
    glyph: 'globe',
  }),
  Object.freeze({
    id: 'notch-capsule',
    name: 'Dynamic Notch Capsule',
    origin: 'Roamies (notch.js) + OpenClicky DynamicNotchKit',
    primaryHex: '#E5B159',
    coreHex: '#000E24',
    glyph: 'capsule',
  }),
  Object.freeze({
    id: 'akashic-prism',
    name: 'Akashic Calibrated Prism',
    origin: 'QB.ai + OpenClicky Prism',
    primaryHex: '#B197FC',
    coreHex: '#06214A',
    glyph: 'sparkle',
  }),
]);

export function resolvePresenceDockMode({
  preferredDock = 'notch',
  fullscreenExclusiveApp = false,
  pointerLocked = false,
  commandCenterOpen = false,
} = {}) {
  // Ported from Roamies Game Mode (fullscreen.rs / sidebar.js):
  // When a fullscreen app or game holds pointer lock, dock quietly to sidebar instead of top notch.
  if (commandCenterOpen) return 'command-center';
  if (fullscreenExclusiveApp || pointerLocked) return 'sidebar-game-mode';
  if (['notch', 'cockpit', 'sidebar'].includes(preferredDock)) return preferredDock;
  return 'notch';
}

export function derivePresenceState({
  voiceActive = false,
  streaming = false,
  pendingL3Approvals = 0,
  activeVisualCallouts = 0,
  dueCommitments = 0,
} = {}) {
  if (voiceActive) return QBAI_PRESENCE_STATES.listening;
  if (pendingL3Approvals > 0) return QBAI_PRESENCE_STATES['awaiting-visual-tap'];
  if (streaming) return QBAI_PRESENCE_STATES.thinking;
  if (activeVisualCallouts > 0) return QBAI_PRESENCE_STATES.guiding;
  if (dueCommitments > 0) return QBAI_PRESENCE_STATES['commitment-due'];
  return QBAI_PRESENCE_STATES.idle;
}

export function prepareNotchQuickAsk(
  rawInput,
  {
    targetSeat = 'Qu3bii (QB)',
    conversation = null,
    bot = null,
    selectedText = '',
    entityTree = 'th3-m3ta-way',
  } = {},
) {
  const cleanSeat = String(targetSeat || 'Qu3bii (QB)').trim() || 'Qu3bii (QB)';
  const text = String(rawInput || '').trim();
  if (!text) {
    const err = new Error('Quick-Ask requires a non-empty question or voice transcript.');
    err.code = 'QUICK_ASK_EMPTY';
    throw err;
  }
  if (detectMixedWillowEntityTrees(`${text}\n${selectedText}`)) {
    const err = new Error(
      'Entity Tree Isolation violation: Quick-Ask cannot mix Th3 M3ta Way and Meta Lotus Group.',
    );
    err.code = 'ENTITY_TREE_MIX_FORBIDDEN';
    throw err;
  }
  const resolved = resolveWillowStyle({
    targetId: 'auto',
    kind: selectedText.trim() ? 'edit' : 'prompt',
    hasSelection: Boolean(selectedText.trim()),
    conversation,
    bot: bot || { name: cleanSeat },
  });
  const styledPrompt = applyWillowLexicon(text, {
    targetId: resolved.target.id,
    stripFillers: true,
    expandShortcuts: true,
  });
  return {
    targetSeat: cleanSeat,
    entityTree,
    styledPrompt,
    rawInput: text,
    willowStyleId: resolved.style.id,
    willowStyleName: resolved.style.name,
    willowTargetId: resolved.target.id,
    privacyFenceLocalOnly: containsRestrictedWillowContent(`${text}\n${selectedText}`),
    foregroundOnly: true,
  };
}

// ============================================================================
// OpenClicky CircleSelect Freehand Ray-Cast & AX Candidate Snap Geometry
// Ported from OCComputerUseCore/CircleSelectSnapGeometry.swift
// ============================================================================

export const CIRCLE_SELECT_CONSTANTS = Object.freeze({
  minElementSide: 18,
  maxElementAreaFraction: 0.92,
  minOverlapFraction: 0.22,
  snapPadding: 6,
});

const CIRCLE_SELECT_STOP_WORDS = new Set([
  'the', 'a', 'an', 'this', 'that', 'these', 'those', 'what', 'is', 'are',
  'please', 'show', 'me', 'look', 'at', 'about', 'and', 'or', 'to', 'of',
  'in', 'on', 'for', 'with', 'it', 'my', 'your', 'can', 'you', 'here',
]);

export function normalizeRect(rect) {
  const rawX = Number(rect?.x ?? 0);
  const rawY = Number(rect?.y ?? 0);
  const rawW = Number(rect?.width ?? 0);
  const rawH = Number(rect?.height ?? 0);
  const x = Math.min(rawX, rawX + rawW);
  const y = Math.min(rawY, rawY + rawH);
  return {
    x,
    y,
    width: Math.abs(rawW),
    height: Math.abs(rawH),
  };
}

export function intersectRects(a, b) {
  const ra = normalizeRect(a);
  const rb = normalizeRect(b);
  const x1 = Math.max(ra.x, rb.x);
  const y1 = Math.max(ra.y, rb.y);
  const x2 = Math.min(ra.x + ra.width, rb.x + rb.width);
  const y2 = Math.min(ra.y + ra.height, rb.y + rb.height);
  if (x2 <= x1 || y2 <= y1) return null;
  return { x: x1, y: y1, width: x2 - x1, height: y2 - y1 };
}

export function computePathBounds(points = []) {
  if (!Array.isArray(points) || points.length === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of points) {
    const px = Number(pt?.x ?? 0);
    const py = Number(pt?.y ?? 0);
    if (px < minX) minX = px;
    if (py < minY) minY = py;
    if (px > maxX) maxX = px;
    if (py > maxY) maxY = py;
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
}

export function circleSelectPathContains(point, points = []) {
  if (!Array.isArray(points) || points.length < 3) return false;
  const px = Number(point?.x ?? 0);
  const py = Number(point?.y ?? 0);
  let inside = false;
  let j = points.length - 1;
  for (let i = 0; i < points.length; i += 1) {
    const pi = points[i];
    const pj = points[j];
    const crossesHorizontalRay = (pi.y > py) !== (pj.y > py);
    const intersects =
      crossesHorizontalRay && px < ((pj.x - pi.x) * (py - pi.y)) / (pj.y - pi.y) + pi.x;
    if (intersects) inside = !inside;
    j = i;
  }
  return inside;
}

export function meaningfulSpeechTokens(text = '') {
  const normalized = String(text || '')
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
  const parts = normalized.split(/[^a-z0-9]+/).filter(Boolean);
  return new Set(parts.filter(tok => tok.length >= 3 && !CIRCLE_SELECT_STOP_WORDS.has(tok)));
}

export function circleSelectSpeechBoost(title = '', speechTokens = new Set()) {
  if (!speechTokens.size || !title) return 0;
  const titleTokens = meaningfulSpeechTokens(title);
  let overlapCount = 0;
  for (const tok of speechTokens) {
    if (titleTokens.has(tok)) overlapCount += 1;
  }
  if (overlapCount === 0) return 0;
  return Math.min(0.28, 0.08 * overlapCount);
}

export function shortCircleSelectLabel(value = '') {
  const trimmed = String(value || '').trim();
  if (trimmed.length <= 42) return trimmed;
  return `${trimmed.slice(0, 39)}...`;
}

export function appKitYFromAxY(axY, height, menuBarScreenMaxY) {
  return Number(menuBarScreenMaxY) - Number(axY) - Number(height);
}

export function scoreCircleSelectCandidate({
  frame,
  pathPoints = [],
  pathBounds = computePathBounds(pathPoints),
  role = '',
  title = '',
  speechText = '',
  screenBounds = null,
}) {
  const normFrame = normalizeRect(frame);
  if (
    normFrame.width < CIRCLE_SELECT_CONSTANTS.minElementSide
    || normFrame.height < CIRCLE_SELECT_CONSTANTS.minElementSide
  ) {
    return 0;
  }
  if (screenBounds) {
    const sb = normalizeRect(screenBounds);
    const screenArea = Math.max(sb.width * sb.height, 1);
    if ((normFrame.width * normFrame.height) / screenArea > CIRCLE_SELECT_CONSTANTS.maxElementAreaFraction) {
      return 0;
    }
  }

  const normPathBounds = normalizeRect(pathBounds);
  const pathArea = Math.max(normPathBounds.width * normPathBounds.height, 1);
  const intersection = intersectRects(normFrame, normPathBounds);
  if (!intersection) return 0;

  const intersectionArea = intersection.width * intersection.height;
  const elementArea = Math.max(normFrame.width * normFrame.height, 1);
  const coverageOfPath = intersectionArea / pathArea;
  const coverageOfElement = intersectionArea / elementArea;
  if (
    coverageOfPath < CIRCLE_SELECT_CONSTANTS.minOverlapFraction
    && coverageOfElement < 0.45
  ) {
    return 0;
  }

  let score = coverageOfElement * 0.55 + coverageOfPath * 0.25;
  const center = {
    x: normFrame.x + normFrame.width / 2,
    y: normFrame.y + normFrame.height / 2,
  };
  const insetContains =
    center.x >= normPathBounds.x + 8
    && center.x <= normPathBounds.x + normPathBounds.width - 8
    && center.y >= normPathBounds.y + 8
    && center.y <= normPathBounds.y + normPathBounds.height - 8;
  if (circleSelectPathContains(center, pathPoints) || insetContains) {
    score += 0.18;
  }

  const r = String(role || '').toLowerCase();
  if (r.includes('image') || r.includes('button') || r.includes('link')) score += 0.16;
  else if (r.includes('statictext') || r.includes('text') || r.includes('heading')) score += 0.12;
  else if (r.includes('group') || r.includes('cell') || r.includes('row')) score += 0.08;
  else if (r.includes('window') || r.includes('scrollarea')) score -= 0.08;
  else score += 0.02;

  score += circleSelectSpeechBoost(title, meaningfulSpeechTokens(speechText));

  if (elementArea > pathArea * 4) {
    score -= 0.25;
  }
  return Number(score.toFixed(6));
}

export function resolveCircleSelectSnap({
  pathPoints = [],
  candidates = [],
  speechText = '',
  screenBounds = null,
} = {}) {
  const pathBounds = computePathBounds(pathPoints);
  if (pathBounds.width <= 1 || pathBounds.height <= 1) return null;

  let best = null;
  for (const candidate of candidates) {
    const score = scoreCircleSelectCandidate({
      frame: candidate.rect || candidate.frame,
      pathPoints,
      pathBounds,
      role: candidate.role || '',
      title: candidate.title || candidate.label || '',
      speechText,
      screenBounds,
    });
    if (score <= 0) continue;
    if (!best || score > best.score) {
      const norm = normalizeRect(candidate.rect || candidate.frame);
      const pad = CIRCLE_SELECT_CONSTANTS.snapPadding;
      best = {
        rect: {
          x: Math.max(0, norm.x - pad),
          y: Math.max(0, norm.y - pad),
          width: norm.width + pad * 2,
          height: norm.height + pad * 2,
        },
        label: shortCircleSelectLabel(candidate.title || candidate.label || candidate.role || 'Selection'),
        source: candidate.source || 'hover-ax-tree',
        role: candidate.role || null,
        score,
      };
    }
  }
  return best;
}

// ============================================================================
// Roamies Proactive Commitment & Follow-Through Extractor (QB :9700 Gated)
// ============================================================================

const COMMITMENT_PATTERNS = [
  /\b(?:i(?:'ll|\s+will)|we(?:'ll|\s+will)|need\s+to|remind\s+me\s+to|follow\s+up\s+(?:on|with)|don't\s+let\s+me\s+forget\s+to)\s+([^.!?\n]{6,180})/gi,
];

export function extractCommitmentsForQb(
  text,
  {
    entityTree = 'th3-m3ta-way',
    defaultTimezone = 'America/Toronto',
    source = 'qbai-chat',
  } = {},
) {
  const raw = String(text || '');
  if (!raw.trim()) return [];
  if (containsRestrictedWillowContent(raw)) {
    // Human-Only Privacy Fence: never extract or promote commitments from restricted lanes
    return [];
  }
  if (detectMixedWillowEntityTrees(raw)) {
    const err = new Error(
      'Entity Tree Isolation violation: cannot extract commitments mixing Th3 M3ta Way and Meta Lotus Group.',
    );
    err.code = 'ENTITY_TREE_MIX_FORBIDDEN';
    throw err;
  }

  const results = [];
  const seen = new Set();
  for (const pattern of COMMITMENT_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(raw)) !== null) {
      const actionClause = applyWillowLexicon(match[1], {
        targetId: 'qb-governance',
        stripFillers: true,
        expandShortcuts: false,
      }).replace(/[,:;]+$/, '');
      const dedupeKey = actionClause.toLowerCase();
      if (!actionClause || seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);
      results.push({
        title: shortCircleSelectLabel(`Follow-Up: ${actionClause}`),
        action: actionClause,
        entityTree,
        source,
        schedulerAuthority: 'QB (:9700)',
        qbAuthorityRequired: true,
        enabled: false, // Strictly draft proposal until C0ACH M3TA approves via QB (:9700)
        timing: {
          kind: 'weekly',
          time: '09:30',
          days: [1, 2, 3, 4, 5],
          timezone: defaultTimezone,
        },
        prompt: `QB (:9700) commitment check-in (${entityTree === 'meta-lotus-group' ? 'Meta Lotus Group' : 'Th3 M3ta Way'}, draft-only): ${actionClause}.`,
      });
    }
  }
  return results;
}

export function buildWave2PresenceSnapshot({
  lookId = 'titanium-hex',
  preferredDock = 'notch',
  voiceActive = false,
  streaming = false,
  pendingL3Approvals = 0,
  activeVisualCallouts = 0,
  dueCommitments = 0,
  fullscreenExclusiveApp = false,
  commandCenterOpen = false,
} = {}) {
  const look = QBAI_PRESENCE_LOOKS.find(item => item.id === lookId) || QBAI_PRESENCE_LOOKS[0];
  const state = derivePresenceState({
    voiceActive,
    streaming,
    pendingL3Approvals,
    activeVisualCallouts,
    dueCommitments,
  });
  const dockMode = resolvePresenceDockMode({
    preferredDock,
    fullscreenExclusiveApp,
    commandCenterOpen,
  });
  return {
    state,
    look,
    availableLooks: QBAI_PRESENCE_LOOKS.map(item => ({ ...item })),
    dockMode,
    quickAskShortcut: 'Cmd/Ctrl+Shift+Space',
    circleSelectEnabled: true,
    foregroundOnly: true,
    zeroLaunchctlDaemons: true,
  };
}
