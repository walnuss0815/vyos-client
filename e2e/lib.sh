#!/usr/bin/env bash
# Shared by run.sh and dev-vm.sh: booting and bootstrapping a VyOS VM,
# building and starting the app, and stopping them again. Sourced, not run.
#
# QEMU runs as a daemon and serves its serial port on a unix socket, which
# console.py drives. That needs no pseudo-terminal (the sandbox denies
# /dev/ptmx), and the VM doesn't depend on the process that started it.

e2e_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd "$e2e_dir/.." && pwd)"

# A free port of the host. Another process could take it before it is used:
# tell it by the failed start.
free_port() {
  python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])'
}

# Stops a process that we started, if it is still the same one: a pid can
# be reused, and another worktree may have its own VM.
# Usage: kill_process <pid> <part of its command line>
kill_process() {
  local pid="${1:-}" name="$2"
  [ -n "$pid" ] && grep -aqF "$name" "/proc/$pid/cmdline" 2>/dev/null || return 0
  kill "$pid" 2>/dev/null || true
  for _ in $(seq 1 50); do
    state="$(ps -o stat= -p "$pid" 2>/dev/null || true)"
    # A zombie is gone, only its parent hasn't noticed yet.
    case "$state" in "" | Z*) return 0 ;; esac
    sleep 0.2
  done
  kill -9 "$pid" 2>/dev/null || true
}

# Waits until a URL answers. Usage: wait_for <url> <tries> <seconds between> <what> [pid that must stay alive]
wait_for() {
  local url="$1" tries="$2" pause="$3" what="$4" pid="${5:-}"
  for _ in $(seq 1 "$tries"); do
    if curl -skf --max-time 3 "$url" > /dev/null 2>&1; then
      return 0
    fi
    if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then
      echo "the process behind $what exited early"
      return 1
    fi
    sleep "$pause"
  done
  echo "timed out waiting for $what"
  return 1
}

# Starts QEMU as a daemon with the cards that each router has, and sets
# CONSOLE_SOCKET. Usage: qemu_launch <directory for socket and pid file> <QEMU options>
qemu_launch() {
  local dir="$1"
  shift
  CONSOLE_SOCKET="$dir/console.sock"
  rm -f "$dir/qemu.pid" "$CONSOLE_SOCKET"
  qemu-system-x86_64 \
    -machine pc -m "${VYOS_E2E_QEMU_MEM:-4096}" -smp "${VYOS_E2E_QEMU_SMP:-4}" -accel "${VYOS_E2E_QEMU_ACCEL:-kvm}" \
    -display none -monitor none \
    -chardev "socket,id=console,path=$CONSOLE_SOCKET,server=on,wait=off" -serial chardev:console \
    -daemonize -pidfile "$dir/qemu.pid" \
    -netdev "user,id=net0,hostfwd=tcp:127.0.0.1:$API_PORT-:443" \
    -device virtio-net-pci,netdev=net0 \
    -netdev user,id=net1 \
    -device virtio-net-pci,netdev=net1 \
    -netdev user,id=net2 \
    -device virtio-net-pci,netdev=net2,speed=1000,duplex=full \
    "$@"
  QEMU_PID="$(cat "$dir/qemu.pid")"
}

# Boots the pinned VyOS of $VERSION_KEY under QEMU, sets it up over the
# serial console and waits for its REST API. Sets QEMU_PID and
# CONSOLE_SOCKET. On a failure, stop the VM with `kill_process`: the pid
# file is $1/qemu.pid, also if this returns early.
#
# Needs: VERSION_KEY API_PORT API_KEY LOGIN_USER LOGIN_PASSWORD
# Usage: vm_boot <directory for socket and pid file> <log of the setup> [more QEMU options]
#   Each router has the management card (eth0, the REST API is forwarded
#   to $API_PORT of localhost) and two cards for specs (eth1, eth2).
#   More options add cards, see dev-vm.sh. VYOS_E2E_QEMU_MEM (MB) and
#   VYOS_E2E_QEMU_SMP (vCPUs) change the size of the VM. VYOS_E2E_QEMU_ACCEL=tcg
#   boots without KVM, which is many times slower.
#   VYOS_E2E_INSTALLED=1 installs the ISO to a sparse disk of 10 GB
#   ($1/disk.qcow2) first and boots from it. It stays after a reboot of the
#   router, and the setup is saved. The disk is removed with the directory.
vm_boot() {
  local dir="$1" log="$2"
  shift 2

  echo "--- downloading/verifying the pinned VyOS ISO ($VERSION_KEY) ---"
  "$e2e_dir/download-vyos-iso.sh" "$VERSION_KEY"
  local iso="$e2e_dir/.cache/$VERSION_KEY/vyos.iso"

  if [ -n "${VYOS_E2E_INSTALLED:-}" ]; then
    local disk="$dir/disk.qcow2"
    echo "--- installing VyOS to a disk under QEMU ---"
    qemu-img create -q -f qcow2 "$disk" 10G
    # QEMU ends with the poweroff that console.py install ends with.
    qemu_launch "$dir" -cdrom "$iso" -boot d -no-reboot -drive "file=$disk,if=virtio,format=qcow2" "$@"
    local pid="$QEMU_PID"
    if ! python3 "$e2e_dir/console.py" install "$CONSOLE_SOCKET" > "$log" 2>&1; then
      echo "the installation failed - see $log"
      return 1
    fi
    for _ in $(seq 1 60); do
      kill -0 "$pid" 2> /dev/null || break
      sleep 1
    done
    if kill -0 "$pid" 2> /dev/null; then
      echo "the router didn't power off after the installation"
      return 1
    fi
  fi

  echo "--- booting + bootstrapping VyOS under QEMU (this takes a minute or two) ---"
  if [ -n "${VYOS_E2E_INSTALLED:-}" ]; then
    qemu_launch "$dir" -boot c -drive "file=$dir/disk.qcow2,if=virtio,format=qcow2" "$@"
  else
    qemu_launch "$dir" -cdrom "$iso" -boot d -no-reboot "$@"
  fi

  # The API key and password reach the console through the environment,
  # and console.py doesn't log them.
  if ! VYOS_E2E_API_KEY="$API_KEY" \
    VYOS_E2E_LOGIN_USER="$LOGIN_USER" \
    VYOS_E2E_LOGIN_PASSWORD="$LOGIN_PASSWORD" \
    python3 "$e2e_dir/console.py" bootstrap "$CONSOLE_SOCKET" > "$log" 2>&1; then
    echo "the setup of the VM failed - see $log"
    return 1
  fi

  echo "--- waiting for the VyOS REST API to become reachable on :$API_PORT ---"
  wait_for "https://localhost:$API_PORT/info" 60 5 "the VyOS REST API" "$QEMU_PID"
  echo "VyOS is up: $(curl -sk "https://localhost:$API_PORT/info")"
}

# Builds the real production binary: the frontend, embedded in the Go binary.
app_build() {
  echo "--- building vyos-client (the real production build) ---"
  make -C "$repo_root" build-backend
}

# Starts the app against the VM and waits for it. Sets APP_PID.
# AUTH_MODE is deliberately left unset (defaults to vyos-users): the suite
# exercises the login against the real, VyOS-hashed password of
# $LOGIN_USER. AUTH_MODE=static never talks to VyOS, so a real VM adds
# nothing over the unit tests for it.
# Needs: API_PORT API_KEY UI_PORT. Usage: app_start <log>
app_start() {
  echo "--- starting vyos-client on :$UI_PORT ---"
  VYOS_API_URL="https://localhost:$API_PORT" \
    VYOS_API_KEY="$API_KEY" \
    VYOS_API_INSECURE_SKIP_VERIFY=true \
    SESSION_SECRET="$(openssl rand -hex 32)" \
    FILE_BROWSER_ENABLED=true \
    LISTEN_ADDR=":$UI_PORT" \
    nohup "$repo_root/backend/bin/vyos-client" > "$1" 2>&1 < /dev/null &
  APP_PID=$!
  echo "--- waiting for vyos-client to become reachable ---"
  wait_for "https://localhost:$UI_PORT/healthz" 30 2 "vyos-client" "$APP_PID"
}
