// QB.ai Willow Voice Styles Engine (Prompt Style + Edit Style per QB.ai Target Surface).
// Universal ES module (zero node:* imports) so it runs in both Electron main/services and sandboxed renderer.
// OpenClicky and Roamies are explicitly retired as standalone Willow style targets — all voice
// prompting and editing targets QB.ai (Qu3bii / QB, C0ACH M3TA's main super assistant).

export const QBAI_APP_IDENTITY = Object.freeze({
  id: 'qb-ai',
  name: 'QB.ai',
  assistantName: 'Qu3bii (QB)',
  bundleId: 'com.th3m3taway.qbai',
  brainEndpoint: 'http://127.0.0.1:9700',
  bridgeEndpoint: 'http://127.0.0.1:9783',
});

export const RETIRED_WILLOW_TARGETS = Object.freeze([
  Object.freeze({
    id: 'openclicky',
    name: 'OpenClicky',
    status: 'retired-merged-into-qbai',
    mergedInto: 'qb-ai',
    reason: 'OpenClicky specialist fleet, dictation/TTS patterns, and progressive skills are merged into QB.ai.',
  }),
  Object.freeze({
    id: 'roamies',
    name: 'Roamies',
    status: 'retired-merged-into-qbai',
    mergedInto: 'qb-ai',
    reason: 'Roamies presence, Notch capsule, floating ask-bar, and commitment tracking are merged into QB.ai.',
  }),
]);

export class RetiredWillowTargetError extends Error {
  constructor(targetName) {
    const clean = String(targetName || 'unknown').trim();
    super(
      `Willow target "${clean}" is retired. OpenClicky and Roamies are being merged into QB.ai — use a QB.ai Willow Style target instead.`,
    );
    this.name = 'RetiredWillowTargetError';
    this.code = 'WILLOW_TARGET_RETIRED';
    this.retiredTarget = clean;
    this.replacementApp = 'QB.ai';
  }
}

export const QBAI_WILLOW_TARGETS = Object.freeze([
  Object.freeze({
    id: 'qb-cockpit',
    shortLabel: 'Cockpit',
    name: 'QB.ai Cockpit · Direct Super-Assistant',
    surface: '1:1 Qu3bii (QB) Cockpit Composer',
    appMatch: 'QB.ai (com.th3m3taway.qbai)',
    leadSeat: 'Qu3bii (QB)',
    promptStyleId: 'qb-cockpit-prompt',
    editStyleId: 'qb-cockpit-edit',
    summary:
      'Direct executive and systems prompting or in-place editing with Qu3bii (QB) (:9700), C0ACH M3TA’s main super assistant.',
  }),
  Object.freeze({
    id: 'qb-mission-rooms',
    shortLabel: 'Mission Rooms',
    name: 'QB.ai Mission Rooms · @Specialist Fleet',
    surface: 'Multi-Agent Mission Rooms (01–04) & @Mentions',
    appMatch: 'QB.ai (com.th3m3taway.qbai) · Group Threads',
    leadSeat: 'Qu3bii (QB) + @Specialists',
    promptStyleId: 'qb-mission-rooms-prompt',
    editStyleId: 'qb-mission-rooms-edit',
    summary:
      'Multi-seat delegation across @Atlas, @Archivist, @Prism, @Relay, @Gage, @Forge, @Sentinel, @Ledger, @Context-Scribe, and @Skill-Smith.',
  }),
  Object.freeze({
    id: 'qb-t3-engineering',
    shortLabel: 'T3 Engineering',
    name: 'QB.ai T3 & Workhorse · Engineering Specs',
    surface: 'T3 Worktree Tasks, Forge/Sentinel & Hermes (:8642)',
    appMatch: 'QB.ai (com.th3m3taway.qbai) · Tasks & Engineering',
    leadSeat: 'Forge + Sentinel + Skill-Smith',
    promptStyleId: 'qb-t3-engineering-prompt',
    editStyleId: 'qb-t3-engineering-edit',
    summary:
      'Technical build/refactor specifications, backticked file/symbol references, loopback port invariants, and verification gates.',
  }),
  Object.freeze({
    id: 'qb-canvas-drafts',
    shortLabel: 'Narrative & Partner',
    name: 'QB.ai Narrative & Partner Staging · Draft-Only',
    surface: 'Prism & Relay Outbound Drafts / Lane 08 AFFiNE Canvas',
    appMatch: 'QB.ai (com.th3m3taway.qbai) · Narrative & Partner Studio',
    leadSeat: 'Prism + Relay',
    promptStyleId: 'qb-canvas-drafts-prompt',
    editStyleId: 'qb-canvas-drafts-edit',
    summary:
      'Audience-calibrated partner memos, briefs, and outbound drafts staged under QBAS (:8765) + OpenFuse (:8797) standing holds.',
  }),
  Object.freeze({
    id: 'qb-governance',
    shortLabel: 'Governance & Schedules',
    name: 'QB.ai Command Center · Schedules & QBAS Governance',
    surface: 'QB (:9700) Sole Scheduler & QBAS (:8765) / OpenFuse (:8797) Approvals',
    appMatch: 'QB.ai (com.th3m3taway.qbai) · Command Center',
    leadSeat: 'Qu3bii (QB) + Ledger',
    promptStyleId: 'qb-governance-prompt',
    editStyleId: 'qb-governance-edit',
    summary:
      'Deterministic QB (:9700) schedule proposals, L3+ visual tap override justifications, and isolated entity-tree governance.',
  }),
]);

export const QBAI_WILLOW_STYLES = Object.freeze([
  // 1. QB.ai Cockpit (Prompt + Edit)
  Object.freeze({
    id: 'qb-cockpit-prompt',
    targetId: 'qb-cockpit',
    targetName: 'QB.ai Cockpit · Direct Super-Assistant',
    kind: 'prompt',
    name: 'QB.ai Cockpit — Prompt Style',
    willowMenuPath: 'Willow → Style → Your writing → QB.ai Cockpit — Prompt Style',
    hotkeyHint: 'Fn (Dictation) or Fn + Control (Scribe Prompt)',
    tonePreset: 'Executive · Direct · Architectural',
    styleRules: Object.freeze([
      'Strip filler words, false starts, and hedging while preserving 100% of C0ACH M3TA’s technical and strategic intent.',
      'Enforce strict written naming: M3ta, C0ACH M3TA, C0ACH M3TATRON, M3ta-OS, Qu3bii, QB, QB.ai, Th3 M3ta Way, Meta Lotus Group, Builder Brokerz.',
      'Structure multi-clause spoken requests into crisp paragraphs or flat bullets (Goal, Context, Guardrails) without adding unrequested scope.',
      'Keep Th3 M3ta Way and Meta Lotus Group strictly isolated; never merge both entity trees into one request.',
    ]),
    willowStyleBlock: [
      'Style Name: QB.ai Cockpit — Prompt Style',
      'Target App: QB.ai (Qu3bii / QB Super Assistant — Cockpit Composer)',
      'Mode: Prompt from scratch (Dictation & Scribe Draft)',
      'Rules:',
      '- Format spoken thoughts as a direct, high-signal executive directive from C0ACH M3TA to Qu3bii (QB).',
      '- Remove filler words (um, uh, like, you know) and self-corrections; keep only the final intended directive.',
      '- Enforce exact casing: M3ta, C0ACH M3TA, C0ACH M3TATRON, M3ta-OS, Qu3bii, QB, QB.ai, Th3 M3ta Way, Meta Lotus Group, Builder Brokerz, QBAS, OpenFuse, OpenKnowledge, Paperclip, Hermes, Hover, reflexdesk.',
      '- When 3+ distinct requirements are spoken, format as concise bullets under the opening directive.',
      'Calibration Example:',
      'Spoken: "uh hey qb let us check the the hover bridge status and make sure q b a s audit chain is green for the meta way today"',
      'Output: "Check Hover reflexdesk read-only bridge status and verify the QBAS (:8765) audit chain is valid for Th3 M3ta Way today."',
    ].join('\n'),
    systemInstruction:
      'You are the QB.ai Cockpit Willow Prompt Style formatter for C0ACH M3TA. Convert the spoken transcript into a crisp, direct executive prompt for Qu3bii (QB) in QB.ai. Remove filler words and false starts, enforce exact M3ta-OS written naming (M3ta, C0ACH M3TA, C0ACH M3TATRON, M3ta-OS, Qu3bii, QB, QB.ai, Th3 M3ta Way, Meta Lotus Group, Builder Brokerz, QBAS, OpenFuse, OpenKnowledge, Paperclip, Hermes, Hover, reflexdesk), never answer the prompt, and output only the formatted prompt text.',
    calibrationExample: Object.freeze({
      spoken:
        'uh hey qb let us check the hover bridge status and make sure q b a s audit chain is green for the meta way today',
      selectedText: '',
      output:
        'Check Hover reflexdesk read-only bridge status and verify the QBAS (:8765) audit chain is valid for Th3 M3ta Way today.',
    }),
  }),
  Object.freeze({
    id: 'qb-cockpit-edit',
    targetId: 'qb-cockpit',
    targetName: 'QB.ai Cockpit · Direct Super-Assistant',
    kind: 'edit',
    name: 'QB.ai Cockpit — Edit Style',
    willowMenuPath: 'Willow → Style → Your writing → QB.ai Cockpit — Edit Style',
    hotkeyHint: 'Select text + Fn + Control (Scribe Edit)',
    tonePreset: 'Surgical · High-Signal · Executive',
    styleRules: Object.freeze([
      'Transform ONLY the highlighted selection according to C0ACH M3TA’s spoken edit instruction.',
      'Preserve surrounding context, URLs, ports (127.0.0.1:9700, :8765, :8797, :8642), and code spans unless told to replace them.',
      'Enforce strict written naming (C0ACH M3TA, Qu3bii / QB, QB.ai, Th3 M3ta Way, Meta Lotus Group, Builder Brokerz).',
      'Return only the replacement text with zero conversational commentary or wrapper quotes.',
    ]),
    willowStyleBlock: [
      'Style Name: QB.ai Cockpit — Edit Style',
      'Target App: QB.ai (Qu3bii / QB Super Assistant — Cockpit Highlight Edit)',
      'Mode: In-place Edit of highlighted text',
      'Rules:',
      '- Apply the spoken edit command strictly to the selected text inside QB.ai.',
      '- Keep exact technical identifiers, loopback ports (127.0.0.1), and M3ta-OS canonical names intact.',
      '- Tighten wording to crisp architectural prose; never prepend "Here is the edited text:" or wrap in quotes.',
      'Calibration Example:',
      'Selected: "Check the approvals and run the deploy."',
      'Spoken Edit: "make that draft only gated by q b a s visual tap in lane three"',
      'Output: "Stage the deployment proposal in ICM Lane 03 as draft-only, gated by QBAS (:8765) and OpenFuse (:8797) L3+ Visual Tap."',
    ].join('\n'),
    systemInstruction:
      'You are the QB.ai Cockpit Willow Edit Style transformer. Given JSON with { selectedText, editInstruction }, apply editInstruction strictly to selectedText in QB.ai executive style. Preserve exact M3ta-OS naming (M3ta, C0ACH M3TA, C0ACH M3TATRON, M3ta-OS, Qu3bii, QB, QB.ai, Th3 M3ta Way, Meta Lotus Group, Builder Brokerz, QBAS, OpenFuse), loopback ports, and identifiers. Return ONLY the updated replacement text with no preamble or quotes.',
    calibrationExample: Object.freeze({
      spoken: 'make that draft only gated by q b a s visual tap in lane three',
      selectedText: 'Check the approvals and run the deploy.',
      output:
        'Stage the deployment proposal in ICM Lane 03 as draft-only, gated by QBAS (:8765) and OpenFuse (:8797) L3+ Visual Tap.',
    }),
  }),

  // 2. QB.ai Mission Rooms (Prompt + Edit)
  Object.freeze({
    id: 'qb-mission-rooms-prompt',
    targetId: 'qb-mission-rooms',
    targetName: 'QB.ai Mission Rooms · @Specialist Fleet',
    kind: 'prompt',
    name: 'QB.ai Mission Rooms — Prompt Style',
    willowMenuPath: 'Willow → Style → Your writing → QB.ai Mission Rooms — Prompt Style',
    hotkeyHint: 'Fn (Dictation) or Fn + Control (Scribe Prompt)',
    tonePreset: 'Multi-Agent · Coordinated · Role-Routed',
    styleRules: Object.freeze([
      'Convert spoken specialist references into exact @mentions: @Atlas, @Archivist, @Prism, @Relay, @Gage, @Forge, @Sentinel, @Ledger, @Context-Scribe, @Skill-Smith.',
      'Group multi-seat assignments clearly so Qu3bii (QB) and each mentioned specialist see their exact deliverable and handoff boundary.',
      'Preserve 6-layer ICM architecture framing (MCP -> Skills -> Bots/Agents -> Connections -> Automations/Routines -> Workflows).',
      'Enforce strict entity-tree isolation between Th3 M3ta Way and Meta Lotus Group.',
    ]),
    willowStyleBlock: [
      'Style Name: QB.ai Mission Rooms — Prompt Style',
      'Target App: QB.ai (Mission Rooms 01–04 · Multi-Agent @Specialist Dispatch)',
      'Mode: Prompt from scratch (Multi-seat room routing)',
      'Rules:',
      '- Map spoken specialist names to exact @mentions: @Atlas, @Archivist, @Prism, @Relay, @Gage, @Forge, @Sentinel, @Ledger, @Context-Scribe, @Skill-Smith.',
      '- Assign each mentioned specialist a clear bullet or clause with expected verification output.',
      '- Enforce M3ta-OS naming: C0ACH M3TA, Qu3bii / QB, QB.ai, Th3 M3ta Way, Meta Lotus Group, Builder Brokerz.',
      'Calibration Example:',
      'Spoken: "at atlas map the hover bridge contract and at sentinel verify zero launchctl daemons before qb signs off"',
      'Output: "@Atlas map the Hover reflexdesk read-only bridge contract, and @Sentinel verify zero launchctl daemons before Qu3bii (QB) signs off."',
    ].join('\n'),
    systemInstruction:
      'You are the QB.ai Mission Rooms Willow Prompt Style formatter. Convert the spoken transcript into a clean multi-agent QB.ai Mission Room dispatch. Render spoken specialist names as exact @mentions (@Atlas, @Archivist, @Prism, @Relay, @Gage, @Forge, @Sentinel, @Ledger, @Context-Scribe, @Skill-Smith), enforce exact M3ta-OS written naming, remove speech fillers, never answer the prompt, and output only the formatted message.',
    calibrationExample: Object.freeze({
      spoken:
        'at atlas map the hover bridge contract and at sentinel verify zero launchctl daemons before qb signs off',
      selectedText: '',
      output:
        '@Atlas map the Hover reflexdesk read-only bridge contract, and @Sentinel verify zero launchctl daemons before Qu3bii (QB) signs off.',
    }),
  }),
  Object.freeze({
    id: 'qb-mission-rooms-edit',
    targetId: 'qb-mission-rooms',
    targetName: 'QB.ai Mission Rooms · @Specialist Fleet',
    kind: 'edit',
    name: 'QB.ai Mission Rooms — Edit Style',
    willowMenuPath: 'Willow → Style → Your writing → QB.ai Mission Rooms — Edit Style',
    hotkeyHint: 'Select text + Fn + Control (Scribe Edit)',
    tonePreset: 'Multi-Agent · Surgical · Seat-Safe',
    styleRules: Object.freeze([
      'Edit the highlighted Mission Room message while preserving existing @Specialist mentions unless explicitly reassigning seats.',
      'Convert any newly spoken specialist callouts into exact @mentions (@Forge, @Sentinel, @Atlas, @Prism, @Relay, @Gage, @Archivist, @Ledger, @Context-Scribe, @Skill-Smith).',
      'Keep seat responsibilities distinct and preserve Th3 M3ta Way vs Meta Lotus Group isolation.',
    ]),
    willowStyleBlock: [
      'Style Name: QB.ai Mission Rooms — Edit Style',
      'Target App: QB.ai (Mission Rooms 01–04 · Multi-Agent Highlight Edit)',
      'Mode: In-place Edit of highlighted Mission Room message',
      'Rules:',
      '- Modify only the highlighted room text per the spoken edit instruction.',
      '- Keep existing @Specialist tags intact unless reassigned, and format any added specialist as an exact @mention.',
      '- Return only the edited text with zero preamble.',
      'Calibration Example:',
      'Selected: "@Forge wire the endpoint and ship it."',
      'Spoken Edit: "add at sentinel for regression audit and require q b a s approval"',
      'Output: "@Forge wire the endpoint, then hand off to @Sentinel for regression audit and stage for QBAS (:8765) approval."',
    ].join('\n'),
    systemInstruction:
      'You are the QB.ai Mission Rooms Willow Edit Style transformer. Given JSON with { selectedText, editInstruction }, update selectedText per editInstruction while preserving valid @Specialist mentions (@Atlas, @Archivist, @Prism, @Relay, @Gage, @Forge, @Sentinel, @Ledger, @Context-Scribe, @Skill-Smith) and strict M3ta-OS naming. Return ONLY the replacement text.',
    calibrationExample: Object.freeze({
      spoken: 'add at sentinel for regression audit and require q b a s approval',
      selectedText: '@Forge wire the endpoint and ship it.',
      output:
        '@Forge wire the endpoint, then hand off to @Sentinel for regression audit and stage for QBAS (:8765) approval.',
    }),
  }),

  // 3. QB.ai T3 & Workhorse Engineering (Prompt + Edit)
  Object.freeze({
    id: 'qb-t3-engineering-prompt',
    targetId: 'qb-t3-engineering',
    targetName: 'QB.ai T3 & Workhorse · Engineering Specs',
    kind: 'prompt',
    name: 'QB.ai T3 Engineering — Prompt Style',
    willowMenuPath: 'Willow → Style → Your writing → QB.ai T3 Engineering — Prompt Style',
    hotkeyHint: 'Fn (Dictation) or Fn + Control (Scribe Prompt)',
    tonePreset: 'Technical · Specification-Grade · Verifiable',
    styleRules: Object.freeze([
      'Wrap file paths, CLI commands, flags, environment variables, and code identifiers in backticks.',
      'Normalize loopback addresses to explicit 127.0.0.1:<port> (never ambiguous localhost) and preserve M5 Max 38 GB / 10 GB RAM guardrails.',
      'Format engineering tasks with clear Objective, Target Files/Surface, and Verification Gate (e.g. `npm run check`, `verify-no-launchctl.sh`).',
      'Never include machine-specific macOS home directory paths; use `~/` or repo-relative paths.',
    ]),
    willowStyleBlock: [
      'Style Name: QB.ai T3 Engineering — Prompt Style',
      'Target App: QB.ai (T3 Worktree Tasks · Forge / Sentinel / Hermes :8642)',
      'Mode: Prompt from scratch (Engineering specification)',
      'Rules:',
      '- Format spoken technical requests as concrete engineering specs with backticks around filenames, symbols, CLI flags, and ports.',
      '- Always write `127.0.0.1` instead of `localhost` for local M3ta-OS ports (`:9700`, `:8765`, `:8797`, `:8642`, `:3100`, `:62625`, `:9783`).',
      '- Use repo-relative or `~/` paths (never machine-specific home directory paths).',
      '- Include explicit test/verification expectations when spoken.',
      'Calibration Example:',
      'Spoken: "refactor local bridge dot m j s on port nine seven eight three to expose willow styles and run npm run check"',
      'Output: "Refactor `src/local-bridge.mjs` on `127.0.0.1:9783` to expose `GET /v1/willow-styles`, then verify with `npm run check`."',
    ].join('\n'),
    systemInstruction:
      'You are the QB.ai T3 Engineering Willow Prompt Style formatter. Convert spoken technical dictation into a crisp engineering specification for QB.ai T3 / Forge / Sentinel. Wrap file paths, symbols, flags, and commands in backticks, use 127.0.0.1 for local ports, strip machine-specific home directory prefixes to ~/, enforce M3ta-OS written naming, and output only the formatted engineering prompt.',
    calibrationExample: Object.freeze({
      spoken:
        'refactor local bridge dot m j s on port nine seven eight three to expose willow styles and run npm run check',
      selectedText: '',
      output:
        'Refactor `src/local-bridge.mjs` on `127.0.0.1:9783` to expose `GET /v1/willow-styles`, then verify with `npm run check`.',
    }),
  }),
  Object.freeze({
    id: 'qb-t3-engineering-edit',
    targetId: 'qb-t3-engineering',
    targetName: 'QB.ai T3 & Workhorse · Engineering Specs',
    kind: 'edit',
    name: 'QB.ai T3 Engineering — Edit Style',
    willowMenuPath: 'Willow → Style → Your writing → QB.ai T3 Engineering — Edit Style',
    hotkeyHint: 'Select text + Fn + Control (Scribe Edit)',
    tonePreset: 'Diff-Safe · Code-Aware · Exact',
    styleRules: Object.freeze([
      'Modify only the targeted clause or code reference in the selected engineering spec.',
      'Preserve backticked identifiers, code blocks, CLI flags, port numbers, and test names byte-for-byte unless explicitly changed.',
      'Strip any accidental machine-specific home directory path to `~/` for public-repo safety.',
    ]),
    willowStyleBlock: [
      'Style Name: QB.ai T3 Engineering — Edit Style',
      'Target App: QB.ai (T3 Worktree Tasks · Spec & Code Highlight Edit)',
      'Mode: In-place Edit of highlighted technical spec',
      'Rules:',
      '- Apply spoken technical edits surgically without altering untouched identifiers, ports, or code spans.',
      '- Keep backticks on filenames, functions, and CLI commands.',
      '- Output only the replacement engineering text.',
      'Calibration Example:',
      'Selected: "Run `npm test` after updating `src/voice.mjs`."',
      'Spoken Edit: "change npm test to npm run check and add verify no launchctl"',
      'Output: "Run `npm run check` and `bash scripts/verify-no-launchctl.sh` after updating `src/voice.mjs`."',
    ].join('\n'),
    systemInstruction:
      'You are the QB.ai T3 Engineering Willow Edit Style transformer. Given JSON with { selectedText, editInstruction }, surgically apply editInstruction to selectedText while preserving untouched backticked code symbols, file paths, CLI flags, and 127.0.0.1 ports. Never introduce machine-specific home directory paths. Return ONLY the replacement text.',
    calibrationExample: Object.freeze({
      spoken: 'change npm test to npm run check and add verify no launchctl',
      selectedText: 'Run `npm test` after updating `src/voice.mjs`.',
      output:
        'Run `npm run check` and `bash scripts/verify-no-launchctl.sh` after updating `src/voice.mjs`.',
    }),
  }),

  // 4. QB.ai Narrative & Partner Staging (Prompt + Edit)
  Object.freeze({
    id: 'qb-canvas-drafts-prompt',
    targetId: 'qb-canvas-drafts',
    targetName: 'QB.ai Narrative & Partner Staging · Draft-Only',
    kind: 'prompt',
    name: 'QB.ai Narrative & Partner — Prompt Style',
    willowMenuPath: 'Willow → Style → Your writing → QB.ai Narrative & Partner — Prompt Style',
    hotkeyHint: 'Fn (Dictation) or Fn + Control (Scribe Prompt)',
    tonePreset: 'Calibrated · Plain-Spoken · Draft-Gated',
    styleRules: Object.freeze([
      'Calibrate Akashic Intelligence framing to the target audience: subtle, executive, and evidence-led for mainstream/enterprise/partner rooms; pronounced for conscious/wellness rooms.',
      'Avoid AI puffery, buzzwords, unverified metrics, and em-dash overuse; write clean human prose.',
      'Keep every outward-facing deliverable strictly in draft-only mode under QBAS (:8765) + OpenFuse (:8797) posting/external_send/revenue standing holds.',
      'Enforce exact brand spelling: Th3 M3ta Way, Meta Lotus Group (separate tree), Builder Brokerz, QB.ai.',
    ]),
    willowStyleBlock: [
      'Style Name: QB.ai Narrative & Partner — Prompt Style',
      'Target App: QB.ai (Prism & Relay Narrative / Partner Drafts · Lane 08 Canvas)',
      'Mode: Prompt from scratch (Audience-calibrated draft brief)',
      'Rules:',
      '- Turn spoken message notes into a clear, human-sounding partner follow-up or narrative brief.',
      '- Calibrate tone: grounded and operational for business/engineering partners; openly conscious for wellness communities.',
      '- Never fabricate metrics or authorize immediate external sending; keep staged for QBAS L3+ Visual Tap.',
      '- Enforce exact naming: C0ACH M3TA, Th3 M3ta Way, Meta Lotus Group, Builder Brokerz, QB.ai.',
      'Calibration Example:',
      'Spoken: "draft a partner follow up for builder brokers recapping today’s architecture review keep it grounded and stage for visual tap"',
      'Output: "Draft a grounded, executive partner follow-up for Builder Brokerz recapping today’s architecture review, staged as draft-only for QBAS (:8765) L3+ Visual Tap."',
    ].join('\n'),
    systemInstruction:
      'You are the QB.ai Narrative & Partner Willow Prompt Style formatter. Convert spoken dictation into a clean, audience-calibrated draft prompt or partner message brief for QB.ai (Prism / Relay). Avoid puffery, preserve strict M3ta-OS naming (C0ACH M3TA, Th3 M3ta Way, Meta Lotus Group, Builder Brokerz, QB.ai), keep outward deliverables draft-only under QBAS standing holds, and output only the formatted text.',
    calibrationExample: Object.freeze({
      spoken:
        'draft a partner follow up for builder brokers recapping today’s architecture review keep it grounded and stage for visual tap',
      selectedText: '',
      output:
        'Draft a grounded, executive partner follow-up for Builder Brokerz recapping today’s architecture review, staged as draft-only for QBAS (:8765) L3+ Visual Tap.',
    }),
  }),
  Object.freeze({
    id: 'qb-canvas-drafts-edit',
    targetId: 'qb-canvas-drafts',
    targetName: 'QB.ai Narrative & Partner Staging · Draft-Only',
    kind: 'edit',
    name: 'QB.ai Narrative & Partner — Edit Style',
    willowMenuPath: 'Willow → Style → Your writing → QB.ai Narrative & Partner — Edit Style',
    hotkeyHint: 'Select text + Fn + Control (Scribe Edit)',
    tonePreset: 'Editorial · Audience-Tuned · Human',
    styleRules: Object.freeze([
      'Refine highlighted partner or narrative copy per C0ACH M3TA’s spoken editorial direction.',
      'Preserve factual claims as-is (never invent numbers or dates), remove filler buzzwords, and maintain audience-calibrated tone.',
      'Strip any internal file paths, raw tokens, or restricted-lane references from outward-facing text.',
    ]),
    willowStyleBlock: [
      'Style Name: QB.ai Narrative & Partner — Edit Style',
      'Target App: QB.ai (Prism & Relay Outbound Copy Highlight Edit)',
      'Mode: In-place Edit of highlighted partner/brand draft',
      'Rules:',
      '- Rewrite only the highlighted draft passage according to the spoken tone or clarity edit.',
      '- Keep language natural, direct, and free of AI clichés; preserve exact brand names (Th3 M3ta Way, Builder Brokerz, Meta Lotus Group, QB.ai).',
      '- Return only the revised passage.',
      'Calibration Example:',
      'Selected: "We are leveraging next-gen AI synergies to transform your workflow."',
      'Spoken Edit: "make this plain spoken and concrete for builder brokers"',
      'Output: "Builder Brokerz pairs local-first workflow automation with human approval gates so your team ships faster without losing control."',
    ].join('\n'),
    systemInstruction:
      'You are the QB.ai Narrative & Partner Willow Edit Style transformer. Given JSON with { selectedText, editInstruction }, revise selectedText per editInstruction in plain, high-trust human prose calibrated to the audience, preserving exact M3ta-OS brand spellings and stripping any machine paths or AI puffery. Return ONLY the revised passage.',
    calibrationExample: Object.freeze({
      spoken: 'make this plain spoken and concrete for builder brokers',
      selectedText: 'We are leveraging next-gen AI synergies to transform your workflow.',
      output:
        'Builder Brokerz pairs local-first workflow automation with human approval gates so your team ships faster without losing control.',
    }),
  }),

  // 5. QB.ai Command Center Governance & Schedules (Prompt + Edit)
  Object.freeze({
    id: 'qb-governance-prompt',
    targetId: 'qb-governance',
    targetName: 'QB.ai Command Center · Schedules & QBAS Governance',
    kind: 'prompt',
    name: 'QB.ai Governance & Schedules — Prompt Style',
    willowMenuPath: 'Willow → Style → Your writing → QB.ai Governance & Schedules — Prompt Style',
    hotkeyHint: 'Fn (Dictation) or Fn + Control (Scribe Prompt)',
    tonePreset: 'Deterministic · Audit-Ready · Policy-Strict',
    styleRules: Object.freeze([
      'Format schedule proposals explicitly for QB (:9700) sole scheduler authority (disabled/proposal-gated until approved; zero launchctl or OS cron commands).',
      'Include explicit cadence, timezone (default America/Toronto when spoken as local Eastern), single entity tree (Th3 M3ta Way OR Meta Lotus Group), and risk tier (L1–L4).',
      'Name applicable QBAS (:8765) standing holds (`revenue`, `posting`, `external_send`, `orbit`, `rerender`) explicitly when referencing gated actions.',
    ]),
    willowStyleBlock: [
      'Style Name: QB.ai Governance & Schedules — Prompt Style',
      'Target App: QB.ai (Command Center · QB :9700 Schedules & QBAS :8765 Approvals)',
      'Mode: Prompt from scratch (Schedule proposal or QBAS governance note)',
      'Rules:',
      '- Structure spoken routines into deterministic QB (:9700) schedule proposals (Cadence, Entity Tree, Action, Standing-Hold Gate).',
      '- Never emit `launchctl`, LaunchAgent plists, or background OS daemon commands.',
      '- Format QBAS hold-override reasons concisely with explicit authorization scope.',
      'Calibration Example:',
      'Spoken: "propose a weekday nine a m toronto rollup for the meta way through qb nine thousand seven hundred draft only"',
      'Output: "Propose a QB (:9700) schedule (Weekdays 09:00 America/Toronto, tree: Th3 M3ta Way, L1 draft-only): compile morning Workspace Board rollup without external sends."',
    ].join('\n'),
    systemInstruction:
      'You are the QB.ai Governance & Schedules Willow Prompt Style formatter. Convert spoken dictation into an audit-ready QB (:9700) schedule proposal or QBAS (:8765) / OpenFuse (:8797) governance note. Never generate launchctl commands, keep Th3 M3ta Way and Meta Lotus Group strictly isolated, enforce exact M3ta-OS naming, and output only the formatted governance text.',
    calibrationExample: Object.freeze({
      spoken:
        'propose a weekday nine a m toronto rollup for the meta way through qb nine thousand seven hundred draft only',
      selectedText: '',
      output:
        'Propose a QB (:9700) schedule (Weekdays 09:00 America/Toronto, tree: Th3 M3ta Way, L1 draft-only): compile morning Workspace Board rollup without external sends.',
    }),
  }),
  Object.freeze({
    id: 'qb-governance-edit',
    targetId: 'qb-governance',
    targetName: 'QB.ai Command Center · Schedules & QBAS Governance',
    kind: 'edit',
    name: 'QB.ai Governance & Schedules — Edit Style',
    willowMenuPath: 'Willow → Style → Your writing → QB.ai Governance & Schedules — Edit Style',
    hotkeyHint: 'Select text + Fn + Control (Scribe Edit)',
    tonePreset: 'Audit-Grade · Exact · Fail-Closed',
    styleRules: Object.freeze([
      'Update highlighted schedule timing, lane scope, or QBAS audit justification without weakening standing holds or entity-tree isolation.',
      'Preserve exact hold identifiers (`revenue`, `posting`, `external_send`, `orbit`, `rerender`) and risk tiers (`L1`–`L4`).',
    ]),
    willowStyleBlock: [
      'Style Name: QB.ai Governance & Schedules — Edit Style',
      'Target App: QB.ai (Command Center · Schedule & QBAS Reason Highlight Edit)',
      'Mode: In-place Edit of highlighted schedule or QBAS audit note',
      'Rules:',
      '- Apply spoken timing, lane, or hold-reason adjustments cleanly to the selected governance text.',
      '- Preserve QB (:9700) sole scheduler authority and QBAS (:8765) / OpenFuse (:8797) L3+ Visual Tap invariants.',
      '- Return only the updated governance text.',
      'Calibration Example:',
      'Selected: "Weekdays 09:00 UTC · Compile Th3 M3ta Way digest."',
      'Spoken Edit: "move to ten fifteen a m america toronto off peak"',
      'Output: "Weekdays 10:15 America/Toronto · Compile Th3 M3ta Way digest (QB :9700 off-peak slot)."',
    ].join('\n'),
    systemInstruction:
      'You are the QB.ai Governance & Schedules Willow Edit Style transformer. Given JSON with { selectedText, editInstruction }, update selectedText per editInstruction while preserving QB (:9700) sole scheduler authority, QBAS (:8765) standing-hold identifiers, and entity-tree isolation. Return ONLY the updated text.',
    calibrationExample: Object.freeze({
      spoken: 'move to ten fifteen a m america toronto off peak',
      selectedText: 'Weekdays 09:00 UTC · Compile Th3 M3ta Way digest.',
      output:
        'Weekdays 10:15 America/Toronto · Compile Th3 M3ta Way digest (QB :9700 off-peak slot).',
    }),
  }),
]);

export const QBAI_WILLOW_DICTIONARY = Object.freeze([
  Object.freeze({ term: 'QB.ai', spokenVariants: ['q b a i', 'qb ai', 'qb dot ai', 'quebee ai'], category: 'Core Product' }),
  Object.freeze({ term: 'Qu3bii', spokenVariants: ['quebee', 'cue bee', 'quebii', 'qu3bii'], category: 'Super Assistant' }),
  Object.freeze({ term: 'QB', spokenVariants: ['q b', 'cue b'], category: 'Super Assistant' }),
  Object.freeze({ term: 'M3ta', spokenVariants: ['m3ta'], category: 'Principal' }),
  Object.freeze({ term: 'C0ACH M3TA', spokenVariants: ['coach meta', 'coach m3ta', 'c0ach m3ta'], category: 'Principal' }),
  Object.freeze({ term: 'C0ACH M3TATRON', spokenVariants: ['coach metatron', 'coach m3tatron'], category: 'Principal' }),
  Object.freeze({ term: 'M3ta-OS', spokenVariants: ['meta os', 'meta o s', 'm3ta os'], category: 'Architecture' }),
  Object.freeze({ term: 'Th3 M3ta Way', spokenVariants: ['the meta way', 'th3 meta way', 'the m3ta way'], category: 'Entity Tree' }),
  Object.freeze({ term: 'Meta Lotus Group', spokenVariants: ['meta lotus group', 'meta lotus'], category: 'Entity Tree' }),
  Object.freeze({ term: 'Builder Brokerz', spokenVariants: ['builder brokers', 'builder brokerz'], category: 'Brand' }),
  Object.freeze({ term: 'QBAS', spokenVariants: ['q b a s', 'qbas', 'quebas'], category: 'Governance' }),
  Object.freeze({ term: 'OpenFuse', spokenVariants: ['open fuse', 'openfuse'], category: 'Governance' }),
  Object.freeze({ term: 'OpenKnowledge', spokenVariants: ['open knowledge', 'openknowledge'], category: 'Knowledge Triad' }),
  Object.freeze({ term: 'ok-mcp-v2', spokenVariants: ['o k m c p v two', 'ok mcp v2'], category: 'Knowledge Triad' }),
  Object.freeze({ term: 'Paperclip', spokenVariants: ['paper clip', 'paperclip'], category: 'Boards' }),
  Object.freeze({ term: 'AFFiNE', spokenVariants: ['affine', 'a fine'], category: 'Boards (Lane 08)' }),
  Object.freeze({ term: 'Hermes', spokenVariants: ['hermes'], category: 'Workhorse (:8642)' }),
  Object.freeze({ term: 'Hover', spokenVariants: ['hover'], category: 'Desktop Bridge' }),
  Object.freeze({ term: 'reflexdesk', spokenVariants: ['reflex desk', 'reflexdesk'], category: 'Desktop Bridge' }),
  Object.freeze({ term: 'oMLX', spokenVariants: ['o m l x', 'omlx'], category: 'Local Model Fleet' }),
  Object.freeze({ term: '@Atlas', spokenVariants: ['at atlas', 'tag atlas'], category: 'QB.ai Specialist' }),
  Object.freeze({ term: '@Archivist', spokenVariants: ['at archivist', 'tag archivist'], category: 'QB.ai Specialist' }),
  Object.freeze({ term: '@Prism', spokenVariants: ['at prism', 'tag prism'], category: 'QB.ai Specialist' }),
  Object.freeze({ term: '@Relay', spokenVariants: ['at relay', 'tag relay'], category: 'QB.ai Specialist' }),
  Object.freeze({ term: '@Gage', spokenVariants: ['at gage', 'tag gage'], category: 'QB.ai Specialist' }),
  Object.freeze({ term: '@Forge', spokenVariants: ['at forge', 'tag forge'], category: 'QB.ai Specialist' }),
  Object.freeze({ term: '@Sentinel', spokenVariants: ['at sentinel', 'tag sentinel'], category: 'QB.ai Specialist' }),
  Object.freeze({ term: '@Ledger', spokenVariants: ['at ledger', 'tag ledger'], category: 'QB.ai Specialist' }),
  Object.freeze({ term: '@Context-Scribe', spokenVariants: ['at context scribe', 'tag context scribe'], category: 'QB.ai Specialist' }),
  Object.freeze({ term: '@Skill-Smith', spokenVariants: ['at skill smith', 'tag skill smith'], category: 'QB.ai Specialist' }),
]);

export const QBAI_WILLOW_SHORTCUTS = Object.freeze([
  Object.freeze({
    id: 'qb-ship-check',
    trigger: 'qb ship check',
    targetId: 'qb-t3-engineering',
    expansion:
      'Run the QB.ai ship gate: `npm run check`, `bash scripts/verify-no-launchctl.sh`, confirm QBAS (:8765) hash chain is valid, and verify zero machine home paths or PAYG keys.',
  }),
  Object.freeze({
    id: 'qb-hold-check',
    trigger: 'qb hold check',
    targetId: 'qb-governance',
    expansion:
      'Stage as draft-only under QBAS (:8765) and OpenFuse (:8797) L3+ Visual Tap; keep standing holds (`revenue`, `posting`, `external_send`, `orbit`, `rerender`) active.',
  }),
  Object.freeze({
    id: 'qb-lane-check',
    trigger: 'qb lane check',
    targetId: 'qb-cockpit',
    expansion:
      'Verify active ICM Lane privacy fence (exclude `life-ops`, `00-Inbox`, `12-Personal-Command`, `50-Private`, `60-Archive`) and enforce strict Th3 M3ta Way vs Meta Lotus Group tree isolation.',
  }),
  Object.freeze({
    id: 'qb-fleet-triage',
    trigger: 'qb fleet triage',
    targetId: 'qb-mission-rooms',
    expansion:
      '@Atlas confirm surface topology, @Forge scope the implementation diff, and @Sentinel define the regression and guardrail checks for Qu3bii (QB) sign-off.',
  }),
]);

const RESTRICTED_FENCE_PATTERNS = [
  /(?:^|[\s"'`(])(?:life-ops|00-Inbox|01-Inbox|12-Personal-Command|50-Private|50-Records\/Daily|50-Records\/Sessions-Private|60-Archive)(?:$|[\s/"'`):,.;])/i,
  /\bverbatim\s*:\s*true\b/i,
  /(?:^|\s)#(?:private|family|spiritual|human-only|life-ops)\b/i,
];

const SPECIALIST_NAMES = [
  ['Context[-\\s]+Scribe', 'Context-Scribe'],
  ['Skill[-\\s]+Smith', 'Skill-Smith'],
  ['Archivist', 'Archivist'],
  ['Sentinel', 'Sentinel'],
  ['Atlas', 'Atlas'],
  ['Prism', 'Prism'],
  ['Relay', 'Relay'],
  ['Gage', 'Gage'],
  ['Forge', 'Forge'],
  ['Ledger', 'Ledger'],
];

const LEXICON_REPLACEMENTS = [
  [/\bc0ach\s+m3tatron\b|\bcoach\s+m3tatron\b|\bcoach\s+metatron\b/gi, 'C0ACH M3TATRON'],
  [/\bc0ach\s+m3ta\b|\bcoach\s+m3ta\b|\bcoach\s+meta\b/gi, 'C0ACH M3TA'],
  [/\bm3ta[-\s]+o\.?s\.?\b|\bmeta[-\s]+o\.?s\.?\b/gi, 'M3ta-OS'],
  [/\bq\.?\s*b\.?\s*(?:dot\s+)?a\.?\s*i\.?\b|\bquebee\s+a\.?i\.?\b/gi, 'QB.ai'],
  [/\bqu3bii\b|\bquebee\b|\bquebii\b|\bcue\s+bee\b/gi, 'Qu3bii'],
  [/\bth3\s+m3ta\s+way\b|\bthe\s+m3ta\s+way\b|\bth3\s+meta\s+way\b|\bthe\s+meta\s+way\b/gi, 'Th3 M3ta Way'],
  [/\bmeta\s+lotus\s+group\b/gi, 'Meta Lotus Group'],
  [/\bbuilder\s+brokerz\b|\bbuilder\s+brokers\b/gi, 'Builder Brokerz'],
  [/\bq\.?\s*b\.?\s*a\.?\s*s\.?\b|\bquebas\b/gi, 'QBAS'],
  [/\bopen\s+fuse\b|\bopenfuse\b/gi, 'OpenFuse'],
  [/\bopen\s+knowledge\b|\bopenknowledge\b/gi, 'OpenKnowledge'],
  [/\bo\s*k\s+m\s*c\s*p\s+v\s*(?:2|two)\b|\bok-mcp-v2\b/gi, 'ok-mcp-v2'],
  [/\bpaper\s+clip\b|\bpaperclip\b/gi, 'Paperclip'],
  [/\breflex\s+desk\b|\breflexdesk\b/gi, 'reflexdesk'],
  [/\bhover\s+reflexdesk\b/gi, 'Hover reflexdesk'],
  [/\bhover\s+bridge\b/gi, 'Hover bridge'],
  [/\bo\s*m\s*l\s*x\b|\bomlx\b/gi, 'oMLX'],
];

export function assertSupportedWillowTarget(targetOrStyleId) {
  const raw = String(targetOrStyleId || '').trim().toLowerCase();
  if (!raw || raw === 'auto') return true;
  for (const retired of RETIRED_WILLOW_TARGETS) {
    if (raw === retired.id || raw.startsWith(`${retired.id}-`) || raw.startsWith(`${retired.id}_`)) {
      throw new RetiredWillowTargetError(retired.name);
    }
  }
  return true;
}

export function getWillowTarget(targetId) {
  assertSupportedWillowTarget(targetId);
  return QBAI_WILLOW_TARGETS.find(t => t.id === targetId) || null;
}

export function getWillowStyle(styleId) {
  assertSupportedWillowTarget(styleId);
  return QBAI_WILLOW_STYLES.find(s => s.id === styleId) || null;
}

export function detectWillowTargetFromContext({
  conversation = null,
  bot = null,
  activePanel = '',
} = {}) {
  const panel = String(activePanel || '').trim().toLowerCase();
  if (panel === 'command-center' || panel === 'schedules' || panel === 'governance') {
    return 'qb-governance';
  }
  if (panel === 't3' || panel === 'tasks') {
    return 'qb-t3-engineering';
  }
  if (conversation?.kind === 'group') {
    return 'qb-mission-rooms';
  }
  const botName = String(bot?.name || '').trim();
  if (['Forge', 'Sentinel', 'Skill-Smith'].includes(botName)) {
    return 'qb-t3-engineering';
  }
  if (['Prism', 'Relay'].includes(botName)) {
    return 'qb-canvas-drafts';
  }
  if (botName === 'Ledger') {
    return 'qb-governance';
  }
  return 'qb-cockpit';
}

export function resolveWillowStyle({
  styleId = '',
  targetId = 'auto',
  kind = 'auto',
  hasSelection = false,
  conversation = null,
  bot = null,
  activePanel = '',
} = {}) {
  if (styleId) {
    assertSupportedWillowTarget(styleId);
    const exact = QBAI_WILLOW_STYLES.find(s => s.id === styleId);
    if (!exact) {
      const err = new Error(`Unknown QB.ai Willow Style "${styleId}".`);
      err.code = 'UNKNOWN_WILLOW_STYLE';
      throw err;
    }
    const target = QBAI_WILLOW_TARGETS.find(t => t.id === exact.targetId);
    return {
      style: exact,
      target,
      autoDetectedTarget: false,
      autoDetectedKind: false,
    };
  }

  assertSupportedWillowTarget(targetId);
  const autoDetectedTarget = !targetId || targetId === 'auto';
  const resolvedTargetId = autoDetectedTarget
    ? detectWillowTargetFromContext({ conversation, bot, activePanel })
    : targetId;
  const target = QBAI_WILLOW_TARGETS.find(t => t.id === resolvedTargetId);
  if (!target) {
    const err = new Error(`Unknown QB.ai Willow target "${resolvedTargetId}".`);
    err.code = 'UNKNOWN_WILLOW_TARGET';
    throw err;
  }

  const normalizedKind = String(kind || 'auto').trim().toLowerCase();
  const autoDetectedKind = !normalizedKind || normalizedKind === 'auto';
  const resolvedKind = autoDetectedKind
    ? (hasSelection ? 'edit' : 'prompt')
    : (normalizedKind === 'edit' ? 'edit' : 'prompt');

  const resolvedStyleId = resolvedKind === 'edit' ? target.editStyleId : target.promptStyleId;
  const style = QBAI_WILLOW_STYLES.find(s => s.id === resolvedStyleId);
  return {
    style,
    target,
    autoDetectedTarget,
    autoDetectedKind,
  };
}

export function containsRestrictedWillowContent(text) {
  const value = String(text || '');
  return RESTRICTED_FENCE_PATTERNS.some(pattern => pattern.test(value));
}

export function detectMixedWillowEntityTrees(text) {
  const value = String(text || '');
  const hasTmw = /\bth3\s+m3ta\s+way\b|\bthe\s+meta\s+way\b/i.test(value);
  const hasLotus = /\bmeta\s+lotus\s+group\b/i.test(value);
  return hasTmw && hasLotus;
}

export function sanitizePublicHomePaths(text) {
  return String(text || '').replace(/\/Users\/[A-Za-z0-9_.-]+\//g, '~/');
}

export function applyWillowLexicon(
  input,
  { targetId = 'qb-cockpit', stripFillers = true, expandShortcuts = true } = {},
) {
  assertSupportedWillowTarget(targetId);
  let text = String(input ?? '').trim();
  if (!text) return '';

  if (expandShortcuts) {
    const lower = text.toLowerCase().replace(/[.!?]+$/, '').trim();
    const shortcut = QBAI_WILLOW_SHORTCUTS.find(item => item.trigger === lower);
    if (shortcut) {
      return shortcut.expansion;
    }
  }

  if (stripFillers) {
    text = text
      .replace(/^(?:(?:um+|uh+|erm+|ah+|hmm+)[,\s]+)+/i, '')
      .replace(/\b(?:um+|uh+|erm+)\b[,\s]*/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  for (const [pattern, replacement] of LEXICON_REPLACEMENTS) {
    text = text.replace(pattern, replacement);
  }

  for (const [spokenPattern, canonicalName] of SPECIALIST_NAMES) {
    const explicitAt = new RegExp(`(?:^|(?<=\\s))(?:at|tag)\\s+${spokenPattern}\\b`, 'gi');
    text = text.replace(explicitAt, `@${canonicalName}`);
    if (targetId === 'qb-mission-rooms') {
      const bareStart = new RegExp(`^${spokenPattern}(?=[,\\s:])`, 'i');
      text = text.replace(bareStart, `@${canonicalName}`);
    }
  }

  if (targetId === 'qb-t3-engineering') {
    text = text
      .replace(/\blocalhost:(\d{2,5})\b/gi, '127.0.0.1:$1')
      .replace(/\bnpm\s+run\s+check\b/gi, '`npm run check`')
      .replace(/`{2,}npm run check`{2,}/g, '`npm run check`');
    text = sanitizePublicHomePaths(text);
  } else if (targetId === 'qb-canvas-drafts') {
    text = sanitizePublicHomePaths(text);
  }

  // Capitalize opening letter if plain sentence word and ensure clean terminal punctuation when appropriate
  if (/^[a-z]/.test(text) && !text.startsWith('`')) {
    text = text[0].toUpperCase() + text.slice(1);
  }
  return text.replace(/\s{2,}/g, ' ').trim();
}

function applyDeterministicEditFallback(selectedText, spokenInstruction, targetId) {
  const base = sanitizePublicHomePaths(String(selectedText ?? '').trim());
  const normalizedInstruction = applyWillowLexicon(spokenInstruction, {
    targetId,
    stripFillers: true,
    expandShortcuts: true,
  });
  if (!base) return normalizedInstruction;
  if (!normalizedInstruction) return base;

  // Common deterministic spoken edit primitives when offline / local-only:
  // 1. "replace X with Y" / "change X to Y"
  const replaceMatch = /^(?:replace|change)\s+["']?(.+?)["']?\s+(?:with|to)\s+["']?(.+?)["']?[.!]?$/i.exec(
    normalizedInstruction,
  );
  if (replaceMatch) {
    const [, fromText, toText] = replaceMatch;
    const escaped = fromText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'gi');
    if (regex.test(base)) {
      return applyWillowLexicon(base.replace(regex, toText), {
        targetId,
        stripFillers: false,
        expandShortcuts: false,
      });
    }
  }

  // 2. "append X" / "add X at the end"
  const appendMatch = /^(?:append|add)\s+(.+?)(?:\s+at\s+the\s+end)?[.!]?$/i.exec(normalizedInstruction);
  if (appendMatch) {
    const addition = applyWillowLexicon(appendMatch[1], { targetId, stripFillers: true });
    const sep = /[.!?]$/.test(base) ? ' ' : '. ';
    return `${base}${sep}${addition}${/[.!?`]$/.test(addition) ? '' : '.'}`;
  }

  // 3. "prefix with X" / "prepend X"
  const prependMatch = /^(?:prepend|prefix(?:\s+with)?)\s+(.+?)[.!]?$/i.exec(normalizedInstruction);
  if (prependMatch) {
    const lead = applyWillowLexicon(prependMatch[1], { targetId, stripFillers: true });
    return `${lead}${/[:.!?]$/.test(lead) ? ' ' : ': '}${base}`;
  }

  // 4. Otherwise apply lexicon normalization to the base text if user asked to normalize/clean naming,
  //    or return a clean inline revision combining the selected text + spoken refinement.
  if (/\b(?:clean|normalize|fix\s+naming|tighten|polish)\b/i.test(normalizedInstruction)) {
    return applyWillowLexicon(base, { targetId, stripFillers: true, expandShortcuts: false });
  }

  return `${applyWillowLexicon(base, { targetId, stripFillers: false, expandShortcuts: false })} (${normalizedInstruction})`;
}

export async function formatWithWillowStyle(
  spokenText,
  {
    styleId = '',
    targetId = 'auto',
    kind = 'auto',
    selectedText = '',
    conversation = null,
    bot = null,
    activePanel = '',
    allowCloudRewrite = false,
    llmRewrite = null,
  } = {},
) {
  const hasSelection = Boolean(String(selectedText || '').trim());
  const resolved = resolveWillowStyle({
    styleId,
    targetId,
    kind,
    hasSelection,
    conversation,
    bot,
    activePanel,
  });
  const { style, target } = resolved;

  const combinedProbe = `${spokenText || ''}\n${selectedText || ''}`;
  const restricted = containsRestrictedWillowContent(combinedProbe);
  if (detectMixedWillowEntityTrees(combinedProbe)) {
    const err = new Error(
      'Entity Tree Isolation violation: Th3 M3ta Way and Meta Lotus Group cannot be mixed in a single QB.ai Willow Style payload.',
    );
    err.code = 'ENTITY_TREE_MIX_FORBIDDEN';
    throw err;
  }

  const lexiconText = applyWillowLexicon(spokenText, {
    targetId: target.id,
    stripFillers: true,
    expandShortcuts: true,
  });

  // Never send Human-Only Privacy Fence content to a cloud LLM rewriter
  const canRunLlm = typeof llmRewrite === 'function' && (!restricted || !allowCloudRewrite);
  if (canRunLlm && !(restricted && allowCloudRewrite)) {
    try {
      const payload =
        style.kind === 'edit'
          ? {
              mode: 'edit',
              styleId: style.id,
              targetId: target.id,
              selectedText: String(selectedText || ''),
              editInstruction: lexiconText,
            }
          : {
              mode: 'prompt',
              styleId: style.id,
              targetId: target.id,
              transcript: lexiconText,
            };
      const candidate = String(
        (await llmRewrite({
          style,
          target,
          payload,
          systemInstruction: style.systemInstruction,
        })) || '',
      ).trim();

      if (candidate && !detectMixedWillowEntityTrees(candidate)) {
        const normalizedCandidate = applyWillowLexicon(candidate, {
          targetId: target.id,
          stripFillers: false,
          expandShortcuts: false,
        });
        return {
          text: normalizedCandidate,
          rawSpokenText: String(spokenText || ''),
          selectedText: String(selectedText || ''),
          styleId: style.id,
          styleName: style.name,
          targetId: target.id,
          targetName: target.name,
          kind: style.kind,
          replaceSelection: style.kind === 'edit' && hasSelection,
          rewrittenByModel: true,
          privacyFenceLocalOnly: restricted,
        };
      }
    } catch {
      // Fail safe to deterministic local QB.ai Willow formatter
    }
  }

  const deterministicText =
    style.kind === 'edit' && hasSelection
      ? applyDeterministicEditFallback(selectedText, lexiconText, target.id)
      : lexiconText;

  return {
    text: deterministicText,
    rawSpokenText: String(spokenText || ''),
    selectedText: String(selectedText || ''),
    styleId: style.id,
    styleName: style.name,
    targetId: target.id,
    targetName: target.name,
    kind: style.kind,
    replaceSelection: style.kind === 'edit' && hasSelection,
    rewrittenByModel: false,
    privacyFenceLocalOnly: restricted,
  };
}

export function exportWillowStylePack() {
  return {
    version: '2026.12.20',
    application: { ...QBAI_APP_IDENTITY },
    retiredTargets: RETIRED_WILLOW_TARGETS.map(item => ({ ...item })),
    targets: QBAI_WILLOW_TARGETS.map(target => ({
      ...target,
      promptStyle: QBAI_WILLOW_STYLES.find(s => s.id === target.promptStyleId),
      editStyle: QBAI_WILLOW_STYLES.find(s => s.id === target.editStyleId),
    })),
    styles: QBAI_WILLOW_STYLES.map(style => ({
      ...style,
      styleRules: [...style.styleRules],
      calibrationExample: { ...style.calibrationExample },
    })),
    dictionary: QBAI_WILLOW_DICTIONARY.map(entry => ({
      ...entry,
      spokenVariants: [...entry.spokenVariants],
    })),
    shortcuts: QBAI_WILLOW_SHORTCUTS.map(item => ({ ...item })),
  };
}
