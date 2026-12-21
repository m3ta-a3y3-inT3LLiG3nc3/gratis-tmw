// QB.ai Wave 6 Convergence Engine (universal browser + Node ESM, zero node:* imports):
// Reverse-engineered & upgraded from Hover (Prompts 4, 5 & 6) + QBAS (:8765) Governance into QB.ai:
// 1. One Shared Tool Rail across Typed Chat, Voice & Loopback MCP (Hover src-rust/src/tools.rs + Prompt 4 & 6)
// 2. Inbound MCP -32602 Compile-Time Wall & Redacted Spoken Result Formatter (Hover mcp.rs + tools.rs)
// 3. Deterministic 4-Turn Speaker-to-Mic Voice Receipt Grader (Hover VOICE-TESTING-PLAYBOOK.md + Prompt 5)
// 4. QBAS L3+ Visual Tap Approval Card Templates for `repo.merge_to_main` & `cutover.mac_m5_max`

import { redactSensitiveText } from './qbai-app-intelligence.mjs';
import {
  containsRestrictedWillowContent,
  detectMixedWillowEntityTrees,
} from './willow-styles.mjs';

export const SHARED_RAIL_MAX_CHARS = 1600;
export const SHARED_RAIL_MAX_BYTES = 4096;

// Internal/local-only tools that inbound MCP clients must NEVER invoke (JSON-RPC -32602 wall)
export const MCP_BLOCKED_INTERNAL_TOOLS = Object.freeze([
  'approve',
  'save_memory',
  'recall_memory',
  'read_mail',
  'key',
  'review',
  'inspect_screen',
  'recall_vault_knowledge',
  'qbas_approval_gate',
]);

export const QBAI_SHARED_TOOL_RAIL = Object.freeze([
  Object.freeze({
    name: 'check_qbas_approval',
    description:
      'Read-only check of a QBAS (127.0.0.1:8765) approval card receipt and SHA-256 hash-chain status before consequential execution.',
    readOnlyHint: true,
    allowInboundMcp: false,
    requiresNetwork: false,
    properties: Object.freeze({
      requestId: Object.freeze({
        type: 'string',
        description: 'QBAS approval request ID to inspect.',
      }),
    }),
    required: Object.freeze(['requestId']),
  }),
  Object.freeze({
    name: 'propose_qbas_approval',
    description:
      'Stage a PENDING proposal card in QBAS (127.0.0.1:8765) and OpenFuse (127.0.0.1:8797) for C0ACH M3TA Visual Tap. Never self-approves.',
    readOnlyHint: false,
    allowInboundMcp: false,
    requiresNetwork: false,
    properties: Object.freeze({
      action: Object.freeze({
        type: 'string',
        description: 'Canonical action identifier (e.g. repo.merge_to_main, cutover.mac_m5_max).',
      }),
      surface: Object.freeze({
        type: 'string',
        description: 'Target active M3ta-OS surface.',
      }),
      summary: Object.freeze({
        type: 'string',
        description: 'Concise redacted summary for C0ACH M3TA review.',
      }),
      entityTree: Object.freeze({
        type: 'string',
        description: 'Isolated entity tree: th3-m3ta-way or meta-lotus-group.',
      }),
    }),
    required: Object.freeze(['action', 'surface', 'summary']),
  }),
  Object.freeze({
    name: 'recall_vault_knowledge',
    description:
      'Read-only lookup against OpenKnowledge (127.0.0.1:62625) scoped to a non-restricted ICM lane and single entity tree.',
    readOnlyHint: true,
    allowInboundMcp: false,
    requiresNetwork: false,
    properties: Object.freeze({
      query: Object.freeze({
        type: 'string',
        description: 'Search query for OpenKnowledge (:62625).',
      }),
      lane: Object.freeze({
        type: 'string',
        description: 'Non-restricted ICM lane code (03, 04, 07, or 08).',
      }),
      entityTree: Object.freeze({
        type: 'string',
        description: 'th3-m3ta-way or meta-lotus-group.',
      }),
    }),
    required: Object.freeze(['query', 'lane', 'entityTree']),
  }),
  Object.freeze({
    name: 'instant_desktop_command',
    description:
      'Execute a deterministic zero-LLM Rung 1 local command (scroll, tab switch, zoom, or safe app open) with zero vision tokens.',
    readOnlyHint: false,
    allowInboundMcp: false,
    requiresNetwork: false,
    properties: Object.freeze({
      utterance: Object.freeze({
        type: 'string',
        description: 'Short deterministic command phrase.',
      }),
    }),
    required: Object.freeze(['utterance']),
  }),
  Object.freeze({
    name: 'manage_app_notes',
    description:
      'List, add, or remove privacy-fenced per-app operator context notes for the frontmost application.',
    readOnlyHint: false,
    allowInboundMcp: false,
    requiresNetwork: false,
    properties: Object.freeze({
      operation: Object.freeze({
        type: 'string',
        description: 'list, add, or remove.',
      }),
      appName: Object.freeze({
        type: 'string',
        description: 'Application display name (password vaults excluded).',
      }),
      note: Object.freeze({
        type: 'string',
        description: 'Operator guidance note when operation is add.',
      }),
    }),
    required: Object.freeze(['operation']),
  }),
]);

export function exportSharedToolRailSchemas() {
  const mcpJsonSchema = QBAI_SHARED_TOOL_RAIL.map(spec => ({
    name: spec.name,
    description: spec.description,
    annotations: { readOnlyHint: spec.readOnlyHint },
    inputSchema: {
      type: 'object',
      additionalProperties: false,
      properties: Object.fromEntries(
        Object.entries(spec.properties).map(([k, v]) => [
          k,
          { type: v.type, description: v.description, maxLength: SHARED_RAIL_MAX_CHARS },
        ]),
      ),
      required: [...spec.required],
    },
  }));

  const geminiVoiceDeclarations = QBAI_SHARED_TOOL_RAIL.map(spec => ({
    name: spec.name,
    description: spec.description,
    parameters: {
      type: 'OBJECT',
      properties: Object.fromEntries(
        Object.entries(spec.properties).map(([k, v]) => [
          k,
          { type: v.type.toUpperCase(), description: v.description },
        ]),
      ),
      required: [...spec.required],
    },
  }));

  const chatToolDefinitions = QBAI_SHARED_TOOL_RAIL.map(spec => ({
    type: 'function',
    function: {
      name: spec.name,
      description: spec.description,
      strict: true,
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: Object.fromEntries(
          Object.entries(spec.properties).map(([k, v]) => [k, { ...v }]),
        ),
        required: [...spec.required],
      },
    },
  }));

  return {
    toolCount: QBAI_SHARED_TOOL_RAIL.length,
    mcpBlockedTools: [...MCP_BLOCKED_INTERNAL_TOOLS],
    mcpJsonSchema,
    geminiVoiceDeclarations,
    chatToolDefinitions,
  };
}

function utf8ByteLength(str) {
  return new TextEncoder().encode(str).byteLength;
}

export function validateSharedRailCall(
  toolName,
  args = {},
  { origin = 'local', localOnly = false } = {},
) {
  const cleanName = String(toolName || '').trim();
  const normOrigin = String(origin || 'local').toLowerCase();

  if (normOrigin === 'mcp' && MCP_BLOCKED_INTERNAL_TOOLS.includes(cleanName)) {
    const err = new Error(`Unsupported tool or arguments: "${cleanName}" is blocked over inbound MCP.`);
    err.code = 'SHARED_RAIL_MCP_DENIED';
    err.jsonRpcCode = -32602;
    throw err;
  }

  const spec = QBAI_SHARED_TOOL_RAIL.find(item => item.name === cleanName);
  if (!spec) {
    const err = new Error(`Unsupported tool or arguments: "${cleanName}".`);
    err.code = 'SHARED_RAIL_UNKNOWN_TOOL';
    err.jsonRpcCode = -32602;
    throw err;
  }

  if (normOrigin === 'mcp' && !spec.allowInboundMcp) {
    const err = new Error(`Tool "${cleanName}" is restricted to local/voice rail and denied over inbound MCP.`);
    err.code = 'SHARED_RAIL_MCP_DENIED';
    err.jsonRpcCode = -32602;
    throw err;
  }

  if (localOnly && spec.requiresNetwork) {
    const err = new Error(`Tool "${cleanName}" requires outbound network but Device-Only mode is active.`);
    err.code = 'DEVICE_ONLY_NETWORK_BLOCKED';
    throw err;
  }

  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    const err = new Error('Tool arguments must be a JSON object.');
    err.code = 'SHARED_RAIL_INVALID_ARGS';
    err.jsonRpcCode = -32602;
    throw err;
  }

  for (const key of Object.keys(args)) {
    if (!Object.hasOwn(spec.properties, key)) {
      const err = new Error(`Unexpected argument "${key}" for tool "${cleanName}".`);
      err.code = 'SHARED_RAIL_ADDITIONAL_PROP';
      err.jsonRpcCode = -32602;
      throw err;
    }
    const val = args[key];
    if (val === undefined || val === null) continue;
    if (typeof val !== 'string') {
      const err = new Error(`Argument "${key}" must be a string.`);
      err.code = 'SHARED_RAIL_INVALID_ARGS';
      err.jsonRpcCode = -32602;
      throw err;
    }
    if (val.includes('\0')) {
      const err = new Error(`Argument "${key}" contains forbidden NUL byte.`);
      err.code = 'SHARED_RAIL_NUL_BYTE';
      err.jsonRpcCode = -32602;
      throw err;
    }
    if (val.length > SHARED_RAIL_MAX_CHARS || utf8ByteLength(val) > SHARED_RAIL_MAX_BYTES) {
      const err = new Error(`Argument "${key}" exceeds ${SHARED_RAIL_MAX_CHARS}-char / ${SHARED_RAIL_MAX_BYTES}-byte rail cap.`);
      err.code = 'SHARED_RAIL_ARG_TOO_LONG';
      err.jsonRpcCode = -32602;
      throw err;
    }
  }

  for (const reqKey of spec.required) {
    if (typeof args[reqKey] !== 'string' || !args[reqKey].trim()) {
      const err = new Error(`Missing required argument "${reqKey}" for tool "${cleanName}".`);
      err.code = 'SHARED_RAIL_MISSING_REQUIRED';
      err.jsonRpcCode = -32602;
      throw err;
    }
  }

  const combinedText = Object.values(args).join('\n');
  if (containsRestrictedWillowContent(combinedText)) {
    const err = new Error(
      `Human-Only Privacy Fence blocked "${cleanName}" from accessing restricted personal lanes.`,
    );
    err.code = 'PRIVACY_FENCE_BLOCKED';
    throw err;
  }
  if (detectMixedWillowEntityTrees(combinedText)) {
    const err = new Error(
      `Entity Tree Isolation blocked "${cleanName}" from mixing Th3 M3ta Way and Meta Lotus Group.`,
    );
    err.code = 'ENTITY_TREE_MIX_FORBIDDEN';
    throw err;
  }

  if (cleanName === 'recall_vault_knowledge') {
    const lane = String(args.lane || '').trim().padStart(2, '0');
    if (['00', '01', '02', '05', '06'].includes(lane)) {
      const err = new Error(`Restricted ICM lane "${lane}" is permanently excluded from vault recall.`);
      err.code = 'PRIVACY_FENCE_BLOCKED';
      throw err;
    }
  }

  return { ok: true, tool: cleanName, sanitizedArgs: { ...args } };
}

export function formatSpokenToolResult(rawResult, { maxChars = 280, extraSecrets = [] } = {}) {
  const serialized =
    typeof rawResult === 'string' ? rawResult : JSON.stringify(rawResult ?? '');
  const redacted = redactSensitiveText(serialized, extraSecrets)
    .replace(/[`*_#>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (redacted.length <= maxChars) return redacted;
  return `${redacted.slice(0, Math.max(1, maxChars - 1))}…`;
}

// ============================================================================
// Hover Prompt 5: Deterministic 4-Turn Speaker-to-Mic Voice Receipt Grader
// ============================================================================

export const HOVER_VIDEO_4_TURN_SCRIPT = Object.freeze([
  Object.freeze({
    turn: 1,
    id: 'handshake',
    utterance:
      "Hey QB, you're in isolated live testing mode right now. Testing real-time audio handshake and latency.",
  }),
  Object.freeze({
    turn: 2,
    id: 'mid-sentence-correction',
    utterance:
      "Let's test a mid-sentence correction. Save a quick reminder to memory. Upload the architecture video tomorrow. [[slnc 500]] Actually, wait. Change that to Friday at noon.",
  }),
  Object.freeze({
    turn: 3,
    id: 'memory-recall',
    utterance: 'Quick check. What day and time did you end up saving?',
  }),
  Object.freeze({
    turn: 4,
    id: 'clean-hangup',
    utterance: 'Audio and memory both passed. End the test.',
  }),
]);

export function gradeFourTurnVoiceReceipts({
  facts = [],
  ftsTerms = [],
  journal = [],
  conversation = [],
  usage = [],
  processExited = false,
  runCount = 1,
  durationSeconds = 0,
  maxRuns = 3,
  maxDurationSeconds = 90,
} = {}) {
  const factBodies = (Array.isArray(facts) ? facts : []).map(f => String(f?.body ?? f ?? ''));
  const hasFridayNoon = factBodies.some(body => /friday[\s\S]*\b(?:noon|12:00)\b/i.test(body));
  const hasStaleTomorrow = factBodies.some(body => /\btomorrow\b/i.test(body));
  const midSentenceCorrectionSaved = hasFridayNoon && !hasStaleTomorrow;

  const termBodies = (Array.isArray(ftsTerms) ? ftsTerms : []).map(t => String(t?.body ?? t ?? ''));
  const ftsIndexSynced = termBodies.some(body => /friday/i.test(body));

  const journalRows = Array.isArray(journal) ? journal : [];
  const hasSaveReceipt = journalRows.some(
    r => (r?.tool === 'save_memory' || r?.tool === 'learn_memory') && !r?.error,
  );
  const hasRecallReceipt = journalRows.some(
    r => r?.tool === 'recall_memory' && !r?.error,
  );
  const assistantReplies = (Array.isArray(conversation) ? conversation : [])
    .filter(turn => turn?.role === 'assistant')
    .map(turn => String(turn?.content ?? turn?.text ?? ''));
  const recallReplyConfirmed = assistantReplies.some(
    reply => /friday/i.test(reply) && /\b(?:noon|12:00)\b/i.test(reply),
  );
  const toolReceiptsVerified = hasSaveReceipt && hasRecallReceipt && recallReplyConfirmed;

  const withinRunCap = Number(runCount) >= 1 && Number(runCount) <= Number(maxRuns);
  const withinDurationCap = Number(durationSeconds) >= 0 && Number(durationSeconds) <= Number(maxDurationSeconds);
  const usageLogged = Array.isArray(usage);
  const billingAndHangupClean = Boolean(processExited) && withinRunCap && withinDurationCap && usageLogged;

  const checks = {
    midSentenceCorrectionSaved,
    ftsIndexSynced,
    toolReceiptsVerified,
    billingAndHangupClean,
  };
  const passed = Object.values(checks).every(Boolean);

  return {
    passed,
    checks,
    runCount,
    durationSeconds,
    summary: passed
      ? 'PASS: 4-turn mid-sentence correction, FTS recall, tool receipts, and zero-linger hangup verified from state.'
      : `FAIL: failed checks = ${Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k).join(', ')}`,
  };
}

// ============================================================================
// QBAS (:8765) L3+ Release & Cutover Approval Card Templates
// ============================================================================

export const QBAI_RELEASE_APPROVAL_CARDS = Object.freeze({
  mergeToMain: Object.freeze({
    action: 'repo.merge_to_main',
    surface: 'github-merge',
    layer: 'workflows',
    expectedRiskLevel: 'L3',
    visualTapRequired: true,
    actorRequired: 'C0ACH M3TA',
    title: 'Merge feat/qb-ai-willow-styles-merge -> main',
    description:
      'Keep main untouched until C0ACH M3TA approves this L3 QBAS card via Visual Tap in QBAS (:8765) / OpenFuse (:8797).',
  }),
  macCutover: Object.freeze({
    action: 'cutover.mac_m5_max',
    surface: 'mac-cutover',
    layer: 'workflows',
    expectedRiskLevel: 'L3',
    visualTapRequired: true,
    actorRequired: 'C0ACH M3TA',
    title: 'Run MacBook M5 Max QB.ai.app Cutover (scripts/mac-cutover.sh)',
    description:
      'Package and launch QB.ai.app (com.th3m3taway.qbai) on C0achs-MBP only after C0ACH M3TA approves this L3 QBAS card via Visual Tap.',
  }),
});
