#!/usr/bin/env bash
# Manages test routers (real VyOS under QEMU) for development - unlike
# run.sh (which boots a VM, runs the ENTIRE Playwright suite once, and
# always tears everything down on exit, matching CI's one-shot need),
# `start` leaves a router and the app running in the background, so you
# can run one spec at a time against the same instance and look at the
# router in between:
#
#   e2e/dev-vm.sh start                      # router + app, free ports
#   e2e/dev-vm.sh test firewall nat          # specs whose path matches
#   e2e/dev-vm.sh cmd 'sudo sensors'         # a shell command on the router
#   e2e/dev-vm.sh start --installed          # installed to a disk of its own, see below
#   e2e/dev-vm.sh start --second             # a second router, see below
#   e2e/dev-vm.sh cmd --second 'ip -br a'
#   e2e/dev-vm.sh status
#   e2e/dev-vm.sh stop                       # both routers and the app
#
# Set VYOS_E2E_VERSION_KEY (one of: rolling, stream-0, stream-1,
# stream-2, stream-3 - see vyos-versions.env) before `start` to boot a
# specific pinned build instead of the default rolling - e.g. to
# reproduce a CI matrix failure against a particular Stream release:
#
#   VYOS_E2E_VERSION_KEY=stream-2 e2e/dev-vm.sh start
#
# The state of each worktree is in its own e2e/.cache, and the ports are
# free ones of the moment (VYOS_E2E_API_PORT and VYOS_E2E_UI_PORT fix
# them), so each worktree can have its own routers.
#
# The second router has no app. It is in the same network as the first,
# separate from the one of the API: both have a fourth card (eth3), joined
# by a socket of the host, with 192.168.77.1/24 on the first router and
# 192.168.77.2/24 on the second. Start the first router before the second.
# `start --second` boots the version of the first router, or
# VYOS_E2E_VERSION_KEY if set.
#
# `start --installed` installs the pinned ISO to a sparse disk of 10 GB (about
# 600 MB is used at first), as the image installer does by default, and boots
# from it: the router can reboot, keeps its saved configuration and has
# `add system image`. The disk is in the temporary directory of the router
# and `stop` removes it. It works with --second too.
#
# Requires the same tools as run.sh (curl, minisign, qemu, go, node, make,
# openssl, python3 - see flake.nix's dev shell). Needs KVM (/dev/kvm).
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib.sh
source "$script_dir/lib.sh"
state_dir="$script_dir/.cache"
first_state="$state_dir/dev-vm.env"
second_state="$state_dir/dev-vm-second.env"
bootstrap_log="$state_dir/dev-vm-bootstrap.log"
second_bootstrap_log="$state_dir/dev-vm-second-bootstrap.log"
vyos_client_log="$state_dir/dev-vm-vyos-client.log"

# The value of a variable of a state file.
state_value() {
  (
    # shellcheck source=/dev/null
    source "$1"
    echo "${!2:-}"
  )
}

# Is the router of this state file running? Prints what it knows.
router_status() {
  local file="$1" name="$2"
  if [ ! -f "$file" ]; then
    echo "$name: not running"
    return 1
  fi
  # shellcheck source=/dev/null
  source "$file"
  if kill -0 "$QEMU_PID" 2>/dev/null && { [ -z "$VYOS_CLIENT_PID" ] || kill -0 "$VYOS_CLIENT_PID" 2>/dev/null; }; then
    echo "$name: running: QEMU pid $QEMU_PID${VYOS_CLIENT_PID:+, vyos-client pid $VYOS_CLIENT_PID}"
    echo "  Version: $VERSION_KEY (see e2e/vyos-versions.env)${INSTALLED:+, installed to a disk}"
    [ -n "$VYOS_CLIENT_PID" ] && echo "  UI:  https://localhost:$UI_PORT (login $LOGIN_USER / $LOGIN_PASSWORD)"
    echo "  API: https://localhost:$API_PORT (key $API_KEY)"
    echo "  state file (source this before running specs directly): $file"
    return 0
  fi
  echo "$name: stale state file found ($file) but process(es) are gone - run 'stop' to clean up, then 'start' again."
  return 1
}

status() {
  local code=0
  router_status "$first_state" "router" || code=1
  [ ! -f "$second_state" ] || router_status "$second_state" "second router" || code=1
  return $code
}

# Stops what a state file names, and removes the file.
stop_router() {
  local file="$1"
  [ -f "$file" ] || return 0
  local qemu app dir
  qemu="$(state_value "$file" QEMU_PID)"
  app="$(state_value "$file" VYOS_CLIENT_PID)"
  dir="$(state_value "$file" RUN_DIR)"
  kill_process "$app" vyos-client
  kill_process "$qemu" qemu-system
  case "$dir" in */vyos-e2e.*) rm -rf "$dir" ;; esac
  rm -f "$file"
}

stop() {
  if [ ! -f "$first_state" ] && [ ! -f "$second_state" ]; then
    echo "not running (no state file in $state_dir)"
    return 0
  fi
  echo "--- stopping dev VMs ---"
  stop_router "$second_state"
  [ "${1:-}" = "--second" ] || stop_router "$first_state"
  echo "stopped."
}

start() {
  local second="" installed="" arg log="$bootstrap_log" lan_options lan_addr lan_mac
  # Not local: the trap below runs when the script ends.
  file="$first_state"
  for arg in "$@"; do
    case "$arg" in
      --second) second=1 ;;
      --installed) installed=1 ;;
      *)
        echo "unknown option: $arg"
        exit 1
        ;;
    esac
  done
  if [ -n "$second" ]; then
    file="$second_state"
    log="$second_bootstrap_log"
    if ! router_status "$first_state" "router" > /dev/null; then
      echo "start the first router before the second one."
      exit 1
    fi
  fi
  if router_status "$file" "router" > /dev/null 2>&1; then
    echo "already running - see 'e2e/dev-vm.sh status'. Run 'stop' first if you want a fresh VM."
    exit 1
  fi
  # A stale file of processes that are gone.
  stop_router "$file"
  # The network card of the second router is joined to the port of the first
  # one, which is a new one now.
  if [ -z "$second" ] && [ -f "$second_state" ]; then
    echo "stopping the second router left over from the first one: its network is gone with it. Start it again with 'start --second'."
    stop_router "$second_state"
  fi
  mkdir -p "$state_dir"
  # $state_dir holds the state files, which have the plaintext API key and
  # login password in them (sourced by `status`/`stop`) - lock it down
  # rather than leaving it at mkdir's default (world-readable) mode,
  # and set umask so every file created under it for the rest of this
  # function (state file, logs) inherits owner-only permissions too.
  chmod 700 "$state_dir"
  umask 077

  # The console socket needs a short path (about 100 characters at most),
  # which a deep worktree can't give.
  RUN_DIR="$(mktemp -d "${TMPDIR:-/tmp}/vyos-e2e.XXXXXX")"
  QEMU_PID=""
  APP_PID=""
  # Fires on any failure for the rest of this function - an explicit
  # `exit 1`, or any command failing under `set -e` - and stops whatever
  # was started rather than leaving it running, orphaned, forever. A
  # successful run disarms the trap just before returning.
  cleanup_on_failure() {
    echo "--- start failed - cleaning up anything it managed to launch ---"
    kill_process "$APP_PID" vyos-client
    kill_process "$QEMU_PID" qemu-system
    # The pid file also names QEMU if vm_boot failed before it set QEMU_PID.
    [ ! -f "$RUN_DIR/qemu.pid" ] || kill_process "$(cat "$RUN_DIR/qemu.pid")" qemu-system
    rm -rf "$RUN_DIR"
    rm -f "$file"
  }
  trap cleanup_on_failure EXIT

  # Which pinned build to boot - one of: rolling, stream-0 (newest
  # Stream release), stream-1, stream-2, stream-3 (oldest of the 4
  # kept) - see vyos-versions.env.
  VERSION_KEY="${VYOS_E2E_VERSION_KEY:-}"
  if [ -n "$second" ]; then
    LAN_PORT="$(state_value "$first_state" LAN_PORT)"
    VERSION_KEY="${VERSION_KEY:-$(state_value "$first_state" VERSION_KEY)}"
    lan_options="connect=127.0.0.1:$LAN_PORT"
    lan_addr=192.168.77.2/24
    lan_mac=52:54:00:77:00:02
  else
    LAN_PORT="$(free_port)"
    VERSION_KEY="${VERSION_KEY:-rolling}"
    lan_options="listen=127.0.0.1:$LAN_PORT"
    lan_addr=192.168.77.1/24
    lan_mac=52:54:00:77:00:01
  fi

  API_PORT="${VYOS_E2E_API_PORT:-$(free_port)}"
  UI_PORT=""
  [ -n "$second" ] || UI_PORT="${VYOS_E2E_UI_PORT:-$(free_port)}"
  API_KEY="${VYOS_E2E_API_KEY:-$(openssl rand -hex 24)}"
  LOGIN_USER="${VYOS_E2E_LOGIN_USER:-e2elogin}"
  LOGIN_PASSWORD="${VYOS_E2E_LOGIN_PASSWORD:-$(openssl rand -hex 16)}"

  # The card of the network between the routers. Its own MAC address,
  # because two cards with the same one can't share a network.
  export VYOS_E2E_LAN_ADDR="$lan_addr"
  export VYOS_E2E_INSTALLED="$installed"
  vm_boot "$RUN_DIR" "$log" \
    -netdev "socket,id=lan,$lan_options" \
    -device "virtio-net-pci,netdev=lan,mac=$lan_mac"
  if [ -z "$second" ]; then
    app_build
    app_start "$vyos_client_log"
  fi

  # Everything is up - disarm cleanup_on_failure so the normal exit at
  # the end of this function (and of the script) doesn't kill the very
  # processes `start` exists to leave running.
  trap - EXIT

  if [ -n "$second" ]; then
    cat > "$file" <<EOF
QEMU_PID=$QEMU_PID
VYOS_CLIENT_PID=
RUN_DIR=$RUN_DIR
CONSOLE_SOCKET=$CONSOLE_SOCKET
VERSION_KEY=$VERSION_KEY
INSTALLED=$installed
API_PORT=$API_PORT
UI_PORT=
API_KEY=$API_KEY
LOGIN_USER=$LOGIN_USER
LOGIN_PASSWORD=$LOGIN_PASSWORD
export E2E_SECOND_VYOS_API_URL="https://localhost:$API_PORT"
export E2E_SECOND_VYOS_API_KEY="$API_KEY"
EOF
  else
    cat > "$file" <<EOF
QEMU_PID=$QEMU_PID
VYOS_CLIENT_PID=$APP_PID
RUN_DIR=$RUN_DIR
CONSOLE_SOCKET=$CONSOLE_SOCKET
LAN_PORT=$LAN_PORT
VERSION_KEY=$VERSION_KEY
INSTALLED=$installed
API_PORT=$API_PORT
UI_PORT=$UI_PORT
API_KEY=$API_KEY
LOGIN_USER=$LOGIN_USER
LOGIN_PASSWORD=$LOGIN_PASSWORD
export E2E_BASE_URL="https://localhost:$UI_PORT"
export E2E_UI_ADMIN_USER="$LOGIN_USER"
export E2E_UI_ADMIN_PASSWORD="$LOGIN_PASSWORD"
export E2E_VYOS_API_KEY="$API_KEY"
export VYOS_API_URL="https://localhost:$API_PORT"
EOF
  fi

  echo "--- dev VM ready ---"
  status || true
}

# Playwright against the first router. The second one adds
# E2E_SECOND_VYOS_API_URL and E2E_SECOND_VYOS_API_KEY.
run_tests() {
  router_status "$first_state" "router" > /dev/null || {
    echo "no router running - start one first."
    exit 1
  }
  [ -d "$script_dir/tests/node_modules" ] || {
    echo "run 'npm ci' in e2e/tests first."
    exit 1
  }
  # shellcheck source=/dev/null
  [ ! -f "$second_state" ] || source "$second_state"
  # shellcheck source=/dev/null
  source "$first_state"
  cd "$script_dir/tests"
  exec npx playwright test "$@"
}

# A shell command on a router, over its console. See console.py.
run_cmd() {
  local file="$first_state"
  if [ "${1:-}" = "--second" ]; then
    file="$second_state"
    shift
  fi
  [ -f "$file" ] || {
    echo "not running (no state file at $file)"
    exit 1
  }
  exec python3 "$script_dir/console.py" cmd "$(state_value "$file" CONSOLE_SOCKET)" "$@"
}

case "${1:-}" in
  start) shift; start "$@" ;;
  stop) shift; stop "$@" ;;
  status) status ;;
  test) shift; run_tests "$@" ;;
  cmd) shift; run_cmd "$@" ;;
  *)
    echo "usage: $0 {start [--second] [--installed]|stop [--second]|status|test <spec...>|cmd [--second] [command]}" >&2
    exit 1
    ;;
esac
