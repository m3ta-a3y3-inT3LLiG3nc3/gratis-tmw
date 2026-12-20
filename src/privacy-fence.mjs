import { realpath } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export const RESTRICTED_VAULT_SEGMENTS = Object.freeze([
  'life-ops',
  '00-Inbox',
  '01-Inbox',
  '12-Personal-Command',
  '50-Private',
  '50-Records/Daily',
  '60-Archive',
]);

export const RESTRICTED_MARKERS = Object.freeze([
  'private',
  'family',
  'spiritual',
  'human-only',
  'life-ops',
  'verbatim: true',
]);

export const CANONICAL_ENTITY_TREES = Object.freeze([
  'th3-m3ta-way',
  'meta-lotus-group',
]);

const CLASSIFICATION_KEYS = new Set([
  'sensitivity',
  'lane',
  'tags',
  'tag',
  'category',
  'categories',
  'classification',
  'visibility',
  'zone',
  'markers',
]);

const ENTITY_TREE_KEYS = new Set([
  'entitytree',
  'entity_tree',
  'entity-tree',
  'tree',
  'trees',
  'scope',
  'thread',
  'threadscope',
  'thread_scope',
]);

const PATH_METADATA_KEYS = new Set([
  'path',
  'filepath',
  'file_path',
  'file',
  'sourcepath',
  'source_path',
  'targetpath',
  'target_path',
  'uri',
  'url',
]);

const VAULT_SEGMENT_PATTERNS = [
  { segment: 'life-ops', regex: /(?:^|[\\/])life[-_]ops(?:[\\/]|$)/i },
  { segment: '00-Inbox', regex: /(?:^|[\\/])00-Inbox(?:[\\/]|$)/i },
  { segment: '01-Inbox', regex: /(?:^|[\\/])01-Inbox(?:[\\/]|$)/i },
  { segment: '12-Personal-Command', regex: /(?:^|[\\/])12-Personal-Command(?:[\\/]|$)/i },
  { segment: '50-Private', regex: /(?:^|[\\/])50-Private(?:[\\/]|$)/i },
  { segment: '50-Records/Daily', regex: /(?:^|[\\/])50-Records[\\/]+Daily(?:[\\/]|$)/i },
  { segment: '60-Archive', regex: /(?:^|[\\/])60-Archive(?:[\\/]|$)/i },
];

const TEXT_VAULT_REFERENCE_RE =
  /(?:^|[\s"'`([<:/\\])(life-ops|00-Inbox|01-Inbox|12-Personal-Command|50-Private|50-Records[\\/]+Daily|60-Archive)(?=$|[\s"'`)\]}>:/\\.,;!?])/gi;

const HASHTAG_MARKER_RE =
  /(?:^|[\s([{"'`,;:])#(private|family|spiritual|human-only|human_only|life-ops|life_ops)(?=$|[\s)\]}"'`,.;:!?])/gi;

const BRACKET_MARKER_RE =
  /\[\s*(private|family|spiritual|human-only|human_only|life-ops|life_ops)\s*\](?!\s*\()/gi;

const INLINE_VERBATIM_RE =
  /(?:^|[\s,{["'`])["']?verbatim["']?\s*:\s*["']?true["']?(?=$|[\s,}\]"'`;.])/gi;

const INLINE_HUMAN_ONLY_RE =
  /(?:^|[\s,{["'`])["']?(?:human_only|human-only)["']?\s*:\s*["']?true["']?(?=$|[\s,}\]"'`;.])/gi;

const INLINE_SENSITIVITY_RE =
  /(?:^|[\s,{["'`])["']?(?:sensitivity|lane)["']?\s*:\s*["']?(private|family|spiritual|human-only|human_only|life-ops|life_ops)["']?(?=$|[\s,}\]"'`;.])/gi;

const PATH_TOKEN_RE =
  /(?:file:\/\/[^\s"'`<>()[\]{}]+|(?:~|\.\.?)(?:\/[^\s"'`<>()[\]{},;]+)+|\/(?:[^\s"'`<>()[\]{},;/]+\/)+[^\s"'`<>()[\]{},;]*|\/[^\s"'`<>()[\]{},;/]+)/g;

const TH3_M3TA_WAY_RE =
  /(?:^|[^a-z0-9])(?:th3[-_\s]+m3ta[-_\s]+way)(?=$|[^a-z0-9])|(?:^|[\\/])th3m3taway(?:[\\/]|$)/i;

const META_LOTUS_GROUP_RE =
  /(?:^|[^a-z0-9])(?:meta[-_\s]*lotus[-_\s]*group)(?=$|[^a-z0-9])/i;

export class PrivacyFenceError extends Error {
  constructor(
    message,
    { reasons = [], matchedPaths = [], matchedMarkers = [], surface = 'gratis' } = {},
  ) {
    super(message);
    this.name = 'PrivacyFenceError';
    this.code = 'PRIVACY_FENCE_BLOCKED';
    this.surface = surface;
    this.reasons = Object.freeze([...reasons]);
    this.matchedPaths = Object.freeze([...matchedPaths]);
    this.matchedMarkers = Object.freeze([...matchedMarkers]);
  }
}

export class EntityTreeIsolationError extends PrivacyFenceError {
  constructor(
    message,
    {
      detectedTrees = [],
      activeEntityTree = null,
      reasons = [],
      matchedPaths = [],
      matchedMarkers = [],
      surface = 'gratis',
    } = {},
  ) {
    super(message, {
      reasons: reasons.length ? reasons : [message],
      matchedPaths,
      matchedMarkers,
      surface,
    });
    this.name = 'EntityTreeIsolationError';
    this.code = 'ENTITY_TREE_MIX_FORBIDDEN';
    this.detectedTrees = Object.freeze([...detectedTrees]);
    this.activeEntityTree = activeEntityTree || null;
  }
}

export function normalizeEntityTreeId(raw) {
  const value = String(raw ?? '').trim().toLowerCase();
  if (!value) return null;
  if (
    value === 'th3-m3ta-way' ||
    value === 'th3_m3ta_way' ||
    value === 'th3 m3ta way' ||
    value === 'th3m3taway'
  ) {
    return 'th3-m3ta-way';
  }
  if (
    value === 'meta-lotus-group' ||
    value === 'meta_lotus_group' ||
    value === 'meta lotus group' ||
    value === 'metalotusgroup'
  ) {
    return 'meta-lotus-group';
  }
  return null;
}

function scanEntityTreesRecursive(value, foundSet, depth = 0, parentKey = '') {
  if (depth > 7 || value === null || value === undefined) return;
  if (typeof value === 'string') {
    if (!value) return;
    if (ENTITY_TREE_KEYS.has(parentKey)) {
      const exact = normalizeEntityTreeId(value);
      if (exact) foundSet.add(exact);
    }
    if (TH3_M3TA_WAY_RE.test(value)) foundSet.add('th3-m3ta-way');
    if (META_LOTUS_GROUP_RE.test(value)) foundSet.add('meta-lotus-group');
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      scanEntityTreesRecursive(item, foundSet, depth + 1, parentKey);
    }
    return;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      const lowerKey = k.trim().toLowerCase();
      if (depth === 0 && (lowerKey === 'activeentitytree' || lowerKey === 'active_entity_tree')) {
        continue;
      }
      scanEntityTreesRecursive(v, foundSet, depth + 1, lowerKey);
    }
  }
}

export function detectEntityTrees(input) {
  const foundSet = new Set();
  scanEntityTreesRecursive(input, foundSet, 0, '');
  return CANONICAL_ENTITY_TREES.filter(tree => foundSet.has(tree));
}

export function assertEntityTreeIsolation(
  input,
  { activeEntityTree = undefined, surface = undefined } = {},
) {
  const effectiveSurface =
    surface ||
    (input && typeof input === 'object' && typeof input.surface === 'string' && input.surface) ||
    'gratis';
  const rawActive =
    activeEntityTree !== undefined
      ? activeEntityTree
      : input && typeof input === 'object'
        ? input.activeEntityTree
        : undefined;

  let normalizedActive = null;
  if (rawActive !== undefined && rawActive !== null && String(rawActive).trim() !== '') {
    normalizedActive = normalizeEntityTreeId(rawActive);
    if (!normalizedActive) {
      const msg = `Unknown activeEntityTree "${String(rawActive)}" on "${effectiveSurface}". Expected "th3-m3ta-way" or "meta-lotus-group".`;
      throw new EntityTreeIsolationError(msg, {
        detectedTrees: [],
        activeEntityTree: String(rawActive),
        surface: effectiveSurface,
        reasons: [msg],
      });
    }
  }

  const detectedTrees = detectEntityTrees(input);
  if (
    detectedTrees.includes('th3-m3ta-way') &&
    detectedTrees.includes('meta-lotus-group')
  ) {
    const msg = `Entity tree isolation violation on "${effectiveSurface}": "Meta Lotus Group" and "Th3 M3ta Way" must never share a path, thread, scope, or payload.`;
    throw new EntityTreeIsolationError(msg, {
      detectedTrees,
      activeEntityTree: normalizedActive,
      surface: effectiveSurface,
      reasons: [msg],
    });
  }

  if (normalizedActive && detectedTrees.some(tree => tree !== normalizedActive)) {
    const conflicting = detectedTrees.filter(tree => tree !== normalizedActive);
    const msg = `Entity tree boundary violation on "${effectiveSurface}": active tree "${normalizedActive}" cannot access "${conflicting.join(', ')}".`;
    throw new EntityTreeIsolationError(msg, {
      detectedTrees,
      activeEntityTree: normalizedActive,
      surface: effectiveSurface,
      reasons: [msg],
    });
  }

  return {
    allowed: true,
    detectedTrees,
    activeEntityTree: normalizedActive,
  };
}

function normalizeMarker(raw) {
  const lower = String(raw || '').trim().toLowerCase();
  if (lower === 'human_only' || lower === 'human-only') return 'human-only';
  if (lower === 'life_ops' || lower === 'life-ops') return 'life-ops';
  if (lower !== 'verbatim: true' && RESTRICTED_MARKERS.includes(lower)) return lower;
  return null;
}

function normalizeSegmentName(raw) {
  const lower = String(raw || '').replace(/\\/g, '/').replace(/\/+/g, '/').toLowerCase();
  if (lower === 'life-ops' || lower === 'life_ops') return 'life-ops';
  if (lower === '00-inbox') return '00-Inbox';
  if (lower === '01-inbox') return '01-Inbox';
  if (lower === '12-personal-command') return '12-Personal-Command';
  if (lower === '50-private') return '50-Private';
  if (lower === '50-records/daily') return '50-Records/Daily';
  if (lower === '60-archive') return '60-Archive';
  return raw;
}

function expandCandidatePath(rawPath) {
  let value = String(rawPath || '').trim();
  if (!value) return '';
  value = value.replace(/^['"`]+|['"`.,;:!?]+$/g, '');
  if (value.startsWith('file://')) {
    try {
      value = decodeURIComponent(new URL(value).pathname);
    } catch {
      value = value.slice('file://'.length);
    }
  }
  if (value === '~') return homedir();
  if (value.startsWith('~/') || value.startsWith('~\\')) {
    return join(homedir(), value.slice(2));
  }
  return value;
}

async function resolveExistingRealpath(candidatePath) {
  const expanded = expandCandidatePath(candidatePath);
  if (!expanded) return null;
  let current = resolve(expanded);
  const tail = [];
  for (let depth = 0; depth < 32; depth++) {
    try {
      const resolvedBase = await realpath(current);
      return tail.length ? join(resolvedBase, ...tail.reverse()) : resolvedBase;
    } catch (err) {
      if (err?.code !== 'ENOENT' && err?.code !== 'ENOTDIR') return null;
      const parent = dirname(current);
      if (parent === current) return null;
      tail.push(current.slice(parent.length).replace(/^[\\/]+/, ''));
      current = parent;
    }
  }
  return null;
}

function matchVaultSegments(pathString) {
  const normalized = String(pathString || '').replace(/\\/g, '/');
  const hits = [];
  for (const { segment, regex } of VAULT_SEGMENT_PATTERNS) {
    if (regex.test(normalized)) hits.push(segment);
  }
  return hits;
}

function extractMarkersFromValue(value) {
  const found = [];
  if (Array.isArray(value)) {
    for (const item of value) found.push(...extractMarkersFromValue(item));
    return found;
  }
  if (typeof value !== 'string') return found;
  const tokens = value
    .replace(/human_only/gi, 'human-only')
    .split(/[\s,;|/#[\]"'`()]+/)
    .filter(Boolean);
  for (const token of tokens) {
    const marker = normalizeMarker(token);
    if (marker) found.push(marker);
  }
  return found;
}

function isTruthLike(value) {
  if (value === true) return true;
  if (typeof value === 'string') {
    const norm = value.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
    return norm === 'true';
  }
  return false;
}

function isNpmPackageManifest(obj) {
  return Boolean(
    obj &&
      typeof obj === 'object' &&
      !Array.isArray(obj) &&
      typeof obj.name === 'string' &&
      typeof obj.version === 'string' &&
      (obj.scripts || obj.dependencies || obj.devDependencies || obj.main || obj.type),
  );
}

function inspectMetadataObject(
  obj,
  { allowPrivateBoolean = true, addMarker, candidatePaths, depth = 0 },
) {
  if (!obj || typeof obj !== 'object' || depth > 5) return;
  if (Array.isArray(obj)) {
    for (const entry of obj) {
      inspectMetadataObject(entry, {
        allowPrivateBoolean,
        addMarker,
        candidatePaths,
        depth: depth + 1,
      });
    }
    return;
  }

  const npmManifest = isNpmPackageManifest(obj);

  for (const [rawKey, value] of Object.entries(obj)) {
    const key = rawKey.trim().toLowerCase();

    if (key === 'verbatim' && isTruthLike(value)) {
      addMarker('verbatim: true', `Metadata directive "${rawKey}: true" is human-only`);
    } else if ((key === 'human_only' || key === 'human-only' || key === 'humanonly') && isTruthLike(value)) {
      addMarker('human-only', `Metadata directive "${rawKey}: true" is human-only`);
    } else if (
      (key === 'private' || key === 'isprivate') &&
      allowPrivateBoolean &&
      !npmManifest &&
      isTruthLike(value)
    ) {
      addMarker('private', `Metadata directive "${rawKey}: true" is restricted`);
    } else if (CLASSIFICATION_KEYS.has(key)) {
      for (const marker of extractMarkersFromValue(value)) {
        addMarker(marker, `Metadata field "${rawKey}" contains restricted marker "${marker}"`);
      }
    }

    if (PATH_METADATA_KEYS.has(key) && typeof value === 'string' && value.trim()) {
      candidatePaths.add(value.trim());
    } else if ((key === 'files' || key === 'filepaths' || key === 'paths' || key === 'attachments') && Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === 'string' && item.trim()) candidatePaths.add(item.trim());
        else if (item && typeof item === 'object') {
          for (const pKey of ['path', 'filePath', 'sourcePath']) {
            if (typeof item[pKey] === 'string' && item[pKey].trim()) candidatePaths.add(item[pKey].trim());
          }
        }
      }
    } else if (key === 'frontmatter' || key === 'metadata') {
      inspectMetadataObject(value, {
        allowPrivateBoolean: true,
        addMarker,
        candidatePaths,
        depth: depth + 1,
      });
    } else if (value && typeof value === 'object') {
      inspectMetadataObject(value, {
        allowPrivateBoolean: false,
        addMarker,
        candidatePaths,
        depth: depth + 1,
      });
    }
  }
}

function inspectYamlFrontmatter(text, addMarker) {
  const blockRe = /(?:^|\r?\n)---[ \t]*\r?\n([\s\S]{1,8000}?)\r?\n---[ \t]*(?=\r?\n|$)/g;
  let blockMatch;
  while ((blockMatch = blockRe.exec(text)) !== null) {
    const lines = blockMatch[1].split(/\r?\n/);
    const looksLikeYaml = lines.every(line => {
      const trimmed = line.trim();
      return !trimmed || trimmed.startsWith('#') || /^[A-Za-z0-9_.-]+\s*:/.test(trimmed) || /^-\s+/.test(trimmed);
    });
    if (!looksLikeYaml) continue;

    let activeListKey = null;
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      const listMatch = /^-\s+(.+?)\s*$/.exec(trimmed);
      if (listMatch && activeListKey) {
        for (const marker of extractMarkersFromValue(listMatch[1])) {
          addMarker(marker, `YAML frontmatter "${activeListKey}" contains restricted marker "${marker}"`);
        }
        continue;
      }

      const kvMatch = /^([A-Za-z0-9_.-]+)\s*:\s*(.*?)\s*$/.exec(trimmed);
      if (!kvMatch) {
        activeListKey = null;
        continue;
      }
      const key = kvMatch[1].toLowerCase();
      const rawVal = kvMatch[2];
      if (!rawVal) {
        activeListKey = CLASSIFICATION_KEYS.has(key) ? key : null;
        continue;
      }
      activeListKey = null;

      const cleanVal = rawVal.replace(/\s+#[^#]*$/, '').trim();
      if (key === 'verbatim' && isTruthLike(cleanVal)) {
        addMarker('verbatim: true', 'YAML frontmatter "verbatim: true" is human-only');
      } else if ((key === 'human_only' || key === 'human-only') && isTruthLike(cleanVal)) {
        addMarker('human-only', `YAML frontmatter "${kvMatch[1]}: true" is human-only`);
      } else if (key === 'private' && isTruthLike(cleanVal)) {
        addMarker('private', 'YAML frontmatter "private: true" is restricted');
      } else if (CLASSIFICATION_KEYS.has(key)) {
        for (const marker of extractMarkersFromValue(rawVal)) {
          addMarker(marker, `YAML frontmatter "${kvMatch[1]}" contains restricted marker "${marker}"`);
        }
      }
    }
  }
}

function collectPayloadTexts(value, chunks, depth = 0) {
  if (depth > 6 || value == null) return;
  if (typeof value === 'string') {
    if (value) chunks.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectPayloadTexts(item, chunks, depth + 1);
    return;
  }
  if (typeof value === 'object') {
    for (const v of Object.values(value)) collectPayloadTexts(v, chunks, depth + 1);
  }
}

export async function inspectPrivacyFence(input = {}) {
  const options = typeof input === 'string' ? { text: input } : (input || {});
  const {
    text = '',
    filePaths = [],
    metadata = null,
    payload = null,
    surface = 'gratis',
  } = options;

  const reasons = [];
  const reasonSet = new Set();
  const matchedPathsSet = new Set();
  const matchedMarkersSet = new Set();
  const candidatePaths = new Set();

  const addReason = reason => {
    if (!reasonSet.has(reason)) {
      reasonSet.add(reason);
      reasons.push(reason);
    }
  };

  const addMarker = (marker, reason) => {
    matchedMarkersSet.add(marker);
    addReason(reason);
  };

  const addPathHit = (pathValue, segment, viaSymlink = false, resolvedTarget = '') => {
    matchedPathsSet.add(pathValue);
    if (viaSymlink && resolvedTarget) matchedPathsSet.add(resolvedTarget);
    addReason(
      viaSymlink
        ? `Restricted vault folder "${segment}" reached via symlink "${pathValue}" -> "${resolvedTarget}" (surface: ${surface})`
        : `Restricted vault folder "${segment}" blocked for path "${pathValue}" (surface: ${surface})`,
    );
  };

  for (const entry of Array.isArray(filePaths) ? filePaths : [filePaths]) {
    if (typeof entry === 'string' && entry.trim()) {
      candidatePaths.add(entry.trim());
    } else if (entry && typeof entry === 'object') {
      for (const key of ['path', 'filePath', 'sourcePath', 'name']) {
        if (typeof entry[key] === 'string' && entry[key].trim()) candidatePaths.add(entry[key].trim());
      }
    }
  }

  if (metadata && typeof metadata === 'object') {
    inspectMetadataObject(metadata, {
      allowPrivateBoolean: true,
      addMarker,
      candidatePaths,
    });
  }

  const textChunks = [];
  if (typeof text === 'string' && text) textChunks.push(text);
  if (payload !== null && payload !== undefined) {
    if (typeof payload === 'string') {
      textChunks.push(payload);
    } else if (typeof payload === 'object') {
      inspectMetadataObject(payload, {
        allowPrivateBoolean: false,
        addMarker,
        candidatePaths,
      });
      collectPayloadTexts(payload, textChunks);
    }
  }

  const combinedText = textChunks.join('\n');

  if (combinedText) {
    inspectYamlFrontmatter(combinedText, addMarker);

    TEXT_VAULT_REFERENCE_RE.lastIndex = 0;
    let segMatch;
    while ((segMatch = TEXT_VAULT_REFERENCE_RE.exec(combinedText)) !== null) {
      const segment = normalizeSegmentName(segMatch[1]);
      matchedPathsSet.add(segment);
      addReason(`Restricted vault reference "${segment}" blocked in text (surface: ${surface})`);
    }

    PATH_TOKEN_RE.lastIndex = 0;
    let tokenMatch;
    let extractedCount = 0;
    while ((tokenMatch = PATH_TOKEN_RE.exec(combinedText)) !== null && extractedCount < 64) {
      const rawToken = tokenMatch[0].replace(/[.,;:!?)'"`\]]+$/, '');
      if (rawToken && !/^https?:\/\//i.test(rawToken)) {
        candidatePaths.add(rawToken);
        extractedCount++;
      }
    }

    HASHTAG_MARKER_RE.lastIndex = 0;
    let hashMatch;
    while ((hashMatch = HASHTAG_MARKER_RE.exec(combinedText)) !== null) {
      const marker = normalizeMarker(hashMatch[1]);
      if (marker) addMarker(marker, `Restricted hashtag "#${marker}" blocked (surface: ${surface})`);
    }

    BRACKET_MARKER_RE.lastIndex = 0;
    let bracketMatch;
    while ((bracketMatch = BRACKET_MARKER_RE.exec(combinedText)) !== null) {
      const marker = normalizeMarker(bracketMatch[1]);
      if (marker) addMarker(marker, `Restricted bracket tag "[${marker}]" blocked (surface: ${surface})`);
    }

    INLINE_VERBATIM_RE.lastIndex = 0;
    if (INLINE_VERBATIM_RE.test(combinedText)) {
      addMarker('verbatim: true', `Restricted inline directive "verbatim: true" blocked (surface: ${surface})`);
    }

    INLINE_HUMAN_ONLY_RE.lastIndex = 0;
    if (INLINE_HUMAN_ONLY_RE.test(combinedText)) {
      addMarker('human-only', `Restricted inline directive "human-only: true" blocked (surface: ${surface})`);
    }

    INLINE_SENSITIVITY_RE.lastIndex = 0;
    let sensMatch;
    while ((sensMatch = INLINE_SENSITIVITY_RE.exec(combinedText)) !== null) {
      const marker = normalizeMarker(sensMatch[1]);
      if (marker) addMarker(marker, `Restricted sensitivity/lane marker "${marker}" blocked (surface: ${surface})`);
    }
  }

  const resolvedCandidatePaths = [];
  for (const rawCandidate of candidatePaths) {
    const directHits = matchVaultSegments(rawCandidate);
    for (const segment of directHits) {
      addPathHit(rawCandidate, segment, false);
    }

    const expanded = expandCandidatePath(rawCandidate);
    const expandedHits = matchVaultSegments(expanded);
    for (const segment of expandedHits) {
      if (!directHits.includes(segment)) addPathHit(rawCandidate, segment, false);
    }

    const resolvedDiskPath = await resolveExistingRealpath(expanded);
    if (resolvedDiskPath) {
      resolvedCandidatePaths.push(resolvedDiskPath);
      const resolvedHits = matchVaultSegments(resolvedDiskPath);
      for (const segment of resolvedHits) {
        const wasDirect = directHits.includes(segment) || expandedHits.includes(segment);
        if (!wasDirect) {
          addPathHit(rawCandidate, segment, true, resolvedDiskPath);
        }
      }
    }
  }

  let entityTreeViolation = false;
  let detectedEntityTrees = [];
  let activeEntityTree = null;
  try {
    const treeCheck = assertEntityTreeIsolation(
      {
        text: combinedText,
        filePaths: [...candidatePaths, ...resolvedCandidatePaths],
        metadata,
        payload,
        scope: options.scope,
        thread: options.thread,
        entityTree: options.entityTree,
        tree: options.tree,
      },
      {
        activeEntityTree: options.activeEntityTree,
        surface,
      },
    );
    detectedEntityTrees = treeCheck.detectedTrees;
    activeEntityTree = treeCheck.activeEntityTree;
  } catch (err) {
    if (err instanceof EntityTreeIsolationError) {
      entityTreeViolation = true;
      detectedEntityTrees = [...err.detectedTrees];
      activeEntityTree = err.activeEntityTree;
      addReason(err.message);
    } else {
      throw err;
    }
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    matchedPaths: [...matchedPathsSet],
    matchedMarkers: [...matchedMarkersSet],
    entityTreeViolation,
    detectedEntityTrees,
    ...(activeEntityTree ? { activeEntityTree } : {}),
  };
}

export async function assertPrivacyFence(input = {}) {
  const result = await inspectPrivacyFence(input);
  if (!result.allowed) {
    const surface =
      typeof input === 'object' && input !== null && typeof input.surface === 'string' && input.surface
        ? input.surface
        : 'gratis';
    if (result.entityTreeViolation) {
      throw new EntityTreeIsolationError(
        `Entity Tree Isolation Fence blocked operation on "${surface}": ${result.reasons.join('; ')}`,
        {
          detectedTrees: result.detectedEntityTrees,
          activeEntityTree: result.activeEntityTree || null,
          reasons: result.reasons,
          matchedPaths: result.matchedPaths,
          matchedMarkers: result.matchedMarkers,
          surface,
        },
      );
    }
    throw new PrivacyFenceError(
      `Human-Only Privacy Fence blocked operation on "${surface}": ${result.reasons.join('; ')}`,
      { ...result, surface },
    );
  }
  return result;
}
