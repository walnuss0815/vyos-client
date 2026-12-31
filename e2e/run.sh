#!/usr/bin/env bash
# Orchestrates the full real-VyOS end-to-end test run: download +
# verify the pinned ISO, boot + bootstrap it under QEMU, build and
# start vyos-client's real production binary pointed at it, run the
# Playwright suite, then tear everything down. See e2e/README.md.
#
# Requires (all in flake.nix's dev shell / the e2e CI job): curl,
# minisign, 7z, unsquashfs, python3 (the last three for
# list-options.sh; python3 also drives the VM's console), qemu, go, node, make, openssl (used both
# for the API key/password/session secret randomness below and, more
# heavily, by tests/specs/pki.spec.ts's own self-signed test
# certificate generation). Needs KVM (/dev/kvm) for a reasonable boot
# time - GitHub-hosted Actions runners support it.
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
source "$script_dir/lib.sh"

# Which pinned build to test against - one of: rolling, stream-0
# (newest Stream release), stream-1, stream-2, stream-3 (oldest of the
# 4 kept) - see vyos-versions.env. Defaults to rolling so an
# unparameterized `e2e/run.sh` behaves exactly as it always has; the
# CI matrix (.github/workflows/e2e.yml) sets this explicitly per job.
VERSION_KEY="${VYOS_E2E_VERSION_KEY:-rolling}"

# VYOS_E2E_HALF=1 or 2 runs half of the specs, so that e2e.yml can run both at
# once on two routers. The second half is listed in second-half.txt, the first
# is all others: a new spec is never left out. Unset, all specs run.
half="${VYOS_E2E_HALF:-}"
half_suffix=""
spec_filters=()
if [ -n "$half" ]; then
  case "$half" in 1 | 2) ;; *) echo "ERROR: VYOS_E2E_HALF is '$half', but has to be 1 or 2" >&2; exit 1 ;; esac
  half_suffix="-$half"
  second_half="$(grep -v -e '^#' -e '^$' "$script_dir/second-half.txt" || true)"
  for spec in $second_half; do
    [ -f "$script_dir/tests/specs/$spec" ] || { echo "ERROR: second-half.txt names $spec, which doesn't exist" >&2; exit 1; }
  done
  for spec in $(cd "$script_dir/tests/specs" && ls ./*.spec.ts); do
    spec="${spec#./}"
    if printf '%s\n' "$second_half" | grep -qxF "$spec"; then in_second=1; else in_second=0; fi
    # The filters of Playwright are regular expressions of the path.
    if [ "$in_second" = "$((half - 1))" ]; then spec_filters+=("specs/$spec\$"); fi
  done
fi

API_PORT="${VYOS_E2E_API_PORT:-$(free_port)}"
UI_PORT="${VYOS_E2E_UI_PORT:-$(free_port)}"
API_KEY="${VYOS_E2E_API_KEY:-$(openssl rand -hex 24)}"
LOGIN_USER="${VYOS_E2E_LOGIN_USER:-e2elogin}"
LOGIN_PASSWORD="${VYOS_E2E_LOGIN_PASSWORD:-$(openssl rand -hex 16)}"

work_dir="$(mktemp -d)"
# Next to the Playwright results, so that CI uploads them, also if it cancels
# the job: the only record of what the VM and the backend did.
log_dir="$script_dir/tests/logs"
mkdir -p "$log_dir"
bootstrap_log="$log_dir/bootstrap.log"
vyos_client_log="$log_dir/vyos-client.log"
rm -f "$bootstrap_log" "$vyos_client_log"

QEMU_PID=""
APP_PID=""

# shellcheck disable=SC2329 # runs through the trap
cleanup() {
  status=$?
  echo "--- e2e cleanup ---"
  kill_process "$APP_PID" vyos-client
  kill_process "$QEMU_PID" qemu-system
  if [ "$status" -ne 0 ]; then
    echo "--- bootstrap log (last 100 lines) ---"
    tail -n 100 "$bootstrap_log" 2>/dev/null || true
    echo "--- vyos-client log (last 100 lines) ---"
    tail -n 100 "$vyos_client_log" 2>/dev/null || true
  fi
  rm -rf "$work_dir"
  exit "$status"
}
trap cleanup EXIT

# A run that stops early must not leave the list of an earlier one.
committed_log="$log_dir/committed-$VERSION_KEY$half_suffix.txt"
rm -f "$committed_log"

echo "--- listing the options of this version ---"
"$script_dir/list-options.sh" "$VERSION_KEY"
export E2E_OPTIONS_FILE="$script_dir/.cache/$VERSION_KEY/options.json"
export E2E_COMMITTED_FILE="$script_dir/.cache/$VERSION_KEY/committed.txt"
: > "$E2E_COMMITTED_FILE"

vm_boot "$work_dir" "$bootstrap_log"
app_build
app_start "$vyos_client_log"

echo "--- running the Playwright suite against https://localhost:$UI_PORT ---"
export E2E_BASE_URL="https://localhost:$UI_PORT"
export VYOS_API_URL="https://localhost:$API_PORT"
export E2E_UI_ADMIN_USER="$LOGIN_USER"
export E2E_UI_ADMIN_PASSWORD="$LOGIN_PASSWORD"
export E2E_VYOS_API_KEY="$API_KEY"
cd "$script_dir/tests"
npm ci
if [ -n "${PLAYWRIGHT_BROWSERS_PATH:-}" ]; then
  # flake.nix's dev shell already provides Chromium via
  # playwright-driver.browsers (pinned to the same @playwright/test
  # version in package.json) - no download/apt-get needed.
  echo "Using nix-provided Playwright browsers at $PLAYWRIGHT_BROWSERS_PATH"
else
  # CI (ubuntu-latest, no nix devShell) - downloads Chromium plus its
  # OS-level dependencies via apt.
  npx playwright install --with-deps chromium
fi
# Without an answer of the API, each test would only fail after minutes. Some
# versions of VyOS can hang for good.
max_silence=300
stop_if_silent() {
  local heard=$SECONDS
  while sleep 10 && kill -0 "$1" 2>/dev/null; do
    if curl -skf --max-time 10 "https://localhost:$API_PORT/info" > /dev/null 2>&1; then
      heard=$SECONDS
    elif [ $((SECONDS - heard)) -ge "$max_silence" ]; then
      echo "ERROR: the API of VyOS hasn't answered for $max_silence seconds. Stopping the tests: what failed since then says nothing about the app."
      # Playwright ends the running test and writes its report. A second
      # signal ends it at once.
      kill -INT "$1" && sleep 60 && kill -INT "$1"
      return
    fi
  done
}
suite_status=0
node_modules/.bin/playwright test "${spec_filters[@]}" &
suite_pid=$!
stop_if_silent "$suite_pid" &
watch_pid=$!
wait "$suite_pid" || suite_status=$?
kill "$watch_pid" 2>/dev/null || true
# The options that the app committed. Without `complete` as its last line, the
# list can lack some.
LC_ALL=C sort -u "$E2E_COMMITTED_FILE" > "$committed_log"
if [ "$suite_status" -eq 0 ]; then
  echo complete >> "$committed_log"
fi
# A VM that died mid-run looks like a pile of unrelated test failures
# (connection refused / login 503), so say so explicitly.
if ! kill -0 "$QEMU_PID" 2>/dev/null; then
  echo "WARNING: the VyOS VM (QEMU) is no longer running - test failures after it died are not real"
fi
exit "$suite_status"
