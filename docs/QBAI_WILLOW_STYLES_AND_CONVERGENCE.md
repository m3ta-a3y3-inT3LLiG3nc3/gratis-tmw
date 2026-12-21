# QB.ai — Willow Voice Styles Pack & 5-App Convergence Blueprint (Waves 1–6 Landed)

**Updated:** `2026-12-20`
**Product:** `QB.ai` (`com.th3m3taway.qbai`) — powered by `Qu3bii (QB)` at `http://127.0.0.1:9700`
**Scope Decision:** Willow Voice **Prompt** and **Edit** modes are rebuilt exclusively as **`QB.ai` Willow Styles** — one **Prompt Style** and one **Edit Style** per `QB.ai` target surface (`5` targets = `10` Willow Styles). **`OpenClicky`** and **`Roamies`** are retired as standalone Willow targets and merged alongside **`HeyClicky (Gratis)`**, **`Hover (ReflexDesk)`**, and **`Freefall`** into **`QB.ai`** across all 6 convergence waves.

---

## 1. 5-App -> `QB.ai` Reverse-Engineering & Merge Architecture (Waves 1–6 Landed)

| Merged Source | Upstream Repo | Convergence State | Capabilities Merged & Upgraded in `QB.ai` |
| --- | --- | --- | --- |
| **HeyClicky / Gratis** | `m3ta-a3y3-inT3LLiG3nc3/gratis-tmw` | `merged` | Electron Liquid Glass cockpit (`#001635` navy / `#C58E33` gold / brushed titanium), Mission Rooms (`01`–`04`), encrypted `MemoryService` + local ONNX embeddings, `T3Tasks`, Composio OAuth, owner-linked Slack transport, `127.0.0.1:9783` loopback bridge, One Shared Tool Rail (`src/qbai-shared-rail-grader.mjs`). |
| **OpenClicky** | `m3ta-a3y3-inT3LLiG3nc3/openclicky` | `merged` (Willow target retired) | 10-specialist fleet (`@Atlas`, `@Archivist`, `@Prism`, `@Relay`, `@Gage`, `@Forge`, `@Sentinel`, `@Ledger`, `@Context-Scribe`, `@Skill-Smith`), progressive 3-tier `SkillsBridge` (`~/.agents/skills`), Willow Styles, `CircleSelect` ray-cast snap (`src/qbai-presence-notch.mjs`), 8 frontmost `AppSkillContext` profiles (`src/qbai-app-intelligence.mjs`), `[POINT]`/`[RECT]`/`[SCRIBBLE]` parser + generation-safe `ResponseOverlayAutoHidePolicy` (`src/qbai-ink-briefing.mjs`). |
| **Roamies** | `m3ta-a3y3-inT3LLiG3nc3/Roamies` | `merged` (Willow target retired) | Living 7-state JARVIS / Qu3bii presence aura & 4 hologram looks, Game-Mode dock policy, Dynamic Notch Quick-Ask capsule (`#quick-ask-dialog`, `Cmd/Ctrl+Shift+Space`), `QB (:9700)` commitment staging (`src/qbai-presence-notch.mjs`), Catmull-Rom Hand-Drawn Screen Ink (`renderHandDrawnInkSvg`), and `04:00` Morning Briefing directive (`src/qbai-ink-briefing.mjs`). |
| **Hover (ReflexDesk)** | `m3ta-a3y3-inT3LLiG3nc3/hover-tmw` | `merged-live-bridge` | Ephemeral loopback `reflexdesk` stdio MCP auto-bridge (`--auto-bridge-readonly`), 5-rung routing receipts in X-ray, Rust `Origin::Mcp` 45s confirmation gate, Vault/Incognito shields & soundfield cues (`src/qbai-visual-guide.mjs`), `redactSensitiveText`, `detectScreenPromptInjection`, `buildLearnedWorkflow` (`src/qbai-app-intelligence.mjs`), `-32602` inbound MCP wall & 4-Turn Voice Receipt Grader (`src/qbai-shared-rail-grader.mjs`). |
| **Freefall** | `m3ta-a3y3-inT3LLiG3nc3/freefall` | `retired-patterns-merged` (`:8766` retired) | Multi-badge numbered SVG Visual Guide callouts, `FrameGate` (`256x160` BT.601 luma delta detector), `OwnWindowFilter`, `SecureFieldMask`, `Cmd/Ctrl+Enter` Return-Key Send Guard (`src/qbai-visual-guide.mjs`), `$0` Zero-LLM Instant Command Grammar (`parseInstantCommand`, EN/ES), and privacy-fenced `AppNotesStore` (`src/qbai-app-intelligence.mjs`). |

### 7 Piece-Part Layers Inside `QB.ai`
1. **Capture, `FrameGate`, Window Hygiene & Prompt-Injection Shield:** `src/qbai-visual-guide.mjs` + `src/qbai-app-intelligence.mjs` (`FrameGate` `256x160` + `OwnWindowFilter` + `SecureFieldMask` + Vault/Incognito shields + `detectScreenPromptInjection`; built-in `capabilities.computer: false` by default).
2. **Rung 1 `$0` Instant Grammar & Fast Triage:** `parseInstantCommand` (`$0` / `0` tokens) + `Gemini Helium` / `Gemini 4 Hydrogen` + local `oMLX (:8000)` fast triage before escalating to flagship `Gemini 4 Neon`.
3. **Super-Assistant Brain, Living Presence, `04:00` Brief & Fleet:** `Qu3bii (QB)` (`http://127.0.0.1:9700`) + `src/qbai-presence-notch.mjs` + `buildMorningBriefingDirective` + 10 seeded specialists + 4 pinned Mission Rooms.
4. **Voice Dictation, Scribe Edit, Loopback `VoiceStudio` & `QB.ai` Willow Styles:** `src/willow-styles.mjs` + `src/voice.mjs` + `buildLocalVoiceStudioRequest` + Composer Willow Style Bar + `GET /v1/willow-styles`.
5. **5-Rung Routing Ladder, `CircleSelect`, Visual Tags & Catmull-Rom Screen Ink:** `src/mcp-broker.mjs` + `src/xray.mjs` 5-Rung Receipts + Multi-Badge SVG Visual Guide + `[POINT]`/`[RECT]`/`[SCRIBBLE]` Catmull-Rom Ink (`src/qbai-ink-briefing.mjs`).
6. **One Shared Tool Rail, Encrypted Memory, `AppNotes`, Workflows & 3-Tier Skills:** `QBAI_SHARED_TOOL_RAIL` (`-32602` MCP wall) + `MemoryService` + `AppNotesStore` + `buildLearnedWorkflow` + `SkillsBridge` + `QB (:9700)` Commitment Staging.
7. **QBAS Governance, Release/Cutover Gate & Privacy Fence:** `QBAS (:8765)` hash-chained audit + `OpenFuse (:8797)` L3+ Visual Tap (`repo.merge_to_main` & `cutover.mac_m5_max` gated) + standing holds + Human-Only Privacy Fence + strict `Th3 M3ta Way` vs `Meta Lotus Group` entity-tree isolation.

---

## 2. `QB.ai` Willow Styles Catalog (1 Prompt Style + 1 Edit Style per Target)

All styles target **`QB.ai` (`com.th3m3taway.qbai`)** exclusively. In `QB.ai`, the composer bar (`#willow-style-bar`) auto-detects the active target surface and automatically switches from **Prompt Style** to **Edit Style** whenever text is highlighted in `#prompt`.

### Target 1: `qb-cockpit` — `QB.ai Cockpit · Direct Super-Assistant`
- **Prompt Style (`QB.ai Cockpit — Prompt Style`):**
  ```text
  Style Name: QB.ai Cockpit — Prompt Style
  Target App: QB.ai (Qu3bii / QB Super Assistant — Cockpit Composer)
  Mode: Prompt from scratch (Dictation & Scribe Draft)
  Rules:
  - Format spoken thoughts as a direct, high-signal executive directive from C0ACH M3TA to Qu3bii (QB).
  - Remove filler words (um, uh, like, you know) and self-corrections; keep only the final intended directive.
  - Enforce exact casing: M3ta, C0ACH M3TA, C0ACH M3TATRON, M3ta-OS, Qu3bii, QB, QB.ai, Th3 M3ta Way, Meta Lotus Group, Builder Brokerz, QBAS, OpenFuse, OpenKnowledge, Paperclip, Hermes, Hover, reflexdesk.
  - When 3+ distinct requirements are spoken, format as concise bullets under the opening directive.
  Calibration Example:
  Spoken: "uh hey qb let us check the hover bridge status and make sure q b a s audit chain is green for the meta way today"
  Output: "Check Hover reflexdesk read-only bridge status and verify the QBAS (:8765) audit chain is valid for Th3 M3ta Way today."
  ```
- **Edit Style (`QB.ai Cockpit — Edit Style`):**
  ```text
  Style Name: QB.ai Cockpit — Edit Style
  Target App: QB.ai (Qu3bii / QB Super Assistant — Cockpit Highlight Edit)
  Mode: In-place Edit of highlighted text
  Rules:
  - Apply the spoken edit command strictly to the selected text inside QB.ai.
  - Keep exact technical identifiers, loopback ports (127.0.0.1), and M3ta-OS canonical names intact.
  - Tighten wording to crisp architectural prose; never prepend "Here is the edited text:" or wrap in quotes.
  Calibration Example:
  Selected: "Check the approvals and run the deploy."
  Spoken Edit: "make that draft only gated by q b a s visual tap in lane three"
  Output: "Stage the deployment proposal in ICM Lane 03 as draft-only, gated by QBAS (:8765) and OpenFuse (:8797) L3+ Visual Tap."
  ```

### Target 2: `qb-mission-rooms` — `QB.ai Mission Rooms · @Specialist Fleet`
- **Prompt Style (`QB.ai Mission Rooms — Prompt Style`):**
  ```text
  Style Name: QB.ai Mission Rooms — Prompt Style
  Target App: QB.ai (Mission Rooms 01–04 · Multi-Agent @Specialist Dispatch)
  Mode: Prompt from scratch (Multi-seat room routing)
  Rules:
  - Map spoken specialist names to exact @mentions: @Atlas, @Archivist, @Prism, @Relay, @Gage, @Forge, @Sentinel, @Ledger, @Context-Scribe, @Skill-Smith.
  - Assign each mentioned specialist a clear bullet or clause with expected verification output.
  - Enforce M3ta-OS naming: C0ACH M3TA, Qu3bii / QB, QB.ai, Th3 M3ta Way, Meta Lotus Group, Builder Brokerz.
  Calibration Example:
  Spoken: "at atlas map the hover bridge contract and at sentinel verify zero launchctl daemons before qb signs off"
  Output: "@Atlas map the Hover reflexdesk read-only bridge contract, and @Sentinel verify zero launchctl daemons before Qu3bii (QB) signs off."
  ```
- **Edit Style (`QB.ai Mission Rooms — Edit Style`):**
  ```text
  Style Name: QB.ai Mission Rooms — Edit Style
  Target App: QB.ai (Mission Rooms 01–04 · Multi-Agent Highlight Edit)
  Mode: In-place Edit of highlighted Mission Room message
  Rules:
  - Modify only the highlighted room text per the spoken edit instruction.
  - Keep existing @Specialist tags intact unless reassigned, and format any added specialist as an exact @mention.
  - Return only the edited text with zero preamble.
  Calibration Example:
  Selected: "@Forge wire the endpoint and ship it."
  Spoken Edit: "add at sentinel for regression audit and require q b a s approval"
  Output: "@Forge wire the endpoint, then hand off to @Sentinel for regression audit and stage for QBAS (:8765) approval."
  ```

### Target 3: `qb-t3-engineering` — `QB.ai T3 & Workhorse · Engineering Specs`
- **Prompt Style (`QB.ai T3 Engineering — Prompt Style`):**
  ```text
  Style Name: QB.ai T3 Engineering — Prompt Style
  Target App: QB.ai (T3 Worktree Tasks · Forge / Sentinel / Hermes :8642)
  Mode: Prompt from scratch (Engineering specification)
  Rules:
  - Format spoken technical requests as concrete engineering specs with backticks around filenames, symbols, CLI flags, and ports.
  - Always write `127.0.0.1` instead of `localhost` for local M3ta-OS ports (`:9700`, `:8765`, `:8797`, `:8642`, `:3100`, `:62625`, `:9783`).
  - Use repo-relative or `~/` paths (never machine-specific home directory paths).
  - Include explicit test/verification expectations when spoken.
  Calibration Example:
  Spoken: "refactor local bridge dot m j s on port nine seven eight three to expose willow styles and run npm run check"
  Output: "Refactor `src/local-bridge.mjs` on `127.0.0.1:9783` to expose `GET /v1/willow-styles`, then verify with `npm run check`."
  ```
- **Edit Style (`QB.ai T3 Engineering — Edit Style`):**
  ```text
  Style Name: QB.ai T3 Engineering — Edit Style
  Target App: QB.ai (T3 Worktree Tasks · Spec & Code Highlight Edit)
  Mode: In-place Edit of highlighted technical spec
  Rules:
  - Apply spoken technical edits surgically without altering untouched identifiers, ports, or code spans.
  - Keep backticks on filenames, functions, and CLI commands.
  - Output only the replacement engineering text.
  Calibration Example:
  Selected: "Run `npm test` after updating `src/voice.mjs`."
  Spoken Edit: "change npm test to npm run check and add verify no launchctl"
  Output: "Run `npm run check` and `bash scripts/verify-no-launchctl.sh` after updating `src/voice.mjs`."
  ```

### Target 4: `qb-canvas-drafts` — `QB.ai Narrative & Partner Staging · Draft-Only`
- **Prompt Style (`QB.ai Narrative & Partner — Prompt Style`):**
  ```text
  Style Name: QB.ai Narrative & Partner — Prompt Style
  Target App: QB.ai (Prism & Relay Narrative / Partner Drafts · Lane 08 Canvas)
  Mode: Prompt from scratch (Audience-calibrated draft brief)
  Rules:
  - Turn spoken message notes into a clear, human-sounding partner follow-up or narrative brief.
  - Calibrate tone: grounded and operational for business/engineering partners; openly conscious for wellness communities.
  - Never fabricate metrics or authorize immediate external sending; keep staged for QBAS L3+ Visual Tap.
  - Enforce exact naming: C0ACH M3TA, Th3 M3ta Way, Meta Lotus Group, Builder Brokerz, QB.ai.
  Calibration Example:
  Spoken: "draft a partner follow up for builder brokers recapping today’s architecture review keep it grounded and stage for visual tap"
  Output: "Draft a grounded, executive partner follow-up for Builder Brokerz recapping today’s architecture review, staged as draft-only for QBAS (:8765) L3+ Visual Tap."
  ```
- **Edit Style (`QB.ai Narrative & Partner — Edit Style`):**
  ```text
  Style Name: QB.ai Narrative & Partner — Edit Style
  Target App: QB.ai (Prism & Relay Outbound Copy Highlight Edit)
  Mode: In-place Edit of highlighted partner/brand draft
  Rules:
  - Rewrite only the highlighted draft passage according to the spoken tone or clarity edit.
  - Keep language natural, direct, and free of AI clichés; preserve exact brand names (Th3 M3ta Way, Builder Brokerz, Meta Lotus Group, QB.ai).
  - Return only the revised passage.
  Calibration Example:
  Selected: "We are leveraging next-gen AI synergies to transform your workflow."
  Spoken Edit: "make this plain spoken and concrete for builder brokers"
  Output: "Builder Brokerz pairs local-first workflow automation with human approval gates so your team ships faster without losing control."
  ```

### Target 5: `qb-governance` — `QB.ai Command Center · Schedules & QBAS Governance`
- **Prompt Style (`QB.ai Governance & Schedules — Prompt Style`):**
  ```text
  Style Name: QB.ai Governance & Schedules — Prompt Style
  Target App: QB.ai (Command Center · QB :9700 Schedules & QBAS :8765 Approvals)
  Mode: Prompt from scratch (Schedule proposal or QBAS governance note)
  Rules:
  - Structure spoken routines into deterministic QB (:9700) schedule proposals (Cadence, Entity Tree, Action, Standing-Hold Gate).
  - Never emit `launchctl`, LaunchAgent plists, or background OS daemon commands.
  - Format QBAS hold-override reasons concisely with explicit authorization scope.
  Calibration Example:
  Spoken: "propose a weekday nine a m toronto rollup for the meta way through qb nine thousand seven hundred draft only"
  Output: "Propose a QB (:9700) schedule (Weekdays 09:00 America/Toronto, tree: Th3 M3ta Way, L1 draft-only): compile morning Workspace Board rollup without external sends."
  ```
- **Edit Style (`QB.ai Governance & Schedules — Edit Style`):**
  ```text
  Style Name: QB.ai Governance & Schedules — Edit Style
  Target App: QB.ai (Command Center · Schedule & QBAS Reason Highlight Edit)
  Mode: In-place Edit of highlighted schedule or QBAS audit note
  Rules:
  - Apply spoken timing, lane, or hold-reason adjustments cleanly to the selected governance text.
  - Preserve QB (:9700) sole scheduler authority and QBAS (:8765) / OpenFuse (:8797) L3+ Visual Tap invariants.
  - Return only the updated governance text.
  Calibration Example:
  Selected: "Weekdays 09:00 UTC · Compile Th3 M3ta Way digest."
  Spoken Edit: "move to ten fifteen a m america toronto off peak"
  Output: "Weekdays 10:15 America/Toronto · Compile Th3 M3ta Way digest (QB :9700 off-peak slot)."
  ```

---

## 3. Willow Personal Dictionary & Voice Shortcuts for `QB.ai`

### Canonical Personal Dictionary Terms (`30` terms)
```text
QB.ai
Qu3bii
QB
M3ta
C0ACH M3TA
C0ACH M3TATRON
M3ta-OS
Th3 M3ta Way
Meta Lotus Group
Builder Brokerz
QBAS
OpenFuse
OpenKnowledge
ok-mcp-v2
Paperclip
AFFiNE
Hermes
Hover
reflexdesk
oMLX
@Atlas
@Archivist
@Prism
@Relay
@Gage
@Forge
@Sentinel
@Ledger
@Context-Scribe
@Skill-Smith
```

### Voice Shortcuts (`4` triggers)
- **`"qb ship check"`** -> `Run the QB.ai ship gate: npm run check, bash scripts/verify-no-launchctl.sh, confirm QBAS (:8765) hash chain is valid, and verify zero machine-specific home directory paths or PAYG keys.`
- **`"qb hold check"`** -> `Stage as draft-only under QBAS (:8765) and OpenFuse (:8797) L3+ Visual Tap; keep standing holds (revenue, posting, external_send, orbit, rerender) active.`
- **`"qb lane check"`** -> `Verify active ICM Lane privacy fence (exclude life-ops, 00-Inbox, 12-Personal-Command, 50-Private, 60-Archive) and enforce strict Th3 M3ta Way vs Meta Lotus Group tree isolation.`
- **`"qb fleet triage"`** -> `@Atlas confirm surface topology, @Forge scope the implementation diff, and @Sentinel define the regression and guardrail checks for Qu3bii (QB) sign-off.`

---

## 4. Waves 2 Through 6 Merged into `QB.ai` (100% 5-App Convergence Complete)

### Wave 2 — Living Presence, Notch Quick-Ask, `CircleSelect` & `QB (:9700)` Commitments (`src/qbai-presence-notch.mjs`)
- **7-State Living Presence & 4 Hologram Looks:** `idle`, `listening`, `thinking`, `speaking`, `guiding`, `awaiting-visual-tap`, and `commitment-due` across `titanium-hex`, `jarvis-orb`, `notch-capsule`, and `akashic-prism`.
- **Game-Mode Fullscreen Dock Policy:** Automatically transitions dock mode to `sidebar-game-mode` when an exclusive fullscreen application or pointer lock is active (`resolvePresenceDockMode`).
- **Foreground Dynamic Notch Quick-Ask Capsule:** `<dialog id="quick-ask-dialog">` toggled via `#show-quick-ask` or `Cmd/Ctrl+Shift+Space` with `Cmd/Ctrl+Enter` Return-Key Send Guard and live `QB.ai` Willow Style formatting (`prepareNotchQuickAsk`).
- **`CircleSelect` Ray-Cast Snap Geometry:** Freehand polygon containment (`circleSelectPathContains`), AX role weighting, speech-token overlap boosts, and AppKit/AX coordinate conversion (`resolveCircleSelectSnap`, `POST http://127.0.0.1:9783/v1/circle-select-snap`).
- **Proactive Commitment Extractor (`QB :9700` Sole Scheduler):** `extractCommitmentsForQb` detects follow-up commitments from drafts/conversations and stages them strictly as disabled (`enabled: false`) `QB (:9700)` schedule proposals via `orbit:stage-commitments`, honoring the Human-Only Privacy Fence and Entity Tree Isolation.

### Wave 3 — `FrameGate`, Privacy Shields, 5-Rung `Hover` X-ray Receipts & Multi-Badge Visual Guide (`src/qbai-visual-guide.mjs`)
- **`FrameGate` (`256 x 160`):** Cell-centered BT.601 luma delta detector (`threshold = 6`) with accumulating baseline so unchanged frames emit `null` and localized UI changes emit exact `[x, y, width, height]` delta bounds.
- **`OwnWindowFilter` & Desktop Privacy Shields:** Self-window exclusion (`chooseOwnWindowFilter`, `ownWindowFilterShows`), password-vault bundle blocking (`1Password`, `Bitwarden`, `Keychain`, `Apple Passwords`, `Dashlane`, `LastPass`), Incognito/Private window title blocking, and `AXSecureTextField` / API-key redaction masks (`evaluateDesktopPrivacyShields`).
- **5-Rung `Hover` X-ray Receipts & Multi-Badge SVG Visual Guide:** Every X-ray tool trace in `src/xray.mjs` attaches `extractHoverInspectionReceipt`, rendering 5-Rung ladder badges, Vault/Incognito/SecureField/Prompt-Injection shield alerts, and a collision-free numbered SVG Visual Guide (`placeCalloutCard`, `buildNumberedVisualGuide`, `renderVisualGuideSvg`) via CSP-safe `data:image/svg+xml` previews.
- **Opt-In Web Audio Soundfield Receipts:** `playSoundfieldReceipt` is muted by default (`enabled: false`) and honors `prefers-reduced-motion: reduce`.

### Wave 4 — Zero-LLM Instant Grammar, Frontmost `AppSkillContext`, `AppNotes` & Learned Workflows (`src/qbai-app-intelligence.mjs`)
- **Zero-LLM Rung 1 Instant Command Grammar (`parseInstantCommand`):** Resolves deterministic English & Spanish commands (`scroll up|down`, page scrolls, 15s `again` / `a little more` repeat window, `next/previous tab`, `zoom in/out`, browser-scoped `find`/`back`/`forward`/`reload`/`new tab`, `undo`, and safe `open <app>`) at `$0` / `0` tokens while rejecting compound multi-clause tasks and retired/vault targets (`POST http://127.0.0.1:9783/v1/instant-command`).
- **Frontmost `AppSkillContext` & Privacy-Scoped `AppNotesStore`:** 8 built-in application skill profiles (`VS Code`, `Xcode`, `Terminal`, `Figma`, `Blender`, `Notion`, `AFFiNE`, `Safari / Browser`) with automatic `QB.ai` self-exclusion (`resolveAppSkillContext`), plus entity-isolated, vault-excluded per-app notes (`AppNotesStore`, `selectEligibleAppChoices`).
- **Secret Redactor, Prompt-Injection Shield & Workflow Hints:** `redactSensitiveText` masks API/Bearer/JWT/PEM secrets to `[private]`, `detectScreenPromptInjection` blocks screen/DOM injection at `score >= 0.45`, and `buildLearnedWorkflow` / `toWorkflowPlannerHint` produce 24-step redacted workflow hints.

### Wave 5 — `[POINT]`/`[RECT]`/`[SCRIBBLE]` Tags, Hand-Drawn Catmull-Rom Ink, Auto-Hide & 04:00 Briefing (`src/qbai-ink-briefing.mjs`)
- **Visual Pointing Tag Parser & Streaming Stripper:** `stripTrailingVisualGuidanceTagFragment` hides partial tag tokens during streaming, while `parseVisualPointingTags` extracts `[POINT]`, `[RECT]`, and `[SCRIBBLE]` guidance overlays (`POST http://127.0.0.1:9783/v1/visual-tags/parse`).
- **Hand-Drawn Catmull-Rom Screen Ink & Stepped HUD Frames:** `catmullRomSpline`, `densifyInkPolyline`, `steppedPixelFrame`, and CSP-safe `renderHandDrawnInkSvg` render hand-drawn screen walkthroughs inside `QB.ai` X-ray.
- **Generation-Safe Overlay Auto-Hide & 04:00 Morning Briefing:** `ResponseOverlayAutoHidePolicy` prevents stale timers from hiding newer response cards; `briefDay` (04:00 AM turnover) + `buildMorningBriefingDirective` assemble entity-isolated morning briefings; `buildLocalVoiceStudioRequest` locks TTS synthesis strictly to `http://127.0.0.1` loopback.

### Wave 6 — QBAS L3+ Merge & Cutover Approval Gate, One Shared Tool Rail & 4-Turn Voice Grader (`src/qbai-shared-rail-grader.mjs`)
- **One Shared Tool Rail & `-32602` Inbound MCP Wall:** `exportSharedToolRailSchemas` generates identical schemas across MCP JSON Schema, Gemini Voice, and Typed Chat (`GET http://127.0.0.1:9783/v1/shared-tool-rail`), while `validateSharedRailCall` enforces `additionalProperties: false`, `1600`-char / `4096`-byte bounds, NUL-byte rejection, and JSON-RPC `-32602` denial on inbound MCP internal tools.
- **Deterministic 4-Turn Voice Receipt Grader:** `gradeFourTurnVoiceReceipts` grades mid-sentence correction (`"tomorrow"` -> `"Friday at noon"`), FTS recall sync, `save_memory` / `recall_memory` tool receipts, run/duration caps (`<= 3` runs, `<= 90s`), and clean process hangup strictly from recorded state.
- **QBAS L3+ Approval Cards Required Before Merge to `main` or Mac Cutover:** `CommandCenterService.stageReleaseApprovalCards` stages `PENDING` L3 QBAS cards (`repo.merge_to_main` and `cutover.mac_m5_max`), `CommandCenterService.verifyReleaseApproval` verifies C0ACH M3TA's `visualTap: true` approval + valid SHA-256 audit chain, and `scripts/mac-cutover.sh --require-qbas-approval` fails closed with `QBAS_CUTOVER_APPROVAL_REQUIRED` until approved.

