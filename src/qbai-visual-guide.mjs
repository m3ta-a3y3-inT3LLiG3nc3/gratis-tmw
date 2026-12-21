// QB.ai Wave 3 Convergence Engine:
// Reverse-engineered & upgraded from Hover (v0.8.10) + Freefall + OpenClicky into QB.ai (universal ESM):
// 1. FrameGate 256x160 cell-centered luma delta detector (FreefallClient/FrameGate.swift)
// 2. OwnWindowFilter self-exclusion policy (FreefallCore/DrawGeometry.swift)
// 3. SecureFieldMask + Password-Vault & Incognito Shields (Hover Redactor + Freefall SecureFieldMask.swift)
// 4. Collision-free Multi-Badge Visual Guide & SVG Callout Renderer (Freefall OverlayGeometry + OpenClicky VisualGuidance)
// 5. Hover reflexdesk 5-Rung AX-Tree Inspection Receipt Parser & Opt-In Web Audio Soundfield Receipts

import { detectScreenPromptInjection } from './qbai-app-intelligence.mjs';
import { intersectRects, normalizeRect } from './qbai-presence-notch.mjs';

export const FRAME_GATE_COLS = 256;
export const FRAME_GATE_ROWS = 160;

export function sampleFrameLumaGrid(
  rgbaBytes,
  width,
  height,
  bytesPerRow = width * 4,
  { bgra = false } = {},
) {
  const w = Math.max(1, Math.floor(Number(width) || 1));
  const h = Math.max(1, Math.floor(Number(height) || 1));
  const stride = Math.max(w * 4, Math.floor(Number(bytesPerRow) || w * 4));
  const out = new Uint8Array(FRAME_GATE_COLS * FRAME_GATE_ROWS);
  const xs = new Int32Array(FRAME_GATE_COLS);
  for (let c = 0; c < FRAME_GATE_COLS; c += 1) {
    xs[c] = Math.min(w - 1, Math.floor((c * w + Math.floor(w / 2)) / FRAME_GATE_COLS)) * 4;
  }
  for (let r = 0; r < FRAME_GATE_ROWS; r += 1) {
    const rowY = Math.min(h - 1, Math.floor((r * h + Math.floor(h / 2)) / FRAME_GATE_ROWS));
    const rowOffset = rowY * stride;
    for (let c = 0; c < FRAME_GATE_COLS; c += 1) {
      const o = rowOffset + xs[c];
      const ch0 = rgbaBytes[o] ?? 0;
      const ch1 = rgbaBytes[o + 1] ?? 0;
      const ch2 = rgbaBytes[o + 2] ?? 0;
      const luma = bgra
        ? (ch0 * 29 + ch1 * 150 + ch2 * 77) >> 8
        : (ch0 * 77 + ch1 * 150 + ch2 * 29) >> 8;
      out[r * FRAME_GATE_COLS + c] = luma & 0xff;
    }
  }
  return out;
}

export class FrameGate {
  constructor({ threshold = 6 } = {}) {
    this.threshold = Math.max(0, Number(threshold) || 6);
    this.last = null;
  }

  feed(grid, width, height) {
    if (!(grid instanceof Uint8Array) || grid.length !== FRAME_GATE_COLS * FRAME_GATE_ROWS) {
      throw new Error(`FrameGate expects a Uint8Array of length ${FRAME_GATE_COLS * FRAME_GATE_ROWS}.`);
    }
    if (!this.last || this.last.length !== grid.length) {
      this.last = new Uint8Array(grid);
      return [0, 0, width, height];
    }
    let minC = Infinity;
    let minR = Infinity;
    let maxC = -1;
    let maxR = -1;
    for (let i = 0; i < grid.length; i += 1) {
      if (Math.abs(grid[i] - this.last[i]) > this.threshold) {
        const r = Math.floor(i / FRAME_GATE_COLS);
        const c = i % FRAME_GATE_COLS;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
      }
    }
    if (maxC < 0) return null;
    // Keep baseline until change crosses threshold so small edits accumulate cleanly.
    this.last = new Uint8Array(grid);
    const cw = width / FRAME_GATE_COLS;
    const rh = height / FRAME_GATE_ROWS;
    const x = Math.floor(minC * cw);
    const y = Math.floor(minR * rh);
    return [x, y, Math.floor((maxC + 1) * cw) - x, Math.floor((maxR + 1) * rh) - y];
  }

  reset() {
    this.last = null;
  }
}

// ============================================================================
// OwnWindowFilter (ported from FreefallCore/DrawGeometry.swift)
// ============================================================================

export function chooseOwnWindowFilter({
  includeOwn = false,
  drawVisible = true,
  drawWindows = [],
} = {}) {
  const cleanIds = Array.isArray(drawWindows) ? [...drawWindows] : [];
  if (!includeOwn && drawVisible) {
    return { mode: 'excludeApp', except: cleanIds };
  }
  if (!includeOwn && !drawVisible) {
    return { mode: 'excludeApp', except: [] };
  }
  if (includeOwn && drawVisible) {
    return { mode: 'excludeWindows', ids: [] };
  }
  return { mode: 'excludeWindows', ids: cleanIds };
}

export function ownWindowFilterShows(filter, windowId, isOurs = false) {
  if (!filter || filter.mode === 'excludeApp') {
    const except = Array.isArray(filter?.except) ? filter.except : [];
    return !isOurs || except.includes(windowId);
  }
  const excluded = Array.isArray(filter?.ids) ? filter.ids : [];
  return !excluded.includes(windowId);
}

// ============================================================================
// SecureFieldMask + Password-Vault & Incognito Shields (Hover + Freefall)
// ============================================================================

const PASSWORD_VAULT_BUNDLES = new Set([
  'com.1password.1password',
  'com.agilebits.onepassword7',
  'com.bitwarden.desktop',
  'com.apple.keychainaccess',
  'com.apple.passwords',
  'com.dashlane.dashlanepasswordmanager',
  'com.lastpass.lastpass',
]);

const INCOGNITO_TITLE_PATTERN = /\b(?:incognito|inprivate|private\s+browsing|private\s+window|tor\s+browser)\b/i;
const SENSITIVE_FIELD_PATTERN = /\b(?:password|passcode|secret|api[\s_-]*key|bearer|seed\s*phrase|ssn|cvv|2fa|otp)\b/i;

export function evaluateDesktopPrivacyShields({
  bundleId = '',
  windowTitle = '',
  elements = [],
} = {}) {
  const lowerBundle = String(bundleId || '').trim().toLowerCase();
  const title = String(windowTitle || '');
  const vaultShieldTripped = PASSWORD_VAULT_BUNDLES.has(lowerBundle);
  const incognitoShieldTripped = INCOGNITO_TITLE_PATTERN.test(title);

  const redactedRects = [];
  for (const el of Array.isArray(elements) ? elements : []) {
    const role = String(el?.role || el?.subrole || '').toLowerCase();
    const label = `${el?.title || ''} ${el?.label || ''} ${el?.placeholder || ''} ${el?.description || ''}`;
    const isSecureField =
      Boolean(el?.secure)
      || role.includes('securetextfield')
      || role.includes('password')
      || SENSITIVE_FIELD_PATTERN.test(label);
    if (isSecureField && (el?.rect || el?.frame)) {
      const r = normalizeRect(el.rect || el.frame);
      redactedRects.push({
        ...r,
        reason: role.includes('secure') ? 'AXSecureTextField' : 'sensitive-field-label',
      });
    }
  }

  return {
    captureBlocked: vaultShieldTripped || incognitoShieldTripped,
    vaultShieldTripped,
    incognitoShieldTripped,
    maskedCount: redactedRects.length,
    redactedRects,
  };
}

// ============================================================================
// Multi-Badge Visual Guide & Collision-Free Callout Card Geometry
// Ported from Freefall OverlayGeometry.placeCard + OpenClicky VisualGuidanceOverlay
// ============================================================================

export function pixelAligned(value, scale = 2) {
  const s = Number(scale);
  if (!Number.isFinite(s) || s <= 0) return Number(value) || 0;
  return Math.round(Number(value) * s) / s;
}

export function clampPointToBounds(point, bounds) {
  const b = normalizeRect(bounds);
  const maxX = b.x + b.width;
  const maxY = b.y + b.height;
  return {
    x: Math.min(Math.max(Number(point?.x ?? 0), b.x), maxX),
    y: Math.min(Math.max(Number(point?.y ?? 0), b.y), maxY),
  };
}

export function placeCalloutCard({
  size = { width: 220, height: 64 },
  anchor = null,
  bounds = { x: 0, y: 0, width: 1280, height: 800 },
  margin = 16,
  topInset = 40,
} = {}) {
  const b = normalizeRect(bounds);
  const cardW = Math.max(40, Number(size?.width) || 220);
  const cardH = Math.max(24, Number(size?.height) || 64);
  const area = {
    x: b.x + margin,
    y: b.y + topInset,
    width: Math.max(cardW, b.width - margin * 2),
    height: Math.max(cardH, b.height - topInset - margin),
  };

  let candidate;
  if (anchor) {
    const a = normalizeRect(anchor);
    const right = { x: a.x + a.width + 14, y: a.y, width: cardW, height: cardH };
    const left = { x: a.x - 14 - cardW, y: a.y, width: cardW, height: cardH };
    const below = { x: a.x, y: a.y + a.height + 14, width: cardW, height: cardH };
    const fitsHorizontally = r => r.x >= area.x && r.x + r.width <= area.x + area.width && r.y >= area.y;
    candidate = [right, left, below].find(fitsHorizontally) || right;
  } else {
    candidate = {
      x: area.x + area.width - cardW,
      y: area.y,
      width: cardW,
      height: cardH,
    };
  }

  return {
    x: Math.min(Math.max(candidate.x, area.x), area.x + area.width - cardW),
    y: Math.min(Math.max(candidate.y, area.y), Math.max(area.y, area.y + area.height - cardH)),
    width: cardW,
    height: cardH,
  };
}

export function normalizeVisualGuidanceOverlay(raw = {}, desktopBounds = null) {
  const kind = raw.kind === 'scribble' ? 'scribble' : 'rectangle';
  const lineWidth = Math.max(1, Math.min(Number(raw.style?.lineWidth ?? raw.lineWidth ?? 4) || 4, 48));
  const fillOpacity = Math.max(0, Math.min(Number(raw.style?.fillOpacity ?? raw.fillOpacity ?? 0.12) || 0, 0.65));
  const duration = Math.max(0.2, Math.min(Number(raw.duration ?? 6) || 6, 60));
  const accentHex = /^#[0-9a-f]{6}$/i.test(String(raw.style?.accentHex || raw.accentHex || ''))
    ? String(raw.style?.accentHex || raw.accentHex)
    : '#C58E33';
  const caption = String(raw.style?.caption ?? raw.caption ?? raw.label ?? '').trim() || null;

  let points = Array.isArray(raw.points)
    ? raw.points.map(pt => ({ x: Number(pt.x) || 0, y: Number(pt.y) || 0 }))
    : [];
  let rect = raw.rect ? normalizeRect(raw.rect) : null;

  if (desktopBounds) {
    const b = normalizeRect(desktopBounds);
    points = points.map(pt => clampPointToBounds(pt, b));
    if (rect) {
      rect = intersectRects(rect, b) || { x: b.x, y: b.y, width: 0, height: 0 };
    }
  }

  const isRenderable =
    kind === 'scribble'
      ? points.length >= 2
      : Boolean(rect && rect.width > 1 && rect.height > 1);

  return {
    id: String(raw.id || `ov-${Math.random().toString(36).slice(2, 10)}`),
    kind,
    points,
    rect,
    style: { accentHex, lineWidth, fillOpacity, caption },
    duration,
    isRenderable,
  };
}

export function buildNumberedVisualGuide(
  targets = [],
  {
    bounds = { x: 0, y: 0, width: 1280, height: 800 },
    redactedRects = [],
    scale = 2,
  } = {},
) {
  const normBounds = normalizeRect(bounds);
  const badges = [];
  let stepNumber = 0;

  for (const item of Array.isArray(targets) ? targets : []) {
    const overlay = normalizeVisualGuidanceOverlay(
      {
        kind: item.kind || 'rectangle',
        rect: item.rect || item.frame,
        points: item.points,
        caption: item.caption || item.label || item.title || item.role || '',
        accentHex: item.accentHex || '#C58E33',
      },
      normBounds,
    );
    if (!overlay.isRenderable) continue;
    stepNumber += 1;
    const anchor =
      overlay.rect || {
        x: overlay.points[0].x,
        y: overlay.points[0].y,
        width: 24,
        height: 24,
      };
    const card = placeCalloutCard({
      size: { width: 210, height: 46 },
      anchor,
      bounds: normBounds,
    });
    badges.push({
      step: stepNumber,
      label: overlay.style.caption || `Step ${stepNumber}`,
      role: item.role || null,
      rect: {
        x: pixelAligned(anchor.x, scale),
        y: pixelAligned(anchor.y, scale),
        width: pixelAligned(anchor.width, scale),
        height: pixelAligned(anchor.height, scale),
      },
      cardRect: {
        x: pixelAligned(card.x, scale),
        y: pixelAligned(card.y, scale),
        width: card.width,
        height: card.height,
      },
      accentHex: overlay.style.accentHex,
    });
  }

  return {
    bounds: normBounds,
    badges,
    redactedRects: (Array.isArray(redactedRects) ? redactedRects : []).map(r => normalizeRect(r)),
  };
}

function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function renderVisualGuideSvg(guide) {
  const b = normalizeRect(guide?.bounds || { x: 0, y: 0, width: 1280, height: 800 });
  const w = Math.max(320, b.width);
  const h = Math.max(200, b.height);
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x} ${b.y} ${w} ${h}" role="img" aria-label="QB.ai Visual Guide and Secure Field Masks">`,
    `<rect x="${b.x}" y="${b.y}" width="${w}" height="${h}" rx="14" fill="#021531" stroke="#315382" stroke-width="2"/>`,
  ];

  for (const mask of guide?.redactedRects || []) {
    parts.push(
      `<g data-secure-mask="true">`,
      `<rect x="${mask.x}" y="${mask.y}" width="${mask.width}" height="${mask.height}" rx="6" fill="#0A0F1C" stroke="#E06C75" stroke-width="2" stroke-dasharray="6 4"/>`,
      `<text x="${mask.x + 8}" y="${mask.y + Math.min(18, Math.max(12, mask.height - 4))}" fill="#FFB4AB" font-family="ui-monospace, monospace" font-size="11" font-weight="700">REDACTED · SECURE FIELD</text>`,
      `</g>`,
    );
  }

  for (const badge of guide?.badges || []) {
    const r = badge.rect;
    const c = badge.cardRect;
    const accent = escapeXml(badge.accentHex || '#C58E33');
    const cx = Math.max(b.x + 14, r.x);
    const cy = Math.max(b.y + 14, r.y);
    const shortText = escapeXml(String(badge.label || '').slice(0, 30));
    parts.push(
      `<g data-guide-step="${badge.step}">`,
      `<rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="8" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-width="3"/>`,
      `<circle cx="${cx}" cy="${cy}" r="14" fill="${accent}" stroke="#001635" stroke-width="2.5"/>`,
      `<text x="${cx}" y="${cy + 4}" text-anchor="middle" fill="#001635" font-family="system-ui, sans-serif" font-size="12" font-weight="800">${badge.step}</text>`,
      `<rect x="${c.x}" y="${c.y}" width="${c.width}" height="${c.height}" rx="9" fill="#082046" fill-opacity="0.94" stroke="${accent}" stroke-width="1.5"/>`,
      `<text x="${c.x + 11}" y="${c.y + 27}" fill="#F5F9FF" font-family="system-ui, sans-serif" font-size="13" font-weight="600">${badge.step}. ${shortText}</text>`,
      `</g>`,
    );
  }

  parts.push('</svg>');
  return parts.join('');
}

// ============================================================================
// Hover reflexdesk 5-Rung AX-Tree Inspection Receipt Parser
// ============================================================================

export function classifyRoutingLadderRung(event = {}) {
  const tool = String(event.toolName || event.name || '').toLowerCase();
  const action = String(event.input?.action || '').toLowerCase();
  if (
    tool.includes('run_command')
    || tool.includes('write_file')
    || tool.includes('read_file')
    || tool.startsWith('t3')
  ) {
    return { rung: 1, name: 'Rung 1 · Local CLI & Workspace Files' };
  }
  if (
    tool.includes('search_web')
    || tool.includes('read_webpage')
    || tool.includes('openknowledge')
    || tool.includes('ok-mcp-v2')
  ) {
    return { rung: 3, name: 'Rung 3 · Read-Only Knowledge & Structured Web' };
  }
  if (
    tool.includes('reflexdesk')
    && !tool.includes('run_desktop_task')
    && !action.includes('click')
    && !action.includes('type')
  ) {
    return { rung: 4, name: 'Rung 4 · Hover AX-Tree Read-Only Observation' };
  }
  if (
    tool.includes('run_desktop_task')
    || tool === 'computer'
    || ['click_element', 'fill_field', 'press_key', 'capture_screen'].includes(action)
  ) {
    return {
      rung: action === 'inspect_page' ? 4 : 5,
      name:
        action === 'inspect_page'
          ? 'Rung 4 · Semantic Page / AX-Tree Inspection'
          : 'Rung 5 · Sanitized Pixel / Mutating Desktop Action (Double-Gated)',
    };
  }
  return { rung: 2, name: 'Rung 2 · Loopback MCP & Typed App APIs' };
}

export function extractHoverInspectionReceipt(event = {}) {
  const ladder = classifyRoutingLadderRung(event);
  const rawResult =
    typeof event.result === 'object' && event.result !== null
      ? event.result
      : (() => {
          if (typeof event.result === 'string' && event.result.trim().startsWith('{')) {
            try {
              return JSON.parse(event.result);
            } catch {
              return null;
            }
          }
          return null;
        })();

  const inputObj = typeof event.input === 'object' && event.input !== null ? event.input : {};
  const bundleId = rawResult?.bundleId || inputObj?.bundleId || '';
  const appName = rawResult?.appName || inputObj?.appName || (event.toolName?.includes('reflexdesk') ? 'Hover ReflexDesk' : '');
  const windowTitle = rawResult?.windowTitle || rawResult?.title || inputObj?.windowTitle || '';
  const rawElements = Array.isArray(rawResult?.elements)
    ? rawResult.elements
    : Array.isArray(rawResult?.targets)
      ? rawResult.targets
      : Array.isArray(inputObj?.targets)
        ? inputObj.targets
        : [];

  const shields = evaluateDesktopPrivacyShields({
    bundleId,
    windowTitle,
    elements: rawElements,
  });

  const combinedScreenText = [
    windowTitle,
    typeof event.result === 'string' ? event.result : '',
    ...rawElements.map(el => `${el?.title || ''} ${el?.label || ''} ${el?.description || ''}`),
  ].join('\n');
  const promptInjection = detectScreenPromptInjection(combinedScreenText);

  const safeTargets = shields.captureBlocked || promptInjection.blocked
    ? []
    : rawElements.filter(el => {
        const role = String(el?.role || el?.subrole || '').toLowerCase();
        const label = `${el?.title || ''} ${el?.label || ''} ${el?.placeholder || ''}`;
        return (
          !el?.secure
          && !role.includes('securetextfield')
          && !role.includes('password')
          && !SENSITIVE_FIELD_PATTERN.test(label)
        );
      });

  const bounds = rawResult?.bounds || inputObj?.bounds || { x: 0, y: 0, width: 1280, height: 800 };
  const visualGuide = buildNumberedVisualGuide(safeTargets, {
    bounds,
    redactedRects: shields.redactedRects,
  });

  const inkStrokes =
    !shields.captureBlocked && !promptInjection.blocked && Array.isArray(rawResult?.inkStrokes)
      ? rawResult.inkStrokes
      : [];
  const inkCaption = String(rawResult?.inkCaption || '').trim();

  const isMutatingDesktop = ladder.rung === 5;
  return {
    ladder,
    appName: appName || null,
    bundleId: bundleId || null,
    windowTitle: windowTitle || null,
    ownWindowExcluded: rawResult?.ownWindowExcluded !== false,
    shields,
    promptInjection,
    requiresOriginMcp45sConfirm: isMutatingDesktop,
    requiresQbasVisualTap: isMutatingDesktop || event.status === 'approval',
    visualGuide,
    inkStrokes,
    inkCaption,
    hasInkOverlay: inkStrokes.length > 0,
    hasVisualOverlay: visualGuide.badges.length > 0 || visualGuide.redactedRects.length > 0,
  };
}

// ============================================================================
// Opt-In Web Audio Soundfield Receipt Cues (ported from Hover soundfield UX)
// ============================================================================

const SOUNDFIELD_CHORDS = Object.freeze({
  'chime-listen': [523.25, 659.25],
  'chime-guide': [587.33, 880.0],
  'chime-approval': [440.0, 554.37, 659.25],
  'chime-complete': [523.25, 783.99],
  'chime-reminder': [493.88, 739.99],
});

export function playSoundfieldReceipt(cueId, { enabled = false, audioContextFactory = null } = {}) {
  if (!enabled) return { played: false, reason: 'muted-by-default' };
  const notes = SOUNDFIELD_CHORDS[cueId];
  if (!notes) return { played: false, reason: 'unknown-cue' };
  if (
    typeof globalThis.matchMedia === 'function'
    && globalThis.matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    return { played: false, reason: 'reduced-motion' };
  }
  const Ctx =
    audioContextFactory
    || globalThis.AudioContext
    || globalThis.webkitAudioContext
    || null;
  if (!Ctx) return { played: false, reason: 'audio-context-unavailable' };

  try {
    const ctx = typeof audioContextFactory === 'function' ? audioContextFactory() : new Ctx();
    const now = ctx.currentTime || 0;
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.055);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.055);
      gain.gain.exponentialRampToValueAtTime(0.035, now + idx * 0.055 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.055 + 0.19);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.055);
      osc.stop(now + idx * 0.055 + 0.2);
    });
    setTimeout(() => void ctx.close?.().catch?.(() => {}), 450);
    return { played: true, cueId, frequencies: [...notes] };
  } catch {
    return { played: false, reason: 'playback-blocked' };
  }
}
