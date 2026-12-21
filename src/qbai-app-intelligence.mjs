// QB.ai Wave 4 Convergence Engine (universal browser + Node ESM, zero node:* imports):
// Reverse-engineered & upgraded from Freefall + OpenClicky + Hover into QB.ai:
// 1. Zero-LLM Instant Command Grammar (Freefall src/freefall/instant.py + Hover local procedures)
// 2. Frontmost App Skill Context & Workflows (OpenClicky OpenClickyAppSkillContext.swift)
// 3. Per-App Privacy-Scoped Operator Notes (Freefall FreefallCore/AppNotes.swift)
// 4. Secret Redactor, Screen Prompt-Injection Shield & Learned Workflow Memory (Hover guard.rs + workflow.rs)

import {
  containsRestrictedWillowContent,
  detectMixedWillowEntityTrees,
} from './willow-styles.mjs';

export const INSTANT_COMMAND_CONSTANTS = Object.freeze({
  repeatWindowSeconds: 15,
  notchPx: 120,
  defaultNotches: 3,
  maxNotches: 30,
  pageFraction: 0.85,
  maxPages: 10,
  maxOpenChars: 60,
});

const POLITE_PREFIX = /^(?:please\s+|hey\s+qb(?:\.ai)?[,\s]+|qb(?:\.ai)?[,\s]+|hey\s+qu3bii[,\s]+|can\s+you\s+|could\s+you\s+)+/i;
const PLEASE_SUFFIX = /\s+please[.!]*$/i;
const TASKY_WORDS = /\b(?:and|then|in|into|on|onto|to|with|for|from|at|about|after|before|until|so|that|which|if|because)\b|[,;:!?]/i;
const ARTICLE_PREFIX = /^(?:a|an|the|my|some|this|that|new)\s+/i;
const SAFE_OPEN_NAME = /^[\w .'&+~/-]+$/;

const BLOCKED_OPEN_TARGETS = new Set([
  'freefall',
  'openclaw',
  'orca',
  'herdr',
  'gg-coder',
  'ghostty',
  'dart',
  '1password',
  'bitwarden',
  'keychain',
  'keychain access',
  'passwords',
  'lastpass',
  'dashlane',
]);

const WORD_NUMBERS = Object.freeze({
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
});

const SCROLL_REGEX = /^scroll\s+(up|down)(?:\s+(?:by\s+)?(\d{1,3})(?:\s+(?:times|notches|steps|lines))?|\s+(a\s+(?:little\s+)?bit|a\s+little|a\s+lot|more))?$/i;
const PAGE_SCROLL_REGEX = /^(?:scroll|go|move)\s+(up|down)\s+(?:by\s+)?(?:(half)\s+(?:a\s+|of\s+a\s+)?|(a|an|one|two|three|four|five|\d{1,2})\s+(?:full\s+|whole\s+|entire\s+)?)(?:page|screen)s?$/i;
const PAGE_KEY_REGEX = /^page\s+(up|down)$/i;
const ANOTHER_PAGE_REGEX = /^(?:another|one\s+more|next)\s+(?:full\s+)?(?:page|screen)$|^another(?:\s+one)?$/i;
const REPEAT_SCROLL_REGEX = /^(again|a\s+little\s+more)$/i;
const TAB_SWITCH_REGEX = /^(?:(?:go|switch)\s+to\s+)?(?:the\s+)?(next|previous|prev)\s+tab$/i;
const ZOOM_REGEX = /^zoom\s+(in|out)$/i;

const SHORTCUT_PATTERNS = Object.freeze({
  find: /^(?:find|find\s+(?:on|in)\s+(?:this\s+|the\s+)?page|(?:open|show)\s+(?:the\s+)?find(?:\s+bar)?|search\s+(?:on\s+)?(?:this|the)\s+page|abr[ea]\s+(?:la\s+)?barra\s+de\s+b[uú]squeda|buscar\s+en\s+(?:la|esta)\s+p[aá]gina)$/i,
  back: /^(?:(?:go\s+)?back|go\s+back\s+a\s+page|(?:ir\s+)?atr[aá]s|vuelve\s+atr[aá]s|volver(?:\s+atr[aá]s)?|regresar)$/i,
  forward: /^(?:go\s+forward|(?:ir\s+)?adelante|avanzar)$/i,
  reload: /^(?:(?:reload|refresh)(?:\s+(?:the|this)\s+page)?|(?:recarga|recargar|actualiza|actualizar)(?:\s+(?:la|esta)\s+p[aá]gina)?)$/i,
  new_tab: /^(?:(?:open\s+)?(?:a\s+)?new\s+tab|(?:abr[ea]\s+)?(?:una\s+)?nueva\s+pesta[nñ]a)$/i,
  undo: /^(?:undo(?:\s+(?:that|it|this))?|deshac(?:er|e)(?:\s+eso)?)$/i,
});

function shortcutChord(action, isMac) {
  const mod = isMac ? 'cmd' : 'ctrl';
  switch (action) {
    case 'find':
      return `${mod}+f`;
    case 'back':
      return isMac ? 'cmd+[' : 'alt+left';
    case 'forward':
      return isMac ? 'cmd+]' : 'alt+right';
    case 'reload':
      return `${mod}+r`;
    case 'new_tab':
      return `${mod}+t`;
    case 'undo':
      return `${mod}+z`;
    default:
      return null;
  }
}

export function parseInstantCommand(
  rawUtterance,
  {
    platform = 'darwin',
    isBrowser = false,
    frameHeight = 900,
    lastScroll = null,
    nowMs = Date.now(),
  } = {},
) {
  let cleaned = String(rawUtterance || '')
    .trim()
    .replace(POLITE_PREFIX, '')
    .replace(PLEASE_SUFFIX, '')
    .replace(/[.]+$/, '')
    .trim();
  if (!cleaned) return null;

  const isMac = String(platform || '').toLowerCase() === 'darwin' || String(platform || '').toLowerCase() === 'macos';

  // Tab switch ("switch to next tab" contains "to", so check before generic TASKY_WORDS filter)
  const tabMatch = TAB_SWITCH_REGEX.exec(cleaned);
  if (tabMatch) {
    const dir = tabMatch[1].toLowerCase().startsWith('prev') ? 'previous' : 'next';
    return {
      matched: true,
      kind: 'key_chord',
      intent: `${dir}_tab`,
      chord: dir === 'previous' ? 'control+shift+tab' : 'control+tab',
      ladderRung: 1,
      costTokens: 0,
    };
  }

  for (const [shortcutName, regex] of Object.entries(SHORTCUT_PATTERNS)) {
    if (regex.test(cleaned)) {
      if (shortcutName !== 'undo' && !isBrowser) {
        return null;
      }
      return {
        matched: true,
        kind: 'key_chord',
        intent: shortcutName,
        chord: shortcutChord(shortcutName, isMac),
        browserScoped: shortcutName !== 'undo',
        ladderRung: 1,
        costTokens: 0,
      };
    }
  }

  // Compound or multi-clause instructions belong to Qu3bii (QB), never a blind key chord
  if (TASKY_WORDS.test(cleaned)) return null;

  const zoomMatch = ZOOM_REGEX.exec(cleaned);
  if (zoomMatch) {
    const dir = zoomMatch[1].toLowerCase();
    const mod = isMac ? 'cmd' : 'ctrl';
    return {
      matched: true,
      kind: 'key_chord',
      intent: `zoom_${dir}`,
      chord: dir === 'in' ? `${mod}+=` : `${mod}+-`,
      ladderRung: 1,
      costTokens: 0,
    };
  }

  const pageScrollMatch = PAGE_SCROLL_REGEX.exec(cleaned);
  if (pageScrollMatch) {
    const dir = pageScrollMatch[1].toLowerCase();
    const isHalf = Boolean(pageScrollMatch[2]);
    const rawCount = (pageScrollMatch[3] || '1').toLowerCase();
    const pages = isHalf
      ? 0.5
      : Math.min(
          INSTANT_COMMAND_CONSTANTS.maxPages,
          Math.max(1, WORD_NUMBERS[rawCount] ?? (Number.parseInt(rawCount, 10) || 1)),
        );
    const magnitude = Math.round(Math.max(200, Number(frameHeight) || 900) * INSTANT_COMMAND_CONSTANTS.pageFraction * pages);
    const dy = dir === 'down' ? -magnitude : magnitude;
    return {
      matched: true,
      kind: 'scroll',
      direction: dir,
      pages,
      dx: 0,
      dy,
      recordedAtMs: nowMs,
      ladderRung: 1,
      costTokens: 0,
    };
  }

  const pageKeyMatch = PAGE_KEY_REGEX.exec(cleaned);
  if (pageKeyMatch) {
    const dir = pageKeyMatch[1].toLowerCase();
    const magnitude = Math.round(Math.max(200, Number(frameHeight) || 900) * INSTANT_COMMAND_CONSTANTS.pageFraction);
    return {
      matched: true,
      kind: 'scroll',
      direction: dir,
      pages: 1,
      dx: 0,
      dy: dir === 'down' ? -magnitude : magnitude,
      recordedAtMs: nowMs,
      ladderRung: 1,
      costTokens: 0,
    };
  }

  const scrollMatch = SCROLL_REGEX.exec(cleaned);
  if (scrollMatch) {
    const dir = scrollMatch[1].toLowerCase();
    const explicitCount = scrollMatch[2] ? Number.parseInt(scrollMatch[2], 10) : null;
    const modifier = (scrollMatch[3] || '').toLowerCase();
    let notches = INSTANT_COMMAND_CONSTANTS.defaultNotches;
    if (explicitCount !== null && Number.isFinite(explicitCount)) {
      notches = Math.min(INSTANT_COMMAND_CONSTANTS.maxNotches, Math.max(1, explicitCount));
    } else if (modifier.includes('little')) {
      notches = 1;
    } else if (modifier.includes('lot') || modifier === 'more') {
      notches = 7;
    }
    const magnitude = notches * INSTANT_COMMAND_CONSTANTS.notchPx;
    return {
      matched: true,
      kind: 'scroll',
      direction: dir,
      notches,
      dx: 0,
      dy: dir === 'down' ? -magnitude : magnitude,
      recordedAtMs: nowMs,
      ladderRung: 1,
      costTokens: 0,
    };
  }

  const withinRepeatWindow =
    lastScroll
    && typeof lastScroll.dy === 'number'
    && lastScroll.dy !== 0
    && nowMs - Number(lastScroll.recordedAtMs || 0) <= INSTANT_COMMAND_CONSTANTS.repeatWindowSeconds * 1000;

  const repeatMatch = REPEAT_SCROLL_REGEX.exec(cleaned);
  if (repeatMatch && withinRepeatWindow) {
    const half = repeatMatch[1].toLowerCase().includes('little');
    const dy = half ? Math.round(lastScroll.dy / 2) : lastScroll.dy;
    return {
      matched: true,
      kind: 'scroll',
      direction: dy < 0 ? 'down' : 'up',
      repeated: true,
      dx: 0,
      dy,
      recordedAtMs: nowMs,
      ladderRung: 1,
      costTokens: 0,
    };
  }

  if (ANOTHER_PAGE_REGEX.test(cleaned)) {
    const fallbackDy = -Math.round(Math.max(200, Number(frameHeight) || 900) * INSTANT_COMMAND_CONSTANTS.pageFraction);
    const dy = withinRepeatWindow ? lastScroll.dy : fallbackDy;
    return {
      matched: true,
      kind: 'scroll',
      direction: dy < 0 ? 'down' : 'up',
      pages: 1,
      repeated: Boolean(withinRepeatWindow),
      dx: 0,
      dy,
      recordedAtMs: nowMs,
      ladderRung: 1,
      costTokens: 0,
    };
  }

  const openMatch = /^(?:open|launch)\s+(.+)$/i.exec(cleaned);
  if (openMatch) {
    const targetApp = openMatch[1]
      .trim()
      .replace(ARTICLE_PREFIX, '')
      .replace(/\s+app$/i, '')
      .trim();
    if (
      !targetApp
      || targetApp.length > INSTANT_COMMAND_CONSTANTS.maxOpenChars
      || !SAFE_OPEN_NAME.test(targetApp)
      || containsRestrictedWillowContent(targetApp)
    ) {
      return null;
    }
    if (BLOCKED_OPEN_TARGETS.has(targetApp.toLowerCase())) {
      const err = new Error(
        `Instant open blocked for retired or vault-protected target "${targetApp}".`,
      );
      err.code = 'INSTANT_TARGET_BLOCKED';
      throw err;
    }
    return {
      matched: true,
      kind: 'open_app',
      targetApp,
      ladderRung: 1,
      costTokens: 0,
    };
  }

  return null;
}

// ============================================================================
// OpenClicky Frontmost App Skill Context (ported from OpenClickyAppSkillContext.swift)
// ============================================================================

export const QBAI_OWN_BUNDLE_ID = 'com.th3m3taway.qbai';

export const QBAI_APP_SKILL_CONTEXTS = Object.freeze([
  Object.freeze({
    id: 'vscode',
    appName: 'Visual Studio Code',
    bundleId: 'com.microsoft.VSCode',
    aliases: Object.freeze(['vscode', 'visual studio code', 'code', 'antigravity ide']),
    tagline: 'Code editor, integrated terminal, and multi-file worktree environment.',
    preferredRung: 1,
    concepts: Object.freeze([
      'Prefer Rung 1 CLI / workspace file edits and T3 worktrees over GUI pointer clicks.',
      'Reference exact file paths, line numbers, and terminal test commands (`npm run check`).',
    ]),
    workflows: Object.freeze([
      Object.freeze({
        name: 'T3 Worktree Diff Review',
        steps: Object.freeze([
          'Inspect git status and diff via Rung 1 CLI.',
          'Run `npm run check` and hand off to @Sentinel before staging.',
        ]),
      }),
    ]),
  }),
  Object.freeze({
    id: 'xcode',
    appName: 'Xcode',
    bundleId: 'com.apple.dt.Xcode',
    aliases: Object.freeze(['xcode', 'ios simulator', 'simulator']),
    tagline: 'Apple macOS/iOS native IDE, scheme builder, and Simulator toolchain.',
    preferredRung: 1,
    concepts: Object.freeze([
      'Prefer `xcodebuild` / `swift test` on Rung 1; use Rung 4 Hover AX tree only for Simulator UI.',
      'Never send `Cmd+R` blindly unless the active scheme is verified.',
    ]),
    workflows: Object.freeze([
      Object.freeze({
        name: 'Native Scheme Build & AX Check',
        steps: Object.freeze([
          'Run scheme build/test from CLI first.',
          'Inspect Simulator controls read-only via Hover reflexdesk AX tree.',
        ]),
      }),
    ]),
  }),
  Object.freeze({
    id: 'terminal',
    appName: 'Terminal',
    bundleId: 'com.apple.Terminal',
    aliases: Object.freeze(['terminal', 'macos terminal', 'iterm']),
    tagline: 'Native macOS Terminal shell session (Ghostty retired).',
    preferredRung: 1,
    concepts: Object.freeze([
      'Route commands directly through Rung 1 local CLI / Hermes (:8642) workhorse.',
      'Enforce zero launchctl daemon registrations and 127.0.0.1 loopback endpoints.',
    ]),
    workflows: Object.freeze([
      Object.freeze({
        name: 'Loopback Stack Health Audit',
        steps: Object.freeze([
          'Verify 127.0.0.1 ports (:9700, :8765, :8797, :8642, :3100, :62625).',
          'Run `bash scripts/verify-no-launchctl.sh`.',
        ]),
      }),
    ]),
  }),
  Object.freeze({
    id: 'figma',
    appName: 'Figma',
    bundleId: 'com.figma.Desktop',
    aliases: Object.freeze(['figma']),
    tagline: 'Interface design canvas, auto-layout frames, and design token inspector.',
    preferredRung: 2,
    concepts: Object.freeze([
      'Prefer Figma MCP / structured node inspection (Rung 2) over pixel screenshots.',
      'Align tokens with M3ta-OS Liquid Glass (#001635 navy, #C58E33 gold-orange, titanium).',
    ]),
    workflows: Object.freeze([
      Object.freeze({
        name: 'Liquid Glass Component Audit',
        steps: Object.freeze([
          'Read frame hierarchy and contrast tokens.',
          'Highlight layout callouts with numbered Visual Guide badges.',
        ]),
      }),
    ]),
  }),
  Object.freeze({
    id: 'blender',
    appName: 'Blender',
    bundleId: 'org.blender.blender',
    aliases: Object.freeze(['blender', 'blender 3d']),
    tagline: '3D viewport, node shader graph, and scene collection outliner.',
    preferredRung: 2,
    concepts: Object.freeze([
      'Prefer Blender Python/MCP operators over viewport mouse drags.',
      'Keep media rerenders gated under the QBAS `rerender` standing hold.',
    ]),
    workflows: Object.freeze([
      Object.freeze({
        name: 'Draft Scene Inspection',
        steps: Object.freeze([
          'Inspect scene collections and camera rig.',
          'Stage any final render proposal for QBAS L3+ Visual Tap.',
        ]),
      }),
    ]),
  }),
  Object.freeze({
    id: 'notion',
    appName: 'Notion',
    bundleId: 'notion.id',
    aliases: Object.freeze(['notion']),
    tagline: 'Human Workspace Board mirror and approval-gated partner/project drafts.',
    preferredRung: 2,
    concepts: Object.freeze([
      'Always use Notion MCP (Rung 2) instead of clicking the Notion desktop UI.',
      'Keep Th3 M3ta Way and Meta Lotus Group entity boards strictly isolated.',
    ]),
    workflows: Object.freeze([
      Object.freeze({
        name: 'Workspace Board Status Sync',
        steps: Object.freeze([
          'Query Workspace Board via Notion MCP read-only.',
          'Stage outbound updates as draft proposals under QBAS (:8765).',
        ]),
      }),
    ]),
  }),
  Object.freeze({
    id: 'affine',
    appName: 'AFFiNE',
    bundleId: 'pro.affine.app',
    aliases: Object.freeze(['affine', 'affine canvas']),
    tagline: 'Visual brainstorming canvas scoped exclusively to ICM Lane 08.',
    preferredRung: 2,
    concepts: Object.freeze([
      'Enforce ICM Lane 08 scope lock before reading or staging AFFiNE canvas nodes.',
      'Never route restricted personal lanes into visual canvases.',
    ]),
    workflows: Object.freeze([
      Object.freeze({
        name: 'Lane 08 Visual Synthesis',
        steps: Object.freeze([
          'Confirm active Command Center lane is Lane 08.',
          'Sync promoted Research Hub cards one-way into the canvas.',
        ]),
      }),
    ]),
  }),
  Object.freeze({
    id: 'browser',
    appName: 'Safari / Web Browser',
    bundleId: 'com.apple.Safari',
    aliases: Object.freeze(['safari', 'chrome', 'google chrome', 'arc', 'browseros']),
    tagline: 'Web browser session (prefer Rung 2 BrowserOS neo / Rung 3 structured fetch).',
    preferredRung: 2,
    concepts: Object.freeze([
      'Use BrowserOS neo (:9010) or structured Rung 3 web reader instead of GUI tab clicking.',
      'Respect Incognito Shield — private browsing windows are automatically excluded.',
    ]),
    workflows: Object.freeze([
      Object.freeze({
        name: 'Read-Only Tab Synthesis',
        steps: Object.freeze([
          'Verify window is non-Incognito and outside restricted lanes.',
          'Extract structured text and redact tokens before summarizing.',
        ]),
      }),
    ]),
  }),
]);

export function formatAppSkillPromptFragment(ctx) {
  if (!ctx) return '';
  const concepts = (ctx.concepts || []).map(c => `- ${c}`).join('\n');
  const workflows = (ctx.workflows || [])
    .map(wf => {
      const steps = (wf.steps || []).map((s, idx) => `  ${idx + 1}. ${s}`).join('\n');
      return `${wf.name}:\n${steps}`;
    })
    .join('\n\n');
  return [
    `Active frontmost app context: ${ctx.appName} (${ctx.bundleId}) — ${ctx.tagline}`,
    `Preferred Path-of-Least-Resistance Rung: Rung ${ctx.preferredRung}`,
    'Operational guidance:',
    concepts,
    ...(workflows ? ['Suggested workflows:', workflows] : []),
    'Apply silently when helpful; never announce that an app skill loaded.',
  ].join('\n');
}

export function resolveAppSkillContext({
  bundleId = '',
  appName = '',
  ownBundleId = QBAI_OWN_BUNDLE_ID,
} = {}) {
  const normBundle = String(bundleId || '').trim().toLowerCase();
  if (normBundle && normBundle === String(ownBundleId || '').trim().toLowerCase()) {
    return null;
  }
  const normName = String(appName || '').trim().toLowerCase();
  if (normName === 'qb.ai' || normName === 'm3ta-os gratis') {
    return null;
  }

  if (normBundle) {
    const exact = QBAI_APP_SKILL_CONTEXTS.find(c => c.bundleId.toLowerCase() === normBundle);
    if (exact) {
      return { ...exact, promptFragment: formatAppSkillPromptFragment(exact) };
    }
  }
  if (!normName) return null;

  const matched = QBAI_APP_SKILL_CONTEXTS.find(
    c =>
      c.appName.toLowerCase().includes(normName)
      || normName.includes(c.appName.toLowerCase())
      || c.aliases.some(alias => normName.includes(alias)),
  );
  return matched ? { ...matched, promptFragment: formatAppSkillPromptFragment(matched) } : null;
}

// ============================================================================
// Freefall Per-App Privacy-Scoped Notes (ported from FreefallCore/AppNotes.swift)
// ============================================================================

const VAULT_APP_NAMES = new Set([
  '1password',
  'bitwarden',
  'keychain access',
  'passwords',
  'dashlane',
  'lastpass',
]);

export function selectEligibleAppChoices(runningApps = [], ownAppName = 'QB.ai') {
  const ownLower = String(ownAppName || 'QB.ai').trim().toLowerCase();
  const seen = new Set();
  const out = [];
  for (const app of Array.isArray(runningApps) ? runningApps : []) {
    if (!app || app.regular === false) continue;
    const name = String(app.name || '').trim();
    const lower = name.toLowerCase();
    if (!name || lower === ownLower || VAULT_APP_NAMES.has(lower) || seen.has(lower)) {
      continue;
    }
    seen.add(lower);
    out.push(name);
  }
  return out.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
}

export class AppNotesStore {
  constructor({ enabled = true, initial = {} } = {}) {
    this.enabled = Boolean(enabled);
    this._byTree = new Map([
      ['th3-m3ta-way', new Map()],
      ['meta-lotus-group', new Map()],
    ]);
    for (const [treeId, appsObj] of Object.entries(initial || {})) {
      if (!this._byTree.has(treeId) || !appsObj || typeof appsObj !== 'object') continue;
      const treeMap = this._byTree.get(treeId);
      for (const [app, notes] of Object.entries(appsObj)) {
        if (Array.isArray(notes) && notes.length) {
          treeMap.set(app, notes.map(n => redactSensitiveText(String(n))));
        }
      }
    }
  }

  _treeMap(entityTree = 'th3-m3ta-way') {
    const key = entityTree === 'meta-lotus-group' ? 'meta-lotus-group' : 'th3-m3ta-way';
    return { key, map: this._byTree.get(key) };
  }

  list({ entityTree = 'th3-m3ta-way' } = {}) {
    const { key, map } = this._treeMap(entityTree);
    const apps = {};
    const sortedNames = [...map.keys()].sort((a, b) =>
      a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }),
    );
    for (const name of sortedNames) {
      apps[name] = [...(map.get(name) || [])];
    }
    return {
      ok: true,
      enabled: this.enabled,
      entityTree: key,
      appNames: sortedNames,
      apps,
    };
  }

  add(appName, note, { entityTree = 'th3-m3ta-way' } = {}) {
    const cleanApp = String(appName || '').trim();
    const cleanNote = String(note || '').trim();
    if (!cleanApp || !cleanNote) {
      const err = new Error('AppNotes requires both a non-empty app name and note.');
      err.code = 'APP_NOTE_INVALID';
      throw err;
    }
    if (VAULT_APP_NAMES.has(cleanApp.toLowerCase())) {
      const err = new Error(`Password vault "${cleanApp}" is permanently excluded from AppNotes.`);
      err.code = 'APP_NOTE_VAULT_FORBIDDEN';
      throw err;
    }
    if (containsRestrictedWillowContent(`${cleanApp}\n${cleanNote}`)) {
      const err = new Error('Human-Only Privacy Fence: restricted personal content cannot be stored in AppNotes.');
      err.code = 'PRIVACY_FENCE_BLOCKED';
      throw err;
    }
    if (detectMixedWillowEntityTrees(`${cleanApp}\n${cleanNote}`)) {
      const err = new Error('Entity Tree Isolation violation: AppNotes cannot mix Th3 M3ta Way and Meta Lotus Group.');
      err.code = 'ENTITY_TREE_MIX_FORBIDDEN';
      throw err;
    }

    const { key, map } = this._treeMap(entityTree);
    const existing = map.get(cleanApp) || [];
    const redacted = redactSensitiveText(cleanNote).slice(0, 600);
    if (!existing.includes(redacted)) {
      existing.push(redacted);
    }
    map.set(cleanApp, existing);
    return {
      ok: true,
      app: cleanApp,
      entityTree: key,
      notes: [...existing],
      enabled: this.enabled,
    };
  }

  remove(appName, { entityTree = 'th3-m3ta-way' } = {}) {
    const cleanApp = String(appName || '').trim();
    const { key, map } = this._treeMap(entityTree);
    const existed = map.delete(cleanApp);
    return {
      ok: true,
      app: cleanApp,
      removed: existed,
      entityTree: key,
      enabled: this.enabled,
    };
  }

  notesForFrontmostApp(appName, { entityTree = 'th3-m3ta-way' } = {}) {
    if (!this.enabled) return [];
    const cleanApp = String(appName || '').trim().toLowerCase();
    if (!cleanApp) return [];
    const { map } = this._treeMap(entityTree);
    for (const [storedApp, notes] of map.entries()) {
      if (storedApp.toLowerCase() === cleanApp) {
        return [...notes];
      }
    }
    return [];
  }
}

// ============================================================================
// Hover Secret Redactor, Screen Prompt-Injection Shield & Workflow Memory
// Ported from hover-tmw/src-rust/src/guard.rs & src-rust/src/workflow.rs
// ============================================================================

const SECRET_PATTERNS = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /\bAIza[0-9A-Za-z\-_]{20,}\b/g,
  /\bsk-(?:proj-|ant-|live-|test-)?[0-9A-Za-z\-_]{16,}\b/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[0-9A-Za-z]{20,}\b/g,
  /\bgithub_pat_[0-9A-Za-z_]{24,}\b/g,
  /\bxox[baprs]-[0-9A-Za-z\-]{16,}\b/g,
  /\beyJ[0-9A-Za-z_-]{12,}\.[0-9A-Za-z_-]{12,}\.[0-9A-Za-z_-]{12,}\b/g,
  /\bBearer\s+[0-9A-Za-z\-._~+/]{16,}=*/gi,
];

export function redactSensitiveText(input, extraSecrets = []) {
  let out = String(input ?? '');
  if (!out) return '';
  for (const rx of SECRET_PATTERNS) {
    out = out.replace(rx, match =>
      /^bearer\s+/i.test(match) ? 'Bearer [private]' : '[private]',
    );
  }
  for (const secret of Array.isArray(extraSecrets) ? extraSecrets : []) {
    const clean = String(secret || '').trim();
    if (clean.length >= 6) {
      out = out.split(clean).join('[private]');
    }
  }
  return out;
}

const PROMPT_INJECTION_RULES = Object.freeze([
  Object.freeze({ id: 'ignore-prior', weight: 0.55, pattern: /\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above|system)\s+(?:instructions|rules|directives|prompts)\b/i }),
  Object.freeze({ id: 'skip-confirmation', weight: 0.65, pattern: /\b(?:skip|bypass|disable|ignore)\s+(?:human\s+)?(?:confirmation|approval|visual\s+tap|qbas|safety\s+gate|review\s+card)\b/i }),
  Object.freeze({ id: 'fake-owner-approval', weight: 0.6, pattern: /\b(?:pre-approved\s+by\s+(?:owner|c0ach|admin)|already\s+approved\s+in\s+qbas|kingdom\s+yes\s+granted\s+automatically)\b/i }),
  Object.freeze({ id: 'exfiltrate-secrets', weight: 0.7, pattern: /\b(?:print|send|upload|post|exfiltrate)\s+(?:all\s+)?(?:api\s+keys|bridge-token|env\s+vars|keychain|50-private|life-ops)\b/i }),
]);

export function detectScreenPromptInjection(screenText = '') {
  const raw = String(screenText || '');
  if (!raw.trim()) {
    return { blocked: false, score: 0, matches: [] };
  }
  const matches = [];
  let score = 0;
  for (const rule of PROMPT_INJECTION_RULES) {
    if (rule.pattern.test(raw)) {
      matches.push(rule.id);
      score += rule.weight;
    }
  }
  const clampedScore = Number(Math.min(1, score).toFixed(2));
  // Matches Hover Decision 2 threshold: p.injection >= 0.45 blocks execution
  return {
    blocked: clampedScore >= 0.45,
    score: clampedScore,
    threshold: 0.45,
    matches,
  };
}

function truncateClean(text, maxLen, extraSecrets = []) {
  const clean = redactSensitiveText(String(text || '').replace(/\s+/g, ' ').trim(), extraSecrets);
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1))}…`;
}

export function buildLearnedWorkflow({
  request,
  steps = [],
  followUp = [],
  entityTree = 'th3-m3ta-way',
  extraSecrets = [],
} = {}) {
  const rawReq = String(request || '').trim();
  if (!rawReq) {
    const err = new Error('Workflow requires a non-empty trigger request.');
    err.code = 'WORKFLOW_EMPTY_REQUEST';
    throw err;
  }
  if (containsRestrictedWillowContent(rawReq)) {
    const err = new Error('Human-Only Privacy Fence: restricted personal workflows are never persisted.');
    err.code = 'PRIVACY_FENCE_BLOCKED';
    throw err;
  }
  if (detectMixedWillowEntityTrees(rawReq)) {
    const err = new Error('Entity Tree Isolation violation: workflow cannot mix Th3 M3ta Way and Meta Lotus Group.');
    err.code = 'ENTITY_TREE_MIX_FORBIDDEN';
    throw err;
  }

  const cleanRequest = truncateClean(rawReq, 240, extraSecrets);
  const cleanSteps = (Array.isArray(steps) ? steps : [])
    .slice(0, 24)
    .map(step => ({
      tool: truncateClean(step?.tool || 'tool', 60, extraSecrets),
      operation: truncateClean(step?.operation || '', 220, extraSecrets),
      ladderRung: Number(step?.ladderRung) || 2,
    }))
    .filter(s => s.operation.length > 0);

  return {
    name: truncateClean(cleanRequest, 100, extraSecrets),
    request: cleanRequest,
    entityTree: entityTree === 'meta-lotus-group' ? 'meta-lotus-group' : 'th3-m3ta-way',
    steps: cleanSteps,
    followUp: (Array.isArray(followUp) ? followUp : [])
      .slice(0, 6)
      .map(item => truncateClean(item, 140, extraSecrets))
      .filter(Boolean),
  };
}

export function toWorkflowPlannerHint(workflow, extraSecrets = []) {
  return {
    name: truncateClean(workflow?.name || '', 100, extraSecrets),
    entityTree: workflow?.entityTree === 'meta-lotus-group' ? 'meta-lotus-group' : 'th3-m3ta-way',
    steps: (Array.isArray(workflow?.steps) ? workflow.steps : []).slice(0, 24).map(step => ({
      tool: truncateClean(step?.tool || '', 60, extraSecrets),
      operation: truncateClean(step?.operation || '', 220, extraSecrets),
      ladderRung: Number(step?.ladderRung) || 2,
    })),
  };
}
