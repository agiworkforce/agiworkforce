#!/bin/bash
# usage: scripts/dev/light-job.sh <cmd...>
# Machine-wide slots for scoped work (one test file or package, lint on touched files): one per
# 4 cores and 8 GB of RAM, at least one; AGI_LIGHT_SLOTS overrides. A machine with
# AGI_UNLOCKED_MACHINE_GB (default 64) or more of RAM runs the command at once, with no slot.
# Builds, tsc, full suites, dev servers, browsers and emulators go through heavy-job.sh.
exec python3 -c '
import fcntl, os, re, subprocess, sys, time
if len(sys.argv) < 2:
    raise SystemExit("light-job.sh requires a command")

def machine_gb():
    try:
        out = subprocess.run(["sysctl", "-n", "hw.memsize"], capture_output=True, text=True, check=True)
        return int(out.stdout.strip()) / 2**30
    except (OSError, ValueError, subprocess.CalledProcessError):
        try:
            with open("/proc/meminfo") as f:
                return int(re.search(r"MemTotal:\s+(\d+)", f.read()).group(1)) / 2**20
        except (OSError, AttributeError):
            return 8

def slot_count():
    override = os.environ.get("AGI_LIGHT_SLOTS", "")
    if override.isdigit() and int(override) > 0:
        return int(override)
    return max(1, min((os.cpu_count() or 4) // 4, int(machine_gb() // 8)))

if machine_gb() >= float(os.environ.get("AGI_UNLOCKED_MACHINE_GB", "64")):
    raise SystemExit(subprocess.run(sys.argv[1:]).returncode)

slots = ["/tmp/agi-light.slot%d.lock" % i for i in range(1, slot_count() + 1)]
fds = [os.open(p, os.O_CREAT | os.O_RDWR, 0o600) for p in slots]
held = None
while held is None:
    for fd in fds:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
            held = fd
            break
        except BlockingIOError:
            pass
    if held is None:
        time.sleep(2)
result = subprocess.run(sys.argv[1:])
raise SystemExit(result.returncode)
' "$@"
