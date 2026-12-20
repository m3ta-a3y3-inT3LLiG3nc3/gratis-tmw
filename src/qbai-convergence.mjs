// QB.ai 5-App Reverse-Engineering & Convergence Matrix.
// Universal ES module (zero node:* imports) mapping HeyClicky/Gratis, OpenClicky, Roamies,
// Hover, and Freefall across the 7 Piece-Part Layers and 5-Rung Routing Ladder into QB.ai.

export const QBAI_MERGED_SOURCES = Object.freeze([
  Object.freeze({
    id: 'heyclicky-gratis',
    name: 'HeyClicky / Gratis',
    repo: 'm3ta-a3y3-inT3LLiG3nc3/gratis-tmw',
    status: 'merged-foundation',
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
    status: 'merged-upgrading',
    willowTargetStatus: 'retired-target-merged-into-qbai',
    absorbedCapabilities: Object.freeze([
      '10-specialist role-routed fleet: Atlas, Archivist, Prism, Relay, Gage, Forge, Sentinel, Ledger, Context-Scribe, Skill-Smith',
      'Progressive 3-tier SkillsBridge (~/.agents/skills: metadata -> SKILL.md -> bundled resources)',
      'BuddyDictationManager & VoiceStudio speech/TTS patterns upgraded into QB.ai Willow Styles',
      'CircleSelect region capture, Dynamic Notch quick-capture choreography, and CUA workspace patterns',
    ]),
  }),
  Object.freeze({
    id: 'roamies',
    name: 'Roamies',
    repo: 'm3ta-a3y3-inT3LLiG3nc3/Roamies',
    status: 'merging-into-qbai',
    willowTargetStatus: 'retired-target-merged-into-qbai',
    absorbedCapabilities: Object.freeze([
      'Living JARVIS globe / ambient assistant presence and multi-look avatar motion choreography',
      'Dynamic Notch ambient capsule (notch.js) and lightweight floating Ask-Bar invocation',
      'Screen ink & visual pointer annotations (ink.js / pen.js) for guided walkthroughs',
      'Proactive activity & commitment follow-through reminders routed under QB (:9700) authority',
    ]),
  }),
  Object.freeze({
    id: 'hover',
    name: 'Hover (ReflexDesk)',
    repo: 'm3ta-a3y3-inT3LLiG3nc3/hover-tmw',
    status: 'live-bridge-merging',
    willowTargetStatus: 'routed-via-qbai',
    absorbedCapabilities: Object.freeze([
      'Ephemeral loopback reflexdesk stdio MCP auto-bridge (--auto-bridge-readonly, 0600 bridge.json)',
      '5-rung Path-of-Least-Resistance routing ladder (CLI -> Loopback MCP -> Structured Read -> AX Tree -> Pixel)',
      'Native Rust Origin::Mcp safety gate (45s human confirmation card, password-vault & Incognito shields, Redactor)',
      'Decision 2 fast triage judge + full-duplex voice & non-intrusive soundfield receipts',
    ]),
  }),
  Object.freeze({
    id: 'freefall',
    name: 'Freefall',
    repo: 'm3ta-a3y3-inT3LLiG3nc3/freefall',
    status: 'retired-patterns-absorbed',
    willowTargetStatus: 'retired-daemon-8766',
    absorbedCapabilities: Object.freeze([
      'Multi-badge DrawOverlay / Guide callout geometry absorbed into Hover & QB.ai visual guidance',
      'SecureFieldMask password masking & FrameGate own-window exclusion rules preserved in desktop capture',
      'Fast planner vs execution split & return-key send confirmation guard absorbed; :8766 daemon retired',
    ]),
  }),
]);

export const QBAI_SEVEN_PIECE_PARTS = Object.freeze([
  Object.freeze({
    part: 1,
    id: 'capture',
    name: 'Capture & Window Hygiene',
    sources: Object.freeze(['Hover', 'Freefall', 'OpenClicky']),
    qbaiModule: 'Hover reflexdesk read-only bridge + SecureFieldMask / own-window exclusion',
    status: 'live-bridged',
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
    name: 'Super-Assistant Brain & 10-Specialist Fleet',
    sources: Object.freeze(['HeyClicky / Gratis', 'OpenClicky', 'Roamies']),
    qbaiModule: 'Qu3bii (QB) (:9700) + 10 seeded OpenClicky specialists + 4 pinned Mission Rooms',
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
    name: '5-Rung Path-of-Least-Resistance Tool Ladder',
    sources: Object.freeze(['Hover', 'HeyClicky / Gratis', 'OpenClicky']),
    qbaiModule: 'src/mcp-broker.mjs + Hermes (:8642) + T3Tasks + Hover reflexdesk read-only MCP',
    status: 'merged',
  }),
  Object.freeze({
    part: 6,
    id: 'memory-skills',
    name: 'Encrypted Memory, Knowledge Triad & 3-Tier Skills',
    sources: Object.freeze(['HeyClicky / Gratis', 'OpenClicky', 'Roamies']),
    qbaiModule: 'MemoryService + OpenKnowledge (:62625) + Notion/Tana/Paperclip + SkillsBridge',
    status: 'merged',
  }),
  Object.freeze({
    part: 7,
    id: 'safety-qbas',
    name: 'QBAS (:8765), OpenFuse (:8797) L3+ Tap & Privacy Fence',
    sources: Object.freeze(['QB.ai', 'Hover', 'Freefall']),
    qbaiModule: 'src/qbas-bridge.mjs + src/privacy-fence.mjs + standing holds + entity-tree isolation',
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
    surface: 'Hover reflexdesk (--auto-bridge-readonly)',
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
