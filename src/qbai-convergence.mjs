// QB.ai 5-App Reverse-Engineering & Convergence Matrix (Waves 1, 2 & 3 Landed).
// Universal ES module (zero node:* imports) mapping HeyClicky/Gratis, OpenClicky, Roamies,
// Hover, and Freefall across the 7 Piece-Part Layers and 5-Rung Routing Ladder into QB.ai.

export const QBAI_MERGED_SOURCES = Object.freeze([
  Object.freeze({
    id: 'heyclicky-gratis',
    name: 'HeyClicky / Gratis',
    repo: 'm3ta-a3y3-inT3LLiG3nc3/gratis-tmw',
    status: 'merged',
    willowTargetStatus: 'merged-into-qbai',
    absorbedCapabilities: Object.freeze([
      'Electron Liquid Glass desktop shell (#001635 Deep Navy · #C58E33 Gold-Orange · Brushed Titanium)',
      'Multi-bot Mission Rooms (01–04), @mentions, X-ray tool traces, and local Workspace Files',
      'Encrypted MemoryService vault with local sentence-encoder ONNX embeddings',
      'T3 worktree engineering task runner, Composio OAuth connections, and owner-linked Slack transport',
      'Loopback telemetry/dispatch bridge (127.0.0.1:9783) and 8-panel QB.ai Command Center',
    ]),
  }),
  Object.freeze({
    id: 'openclicky',
    name: 'OpenClicky',
    repo: 'm3ta-a3y3-inT3LLiG3nc3/openclicky',
    status: 'merged',
    willowTargetStatus: 'retired-target-merged-into-qbai',
    absorbedCapabilities: Object.freeze([
      '10-specialist role-routed fleet: Atlas, Archivist, Prism, Relay, Gage, Forge, Sentinel, Ledger, Context-Scribe, Skill-Smith',
      'Progressive 3-tier SkillsBridge (~/.agents/skills: metadata -> SKILL.md -> bundled resources)',
      'BuddyDictationManager & VoiceStudio speech/TTS patterns upgraded into QB.ai Willow Styles',
      'CircleSelect ray-cast freehand snap geometry (src/qbai-presence-notch.mjs) & VisualGuidanceOverlay clamping',
    ]),
  }),
  Object.freeze({
    id: 'roamies',
    name: 'Roamies',
    repo: 'm3ta-a3y3-inT3LLiG3nc3/Roamies',
    status: 'merged',
    willowTargetStatus: 'retired-target-merged-into-qbai',
    absorbedCapabilities: Object.freeze([
      'Living JARVIS / Qu3bii 7-state presence aura, 4 hologram looks, and Game-Mode fullscreen dock policy',
      'Dynamic Notch Quick-Ask capsule (#quick-ask-dialog · Cmd/Ctrl+Shift+Space · foreground-only)',
      'Screen ink & visual callout overlays unified into QB.ai X-ray Visual Guide (src/qbai-visual-guide.mjs)',
      'Proactive commitment & follow-through extractor staged strictly via QB (:9700) sole scheduler',
    ]),
  }),
  Object.freeze({
    id: 'hover',
    name: 'Hover (ReflexDesk)',
    repo: 'm3ta-a3y3-inT3LLiG3nc3/hover-tmw',
    status: 'merged-live-bridge',
    willowTargetStatus: 'routed-via-qbai',
    absorbedCapabilities: Object.freeze([
      'Ephemeral loopback reflexdesk stdio MCP auto-bridge (--auto-bridge-readonly, 0600 bridge.json)',
      '5-rung Path-of-Least-Resistance routing ladder receipts rendered live in QB.ai X-ray',
      'Native Rust Origin::Mcp 45s human confirmation gate + Password-Vault & Incognito privacy shields',
      'Decision 2 fast triage judge + opt-in Web Audio harmonic soundfield receipt cues',
    ]),
  }),
  Object.freeze({
    id: 'freefall',
    name: 'Freefall',
    repo: 'm3ta-a3y3-inT3LLiG3nc3/freefall',
    status: 'retired-patterns-merged',
    willowTargetStatus: 'retired-daemon-8766',
    absorbedCapabilities: Object.freeze([
      'Multi-badge numbered Visual Guide SVG callouts & collision-free card placement (src/qbai-visual-guide.mjs)',
      'FrameGate 256x160 cell-centered luma delta detector, SecureFieldMask & OwnWindowFilter self-exclusion',
      'Fast planner vs execution split & Quick-Ask Cmd/Ctrl+Enter send guard merged; :8766 daemon retired',
    ]),
  }),
]);

export const QBAI_SEVEN_PIECE_PARTS = Object.freeze([
  Object.freeze({
    part: 1,
    id: 'capture',
    name: 'Capture, FrameGate & Window Hygiene',
    sources: Object.freeze(['Hover', 'Freefall', 'OpenClicky']),
    qbaiModule: 'src/qbai-visual-guide.mjs (FrameGate 256x160 + OwnWindowFilter + SecureFieldMask)',
    status: 'merged',
  }),
  Object.freeze({
    part: 2,
    id: 'fast-judge',
    name: 'Fast Triage & Routing Judge',
    sources: Object.freeze(['Hover', 'Freefall']),
    qbaiModule: 'Gemini Helium / Hydrogen & local oMLX fast routing before flagship Neon escalation',
    status: 'merged',
  }),
  Object.freeze({
    part: 3,
    id: 'reasoning-brain',
    name: 'Super-Assistant Brain, Presence & 10-Specialist Fleet',
    sources: Object.freeze(['HeyClicky / Gratis', 'OpenClicky', 'Roamies']),
    qbaiModule: 'Qu3bii (QB :9700) + src/qbai-presence-notch.mjs + 10 specialists + 4 Mission Rooms',
    status: 'merged',
  }),
  Object.freeze({
    part: 4,
    id: 'voice-willow',
    name: 'Voice Dictation, Scribe Edit & QB.ai Willow Styles',
    sources: Object.freeze(['QB.ai Willow Engine', 'OpenClicky', 'Hover', 'Roamies']),
    qbaiModule: 'src/willow-styles.mjs + src/voice.mjs (10 Prompt/Edit Styles across 5 QB.ai targets)',
    status: 'merged',
  }),
  Object.freeze({
    part: 5,
    id: 'routing-ladder',
    name: '5-Rung Routing Ladder, CircleSelect & Visual Guide',
    sources: Object.freeze(['Hover', 'Freefall', 'OpenClicky']),
    qbaiModule: 'src/mcp-broker.mjs + src/xray.mjs 5-Rung Receipts + Multi-Badge SVG Visual Guide',
    status: 'merged',
  }),
  Object.freeze({
    part: 6,
    id: 'memory-skills',
    name: 'Encrypted Memory, Knowledge Triad, Commitments & 3-Tier Skills',
    sources: Object.freeze(['HeyClicky / Gratis', 'OpenClicky', 'Roamies']),
    qbaiModule: 'MemoryService + OpenKnowledge (:62625) + SkillsBridge + QB (:9700) Commitments',
    status: 'merged',
  }),
  Object.freeze({
    part: 7,
    id: 'safety-qbas',
    name: 'QBAS (:8765), OpenFuse (:8797) L3+ Tap & Privacy Fence',
    sources: Object.freeze(['QB.ai', 'Hover', 'Freefall']),
    qbaiModule: 'src/qbas-bridge.mjs + src/privacy-fence.mjs + Vault/Incognito shields + standing holds',
    status: 'merged',
  }),
]);

export const QBAI_ROUTING_LADDER = Object.freeze([
  Object.freeze({
    rung: 1,
    name: 'Local CLI & Workspace Files',
    surface: 'WorkspaceFiles · T3Tasks · Hermes (:8642)',
    costAndRisk: 'Lowest latency · Deterministic · Zero GUI fragility',
  }),
  Object.freeze({
    rung: 2,
    name: 'Loopback MCP & Connected App APIs',
    surface: 'McpBroker (127.0.0.1) · Paperclip (:3100) · Notion · Tana · Composio',
    costAndRisk: 'Typed JSON schemas · QBAS (:8765) preflight gated',
  }),
  Object.freeze({
    rung: 3,
    name: 'Read-Only Knowledge & Structured Web Fetch',
    surface: 'OpenKnowledge (:62625 / ok-mcp-v2) · ~/M3TA-Vault · Web reader',
    costAndRisk: 'Strictly read-only · Human-Only Privacy Fence enforced',
  }),
  Object.freeze({
    rung: 4,
    name: 'Hover AX Tree & Read-Only Desktop Observation',
    surface: 'Hover reflexdesk (--auto-bridge-readonly) + CircleSelect Snap',
    costAndRisk: 'Semantic macOS Accessibility tree · Built-in computer OFF by default',
  }),
  Object.freeze({
    rung: 5,
    name: 'Sanitized Pixel / Mutating Desktop Action',
    surface: 'Hover Origin::Mcp 45s Card + QBAS (:8765) / OpenFuse (:8797) L3+ Visual Tap',
    costAndRisk: 'Last resort · Double human visual confirmation required',
  }),
]);

export function buildQbaiConvergenceSnapshot() {
  return {
    targetSuperAssistant: 'QB.ai',
    brainAuthority: 'Qu3bii (QB) · http://127.0.0.1:9700',
    completedWaves: ['Wave 1 · QB.ai Rebrand & Willow Styles', 'Wave 2 · Presence, Notch Quick-Ask, CircleSelect & Commitments', 'Wave 3 · Hover AX Receipts, FrameGate, Privacy Shields & Multi-Badge Visual Guide'],
    sourceCount: QBAI_MERGED_SOURCES.length,
    piecePartCount: QBAI_SEVEN_PIECE_PARTS.length,
    routingRungCount: QBAI_ROUTING_LADDER.length,
    retiredStandaloneTargets: ['OpenClicky', 'Roamies', 'Freefall (:8766)'],
    sources: QBAI_MERGED_SOURCES.map(source => ({
      ...source,
      absorbedCapabilities: [...source.absorbedCapabilities],
    })),
    pieceParts: QBAI_SEVEN_PIECE_PARTS.map(part => ({
      ...part,
      sources: [...part.sources],
    })),
    routingLadder: QBAI_ROUTING_LADDER.map(rung => ({ ...rung })),
  };
}
