#!/bin/bash
# usage: scripts/dev/heavy-job.sh <cmd...>
# Heavy local jobs (builds, full suites, tsc, cargo, dev servers, browsers, emulators, git push)
# share machine-wide slots: one per 32 GB of RAM, at least one; AGI_HEAVY_SLOTS overrides. Jobs get
# a slot in the order they came, then wait for free memory. A machine with AGI_UNLOCKED_MACHINE_GB
# (default 64) or more of RAM runs the command at once, with no slot and no wait. Not re-entrant:
# never call it from inside a command it runs. AGI_HEAVY_LOCK_DIR moves the locks for a test.
exec python3 -c '
import fcntl, os, re, subprocess, sys, time

if len(sys.argv) < 2:
    raise SystemExit("heavy-job.sh requires a command")

def available_gb():
    try:
        out = subprocess.run(["vm_stat"], capture_output=True, text=True, check=True).stdout
        size = int(re.search(r"page size of (\d+)", out).group(1))
        pages = 0
        for key in ("Pages free", "Pages inactive", "Pages speculative", "Pages purgeable"):
            m = re.search(key + r":\s+(\d+)", out)
            if m:
                pages += int(m.group(1))
        return pages * size / 2**30
    except (OSError, subprocess.CalledProcessError, AttributeError):
        try:
            with open("/proc/meminfo") as f:
                kb = int(re.search(r"MemAvailable:\s+(\d+)", f.read()).group(1))
            return kb / 2**20
        except (OSError, AttributeError):
            return None

def machine_gb():
    try:
        out = subprocess.run(["sysctl", "-n", "hw.memsize"], capture_output=True, text=True, check=True)
        return int(out.stdout.strip()) / 2**30
    except (OSError, ValueError, subprocess.CalledProcessError):
        try:
            with open("/proc/meminfo") as f:
                return int(re.search(r"MemTotal:\s+(\d+)", f.read()).group(1)) / 2**20
        except (OSError, AttributeError):
            return 16

def slot_count():
    override = os.environ.get("AGI_HEAVY_SLOTS", "")
    if override.isdigit() and int(override) > 0:
        return int(override)
    return max(1, int(machine_gb() // 32))

if machine_gb() >= float(os.environ.get("AGI_UNLOCKED_MACHINE_GB", "64")):
    raise SystemExit(subprocess.run(sys.argv[1:]).returncode)

need = float(os.environ.get("AGI_HEAVY_MIN_FREE_GB", "3"))
base = os.path.join(os.environ.get("AGI_HEAVY_LOCK_DIR", "/tmp"), "agi-heavy")
paths = [base + ".kernel.lock"] + [base + ".kernel.lock.%d" % i for i in range(2, slot_count() + 1)]
fds = [os.open(p, os.O_CREAT | os.O_RDWR, 0o600) for p in paths]

def take(fd):
    try:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return True
    except BlockingIOError:
        return False

# A ticket is a file its waiter keeps locked. The lock goes with the process, however it ends, so a
# ticket that can be locked belongs to nobody. It is locked under a hidden name first: seen unlocked
# for a moment, it would be taken for one of those.
queue = base + ".queue"
os.makedirs(queue, mode=0o700, exist_ok=True)
mine = "%020d-%d" % (time.time_ns(), os.getpid())
ticket = os.open(os.path.join(queue, "." + mine), os.O_CREAT | os.O_EXCL | os.O_RDWR, 0o600)
fcntl.flock(ticket, fcntl.LOCK_EX)
os.rename(os.path.join(queue, "." + mine), os.path.join(queue, mine))

def is_first():
    for name in sorted(n for n in os.listdir(queue) if not n.startswith(".")):
        if name == mine:
            return True
        path = os.path.join(queue, name)
        try:
            other = os.open(path, os.O_RDWR)
        except FileNotFoundError:
            continue
        try:
            if not take(other):
                return False
            os.unlink(path)
        except FileNotFoundError:
            pass
        finally:
            os.close(other)
    return True

held = None
while held is None:
    if is_first():
        held = next((fd for fd in fds if take(fd)), None)
    if held is None:
        time.sleep(0.5)
os.unlink(os.path.join(queue, mine))
os.close(ticket)
deadline = time.time() + 900
free = available_gb()
while free is not None and free < need and time.time() < deadline:
    sys.stderr.write("heavy-job: %.1f GB free, waiting for %.1f GB\n" % (free, need))
    time.sleep(15)
    free = available_gb()
result = subprocess.run(sys.argv[1:])
raise SystemExit(result.returncode)
' "$@"
