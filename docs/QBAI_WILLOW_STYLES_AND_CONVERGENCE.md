# QB.ai — Willow Voice Styles Pack & 5-App Convergence Blueprint (Waves 1–3 Landed)

**Updated:** `2026-12-20`
**Product:** `QB.ai` (`com.th3m3taway.qbai`) — powered by `Qu3bii (QB)` at `http://127.0.0.1:9700`
**Scope Decision:** Willow Voice **Prompt** and **Edit** modes are rebuilt exclusively as **`QB.ai` Willow Styles** — one **Prompt Style** and one **Edit Style** per `QB.ai` target surface (`5` targets = `10` Willow Styles). **`OpenClicky`** and **`Roamies`** are retired as standalone Willow targets and merged alongside **`HeyClicky (Gratis)`**, **`Hover (ReflexDesk)`**, and **`Freefall`** into **`QB.ai`**.

---

## 1. 5-App -> `QB.ai` Reverse-Engineering & Merge Architecture (Waves 1–3 Landed)

| Merged Source | Upstream Repo | Convergence State | Capabilities Merged & Upgraded in `QB.ai` |
| --- | --- | --- | --- |
| **HeyClicky / Gratis** | `m3ta-a3y3-inT3LLiG3nc3/gratis-tmw` | `merged` | Electron Liquid Glass cockpit (`#001635` navy / `#C58E33` gold / brushed titanium), Mission Rooms (`01`–`04`), encrypted `MemoryService` + local ONNX embeddings, `T3Tasks`, Composio OAuth, owner-linked Slack transport, `127.0.0.1:9783` loopback bridge. |
| **OpenClicky** | `m3ta-a3y3-inT3LLiG3nc3/openclicky` | `merged` (Willow target retired) | 10-specialist fleet (`@Atlas`, `@Archivist`, `@Prism`, `@Relay`, `@Gage`, `@Forge`, `@Sentinel`, `@Ledger`, `@Context-Scribe`, `@Skill-Smith`), progressive 3-tier `SkillsBridge` (`~/.agents/skills`), `BuddyDictationManager` / `VoiceStudio` voice pipelines upgraded into `QB.ai` Willow Styles, `CircleSelect` freehand ray-cast snap geometry (`src/qbai-presence-notch.mjs`). |
| **Roamies** | `m3ta-a3y3-inT3LLiG3nc3/Roamies` | `merged` (Willow target retired) | Living 7-state JARVIS / Qu3bii presence aura & 4 hologram looks, Game-Mode fullscreen/pointer-lock sidebar dock policy, Dynamic Notch Quick-Ask capsule (`#quick-ask-dialog`, `Cmd/Ctrl+Shift+Space`), and proactive commitment follow-through staged strictly under `QB (:9700)`. |
| **Hover (ReflexDesk)** | `m3ta-a3y3-inT3LLiG3nc3/hover-tmw` | `merged-live-bridge` | Ephemeral loopback `reflexdesk` stdio MCP auto-bridge (`--auto-bridge-readonly`), 5-rung Path-of-Least-Resistance routing ladder receipts rendered live in `QB.ai` X-ray, native Rust `Origin::Mcp` 45s confirmation gate, password-vault & Incognito shields, and opt-in Web Audio soundfield receipt cues (`src/qbai-visual-guide.mjs`). |
| **Freefall** | `m3ta-a3y3-inT3LLiG3nc3/freefall` | `retired-patterns-merged` (`:8766` retired) | Multi-badge numbered SVG Visual Guide callouts & collision-free card placement, `FrameGate` (`256x160` BT.601 luma delta detector), `OwnWindowFilter`, `SecureFieldMask`, fast planner/decision split, and `Cmd/Ctrl+Enter` Return-Key Send Guard absorbed into `QB.ai` (`src/qbai-visual-guide.mjs`). |

### 7 Piece-Part Layers Inside `QB.ai`
1. **Capture, `FrameGate` & Window Hygiene:** `src/qbai-visual-guide.mjs` (`FrameGate` `256x160` + `OwnWindowFilter` + `SecureFieldMask` + Vault/Incognito shields; built-in `capabilities.computer: false` by default).
2. **Fast Triage & Routing Judge:** `Gemini Helium` / `Gemini 4 Hydrogen` + local `oMLX (:8000)` fast triage before escalating to flagship `Gemini 4 Neon`.
3. **Super-Assistant Brain, Living Presence & Fleet:** `Qu3bii (QB)` (`http://127.0.0.1:9700`) + `src/qbai-presence-notch.mjs` + 10 seeded specialists + 4 pinned Mission Rooms.
4. **Voice Dictation, Scribe Edit & `QB.ai` Willow Styles:** `src/willow-styles.mjs` + `src/voice.mjs` + Composer Willow Style Bar + `GET /v1/willow-styles`.
5. **5-Rung Routing Ladder, `CircleSelect` & Visual Guide:** `src/mcp-broker.mjs` + `src/xray.mjs` 5-Rung Receipts + CSP-safe Multi-Badge SVG Visual Guide + `POST /v1/circle-select-snap`.
6. **Encrypted Memory, Knowledge Triad, Commitments & 3-Tier Skills:** `MemoryService` + `~/M3TA-Vault` / `OpenKnowledge (:62625)` / `Notion` / `Tana` / `Paperclip (:3100)` + `SkillsBridge` + `QB (:9700)` Commitment Staging.
7. **QBAS Governance & Privacy Fence:** `QBAS (:8765)` hash-chained audit + `OpenFuse (:8797)` L3+ Visual Tap + standing holds (`revenue`, `posting`, `external_send`, `orbit`, `rerender`) + Human-Only Privacy Fence + strict `Th3 M3ta Way` vs `Meta Lotus Group` entity-tree isolation.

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

## 4. Wave 2 & Wave 3 Capabilities Merged into `QB.ai`

### Wave 2 — Living Presence, Notch Quick-Ask, `CircleSelect` & `QB (:9700)` Commitments (`src/qbai-presence-notch.mjs`)
- **7-State Living Presence & 4 Hologram Looks:** `idle`, `listening`, `thinking`, `speaking`, `guiding`, `awaiting-visual-tap`, and `commitment-due` across `titanium-hex`, `jarvis-orb`, `notch-capsule`, and `akashic-prism`.
- **Game-Mode Fullscreen Dock Policy:** Automatically transitions dock mode to `sidebar-game-mode` when an exclusive fullscreen application or pointer lock is active (`resolvePresenceDockMode`).
- **Foreground Dynamic Notch Quick-Ask Capsule:** `<dialog id="quick-ask-dialog">` toggled via `#show-quick-ask` or `Cmd/Ctrl+Shift+Space` with `Cmd/Ctrl+Enter` Return-Key Send Guard and live `QB.ai` Willow Style formatting (`prepareNotchQuickAsk`).
- **`CircleSelect` Ray-Cast Snap Geometry:** Freehand polygon containment (`circleSelectPathContains`), AX role weighting, speech-token overlap boosts, and AppKit/AX coordinate conversion (`resolveCircleSelectSnap`, `POST http://127.0.0.1:9783/v1/circle-select-snap`).
- **Proactive Commitment Extractor (`QB :9700` Sole Scheduler):** `extractCommitmentsForQb` detects follow-up commitments from drafts/conversations and stages them strictly as disabled (`enabled: false`) `QB (:9700)` schedule proposals via `orbit:stage-commitments`, honoring the Human-Only Privacy Fence and Entity Tree Isolation.

### Wave 3 — `FrameGate`, Privacy Shields, 5-Rung `Hover` X-ray Receipts & Multi-Badge Visual Guide (`src/qbai-visual-guide.mjs`)
- **`FrameGate` (`256 x 160`):** Cell-centered BT.601 luma delta detector (`threshold = 6`) with accumulating baseline so unchanged frames emit `null` and localized UI changes emit exact `[x, y, width, height]` delta bounds.
- **`OwnWindowFilter` & Desktop Privacy Shields:** Self-window exclusion (`chooseOwnWindowFilter`, `ownWindowFilterShows`), password-vault bundle blocking (`1Password`, `Bitwarden`, `Keychain`, `Apple Passwords`, `Dashlane`, `LastPass`), Incognito/Private window title blocking, and `AXSecureTextField` / API-key redaction masks (`evaluateDesktopPrivacyShields`).
- **5-Rung `Hover` X-ray Receipts & Multi-Badge SVG Visual Guide:** Every X-ray tool trace in `src/xray.mjs` attaches `extractHoverInspectionReceipt`, rendering 5-Rung ladder badges, Vault/Incognito/SecureField shield alerts, and a collision-free numbered SVG Visual Guide (`placeCalloutCard`, `buildNumberedVisualGuide`, `renderVisualGuideSvg`) via CSP-safe `data:image/svg+xml` previews.
- **Opt-In Web Audio Soundfield Receipts:** `playSoundfieldReceipt` is muted by default (`enabled: false`) and honors `prefers-reduced-motion: reduce`.
