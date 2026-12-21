// QB.ai Wave 5 Convergence Engine (universal browser + Node ESM, zero node:* imports):
// Reverse-engineered & upgraded from OpenClicky + Roamies + VoiceStudio into QB.ai:
// 1. Streaming [POINT] / [RECT] / [SCRIBBLE] Tag Stripper & Parser (OpenClicky CompanionManager+PointTagParsing.swift)
// 2. Hand-Drawn Catmull-Rom Screen Ink & Stepped Callout Frame Renderer (Roamies showcase/roamies/ink.js)
// 3. Generation-Safe Response Overlay Auto-Hide Timer Policy (OpenClicky ResponseOverlayAutoHidePolicy.swift)
// 4. 4 AM Day-Turnover Morning Briefing & Loopback VoiceStudio Playout Contract (Roamies brief.mjs + VoiceStudio)

import { redactSensitiveText } from './qbai-app-intelligence.mjs';
import { clampPointToBounds, normalizeVisualGuidanceOverlay } from './qbai-visual-guide.mjs';
import { normalizeRect } from './qbai-presence-notch.mjs';
import {
  containsRestrictedWillowContent,
  detectMixedWillowEntityTrees,
} from './willow-styles.mjs';

export const VISUAL_TAG_PREFIXES = Object.freeze(['[POINT', '[RECT', '[SCRIBBLE']);

export function stripTrailingVisualGuidanceTagFragment(text = '') {
  const str = String(text ?? '');
  const openIdx = str.lastIndexOf('[');
  if (openIdx < 0) return str;
  const fragment = str.slice(openIdx);
  if (fragment.includes(']')) return str;

  const upperFragment = fragment.toUpperCase();
  const isPartialVisualTag = VISUAL_TAG_PREFIXES.some(
    prefix => prefix.startsWith(upperFragment) || upperFragment.startsWith(`${prefix}:`),
  );
  if (!isPartialVisualTag) return str;
  return str.slice(0, openIdx).trimEnd();
}

export function combinedVoiceResponseText(prefill = '', continuation = '') {
  const trimmedPrefill = String(prefill ?? '').trim();
  const cont = String(continuation ?? '');
  if (!trimmedPrefill) return cont;
  if (!cont) return trimmedPrefill;
  if (/^\s/.test(cont)) return `${trimmedPrefill}${cont}`;
  return `${trimmedPrefill} ${cont}`;
}

const POINT_TAG_REGEX = /\[POINT:(?:none|(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?::([^\]:]+?))?(?::screen(\d+))?)\]\s*$/i;
const RECT_TAG_REGEX = /\[RECT:(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?::([^\]:]+?))?(?::screen(\d+))?\]\s*$/i;
const SCRIBBLE_TAG_REGEX = /\[SCRIBBLE:([0-9.,;\s-]+)(?::([^\]:]+?))?(?::screen(\d+))?\]\s*$/i;

export function parseVisualPointingTags(responseText = '', { desktopBounds = null } = {}) {
  const raw = String(responseText ?? '');

  const rectMatch = RECT_TAG_REGEX.exec(raw);
  if (rectMatch) {
    const spokenText = raw.slice(0, rectMatch.index).trim();
    const x = Number(rectMatch[1]);
    const y = Number(rectMatch[2]);
    const width = Number(rectMatch[3]);
    const height = Number(rectMatch[4]);
    const elementLabel = rectMatch[5] ? rectMatch[5].trim() : null;
    const screenNumber = rectMatch[6] ? Number.parseInt(rectMatch[6], 10) : null;
    const visualOverlay = normalizeVisualGuidanceOverlay(
      {
        kind: 'rectangle',
        rect: { x, y, width, height },
        caption: elementLabel,
      },
      desktopBounds,
    );
    return {
      spokenText,
      tagKind: 'rect',
      coordinate: {
        x: x + width / 2,
        y: y + height / 2,
      },
      elementLabel,
      screenNumber,
      visualOverlay,
    };
  }

  const scribbleMatch = SCRIBBLE_TAG_REGEX.exec(raw);
  if (scribbleMatch) {
    const spokenText = raw.slice(0, scribbleMatch.index).trim();
    const points = scribbleMatch[1]
      .split(';')
      .map(pair => pair.trim())
      .filter(Boolean)
      .map(pair => {
        const [px, py] = pair.split(',').map(v => Number(v.trim()));
        return Number.isFinite(px) && Number.isFinite(py) ? { x: px, y: py } : null;
      })
      .filter(Boolean);
    const elementLabel = scribbleMatch[2] ? scribbleMatch[2].trim() : null;
    const screenNumber = scribbleMatch[3] ? Number.parseInt(scribbleMatch[3], 10) : null;
    const visualOverlay = normalizeVisualGuidanceOverlay(
      {
        kind: 'scribble',
        points,
        caption: elementLabel,
      },
      desktopBounds,
    );
    return {
      spokenText,
      tagKind: 'scribble',
      coordinate: points[0] || null,
      elementLabel,
      screenNumber,
      visualOverlay,
    };
  }

  const pointMatch = POINT_TAG_REGEX.exec(raw);
  if (pointMatch) {
    const spokenText = raw.slice(0, pointMatch.index).trim();
    if (pointMatch[1] === undefined || pointMatch[2] === undefined) {
      return {
        spokenText,
        tagKind: 'point-none',
        coordinate: null,
        elementLabel: null,
        screenNumber: null,
        visualOverlay: null,
      };
    }
    const rawPt = { x: Number(pointMatch[1]), y: Number(pointMatch[2]) };
    const pt = desktopBounds ? clampPointToBounds(rawPt, desktopBounds) : rawPt;
    const elementLabel = pointMatch[3] ? pointMatch[3].trim() : null;
    const screenNumber = pointMatch[4] ? Number.parseInt(pointMatch[4], 10) : null;
    const visualOverlay = normalizeVisualGuidanceOverlay(
      {
        kind: 'rectangle',
        rect: { x: pt.x - 18, y: pt.y - 18, width: 36, height: 36 },
        caption: elementLabel || 'Point Target',
      },
      desktopBounds,
    );
    return {
      spokenText,
      tagKind: 'point',
      coordinate: pt,
      elementLabel,
      screenNumber,
      visualOverlay,
    };
  }

  return {
    spokenText: raw,
    tagKind: null,
    coordinate: null,
    elementLabel: null,
    screenNumber: null,
    visualOverlay: null,
  };
}

// ============================================================================
// Roamies Hand-Drawn Catmull-Rom Screen Ink & Stepped HUD Geometry (ink.js)
// ============================================================================

export const ROAMIES_INK_TONES = Object.freeze({
  gold: '#E5B159',
  teal: '#78FFE2',
  amber: '#FFCF5C',
  coral: '#FF8A7A',
  lilac: '#B9A4FF',
  sky: '#7CC8FF',
  lime: '#B6F36B',
  red: '#FF6B6B',
});

function pointTuple(p) {
  if (Array.isArray(p)) return [Number(p[0]) || 0, Number(p[1]) || 0];
  return [Number(p?.x) || 0, Number(p?.y) || 0];
}

function pointDistance(a, b) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function densifyInkPolyline(points = [], step = 2) {
  if (!Array.isArray(points) || points.length === 0) return [];
  const tuples = points.map(pointTuple);
  if (tuples.length === 1) return [{ x: tuples[0][0], y: tuples[0][1] }];
  const safeStep = Math.max(0.5, Number(step) || 2);
  const raw = [];
  for (let i = 1; i < tuples.length; i += 1) {
    const prev = tuples[i - 1];
    const curr = tuples[i];
    const segments = Math.max(1, Math.ceil(pointDistance(prev, curr) / safeStep));
    for (let k = 0; k < segments; k += 1) {
      const u = k / segments;
      raw.push([prev[0] + (curr[0] - prev[0]) * u, prev[1] + (curr[1] - prev[1]) * u]);
    }
  }
  raw.push(tuples.at(-1));
  return raw
    .filter((pt, idx) => idx === 0 || pointDistance(pt, raw[idx - 1]) > 0.3)
    .map(([x, y]) => ({ x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) }));
}

export function catmullRomSpline(
  points = [],
  { closed = false, samplesPerSegment = 10 } = {},
) {
  if (!Array.isArray(points) || points.length < 2) {
    return (Array.isArray(points) ? points : []).map(p => {
      const [x, y] = pointTuple(p);
      return { x, y };
    });
  }
  const pts = points.map(pointTuple);
  const samples = Math.max(2, Math.min(32, Math.floor(Number(samplesPerSegment) || 10)));
  const control = closed
    ? [pts.at(-1), ...pts, pts[0], pts[1]]
    : [pts[0], ...pts, pts.at(-1)];

  const out = [];
  for (let i = 1; i < control.length - 2; i += 1) {
    const [p0, p1, p2, p3] = [control[i - 1], control[i], control[i + 1], control[i + 2]];
    for (let k = 0; k < samples; k += 1) {
      const t = k / samples;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 * (
          2 * p1[0]
          + (-p0[0] + p2[0]) * t
          + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
          + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
        );
      const y =
        0.5 * (
          2 * p1[1]
          + (-p0[1] + p2[1]) * t
          + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
          + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
        );
      out.push({ x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) });
    }
  }
  if (closed && out.length > 0) {
    out.push({ ...out[0] });
  } else {
    const last = pts.at(-1);
    out.push({ x: Number(last[0].toFixed(2)), y: Number(last[1].toFixed(2)) });
  }
  return out;
}

export function steppedPixelFrame(x, y, width, height, corner = 8) {
  const c = Math.max(2, Number(corner) || 8);
  const s = c / 2;
  const vertices = [
    [x + c, y], [x + width - c, y], [x + width - c, y + s], [x + width - s, y + s], [x + width - s, y + c],
    [x + width, y + c], [x + width, y + height - c], [x + width - s, y + height - c], [x + width - s, y + height - s], [x + width - c, y + height - s],
    [x + width - c, y + height], [x + c, y + height], [x + c, y + height - s], [x + s, y + height - s], [x + s, y + height - c],
    [x, y + height - c], [x, y + c], [x + s, y + c], [x + s, y + s], [x + c, y + s], [x + c, y],
  ];
  return vertices.map(([vx, vy]) => ({ x: vx, y: vy }));
}

function escapeXml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function renderHandDrawnInkSvg({
  strokes = [],
  bounds = { x: 0, y: 0, width: 1280, height: 800 },
  caption = '',
} = {}) {
  const b = normalizeRect(bounds);
  const w = Math.max(320, b.width);
  const h = Math.max(200, b.height);
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.x} ${b.y} ${w} ${h}" role="img" aria-label="QB.ai Hand-Drawn Screen Ink Walkthrough">`,
    `<rect x="${b.x}" y="${b.y}" width="${w}" height="${h}" rx="14" fill="#021531" stroke="#2D4F7C" stroke-width="2"/>`,
  ];

  for (const stroke of Array.isArray(strokes) ? strokes : []) {
    const color = escapeXml(ROAMIES_INK_TONES[stroke?.tone] || stroke?.accentHex || ROAMIES_INK_TONES.teal);
    const rawPts = Array.isArray(stroke?.points) ? stroke.points : [];
    if (rawPts.length < 2) continue;
    const smooth = catmullRomSpline(rawPts, {
      closed: Boolean(stroke?.closed),
      samplesPerSegment: 8,
    });
    const d = smooth
      .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt.x} ${pt.y}`)
      .join(' ');
    parts.push(
      `<g data-ink-stroke="true">`,
      `<path d="${d}" fill="none" stroke="#001024" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>`,
      `<path d="${d}" fill="none" stroke="${color}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>`,
      `</g>`,
    );
  }

  const cleanCaption = String(caption || '').trim();
  if (cleanCaption) {
    const framePts = steppedPixelFrame(b.x + 20, b.y + h - 62, Math.min(w - 40, 560), 42, 8);
    const frameD = framePts.map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${pt.x} ${pt.y}`).join(' ');
    parts.push(
      `<g data-ink-caption="true">`,
      `<path d="${frameD}" fill="#051B3D" fill-opacity="0.95" stroke="#78FFE2" stroke-width="1.8"/>`,
      `<text x="${b.x + 34}" y="${b.y + h - 36}" fill="#E6FFFA" font-family="ui-monospace, monospace" font-size="13" font-weight="600">${escapeXml(cleanCaption.slice(0, 72))}</text>`,
      `</g>`,
    );
  }

  parts.push('</svg>');
  return parts.join('');
}

// ============================================================================
// OpenClicky Generation-Safe Response Overlay Auto-Hide Timer Policy
// Ported from cursor-buddy/ResponseOverlayAutoHidePolicy.swift
// ============================================================================

export class ResponseOverlayAutoHidePolicy {
  static defaultHoldSeconds = 6;

  constructor() {
    this.generation = 0;
    this.scheduledHideAt = null;
  }

  cancel() {
    this.generation += 1;
    this.scheduledHideAt = null;
  }

  schedule(nowSeconds, holdSeconds = ResponseOverlayAutoHidePolicy.defaultHoldSeconds) {
    this.cancel();
    const activeGen = this.generation;
    this.scheduledHideAt = Number(nowSeconds) + Math.max(0, Number(holdSeconds) || 0);
    return activeGen;
  }

  isCurrent(candidateGeneration) {
    return candidateGeneration === this.generation && this.scheduledHideAt !== null;
  }

  shouldHide(nowSeconds, candidateGeneration) {
    if (!this.isCurrent(candidateGeneration)) return false;
    return Number(nowSeconds) >= this.scheduledHideAt;
  }
}

// ============================================================================
// Roamies 4 AM Day-Turnover Morning Briefing & Loopback VoiceStudio Contract
// Ported from showcase/tauri/sidecar/brief.mjs + VoiceStudio.updated.json
// ============================================================================

export const DAY_STARTS_HOUR = 4;

export function briefDay(nowMs = Date.now()) {
  const shifted = new Date(Number(nowMs) - DAY_STARTS_HOUR * 3_600_000);
  const year = shifted.getFullYear();
  const month = String(shifted.getMonth() + 1).padStart(2, '0');
  const day = String(shifted.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildMorningBriefingDirective({
  enabled = true,
  lastBriefDay = '',
  byVoice = true,
  nowMs = Date.now(),
  operatorName = 'C0ACH M3TA',
  entityTree = 'th3-m3ta-way',
  commitments = [],
} = {}) {
  if (!enabled || !byVoice) return null;
  const day = briefDay(nowMs);
  if (lastBriefDay === day) return null;

  const targetTree = entityTree === 'meta-lotus-group' ? 'meta-lotus-group' : 'th3-m3ta-way';
  const treeLabel = targetTree === 'meta-lotus-group' ? 'Meta Lotus Group' : 'Th3 M3ta Way';

  const safeCommitments = [];
  for (const item of Array.isArray(commitments) ? commitments : []) {
    const itemTree = item?.entityTree || targetTree;
    if (itemTree !== targetTree) continue;
    const label = String(item?.title || item?.action || '').trim();
    if (!label) continue;
    if (containsRestrictedWillowContent(label) || detectMixedWillowEntityTrees(label)) {
      continue;
    }
    safeCommitments.push(redactSensitiveText(label));
  }

  const commitmentSummary = safeCommitments.length
    ? `Open ${treeLabel} QB (:9700) staged commitments (${safeCommitments.length}): ${safeCommitments.slice(0, 4).join('; ')}.`
    : `No overdue ${treeLabel} QB (:9700) commitments are currently queued.`;

  const note = [
    `System directive for Qu3bii (QB), not spoken by ${operatorName}: this is ${operatorName}'s first voice turn of ${day} (${treeLabel} entity tree, 04:00 turnover).`,
    `Open with a grounded, concise morning briefing (~4-5 short sentences, no bulleted list): greet ${operatorName}, summarize today's ${treeLabel} focus (${commitmentSummary}), note any pending QBAS (:8765) L3+ Visual Tap items, and then answer ${operatorName}'s live directive directly.`,
  ].join(' ');

  return {
    day,
    entityTree: targetTree,
    includedCommitments: safeCommitments,
    note,
  };
}

export function buildLocalVoiceStudioRequest({
  input,
  voice = 'default',
  model = 'tts-1',
  responseFormat = 'wav',
  baseUrl = 'http://127.0.0.1:8091',
} = {}) {
  const rawUrl = String(baseUrl || '').trim().replace(/\/+$/, '');
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    const err = new Error(`Invalid VoiceStudio baseUrl "${rawUrl}".`);
    err.code = 'VOICESTUDIO_INVALID_URL';
    throw err;
  }
  if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1') {
    const err = new Error(
      `VoiceStudio speech endpoint must use http://127.0.0.1 loopback (got "${rawUrl}").`,
    );
    err.code = 'VOICESTUDIO_NON_LOOPBACK_FORBIDDEN';
    throw err;
  }
  const cleanText = redactSensitiveText(
    stripTrailingVisualGuidanceTagFragment(String(input || '').trim()),
  );
  if (!cleanText) {
    const err = new Error('VoiceStudio speech synthesis requires non-empty input text.');
    err.code = 'VOICESTUDIO_EMPTY_INPUT';
    throw err;
  }
  return {
    method: 'POST',
    url: `${rawUrl}/v1/audio/speech`,
    followRedirects: false,
    timeoutMs: 30_000,
    zeroPayg: true,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'audio/wav',
    },
    body: {
      model,
      input: cleanText,
      voice,
      response_format: responseFormat,
    },
  };
}
