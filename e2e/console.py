#!/usr/bin/env python3
"""Drives the serial console of a VyOS test VM over a unix socket.

  console.py bootstrap <socket>            set up a freshly booted live ISO
  console.py install <socket>              install the live ISO to the disk, power off
  console.py cmd <socket> [command]        run a shell command on the router

QEMU serves its serial port on <socket> (see lib.sh), so this needs no
pseudo-terminal: the sandbox denies /dev/ptmx, which `expect` needs.

bootstrap logs in with the live ISO's default credentials, DHCP-configures
eth0 (the port forward of the REST API goes through it), enables the REST
API and adds an API key and two login users. It is configured through
VYOS_E2E_API_KEY, VYOS_E2E_LOGIN_USER, VYOS_E2E_LOGIN_PASSWORD and, for a
network card that links two routers, VYOS_E2E_LAN_ADDR (for example
192.168.77.1/24, on eth3). VYOS_E2E_CONSOLE_TIMEOUT (default 180) is the
number of seconds that each step may take. eth1 gets a description so that it shows in the
app's list of interfaces, eth2 stays unconfigured for specs that need two
spare ports. Nothing is bound to eth0 but DHCP. With VYOS_E2E_INSTALLED set (an
installed router), it also saves the configuration. See e2e/README.md.

cmd runs the command (read from stdin if no argument) as the user `vyos`,
in a `bash -c` of its own, prints its output and ends with its exit status.
Operational commands such as `show` need
/opt/vyatta/bin/vyatta-op-cmd-wrapper. Calls take turns. A command that runs
longer than VYOS_E2E_CMD_TIMEOUT seconds (default 120), or that is interrupted
with Ctrl-C or SIGTERM, is stopped on the router, also when that comes before
the command was sent. cmd prints its output so far and ends with 124 (timeout)
or 130. Further signals during the clean-up are ignored.
"""
import base64
import fcntl
import os
import re
import signal
import secrets
import socket
import sys
import time

# Seconds to wait for each step of the bootstrap. Without KVM, the boot alone
# takes many minutes.
TIMEOUT = int(os.environ.get("VYOS_E2E_CONSOLE_TIMEOUT", "180"))
PROMPT_OP = r"vyos@vyos:\S*\$ "
PROMPT_CONF = r"vyos@vyos# "


class ConsoleError(Exception):
    pass


class ConsoleTimeout(ConsoleError):
    pass


def die(message):
    print(f"\n{message}", file=sys.stderr)
    sys.exit(1)


class Console:
    def __init__(self, path, wait=30):
        self.sock = socket.socket(socket.AF_UNIX)
        deadline = time.monotonic() + wait
        while True:
            try:
                self.sock.connect(path)
                break
            except (FileNotFoundError, ConnectionRefusedError):
                if time.monotonic() > deadline:
                    raise ConsoleError(f"the console socket {path} doesn't answer")
                time.sleep(0.5)
        self.buf = ""
        self.quiet = False

    def send(self, text):
        # A busy host can keep QEMU from reading for a while.
        self.sock.settimeout(60)
        self.sock.sendall(text.encode())

    def expect(self, *patterns, what, timeout=TIMEOUT, nudge=None):
        """Returns (index of the matching pattern, text up to its end)."""
        deadline = time.monotonic() + timeout
        while True:
            for i, pattern in enumerate(patterns):
                m = re.search(pattern, self.buf)
                if m:
                    text, self.buf = self.buf[: m.end()], self.buf[m.end() :]
                    return i, text
            left = deadline - time.monotonic()
            if left <= 0:
                raise ConsoleTimeout(f"TIMEOUT waiting for: {what}")
            self.sock.settimeout(min(3, left))
            try:
                data = self.sock.recv(4096)
            except socket.timeout:
                if nudge:
                    self.send(nudge())
                continue
            if not data:
                raise ConsoleError(f"QEMU exited unexpectedly while waiting for: {what}")
            chunk = data.decode(errors="replace")
            if not self.quiet:
                print(chunk, end="", flush=True)
            self.buf += chunk

    def run(self, line, prompt, what, quiet=False):
        # Quiet for secrets: the console echoes what is typed, and the
        # output of the bootstrap ends up in logs.
        self.quiet = quiet
        self.send(line + "\r")
        self.expect(prompt, what=what)
        self.quiet = False

    def login(self, timeout=TIMEOUT):
        # The login prompt can be there before this connected, so ask again.
        i, _ = self.expect(
            r"vyos login: ", PROMPT_OP, what="the login prompt (VyOS boot)", timeout=timeout, nudge=lambda: "\r"
        )
        if i == 0:
            self.send("vyos\r")
            self.expect(r"Password:", what="the password prompt")
            self.send("vyos\r")
            self.expect(PROMPT_OP, what="the operational-mode shell prompt")


def bootstrap(path):
    api_key = os.environ["VYOS_E2E_API_KEY"]
    user = os.environ["VYOS_E2E_LOGIN_USER"]
    password = os.environ["VYOS_E2E_LOGIN_PASSWORD"]
    lan_addr = os.environ.get("VYOS_E2E_LAN_ADDR")

    c = Console(path)
    c.login()
    c.run("configure", PROMPT_CONF, "the configure-mode prompt")
    c.run("set interfaces ethernet eth0 address dhcp", PROMPT_CONF, "after configuring DHCP on eth0")
    # Part of the config so that it shows in the UI's interface list: specs
    # bind test config to eth1, never to eth0.
    c.run("set interfaces ethernet eth1 description e2e-spare", PROMPT_CONF, "after configuring eth1")
    if lan_addr:
        c.run(f"set interfaces ethernet eth3 address {lan_addr}", PROMPT_CONF, "after configuring eth3")
    c.run("set service https api rest", PROMPT_CONF, "after enabling the REST API")
    c.run(f"set service https api keys id e2etest key {api_key}", PROMPT_CONF, "after adding the test API key", quiet=True)
    for name in (user, f"{user}2"):
        c.run(
            f"set system login user {name} authentication plaintext-password {password}",
            PROMPT_CONF,
            "after adding a test login user",
            quiet=True,
        )

    c.send("commit\r")
    i, _ = c.expect(r"Commit failed", PROMPT_CONF, what="the commit to finish")
    if i == 0:
        die("VyOS commit failed during bootstrap")
    if os.environ.get("VYOS_E2E_INSTALLED"):
        # An installed router keeps its configuration over a reboot only if it is saved.
        c.run("save", PROMPT_CONF, "after saving the configuration")
    # Leave the configure mode, so that `cmd` finds a plain shell.
    c.run("exit", PROMPT_OP, "the operational-mode shell prompt after the commit")
    print("\n===VYOS_E2E_BOOTSTRAP_READY===")


def install(path):
    """Installs the live ISO to the disk with the defaults, the password of the
    user vyos stays `vyos`, and powers the router off."""
    c = Console(path)
    c.login()
    c.send("install image\r")
    # The questions differ between versions, so they are told apart by their
    # form. The password is asked before the rest, it has no form.
    answers = (
        (r'password for the "vyos" user: ', "vyos", True),
        (r"\[y/N\] ", "y", False),
        (r"\[Y/n\] ", "", False),
        (r"\(Default: [^)]*\) ", "", False),
    )
    while True:
        i, _ = c.expect(*(a[0] for a in answers), r"installed successfully", what="a question of the installer")
        if i == len(answers):
            break
        c.quiet = answers[i][2]
        c.send(answers[i][1] + "\r")
        c.quiet = False
    c.expect(PROMPT_OP, what="the prompt after the installation")
    c.send("sudo poweroff\r")
    try:
        c.expect(r"never", what="the power off", timeout=120)
    except ConsoleTimeout:
        raise
    except ConsoleError:
        print("\n===VYOS_E2E_INSTALL_DONE===")


def stop_command(c, tag, tmp):
    """Stops the running command and returns its output so far."""
    # Ctrl-C ends the whole line that the shell runs, so the END marker never
    # comes: a marker of its own tells that the shell is back. Then a quit
    # signal (Ctrl-Backslash), if the command ignores Ctrl-C.
    for signal_char in ("\x03", "\x1c"):
        c.send(signal_char)
        c.send(f"rm -f {tmp}; echo __SYNC_{tag}\r")
        try:
            _, out = c.expect(rf"__SYNC_{tag}\r?\n", what="the shell after stopping the command", timeout=10)
            return out[: out.index(f"__SYNC_{tag}")]
        except ConsoleTimeout:
            pass
    sys.stdout.write(c.buf.replace("\r", ""))
    raise ConsoleError("the command doesn't stop: the console of the router stays blocked")


def ignore_signals():
    signal.signal(signal.SIGINT, signal.SIG_IGN)
    signal.signal(signal.SIGTERM, signal.SIG_IGN)


def terminate(*_):
    # Only the first signal counts: the clean-up on the router must not be cut short.
    ignore_signals()
    raise KeyboardInterrupt


def cmd(path, command):
    tag = secrets.token_hex(4)
    tmp = f"/tmp/.e2e-cmd-{tag}"
    timeout = int(os.environ.get("VYOS_E2E_CMD_TIMEOUT", "120"))
    signal.signal(signal.SIGINT, terminate)
    signal.signal(signal.SIGTERM, terminate)
    c = None
    shell = sent = False  # a bash runs on the router / the command was sent to it
    stopped = None  # why the command is stopped, if it is
    out, status = "", 130
    try:
        lock = open(path + ".lock", "w")
        fcntl.flock(lock, fcntl.LOCK_EX)
        c = Console(path)
        c.quiet = True
        try:
            c.login(timeout=5)
        except ConsoleError:
            # A shell that an earlier call left without a prompt: go on.
            pass
        # A bash that doesn't edit its line, so that the terminal echoes and
        # `stty -echo` is enough to silence it. The echoed READY line is the only
        # one, and the split marker tells it from the output.
        # The terminal drops what is typed while a shell starts, so the line is
        # repeated until it is answered.
        # Before sending: an interrupt in between would leave the shell open.
        shell = True
        c.send("bash --noediting --norc\r")
        attempts = iter(range(1000))
        c.expect(
            rf"__READY_{tag}_\d+\r?\n",
            what="the shell on the router",
            timeout=60,
            nudge=lambda: f"PS1= PS2=; stty -echo; echo __RE''ADY_{tag}_{next(attempts)}\r",
        )
        encoded = base64.b64encode(command.encode()).decode()
        for i in range(0, len(encoded), 1000):
            c.send(f"printf %s '{encoded[i : i + 1000]}' >> {tmp}\r")
        c.send(f'bash -c "$(base64 -d {tmp})" </dev/null 2>&1; echo __END_{tag}_$?; rm -f {tmp}\r')
        sent = True
        try:
            _, out = c.expect(rf"__END_{tag}_(\d+)\r?\n", what=f"the command to finish ({timeout} s)", timeout=timeout)
            status = int(re.search(rf"__END_{tag}_(\d+)", out).group(1))
            out = out[: out.index(f"__END_{tag}_")]
        except ConsoleTimeout:
            status, stopped = 124, f"after {timeout} s, VYOS_E2E_CMD_TIMEOUT"
    except KeyboardInterrupt:
        stopped = "interrupted"
    # Nothing stops the clean-up from here on, whatever the way here.
    ignore_signals()
    if stopped:
        print(f"stopping the command on the router ({stopped})", file=sys.stderr)
        if stopped == "interrupted":
            status = 130
        if shell:
            # The output that came so far is in the buffer. A command that ends
            # cleanly on Ctrl-C lets the shell go on to the marker.
            out = re.sub(rf"__END_{tag}_\d+\r?\n", "", stop_command(c, tag, tmp))
            if not sent:
                out = ""
    if shell:
        out = out.replace("\r", "")
        out = re.sub(rf"^__READY_{tag}_\d+\n", "", out, flags=re.M)
        # Wait for the prompt of the login shell: a socket that closes with unread
        # data in it makes QEMU drop what we sent.
        c.send("stty echo; exit\r")
        try:
            c.expect(PROMPT_OP, what="the prompt after the command", timeout=15)
        except ConsoleError:
            pass
    sys.stdout.write(out.lstrip("\n"))
    sys.exit(status)


if __name__ == "__main__":
    try:
        if len(sys.argv) >= 3 and sys.argv[1] == "bootstrap":
            bootstrap(sys.argv[2])
        elif len(sys.argv) >= 3 and sys.argv[1] == "install":
            install(sys.argv[2])
        elif len(sys.argv) >= 3 and sys.argv[1] == "cmd":
            cmd(sys.argv[2], " ".join(sys.argv[3:]) if len(sys.argv) > 3 else sys.stdin.read())
        else:
            die(__doc__)
    except ConsoleError as e:
        die(str(e))
