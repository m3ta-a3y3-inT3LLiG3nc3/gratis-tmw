// QB.ai 5-App Reverse-Engineering & Convergence Matrix (Waves 1 through 6 Complete).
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
      'Progressive 3-tier SkillsBridge (~/.agents/skills) + Frontmost AppSkillContext workflows (src/qbai-app-intelligence.mjs)',
      'BuddyDictationManager & VoiceStudio speech/TTS patterns upgraded into QB.ai Willow Styles & loopback VoiceStudio contract',
      'CircleSelect ray-cast snap geometry + [POINT]/[RECT]/[SCRIBBLE] tag parser & generation-safe overlay auto-hide (src/qbai-ink-briefing.mjs)',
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
      'Hand-drawn Catmull-Rom screen ink & stepped pixel HUD callout geometry (src/qbai-ink-briefing.mjs)',
      'Proactive QB (:9700) commitment staging + 04:00 day-turnover morning briefing directive',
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
      '5-rung Path-of-Least-Resistance receipts + One Shared Tool Rail & -32602 inbound MCP wall (src/qbai-shared-rail-grader.mjs)',
      'Secret Redactor, Screen Prompt-Injection Shield (score >= 0.45), Vault/Incognito shields & learned workflow hints',
      'Deterministic 4-turn speaker-to-mic voice receipt grader + opt-in Web Audio harmonic soundfield cues',
    ]),
  }),
  Object.freeze({
    id: 'freefall',
    name: 'Freefall',
    repo: 'm3ta-a3y3-inT3LLiG3nc3/freefall',
    status: 'retired-patterns-merged',
    willowTargetStatus: 'retired-daemon-8766',
    absorbedCapabilities: Object.freeze([
      'Zero-LLM Rung 1 Instant Command Grammar (English/Spanish scroll, tab, zoom, app open) & per-app AppNotesStore (src/qbai-app-intelligence.mjs)',
      'Multi-badge numbered Visual Guide SVG callouts & collision-free card placement (src/qbai-visual-guide.mjs)',
      'FrameGate 256x160 cell-centered luma delta detector, SecureFieldMask & OwnWindowFilter self-exclusion; :8766 daemon retired',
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
    name: 'Zero-LLM Instant Grammar & Fast Triage Judge',
    sources: Object.freeze(['Freefall', 'Hover']),
    qbaiModule: 'src/qbai-app-intelligence.mjs (parseInstantCommand) + Gemini Helium/Hydrogen & local oMLX triage',
    status: 'merged',
  }),
  Object.freeze({
    part: 3,
    id: 'reasoning-brain',
    name: 'Super-Assistant Brain, Presence, Briefing & 10-Specialist Fleet',
    sources: Object.freeze(['HeyClicky / Gratis', 'OpenClicky', 'Roamies']),
    qbaiModule: 'Qu3bii (QB :9700) + src/qbai-presence-notch.mjs + src/qbai-ink-briefing.mjs + 10 specialists',
    status: 'merged',
  }),
  Object.freeze({
    part: 4,
    id: 'voice-willow',
    name: 'Willow Styles, VoiceStudio Loopback & 4-Turn Receipt Grader',
    sources: Object.freeze(['QB.ai Willow Engine', 'OpenClicky', 'Hover', 'Roamies']),
    qbaiModule: 'src/willow-styles.mjs + src/voice.mjs + src/qbai-shared-rail-grader.mjs',
    status: 'merged',
  }),
  Object.freeze({
    part: 5,
    id: 'routing-ladder',
    name: '5-Rung Ladder, Shared Tool Rail, CircleSelect & Catmull-Rom Ink',
    sources: Object.freeze(['Hover', 'Freefall', 'OpenClicky', 'Roamies']),
    qbaiModule: 'src/qbai-shared-rail-grader.mjs + src/xray.mjs + Visual Guide & Hand-Drawn Ink SVGs',
    status: 'merged',
  }),
  Object.freeze({
    part: 6,
    id: 'memory-skills',
    name: 'Encrypted Memory, AppContext, AppNotes, Workflows & 3-Tier Skills',
    sources: Object.freeze(['HeyClicky / Gratis', 'OpenClicky', 'Roamies', 'Hover', 'Freefall']),
    qbaiModule: 'MemoryService + SkillsBridge + AppNotesStore + Learned Workflow Hints + QB (:9700) Commitments',
    status: 'merged',
  }),
  Object.freeze({
    part: 7,
    id: 'safety-qbas',
    name: 'QBAS (:8765) L3+ Merge/Cutover Cards, Redactor & Privacy Fence',
    sources: Object.freeze(['QB.ai', 'Hover', 'Freefall']),
    qbaiModule: 'src/qbas-bridge.mjs + src/privacy-fence.mjs + Prompt-Injection/Vault shields + Release Gate Cards',
    status: 'merged',
  }),
]);

export const QBAI_ROUTING_LADDER = Object.freeze([
  Object.freeze({
    rung: 1,
    name: 'Zero-LLM Instant Grammar, Local CLI & Workspace Files',
    surface: 'parseInstantCommand · WorkspaceFiles · T3Tasks · Hermes (:8642)',
    costAndRisk: '<1 ms–50 ms · $0 tokens · Deterministic · Zero GUI fragility',
  }),
  Object.freeze({
    rung: 2,
    name: 'Loopback MCP, Shared Tool Rail & Connected App APIs',
    surface: 'McpBroker (127.0.0.1) · Shared Tool Rail · Paperclip (:3100) · Notion · Tana · Composio',
    costAndRisk: 'Typed JSON schemas · -32602 inbound wall · QBAS (:8765) preflight gated',
  }),
  Object.freeze({
    rung: 3,
    name: 'Read-Only Knowledge & Structured Web Fetch',
    surface: 'OpenKnowledge (:62625 / ok-mcp-v2) · ~/M3TA-Vault · Web reader',
    costAndRisk: 'Strictly read-only · Human-Only Privacy Fence enforced',
  }),
  Object.freeze({
    rung: 4,
    name: 'Hover AX Tree, CircleSelect & Read-Only Desktop Observation',
    surface: 'Hover reflexdesk (--auto-bridge-readonly) + CircleSelect Snap + [POINT]/[RECT] Callouts',
    costAndRisk: 'Semantic macOS Accessibility tree · Built-in computer OFF by default',
  }),
  Object.freeze({
    rung: 5,
    name: 'Sanitized Pixel / Mutating Desktop Action',
    surface: 'Hover Origin::Mcp 45s Card + QBAS (:8765) / OpenFuse (:8797) L3+ Visual Tap',
    costAndRisk: 'Last resort · Prompt-injection & Vault shielded · Double human confirmation',
  }),
]);

export const QBAI_CONVERGENCE_WAVES = Object.freeze([
  'Wave 1 · QB.ai Identity Rebrand & 10 QB.ai-Only Willow Prompt/Edit Styles',
  'Wave 2 · Living Presence, Notch Quick-Ask, CircleSelect & QB (:9700) Commitments',
  'Wave 3 · FrameGate 256x160, Privacy Shields, 5-Rung Hover Receipts & Multi-Badge Visual Guide',
  'Wave 4 · Zero-LLM Instant Grammar, Frontmost AppSkillContext, AppNotes & Redacted Workflow Memory',
  'Wave 5 · [POINT]/[RECT]/[SCRIBBLE] Visual Tags, Catmull-Rom Screen Ink, Auto-Hide & 04:00 Morning Brief',
  'Wave 6 · QBAS L3+ Merge/Cutover Approval Gate, One Shared Tool Rail & 4-Turn Voice Receipt Grader',
]);

export function buildQbaiConvergenceSnapshot() {
  return {
    targetSuperAssistant: 'QB.ai',
    brainAuthority: 'Qu3bii (QB) · http://127.0.0.1:9700',
    completedWaves: [...QBAI_CONVERGENCE_WAVES],
    allCodeWavesComplete: true,
    pendingOperatorGates: [
      {
        action: 'repo.merge_to_main',
        status: 'gated_by_qbas_l3_card',
        requirement: 'Requires C0ACH M3TA QBAS (:8765) / OpenFuse (:8797) L3+ Visual Tap card before merging feat/qb-ai-willow-styles-merge into main.',
      },
      {
        action: 'cutover.mac_m5_max',
        status: 'gated_by_qbas_l3_card',
        requirement: 'Requires C0ACH M3TA QBAS (:8765) / OpenFuse (:8797) L3+ Visual Tap card before running scripts/mac-cutover.sh on C0achs-MBP.',
      },
    ],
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
