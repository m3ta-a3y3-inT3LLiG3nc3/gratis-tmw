#!/usr/bin/env bash
set -euo pipefail

# M3ta-OS Guardrail 4: Zero launchctl / background daemon verifier & snapshot diff tool.
# Usage:
#   bash scripts/verify-no-launchctl.sh
#   bash scripts/verify-no-launchctl.sh --require-timon-removed
#   bash scripts/verify-no-launchctl.sh --snapshot <baseline_file>
#   bash scripts/verify-no-launchctl.sh --verify <baseline_file>

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
MODE="audit"
TARGET_FILE=""
REQUIRE_TIMON_REMOVED="${VERIFY_NO_LAUNCHCTL_REQUIRE_TIMON_REMOVED:-0}"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --snapshot)
      if [[ $# -lt 2 || -z "${2:-}" ]]; then
        echo "ERROR: --snapshot requires a target file path." >&2
        exit 2
      fi
      MODE="snapshot"
      TARGET_FILE="$2"
      shift 2
      ;;
    --verify)
      if [[ $# -lt 2 || -z "${2:-}" ]]; then
        echo "ERROR: --verify requires a baseline file path." >&2
        exit 2
      fi
      MODE="verify"
      TARGET_FILE="$2"
      shift 2
      ;;
    --repo)
      if [[ $# -lt 2 || -z "${2:-}" ]]; then
        echo "ERROR: --repo requires a repository directory." >&2
        exit 2
      fi
      REPO_ROOT="$(cd "$2" && pwd)"
      shift 2
      ;;
    --require-timon-removed)
      REQUIRE_TIMON_REMOVED=1
      shift
      ;;
    -h|--help)
      echo "Usage: $0 [--snapshot <file> | --verify <baseline_file>] [--repo <dir>] [--require-timon-removed]"
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      exit 2
      ;;
  esac
done

TARGET_HOME="${VERIFY_NO_LAUNCHCTL_HOME:-${HOME:-}}"
SYSROOT="${VERIFY_NO_LAUNCHCTL_SYSROOT:-}"
if [[ -n "${VERIFY_NO_LAUNCHCTL_XDG_CONFIG:-}" ]]; then
  TARGET_XDG_CONFIG="${VERIFY_NO_LAUNCHCTL_XDG_CONFIG}"
else
  TARGET_XDG_CONFIG="${TARGET_HOME}/.config"
fi

PATTERN_ERE='(^|[^[:alnum:]])(qbai|qb\.ai|com\.th3m3taway\.qbai|gratis|m3taos\.gratis|m3ta-os-gratis|timon|hermes|openclaw|freefall|t3|t3code)([^[:alnum:]]|$)'

is_allowed_registration() {
  local lower_name="$1"

  # C0ACH M3TA ratified: Hermes stays a workhorse via the gateway on 127.0.0.1:8642
  case "${lower_name}" in
    ai.hermes.gateway|ai.hermes.gateway.plist|ai.hermes.gateway.service)
      return 0
      ;;
  esac

  # C0ACH M3TA cutover order: Timon stays running until Gratis passes Mac checks and
  # Timon agents/settings are ingested; --require-timon-removed flags com.timon.* post-uninstall.
  if [[ "${REQUIRE_TIMON_REMOVED}" != "1" ]]; then
    case "${lower_name}" in
      com.timon.*)
        return 0
        ;;
    esac
  fi

  return 1
}

scan_dir_entries() {
  local label="$1"
  local dir_path="$2"
  if [[ ! -d "${dir_path}" ]]; then
    return 0
  fi
  local entry base lower_base
  while IFS= read -r entry; do
    [[ -z "${entry}" ]] && continue
    base="$(basename "${entry}")"
    lower_base="$(printf '%s' "${base}" | tr '[:upper:]' '[:lower:]')"

    # Ignore inactive archived/disabled backup files (*.retired*, *.disabled*, *.bak*)
    case "${lower_base}" in
      *.retired*|*.disabled*|*.bak*)
        continue
        ;;
    esac

    # macOS launchd only loads files ending in .plist inside LaunchAgents / LaunchDaemons
    case "${label}" in
      *-launchagents|*-launchdaemons)
        if [[ "${lower_base}" != *.plist ]]; then
          continue
        fi
        ;;
    esac

    if is_allowed_registration "${lower_base}"; then
      continue
    fi

    if printf '%s\n' "${base}" | grep -Eiq "${PATTERN_ERE}"; then
      printf '[dir:%s] %s\n' "${label}" "${base}"
    fi
  done < <(find "${dir_path}" -maxdepth 2 \( -type f -o -type l \) 2>/dev/null | LC_ALL=C sort)
}

collect_registrations() {
  # macOS LaunchAgents & LaunchDaemons
  if [[ -n "${TARGET_HOME}" ]]; then
    scan_dir_entries "home-launchagents" "${TARGET_HOME}/Library/LaunchAgents"
  fi
  scan_dir_entries "system-launchagents" "${SYSROOT}/Library/LaunchAgents"
  scan_dir_entries "system-launchdaemons" "${SYSROOT}/Library/LaunchDaemons"

  # Linux XDG autostart & user/system systemd units
  if [[ -n "${TARGET_XDG_CONFIG}" ]]; then
    scan_dir_entries "xdg-autostart" "${TARGET_XDG_CONFIG}/autostart"
    scan_dir_entries "systemd-user" "${TARGET_XDG_CONFIG}/systemd/user"
  fi
  scan_dir_entries "systemd-system" "${SYSROOT}/etc/systemd/system"

  if [[ "${VERIFY_NO_LAUNCHCTL_SKIP_PROCESS_LIST:-0}" != "1" ]]; then
    local launchctl_bin="${VERIFY_NO_LAUNCHCTL_BIN:-launchctl}"
    if command -v "${launchctl_bin}" >/dev/null 2>&1; then
      local lbl lower_lbl
      while IFS= read -r lbl; do
        [[ -z "${lbl}" ]] && continue
        lower_lbl="$(printf '%s' "${lbl}" | tr '[:upper:]' '[:lower:]')"
        # Ignore macOS WindowServer foreground GUI .app session labels (application.*)
        if [[ "${lower_lbl}" == application.* ]]; then
          continue
        fi
        if is_allowed_registration "${lower_lbl}"; then
          continue
        fi
        if printf '%s\n' "${lbl}" | grep -Eiq "${PATTERN_ERE}"; then
          printf '[launchctl-list] %s\n' "${lbl}"
        fi
      done < <("${launchctl_bin}" list 2>/dev/null | awk 'NR > 1 && NF >= 3 { print $3 }' | LC_ALL=C sort -u || true)
    fi

    local systemctl_bin="${VERIFY_NO_SYSTEMCTL_BIN:-systemctl}"
    if [[ "${VERIFY_NO_LAUNCHCTL_SKIP_SYSTEMCTL:-0}" != "1" ]] && command -v "${systemctl_bin}" >/dev/null 2>&1; then
      local unit lower_unit
      while IFS= read -r unit; do
        [[ -z "${unit}" ]] && continue
        lower_unit="$(printf '%s' "${unit}" | tr '[:upper:]' '[:lower:]')"
        case "${lower_unit}" in
          *.retired*|*.disabled*|*.bak*)
            continue
            ;;
        esac
        if is_allowed_registration "${lower_unit}"; then
          continue
        fi
        if printf '%s\n' "${unit}" | grep -Eiq "${PATTERN_ERE}"; then
          printf '[systemctl-user] %s\n' "${unit}"
        fi
      done < <("${systemctl_bin}" --user list-unit-files --no-legend --no-pager 2>/dev/null | awk 'NF >= 1 { print $1 }' | LC_ALL=C sort -u || true)
    fi
  fi
}

audit_source_tree() {
  local src_dir="${REPO_ROOT}/src"
  local main_file="${src_dir}/main.cjs"
  local failures=0

  if [[ ! -d "${src_dir}" || ! -f "${main_file}" ]]; then
    echo "ERROR: Expected Gratis source directory at ${src_dir} with main.cjs." >&2
    return 1
  fi

  # 1. Verify orbit:t3-local is registered and throws an Error (locked out)
  if ! grep -Eq "ipcMain\.handle\(['\"]orbit:t3-local['\"].*throw new Error" "${main_file}"; then
    echo "FAIL: orbit:t3-local is not locked out with throw new Error in src/main.cjs." >&2
    failures=$((failures + 1))
  fi

  # 2. Verify openAtLogin: true is absent across src/
  if grep -RInE 'openAtLogin[[:space:]]*:[[:space:]]*true' "${src_dir}" >/dev/null 2>&1; then
    echo "FAIL: Found forbidden openAtLogin: true in src/:" >&2
    grep -RInE 'openAtLogin[[:space:]]*:[[:space:]]*true' "${src_dir}" >&2 || true
    failures=$((failures + 1))
  fi

  # 3. Verify no launchctl daemon registration commands exist in src/
  if grep -RInE 'launchctl[[:space:]]+(load|bootstrap|enable|start|submit)' "${src_dir}" >/dev/null 2>&1; then
    echo "FAIL: Found forbidden launchctl execution command in src/:" >&2
    grep -RInE 'launchctl[[:space:]]+(load|bootstrap|enable|start|submit)' "${src_dir}" >&2 || true
    failures=$((failures + 1))
  fi

  # 4. Verify src/t3-local.mjs does not execute background OS service install
  if [[ -f "${src_dir}/t3-local.mjs" ]] && grep -Eq "\['service',[[:space:]]*'install'" "${src_dir}/t3-local.mjs"; then
    echo "FAIL: src/t3-local.mjs still invokes 't3 service install' background daemon registration." >&2
    failures=$((failures + 1))
  fi

  return "${failures}"
}

write_snapshot_content() {
  local out_file="$1"
  local tmp_entries
  tmp_entries="$(mktemp)"
  { collect_registrations || true; } | LC_ALL=C sort -u > "${tmp_entries}"
  {
    echo "# M3ta-OS no-launchctl daemon snapshot v1"
    cat "${tmp_entries}"
  } > "${out_file}"
  chmod 600 "${out_file}" 2>/dev/null || true
  rm -f "${tmp_entries}"
}

if ! audit_source_tree; then
  exit 1
fi

case "${MODE}" in
  snapshot)
    mkdir -p "$(dirname "${TARGET_FILE}")"
    write_snapshot_content "${TARGET_FILE}"
    COUNT="$({ grep -v '^#' "${TARGET_FILE}" || true; } | sed '/^[[:space:]]*$/d' | wc -l | tr -d ' ')"
    echo "[OK] Captured no-launchctl baseline snapshot (${COUNT} matching OS entries, orbit:t3-local=blocked, openAtLogin=absent, t3_service_install=disabled) -> ${TARGET_FILE}"
    ;;

  verify)
    if [[ ! -f "${TARGET_FILE}" ]]; then
      echo "ERROR: Baseline snapshot file not found: ${TARGET_FILE}" >&2
      exit 1
    fi
    CURRENT_TMP="$(mktemp)"
    trap 'rm -f "${CURRENT_TMP}"' EXIT
    write_snapshot_content "${CURRENT_TMP}"
    if ! diff -u "${TARGET_FILE}" "${CURRENT_TMP}" >&2; then
      echo "FAIL: Detected daemon/LaunchAgent/autostart drift relative to baseline ${TARGET_FILE}!" >&2
      exit 1
    fi
    echo "[OK] Verified zero new LaunchAgent/systemd/autostart registrations against baseline (orbit:t3-local=blocked, openAtLogin=absent, t3_service_install=disabled)."
    ;;

  audit)
    AUDIT_TMP="$(mktemp)"
    trap 'rm -f "${AUDIT_TMP}"' EXIT
    write_snapshot_content "${AUDIT_TMP}"
    MATCHES="$({ grep -v '^#' "${AUDIT_TMP}" || true; } | sed '/^[[:space:]]*$/d')"
    if [[ -n "${MATCHES}" ]]; then
      echo "FAIL: Found prohibited daemon/LaunchAgent/autostart registrations:" >&2
      printf '%s\n' "${MATCHES}" >&2
      exit 1
    fi
    echo "[OK] Zero prohibited LaunchAgent/LaunchDaemon/systemd/autostart registrations found (orbit:t3-local=blocked, openAtLogin=absent, t3_service_install=disabled)."
    ;;
esac
