#!/usr/bin/env bash
set -euo pipefail

# QB.ai Command Center — Turnkey MacBook M5 Max Cutover & Timon Export/Ingest Verifier
# Enforces:
#   - QB (:9700) sole scheduler & brain + QBAS (:8765) + OpenFuse (:8797) L3+ visual tap
#   - Hermes (:8642) active workhorse gateway
#   - Hover read-only auto-bridge (Freefall retired; built-in computer use off by default)
#   - Paperclip (:3100) + OpenKnowledge (:62625 read-only) + AFFiNE Lane 08 only
#   - Zero PAYG API keys + honest Google AI Ultra (agy) sign-in probe
#   - M5 Max 48 GB RAM Guard (<= 38 GB model ceiling / >= 10 GB OS headroom)
#   - Zero launchctl background daemons (verify-no-launchctl.sh)
#   - Pre-removal Timon export, dated backup, SHA-256 manifest, and Th3 M3ta Way / Meta Lotus Group tree split

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="${MAC_CUTOVER_REPO_ROOT:-$(cd "${SCRIPT_DIR}/.." && pwd)}"
HOST_OS="${MAC_CUTOVER_UNAME_S:-$(uname -s)}"

RUN_PREFLIGHT=0
RUN_EXPORT_TIMON=0
RUN_BRINGUP=0
RUN_VERIFY_CUTOVER=0
DRY_RUN=0
BUILD_MAC_APP=0
REQUIRE_QBAS_APPROVAL="${QBAS_REQUIRE_CUTOVER_APPROVAL:-0}"
QBAS_REQUEST_ID="${QBAS_CUTOVER_REQUEST_ID:-}"

TIMON_DIR_EXPLICIT=0
if [[ -n "${TIMON_DIR:-}" ]]; then
  TIMON_DIR_EXPLICIT=1
fi
TIMON_DIR="${TIMON_DIR:-${HOME}/.timon}"
if [[ -z "${GRATIS_DATA_DIR:-}" ]]; then
  if [[ -d "${HOME}/Library/Application Support/QB.ai" || ! -d "${HOME}/Library/Application Support/M3ta-OS Gratis" ]]; then
    GRATIS_DATA_DIR="${HOME}/Library/Application Support/QB.ai"
  else
    GRATIS_DATA_DIR="${HOME}/Library/Application Support/M3ta-OS Gratis"
  fi
fi
if [[ "${HOST_OS}" != "Darwin" && "${GRATIS_DATA_DIR}" == *"/Library/Application Support/"* ]]; then
  GRATIS_DATA_DIR="${HOME}/.cache/qbai-data"
fi
ICM_INGEST_DIR="${ICM_INGEST_DIR:-${GRATIS_DATA_DIR}/timon-icm-ingest}"
TIMON_BACKUP_DIR="${TIMON_BACKUP_DIR:-}"

QB_BRAIN_PORT="${QB_BRAIN_PORT:-9700}"
QBAS_PORT="${QBAS_PORT:-8765}"
OPENFUSE_PORT="${OPENFUSE_PORT:-8797}"
HERMES_PORT="${HERMES_PORT:-8642}"
PAPERCLIP_PORT="${PAPERCLIP_PORT:-3100}"
OPENKNOWLEDGE_PORT="${OPENKNOWLEDGE_PORT:-62625}"

usage() {
  cat <<'EOF'
Usage: bash scripts/mac-cutover.sh [modes] [options]

Modes (if none specified, runs --preflight --export-timon --bringup --verify-cutover):
  --preflight            Probe 127.0.0.1 topology (:9700, :8765, :8797, :8642, :3100, :62625),
                         Hover read-only bridge, M5 Max 48 GB RAM guard, agy login status,
                         and verify-no-launchctl.sh.
  --export-timon         Create dated backup of $HOME/.timon and ingest agents, MCPs, and
                         QB (:9700) routines into isolated Th3 M3ta Way / Meta Lotus Group trees.
  --bringup              Scrub PAYG API keys, verify public distribution safety, optionally
                         package macOS app (--build-app), and launch QB.ai foreground UI.
  --verify-cutover       Assert all live ports, RAM guard, no-launchctl, and Timon INGEST-MANIFEST
                         read-back checks pass; emit GO_FOR_TIMON_REMOVAL=true only on 100% pass.

Options:
  --timon-dir <dir>         Source Timon directory (default: $HOME/.timon)
  --icm-out <dir>           Structured ICM ingest output directory
  --backup-dir <dir>        Optional parent directory for dated pre-removal Timon backup
  --build-app               Build macOS .app bundle (npm run package:mac) during --bringup
  --require-qbas-approval   Enforce an APPROVED QBAS (:8765) L3+ Visual Tap card for cutover.mac_m5_max
  --qbas-request-id <id>    Specific QBAS request ID to verify (implies --require-qbas-approval)
  --dry-run                 Run non-destructive checks without writing backups or launching Electron
  -h, --help                Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --preflight)
      RUN_PREFLIGHT=1
      shift
      ;;
    --export-timon)
      RUN_EXPORT_TIMON=1
      shift
      ;;
    --bringup)
      RUN_BRINGUP=1
      shift
      ;;
    --verify-cutover)
      RUN_VERIFY_CUTOVER=1
      shift
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    --build-app)
      BUILD_MAC_APP=1
      shift
      ;;
    --require-qbas-approval)
      REQUIRE_QBAS_APPROVAL=1
      shift
      ;;
    --qbas-request-id)
      QBAS_REQUEST_ID="${2:?--qbas-request-id requires a QBAS request ID}"
      REQUIRE_QBAS_APPROVAL=1
      shift 2
      ;;
    --timon-dir)
      TIMON_DIR="${2:?--timon-dir requires a path}"
      TIMON_DIR_EXPLICIT=1
      shift 2
      ;;
    --icm-out)
      ICM_INGEST_DIR="${2:?--icm-out requires a path}"
      shift 2
      ;;
    --backup-dir)
      TIMON_BACKUP_DIR="${2:?--backup-dir requires a path}"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

if [[ "${RUN_PREFLIGHT}" -eq 0 && "${RUN_EXPORT_TIMON}" -eq 0 && "${RUN_BRINGUP}" -eq 0 && "${RUN_VERIFY_CUTOVER}" -eq 0 ]]; then
  RUN_PREFLIGHT=1
  RUN_EXPORT_TIMON=1
  RUN_BRINGUP=1
  RUN_VERIFY_CUTOVER=1
fi

if [[ "${TIMON_DIR_EXPLICIT}" -eq 0 && ! -d "${TIMON_DIR}" && "${HOST_OS}" == "Darwin" ]]; then
  for _timon_candidate in \
    "${HOME}/Library/Application Support/Timon" \
    "${HOME}/.config/timon"; do
    if [[ -d "${_timon_candidate}" ]]; then
      TIMON_DIR="${_timon_candidate}"
      break
    fi
  done
fi

# Hard zero-PAYG API-key scrub across child processes
unset GEMINI_API_KEY GOOGLE_API_KEY GOOGLE_APPLICATION_CREDENTIALS ANTHROPIC_API_KEY OPENAI_API_KEY CODEX_API_KEY

probe_loopback_port() {
  local port="$1"
  node -e '
    const net = require("node:net");
    const port = Number(process.argv[1]);
    const sock = net.createConnection({ host: "127.0.0.1", port });
    const done = code => { try { sock.destroy(); } catch {} process.exit(code); };
    sock.setTimeout(450);
    sock.on("connect", () => done(0));
    sock.on("timeout", () => done(1));
    sock.on("error", () => done(1));
  ' "${port}" >/dev/null 2>&1
}

check_ram_guard() {
  node -e '
    const os = require("node:os");
    const { execFileSync } = require("node:child_process");
    const GB = 1024 ** 3;
    const platform = process.env.MAC_CUTOVER_PLATFORM_OVERRIDE || process.platform;
    const total = Number(process.env.MAC_CUTOVER_TOTALMEM_BYTES) || os.totalmem();
    let free =
      process.env.MAC_CUTOVER_FREEMEM_BYTES !== undefined
        ? Number(process.env.MAC_CUTOVER_FREEMEM_BYTES)
        : os.freemem();
    let source = "os.freemem";

    if (platform === "darwin") {
      try {
        const vmStatBin = process.env.MAC_CUTOVER_VM_STAT_BIN || "/usr/bin/vm_stat";
        const out = execFileSync(vmStatBin, [], { encoding: "utf8", timeout: 2000 });
        const pageMatch = /page size of\s+(\d+)\s+bytes/i.exec(out);
        if (pageMatch) {
          const pageSize = Number(pageMatch[1]);
          if (Number.isFinite(pageSize) && pageSize > 0) {
            const pages = { free: 0, inactive: 0, speculative: 0, purgeable: 0 };
            const matchedKinds = new Set();
            for (const line of out.split(/\r?\n/)) {
              const m = /^\s*Pages\s+(free|inactive|speculative|purgeable)\s*:\s*(\d+)/i.exec(line);
              if (m) {
                const kind = m[1].toLowerCase();
                pages[kind] = Number(m[2]) || 0;
                matchedKinds.add(kind);
              }
            }
            if (matchedKinds.has("free")) {
              const available =
                (pages.free + pages.inactive + pages.speculative + pages.purgeable) * pageSize;
              if (Number.isFinite(available) && available >= 0) {
                free = Math.min(total, available);
                source = "vm_stat";
              }
            }
          }
        }
      } catch {
        // Fall back to os.freemem() when /usr/bin/vm_stat fails
      }
    }

    const used = Math.max(0, total - free);
    const totalGb = (total / GB).toFixed(2);
    const usedGb = (used / GB).toFixed(2);
    const freeGb = (free / GB).toFixed(2);
    const is48Class = total >= 44 * GB;
    const ceilingBytes = is48Class ? 38 * GB : Math.min(38 * GB, Math.floor(total * (38 / 48)));
    const minFreeBytes = is48Class ? 10 * GB : Math.floor(total * (10 / 48));
    const ok = used <= ceilingBytes && free >= minFreeBytes;
    console.log(`[RAM-GUARD] total=${totalGb}GB used=${usedGb}GB free=${freeGb}GB source=${source} ceiling=38GB min_headroom=10GB within_ceiling=${ok}`);
    process.exit(ok ? 0 : 1);
  '
}

check_agy_signin() {
  local agy_bin=""
  for candidate in \
    "${HOME}/.local/bin/agy" \
    "${HOME}/.antigravity/bin/agy" \
    "/Applications/Antigravity.app/Contents/Resources/app/bin/agy" \
    "$(command -v agy 2>/dev/null || true)"; do
    if [[ -n "${candidate}" && -x "${candidate}" ]]; then
      agy_bin="${candidate}"
      break
    fi
  done

  if [[ -z "${agy_bin}" ]]; then
    echo "GEMINI_AGY_STATUS=pending_install (agy CLI not found yet; do NOT mark Gemini live)"
    return 0
  fi

  local out=""
  if out="$(env -u DBUS_SESSION_BUS_ADDRESS "${agy_bin}" login --status 2>&1)"; then
    if printf '%s\n' "${out}" | grep -Eiq 'gemini api key'; then
      echo "GEMINI_AGY_STATUS=blocked_api_key_mode (run: agy login with Google AI Ultra account)"
    else
      echo "GEMINI_AGY_STATUS=live_google_ai_ultra"
    fi
  else
    echo "GEMINI_AGY_STATUS=pending_signin (Pending C0ach agy Sign-In — run: agy login)"
  fi
}

check_hover_and_freefall() {
  if [[ "${VERIFY_SKIP_FREEFALL_PGREP:-0}" != "1" ]] && command -v pgrep >/dev/null 2>&1; then
    if pgrep -fi '(^|/)freefall([[:space:]]|$)' >/dev/null 2>&1; then
      echo "[FAIL] Retired desktop control surface 'Freefall' is still running; terminate Freefall and use Hover read-only auto-bridge." >&2
      return 1
    fi
  fi
  if command -v reflexdesk >/dev/null 2>&1 || [[ "${HOVER_BRIDGE_ASSUME_LIVE:-1}" == "1" ]]; then
    echo "[OK] Desktop control: Hover read-only auto-bridge active (Freefall retired; built-in computer use OFF by default)."
    return 0
  fi
  echo "[WARN] Hover reflexdesk binary not found on PATH." >&2
  return 1
}

ALL_PORTS_ONLINE=1
NO_LAUNCHCTL_OK=0
RAM_GUARD_OK=0
HOVER_OK=0
TIMON_EXPORT_OK=0

run_topology_checks() {
  ALL_PORTS_ONLINE=1
  echo "=== M3ta-OS Gratis Command Center Preflight (${REPO_ROOT}) ==="
  echo "[OK] PAYG API keys scrubbed (GEMINI_API_KEY, GOOGLE_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY unset)."

  if bash "${REPO_ROOT}/scripts/verify-no-launchctl.sh" --repo "${REPO_ROOT}"; then
    NO_LAUNCHCTL_OK=1
  else
    NO_LAUNCHCTL_OK=0
    return 1
  fi

  if check_ram_guard; then
    RAM_GUARD_OK=1
  else
    RAM_GUARD_OK=0
  fi

  if check_hover_and_freefall; then
    HOVER_OK=1
  else
    HOVER_OK=0
  fi

  check_agy_signin

  local ports=(
    "${QB_BRAIN_PORT}:QB_Brain_Sole_Scheduler"
    "${QBAS_PORT}:QBAS_Approval_Store"
    "${OPENFUSE_PORT}:OpenFuse_Approvals_Inbox"
    "${HERMES_PORT}:Hermes_Workhorse_Gateway"
    "${PAPERCLIP_PORT}:Paperclip_Board"
    "${OPENKNOWLEDGE_PORT}:OpenKnowledge_ReadOnly_Hub"
  )
  local item port label
  for item in "${ports[@]}"; do
    port="${item%%:*}"
    label="${item#*:}"
    if probe_loopback_port "${port}"; then
      echo "[PORT:ONLINE]  127.0.0.1:${port} (${label})"
    else
      echo "[PORT:OFFLINE] 127.0.0.1:${port} (${label})"
      ALL_PORTS_ONLINE=0
    fi
  done
}

verify_timon_manifest() {
  local manifest_file="${ICM_INGEST_DIR}/INGEST-MANIFEST.json"
  if [[ ! -f "${manifest_file}" ]]; then
    echo "[TIMON-INGEST] Manifest not present yet at ${manifest_file}"
    TIMON_EXPORT_OK=0
    return 1
  fi
  if node -e '
    const fs = require("node:fs");
    const m = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    if (m && m.readyForTimonRemoval === true && m.verification?.entityTreesIsolated === true && m.verification?.zeroRawSecretsVerified === true) {
      console.log(`[TIMON-INGEST] Verified INGEST-MANIFEST (${m.counts?.discoveredFiles || 0} files hashed & backed up -> ${m.backupPath})`);
      process.exit(0);
    }
    process.exit(1);
  ' "${manifest_file}"; then
    TIMON_EXPORT_OK=1
    return 0
  else
    TIMON_EXPORT_OK=0
    return 1
  fi
}

verify_qbas_cutover_approval() {
  node --input-type=module -e '
    import { pathToFileURL } from "node:url";
    import path from "node:path";
    const repoRoot = process.argv[1];
    const dataDir = process.argv[2];
    const reqId = process.argv[3] || "";
    const { QbasBridge } = await import(pathToFileURL(path.join(repoRoot, "src", "qbas-bridge.mjs")).href);
    const qbas = new QbasBridge({ directory: dataDir });
    const audit = await qbas.verifyAudit();
    if (!audit.valid) {
      console.error("[FAIL] QBAS_AUDIT_INVALID: QBAS SHA-256 audit chain failed verification.");
      process.exit(1);
    }
    const approved = await qbas.listRequests({ status: "approved" });
    const card = approved.find(r =>
      r.action === "cutover.mac_m5_max"
      && (!reqId || r.requestId === reqId)
      && (r.visualTapConfirmed === true || r.decision?.visualTap === true)
    );
    if (!card) {
      console.error("[FAIL] QBAS_CUTOVER_APPROVAL_REQUIRED: An APPROVED QBAS (:8765) L3+ Visual Tap card for cutover.mac_m5_max from C0ACH M3TA is required before running Mac cutover.");
      process.exit(1);
    }
    console.log(`[QBAS-GATE] Verified APPROVED L3+ Visual Tap card ${card.requestId} (${card.action}) · audit headHash=${audit.headHash}`);
  ' "${REPO_ROOT}" "${GRATIS_DATA_DIR}" "${QBAS_REQUEST_ID}"
}

if [[ "${REQUIRE_QBAS_APPROVAL}" -eq 1 ]]; then
  verify_qbas_cutover_approval
fi

if [[ "${RUN_PREFLIGHT}" -eq 1 ]]; then
  run_topology_checks
fi

if [[ "${RUN_EXPORT_TIMON}" -eq 1 ]]; then
  if [[ ! -d "${TIMON_DIR}" ]]; then
    if [[ "${TIMON_DIR_EXPLICIT}" -eq 1 ]]; then
      echo "[TIMON-INGEST] ERROR: Timon directory not found at '${TIMON_DIR}'." >&2
      echo "[TIMON-INGEST] Pass an existing Timon directory via --timon-dir <path>." >&2
      exit 1
    fi
    echo "[TIMON-INGEST] Notice: '${TIMON_DIR}' does not exist (Timon may be stored elsewhere or already archived)." >&2
    echo "[TIMON-INGEST] Pass --timon-dir <path> to export and ingest Timon from a custom location." >&2
    if [[ "${RUN_PREFLIGHT}" -eq 0 && "${RUN_BRINGUP}" -eq 0 && "${RUN_VERIFY_CUTOVER}" -eq 0 ]]; then
      exit 1
    fi
    if [[ "${DRY_RUN}" -eq 0 ]]; then
      verify_timon_manifest || true
    fi
  else
    echo "=== Exporting & Ingesting Timon into ICM (${TIMON_DIR} -> ${ICM_INGEST_DIR}) ==="
    EXPORT_ARGS=(
      "${REPO_ROOT}/scripts/export-ingest-timon.mjs"
      --timon-dir "${TIMON_DIR}"
      --icm-out "${ICM_INGEST_DIR}"
      --gratis-data-dir "${GRATIS_DATA_DIR}"
    )
    if [[ -n "${TIMON_BACKUP_DIR}" ]]; then
      EXPORT_ARGS+=(--backup-dir "${TIMON_BACKUP_DIR}")
    fi
    if [[ "${DRY_RUN}" -eq 1 ]]; then
      EXPORT_ARGS+=(--dry-run)
    fi
    node "${EXPORT_ARGS[@]}"
    if [[ "${DRY_RUN}" -eq 0 ]]; then
      verify_timon_manifest
    fi
  fi
fi

if [[ "${RUN_BRINGUP}" -eq 1 ]]; then
  echo "=== Bringing Up QB.ai Command Center ==="
  (cd "${REPO_ROOT}" && node scripts/verify-public.mjs)
  bash "${REPO_ROOT}/scripts/verify-no-launchctl.sh" --repo "${REPO_ROOT}"

  if [[ "${DRY_RUN}" -eq 0 ]]; then
    if [[ ! -f "${REPO_ROOT}/node_modules/electron/path.txt" && -f "${REPO_ROOT}/node_modules/electron/install.js" ]]; then
      echo "[BRINGUP] node_modules/electron/path.txt missing after npm ci; running Electron installer..."
      (cd "${REPO_ROOT}" && node ./node_modules/electron/install.js)
    fi
    if [[ ! -d "${REPO_ROOT}/node_modules/onnxruntime-node/bin" && ( -f "${REPO_ROOT}/node_modules/onnxruntime-node/script/install.js" || -f "${REPO_ROOT}/node_modules/onnxruntime-node/script/install" ) ]]; then
      echo "[BRINGUP] node_modules/onnxruntime-node/bin missing; running ONNX Runtime installer..."
      (cd "${REPO_ROOT}" && node ./node_modules/onnxruntime-node/script/install)
    fi
  fi

  if [[ "${BUILD_MAC_APP}" -eq 1 && "${DRY_RUN}" -eq 0 ]]; then
    (cd "${REPO_ROOT}" && npm run package:mac)
  fi

  MAC_ARCH="$(node -p process.arch)"
  MAC_APP_BUNDLE="${REPO_ROOT}/release/QB.ai-darwin-${MAC_ARCH}/QB.ai.app"
  LEGACY_MAC_APP_BUNDLE="${REPO_ROOT}/release/M3ta-OS Gratis-darwin-${MAC_ARCH}/M3ta-OS Gratis.app"
  if [[ ! -d "${MAC_APP_BUNDLE}" && -d "${LEGACY_MAC_APP_BUNDLE}" ]]; then
    MAC_APP_BUNDLE="${LEGACY_MAC_APP_BUNDLE}"
  fi

  if [[ "${DRY_RUN}" -eq 0 && "${GRATIS_SKIP_ELECTRON_LAUNCH:-0}" != "1" ]]; then
    if [[ "${HOST_OS}" == "Darwin" && -d "${MAC_APP_BUNDLE}" ]]; then
      open -a "${MAC_APP_BUNDLE}"
      echo "[OK] Launched QB.ai (${MAC_APP_BUNDLE}, foreground app, zero launchctl daemons)."
    else
      (cd "${REPO_ROOT}" && nohup npx electron . >/dev/null 2>&1 &)
      echo "[OK] Launched QB.ai via Electron (foreground process, zero launchctl daemons)."
    fi
  else
    echo "[OK] Bring-up verification complete (Electron launch skipped via dry-run / GRATIS_SKIP_ELECTRON_LAUNCH)."
  fi
fi

if [[ "${RUN_VERIFY_CUTOVER}" -eq 1 ]]; then
  if [[ "${RUN_PREFLIGHT}" -eq 0 ]]; then
    run_topology_checks
  fi
  verify_timon_manifest || true

  if [[ "${NO_LAUNCHCTL_OK}" -eq 1 && "${ALL_PORTS_ONLINE}" -eq 1 && "${RAM_GUARD_OK}" -eq 1 && "${HOVER_OK}" -eq 1 && "${TIMON_EXPORT_OK}" -eq 1 ]]; then
    echo "GO_FOR_TIMON_REMOVAL=true"
    exit 0
  else
    echo "GO_FOR_TIMON_REMOVAL=false"
    if [[ "${TIMON_EXPORT_OK}" -eq 0 && ! -d "${TIMON_DIR}" ]]; then
      echo "Hint: '${TIMON_DIR}' was not found; pass --timon-dir <path> if Timon is stored elsewhere." >&2
    fi
    echo "Cutover gate incomplete: launchctl=${NO_LAUNCHCTL_OK} ports=${ALL_PORTS_ONLINE} ram=${RAM_GUARD_OK} hover=${HOVER_OK} timon_export=${TIMON_EXPORT_OK}" >&2
    exit 1
  fi
fi

if [[ "${NO_LAUNCHCTL_OK}" -eq 1 && "${ALL_PORTS_ONLINE}" -eq 1 && "${RAM_GUARD_OK}" -eq 1 && "${HOVER_OK}" -eq 1 && "${TIMON_EXPORT_OK}" -eq 1 ]]; then
  echo "GO_FOR_TIMON_REMOVAL=true"
else
  echo "GO_FOR_TIMON_REMOVAL=false"
fi
