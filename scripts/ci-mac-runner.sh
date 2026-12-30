#!/bin/bash
# Runs this repository's checks on your own Mac instead of on GitHub's paid machines.
#
#   bash scripts/ci-mac-runner.sh check       look at this Mac and say what it can carry; changes nothing
#   bash scripts/ci-mac-runner.sh prepare     download the tools and build the Linux virtual machine
#   bash scripts/ci-mac-runner.sh connect     link this Mac to GitHub and start; asks for one code
#   bash scripts/ci-mac-runner.sh status      what is running now
#   bash scripts/ci-mac-runner.sh stop        stop now (a check that is running is cut off)
#   bash scripts/ci-mac-runner.sh start       start again
#   bash scripts/ci-mac-runner.sh update      rebuild the virtual machine with this file's versions
#   bash scripts/ci-mac-runner.sh uninstall   remove everything this file added
#
# Options: --jobs N (how many Linux checks at once), --no-macos (Linux checks only)
# The steps around it: docs/runbooks/private-repository.md

set -euo pipefail

REPOSITORY="agiworkforce/agiworkforce"
ORGANIZATION_URL="https://github.com/agiworkforce"
LINUX_LABEL="agi-linux"
MACOS_LABEL="agi-macos"

LIMA_VERSION="2.3.2"
LIMA_SHA256="40fcf4757d218735382c25ac69b82eb6cff87e85f55eb476352372080d92cf51"
RUNNER_VERSION="2.339.0"
RUNNER_LINUX_SHA256="e129f0ffb318df105d5bfe077981e1e064fda500be5e9f115574f490d0e21429"
RUNNER_MACOS_SHA256="663c02b9a236af59c56083952e19e0e8a92db6118f6dd6bb57f65bb40085d1a0"
UBUNTU_IMAGE="https://cloud-images.ubuntu.com/releases/noble/release-20261213/ubuntu-24.04-server-cloudimg-arm64.img"
UBUNTU_SHA256="ea34206e23c020547e9545654f3ac9369bfd6e02b5d29e0686b143a14cbe73a7"

VM_MEMORY_GB=14
VM_CPUS=4
VM_DISK_GB=100
MACOS_KEEP_GB=16
# How much the live product takes when it runs on this Mac too (infrastructure/self-host/live.sh), in
# this account or in another one.
LIVE_MEMORY_NOTE="$HOME/.agi-live/memory-gb"
SHARED_MEMORY_NOTE="${AGI_SHARED_FOLDER:-/Users/Shared}/agi-live-memory-gb"
# What macOS keeps while a version is built beside the product.
BUILD_KEEP_GB=8
DISK_BASE_GB=40
DISK_PER_JOB_GB=40
MAX_JOBS=6
# GitHub stops sending work to a runner 63 days after a newer version appears.
UPDATE_AFTER_DAYS=45

# Lima's socket paths must stay under 104 characters, so this folder has a short name.
ROOT="$HOME/.agi-runners"
export LIMA_HOME="$ROOT/lima"
LIMACTL="$ROOT/lima-dist/bin/limactl"
SCRIPT_COPY="$ROOT/ci-mac-runner.sh"
STATE="$ROOT/state"
LOGS="$ROOT/logs"
AGENT_LABEL="com.agiworkforce.runners"
AGENT_PLIST="$HOME/Library/LaunchAgents/$AGENT_LABEL.plist"
MAC_USER="_agirunner"
MAC_HOME="/private/var/agi-runner"
MAC_SUPPORT="/Library/Application Support/AGI Runner"
MAC_DAEMON_LABEL="com.agiworkforce.runner.macos"
MAC_DAEMON_PLIST="/Library/LaunchDaemons/$MAC_DAEMON_LABEL.plist"

JOBS=""
CHECKS_FIT=true
WITH_MACOS=true

say() { printf '%s\n' "$*"; }
fail() {
  printf 'Stopped: %s\n' "$*" >&2
  exit 1
}

# ---------------------------------------------------------------- this Mac

# Memory, processor cores and an optional request, in; how many Linux checks fit, out.
plan_jobs() {
  local memory_gb="$1" cores="$2" requested="$3" by_memory by_cores jobs
  by_memory=$((memory_gb - MACOS_KEEP_GB))
  by_memory=$((by_memory / VM_MEMORY_GB))
  by_cores=$((cores / VM_CPUS))
  jobs=$by_memory
  [ "$by_cores" -lt "$jobs" ] && jobs=$by_cores
  [ "$MAX_JOBS" -lt "$jobs" ] && jobs=$MAX_JOBS
  if [ -n "$requested" ]; then
    case "$requested" in
      *[!0-9]* | 0*) return 2 ;;
    esac
    [ "$requested" -gt "$jobs" ] && return 3
    jobs=$requested
  fi
  [ "$jobs" -ge 1 ] || return 1
  printf '%s\n' "$jobs"
}

version_at_least() {
  [ "$(printf '%s\n%s\n' "$2" "$1" | sort -t. -k1,1n -k2,2n -k3,3n | head -1)" = "$2" ]
}

live_memory() { # in GB, or nothing; every account may write the shared note, so only a number counts
  { cat "$LIVE_MEMORY_NOTE" "$SHARED_MEMORY_NOTE" 2>/dev/null || true; } | sed -n 's/^\([1-9][0-9]\{0,2\}\)$/\1/p' | sed -n '1p'
}

inspect_mac() { # `build` when a Mac that carries the product only has to build it
  [ "$(id -u)" -ne 0 ] || fail "run this as yourself, without sudo."
  [ "$(uname -s)" = Darwin ] || fail "this file is for a Mac."
  [ "$(uname -m)" = arm64 ] || fail "this Mac has an Intel processor; the checks need Apple silicon."
  local system memory_gb cores free_gb jobs status=0 needed_gb live
  system=$(sw_vers -productVersion)
  version_at_least "$system" "13.5" || fail "macOS $system is too old. Update to 13.5 or newer."
  memory_gb=$(($(sysctl -n hw.memsize) / 1073741824))
  cores=$(sysctl -n hw.logicalcpu)
  free_gb=$(($(df -Pk "$HOME" | awk 'NR == 2 { print $4 }') / 1048576))
  live=$(live_memory)
  if [ -n "$live" ]; then
    say "The live product runs on this Mac, so $live GB stay with it."
    memory_gb=$((memory_gb - live))
  fi
  jobs=$(plan_jobs "$memory_gb" "$cores" "$JOBS") || status=$?
  if [ "$status" = 1 ] && [ -n "$live" ]; then
    [ "${1:-}" = build ] && [ $((memory_gb - BUILD_KEEP_GB)) -ge "$VM_MEMORY_GB" ] ||
      fail "beside the product this Mac has $memory_gb GB of memory, and a check needs $((VM_MEMORY_GB + MACOS_KEEP_GB)). Leave the checks on GitHub: do not set AGI_RUNNERS there."
    [ "$free_gb" -ge $((DISK_BASE_GB + DISK_PER_JOB_GB)) ] ||
      fail "$((DISK_BASE_GB + DISK_PER_JOB_GB)) GB of free disk is needed, and $free_gb GB is free."
    JOBS=""
    CHECKS_FIT=false
    say "It can build versions, and no check beside the product. Leave the checks on GitHub."
    return 0
  fi
  case "$status" in
    0) ;;
    2) fail "--jobs needs a whole number, for example --jobs 2." ;;
    3) fail "this Mac cannot carry $JOBS checks at once. Leave --jobs out and it picks the number." ;;
    *) fail "this Mac has $memory_gb GB of memory. One check needs $VM_MEMORY_GB GB beside the $MACOS_KEEP_GB GB left for you." ;;
  esac
  needed_gb=$((DISK_BASE_GB + jobs * DISK_PER_JOB_GB))
  [ "$free_gb" -ge "$needed_gb" ] ||
    fail "$needed_gb GB of free disk is needed for $jobs checks at once, and $free_gb GB is free. Free some space, or use a smaller --jobs."
  JOBS="$jobs"
  say "This Mac: macOS $system, $memory_gb GB of memory, $cores processor cores, $free_gb GB free."
  say "It can run $jobs Linux checks at once, each with $VM_CPUS cores and $VM_MEMORY_GB GB."
}

inspect_xcode() {
  $WITH_MACOS || return 0
  local missing=""
  if ! xcodebuild -version >/dev/null 2>&1; then missing="$missing
  - Xcode, from the App Store. Open it once and accept its terms."; fi
  if ! command -v applesimutils >/dev/null 2>&1; then missing="$missing
  - applesimutils: brew tap wix/brew && brew trust --formula wix/brew/applesimutils && brew install applesimutils"; fi
  if ! command -v minisign >/dev/null 2>&1; then missing="$missing
  - minisign: brew install minisign"; fi
  [ -z "$missing" ] || fail "the Mac checks need these first, or add --no-macos to leave them out:$missing"
}

# ---------------------------------------------------------------- is the repository private?

# A stranger can open a pull request against a public repository, and a pull request brings its own
# code. Only a clear "not found" to an anonymous visitor counts as private.
repository_is_private() {
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "https://github.com/$REPOSITORY" 2>/dev/null) || return 1
  [ "$code" = 404 ]
}

job_hook() {
  cat <<HOOK
#!/bin/bash
# Refuses any job that does not come from the private repository itself.
exec /usr/bin/python3 -I - "\$GITHUB_EVENT_PATH" <<'CHECK'
import json, sys
with open(sys.argv[1], encoding='utf-8') as handle:
    event = json.load(handle)
repository = event.get('repository') or {}
head = ((event.get('pull_request') or {}).get('head') or {}).get('repo')
trusted = (
    repository.get('private') is True
    and repository.get('full_name') == '$REPOSITORY'
    and ('pull_request' not in event or (head or {}).get('full_name') == '$REPOSITORY')
)
if not trusted:
    sys.exit('This machine only runs jobs of the private $REPOSITORY.')
CHECK
HOOK
}

# ---------------------------------------------------------------- downloads

fetch_checked() {
  local url="$1" expected="$2" target="$3"
  # A connection that stays open and brings nothing would else wait for ever.
  curl -fsSL --proto '=https' --proto-redir '=https' --connect-timeout 20 --speed-limit 20000 --speed-time 30 \
    --retry 5 --retry-all-errors -o "$target.part" "$url" || fail "could not download $url"
  local actual
  actual=$(shasum -a 256 "$target.part" | awk '{ print $1 }')
  if [ "$actual" != "$expected" ]; then
    rm -f "$target.part"
    fail "$url is not the file this script expects, so it was deleted."
  fi
  mv -f "$target.part" "$target"
}

runner_url() {
  say "https://github.com/actions/runner/releases/download/v$RUNNER_VERSION/actions-runner-$1-arm64-$RUNNER_VERSION.tar.gz"
}

install_lima() {
  if [ -x "$LIMACTL" ] && [ "$(cat "$ROOT/lima-dist/.version" 2>/dev/null)" = "$LIMA_VERSION" ]; then return 0; fi
  say "Downloading Lima $LIMA_VERSION, the free and open program that runs the virtual machine."
  fetch_checked "https://github.com/lima-vm/lima/releases/download/v$LIMA_VERSION/lima-$LIMA_VERSION-Darwin-arm64.tar.gz" \
    "$LIMA_SHA256" "$ROOT/lima.tar.gz"
  rm -rf "$ROOT/lima-dist"
  mkdir -p "$ROOT/lima-dist"
  tar -xzf "$ROOT/lima.tar.gz" -C "$ROOT/lima-dist"
  rm -f "$ROOT/lima.tar.gz"
  printf '%s\n' "$LIMA_VERSION" >"$ROOT/lima-dist/.version"
}

# ---------------------------------------------------------------- the virtual machine

vm_definition() {
  cat <<YAML
minimumLimaVersion: 2.3.0
vmType: vz
os: Linux
arch: aarch64
images:
  - location: $UBUNTU_IMAGE
    arch: aarch64
    digest: sha256:$UBUNTU_SHA256
cpus: $VM_CPUS
memory: ${VM_MEMORY_GB}GiB
disk: ${VM_DISK_GB}GiB
# No folder of this Mac is visible inside, and nothing inside can reach a program on this Mac.
mounts: []
networkOpts:
  hostLoopback: false
ssh:
  loadDotSSHPubKeys: false
  forwardAgent: false
containerd:
  system: false
  user: false
propagateProxyEnv: false
portForwards:
  - guestIP: 0.0.0.0
    guestPortRange: [1, 65535]
    proto: any
    ignore: true
  - guestIP: 127.0.0.1
    guestPortRange: [1, 65535]
    proto: any
    ignore: true
user:
  name: runner
  home: /home/runner
YAML
}

# The machine a check expects: what GitHub's Ubuntu 24.04 image has and our workflows use.
guest_setup() {
  cat <<GUEST
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get -y upgrade
apt-get install -y acl apparmor apparmor-utils binfmt-support build-essential clang cmake curl \\
  docker-buildx docker-compose-v2 docker.io file gh git git-lfs gnupg jq libicu74 lsb-release openssl \\
  pipx pkg-config postgresql-16 python3 python3-pip python3-venv qemu-user-static rsync shellcheck \\
  unzip wget xvfb xz-utils zip zstd
systemctl disable --now postgresql unattended-upgrades apt-daily.timer apt-daily-upgrade.timer
systemctl enable docker
usermod -aG docker runner
printf 'fs.inotify.max_user_watches=524288\nfs.inotify.max_user_instances=1024\n' >/etc/sysctl.d/60-agi.conf
fallocate -l 8G /swapfile
chmod 600 /swapfile
mkswap /swapfile
printf '/swapfile none swap sw 0 0\n' >>/etc/fstab
install -d -o runner -g runner /opt/hostedtoolcache /home/runner/actions-runner
cd /home/runner/actions-runner
curl -fsSL --proto '=https' --proto-redir '=https' -o /tmp/runner.tar.gz '$(runner_url linux)'
echo '$RUNNER_LINUX_SHA256  /tmp/runner.tar.gz' | sha256sum -c -
tar -xzf /tmp/runner.tar.gz
rm -f /tmp/runner.tar.gz
./bin/installdependencies.sh
install -d /opt/agi
cat >/opt/agi/job-started.sh <<'HOOKFILE'
$(job_hook)
HOOKFILE
chmod 755 /opt/agi/job-started.sh
cat >.env <<'RUNNERENV'
LANG=C.UTF-8
ImageOS=ubuntu24
RUNNER_TOOL_CACHE=/opt/hostedtoolcache
AGENT_TOOLSDIRECTORY=/opt/hostedtoolcache
ACTIONS_RUNNER_HOOK_JOB_STARTED=/opt/agi/job-started.sh
RUNNERENV
printf '/home/runner/.local/bin:/home/runner/.cargo/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin' >.path
chown -R runner:runner /home/runner/actions-runner
apt-get clean
GUEST
}

lima() { "$LIMACTL" --tty=false "$@"; }
vm_exists() { lima list --quiet 2>/dev/null | grep -qx "$1"; }
remove_vm() {
  if vm_exists "$1"; then lima delete --force "$1" >/dev/null 2>&1 || true; fi
}

build_base() {
  say "Building the Linux virtual machine. This takes about 15 minutes and happens once."
  remove_vm next
  vm_definition >"$ROOT/vm.yaml"
  lima create --name=next "$ROOT/vm.yaml"
  lima start next
  guest_setup | lima shell --workdir / next sudo bash -s
  lima stop next
  remove_vm base
  lima rename next base
  date +%s >"$STATE/built-at"
}

# ---------------------------------------------------------------- linking to GitHub

read_code() {
  local code=""
  {
    printf 'On GitHub open %s/settings/actions/runners/new and choose Linux.\n' "https://github.com/organizations/${ORGANIZATION_URL##*/}"
    printf 'Under "Configure" copy the code after --token. It works for one hour.\n'
    printf 'Paste it here and press Return (it stays invisible): '
  } >/dev/tty
  IFS= read -rs code </dev/tty
  printf '\n' >/dev/tty
  printf '%s' "$code" | grep -Eq '^[A-Z0-9]{20,100}$' || fail "that does not look like the code. Nothing was changed."
  printf '%s' "$code"
}

# Reads the code from standard input, so it is in no file, no log and no process list.
# shellcheck disable=SC2016
CONFIGURE='IFS= read -r ACTIONS_RUNNER_INPUT_TOKEN && export ACTIONS_RUNNER_INPUT_TOKEN && exec ./config.sh --unattended --replace --disableupdate --no-default-labels --work _work --url "$1" --name "$2" --labels "$3"'
IDENTITY_FILES=".runner .credentials .credentials_rsaparams"

connect_linux() {
  local code="$1" slot name identity
  slot=1
  while [ "$slot" -le "$JOBS" ]; do
    name="$(hostname -s)-linux-$slot"
    identity="$STATE/linux-$slot.tar"
    say "Linking $name."
    remove_vm "s$slot"
    lima clone base "s$slot"
    lima start "s$slot"
    printf '%s\n' "$code" |
      lima shell --workdir /home/runner/actions-runner "s$slot" \
        bash -c "$CONFIGURE" configure "$ORGANIZATION_URL" "$name" "$LINUX_LABEL"
    # shellcheck disable=SC2086
    (umask 077 && lima shell --workdir /home/runner/actions-runner "s$slot" tar -cf - $IDENTITY_FILES >"$identity.part")
    tar -tf "$identity.part" | grep -qx '.credentials_rsaparams' || fail "GitHub did not accept $name."
    mv -f "$identity.part" "$identity"
    remove_vm "s$slot"
    slot=$((slot + 1))
  done
  while [ -f "$STATE/linux-$slot.tar" ]; do
    rm -f "$STATE/linux-$slot.tar"
    slot=$((slot + 1))
  done
}

# ---------------------------------------------------------------- the Mac checks

explain_password() {
  cat <<TEXT

The Mac checks need your Mac password once. With it this script does four things and nothing else:
  1. adds a hidden account, $MAC_USER, that cannot log in and cannot open your files
  2. puts GitHub's runner program in $MAC_HOME, owned by that account
  3. puts a start file in /Library/LaunchDaemons so it starts with the Mac
  4. starts it
"uninstall" takes all four away again.

TEXT
}

mac_loop() {
  cat <<LOOP
#!/bin/bash
# One job at a time; whatever a job left behind is deleted before the next one.
export HOME="$MAC_HOME" PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
cd "$MAC_HOME/runner" || exit 1
while :; do
  code=\$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "https://github.com/$REPOSITORY" 2>/dev/null)
  if [ "\$code" != 404 ]; then
    echo "\$(date) not private or not reachable (\$code), waiting"
    sleep 300
    continue
  fi
  find "$MAC_HOME" -mindepth 1 -maxdepth 1 ! -name runner -exec rm -rf {} +
  rm -rf "$MAC_HOME/runner/_work" "$MAC_HOME/runner/_diag"
  started=\$(date +%s)
  ./run.sh --once
  [ \$((\$(date +%s) - started)) -ge 20 ] || sleep 60
done
LOOP
}

mac_daemon() {
  cat <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$MAC_DAEMON_LABEL</string>
  <key>UserName</key><string>$MAC_USER</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$MAC_SUPPORT/loop.sh</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>Nice</key><integer>5</integer>
  <key>StandardOutPath</key><string>$MAC_SUPPORT/log/runner.log</string>
  <key>StandardErrorPath</key><string>$MAC_SUPPORT/log/runner.log</string>
</dict>
</plist>
PLIST
}

free_account_number() {
  local number=450
  while dscl . -list /Users UniqueID | awk '{ print $2 }' | grep -qx "$number" ||
    dscl . -list /Groups PrimaryGroupID | awk '{ print $2 }' | grep -qx "$number"; do
    number=$((number + 1))
  done
  printf '%s\n' "$number"
}

create_mac_account() {
  if dscl . -read "/Users/$MAC_USER" >/dev/null 2>&1; then return 0; fi
  local number
  number=$(free_account_number)
  sudo dscl . -create "/Groups/$MAC_USER"
  sudo dscl . -create "/Groups/$MAC_USER" PrimaryGroupID "$number"
  sudo dscl . -create "/Users/$MAC_USER"
  sudo dscl . -create "/Users/$MAC_USER" UniqueID "$number"
  sudo dscl . -create "/Users/$MAC_USER" PrimaryGroupID "$number"
  sudo dscl . -create "/Users/$MAC_USER" UserShell /bin/bash
  sudo dscl . -create "/Users/$MAC_USER" RealName "AGI Runner"
  sudo dscl . -create "/Users/$MAC_USER" NFSHomeDirectory "$MAC_HOME"
  sudo dscl . -create "/Users/$MAC_USER" IsHidden 1
  sudo dscl . -create "/Users/$MAC_USER" Password '*'
}

connect_macos() {
  local code="$1"
  explain_password
  sudo -v
  create_mac_account
  if sudo -u "$MAC_USER" /bin/ls "$HOME" >/dev/null 2>&1; then
    fail "the runner account can open your home folder. Run: chmod 750 \"\$HOME\"  and then connect again."
  fi
  fetch_checked "$(runner_url osx)" "$RUNNER_MACOS_SHA256" "$ROOT/runner-macos.tar.gz"
  unload_service "system/$MAC_DAEMON_LABEL" sudo
  sudo rm -rf "$MAC_HOME"
  sudo install -d -o "$MAC_USER" -g "$MAC_USER" -m 700 "$MAC_HOME" "$MAC_HOME/runner"
  sudo install -d -o root -g wheel -m 755 "$MAC_SUPPORT"
  sudo install -d -o "$MAC_USER" -g wheel -m 755 "$MAC_SUPPORT/log"
  # The account cannot open files under this home folder, so the archive goes through a pipe.
  # shellcheck disable=SC2002
  cat "$ROOT/runner-macos.tar.gz" | sudo -u "$MAC_USER" tar -xzf - -C "$MAC_HOME/runner"
  rm -f "$ROOT/runner-macos.tar.gz"
  mac_loop | sudo tee "$MAC_SUPPORT/loop.sh" >/dev/null
  job_hook | sudo tee "$MAC_SUPPORT/job-started.sh" >/dev/null
  sudo chmod 755 "$MAC_SUPPORT/loop.sh" "$MAC_SUPPORT/job-started.sh"
  printf 'LANG=en_US.UTF-8\nACTIONS_RUNNER_HOOK_JOB_STARTED=%s/job-started.sh\n' "$MAC_SUPPORT" |
    sudo -u "$MAC_USER" tee "$MAC_HOME/runner/.env" >/dev/null
  say "Linking $(hostname -s)-macos."
  printf '%s\n' "$code" |
    sudo -u "$MAC_USER" /bin/bash -c "cd '$MAC_HOME/runner' && export HOME='$MAC_HOME' && $CONFIGURE" \
      configure "$ORGANIZATION_URL" "$(hostname -s)-macos" "$MACOS_LABEL"
  mac_daemon | sudo tee "$MAC_DAEMON_PLIST" >/dev/null
  sudo chown root:wheel "$MAC_DAEMON_PLIST"
  sudo chmod 644 "$MAC_DAEMON_PLIST"
}

# ---------------------------------------------------------------- running

# launchctl answers before the service has ended, and refuses to load it again until then.
unload_service() { # its name, and sudo for one of the system
  local tries=0
  ${2:-} launchctl bootout "$1" >/dev/null 2>&1 || true
  while launchctl print "$1" >/dev/null 2>&1; do
    tries=$((tries + 1))
    [ "$tries" -lt 150 ] || fail "$1 does not end. Restart this Mac and try again."
    sleep 1
  done
}

run_one_job() {
  local slot="$1" vm="s$1"
  remove_vm "$vm"
  lima clone base "$vm" || return 1
  lima start "$vm" || return 1
  lima shell --workdir /home/runner/actions-runner "$vm" tar -xf - <"$STATE/linux-$slot.tar" || return 1
  lima shell --workdir /home/runner/actions-runner "$vm" ./run.sh --once || true
  remove_vm "$vm"
}

run_slot() {
  local slot="$1" started
  while :; do
    if ! repository_is_private; then
      say "$(date) the repository is not private, or GitHub did not answer; waiting"
      sleep 300
      continue
    fi
    started=$(date +%s)
    run_one_job "$slot" || say "$(date) the virtual machine did not start"
    [ $(($(date +%s) - started)) -ge 40 ] || sleep 60
  done
}

supervise() {
  local slot=1 pids="" identity
  # shellcheck disable=SC2329
  finish() {
    trap - TERM INT EXIT
    # shellcheck disable=SC2086
    kill $pids 2>/dev/null || true
    for identity in "$STATE"/linux-*.tar; do
      identity=${identity##*linux-}
      remove_vm "s${identity%.tar}"
    done
    exit 0
  }
  trap finish TERM INT EXIT
  [ -f "$STATE/linux-1.tar" ] || fail "this Mac is not linked to GitHub yet; run connect."
  while [ -f "$STATE/linux-$slot.tar" ]; do
    run_slot "$slot" >>"$LOGS/linux-$slot.log" 2>&1 &
    pids="$pids $!"
    slot=$((slot + 1))
  done
  # shellcheck disable=SC2086
  wait $pids
}

agent_definition() {
  cat <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$AGENT_LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/usr/bin/caffeinate</string><string>-i</string>
    <string>/bin/bash</string><string>$SCRIPT_COPY</string><string>supervise</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>Nice</key><integer>5</integer>
  <key>ExitTimeOut</key><integer>60</integer>
  <key>StandardOutPath</key><string>$LOGS/supervisor.log</string>
  <key>StandardErrorPath</key><string>$LOGS/supervisor.log</string>
</dict>
</plist>
PLIST
}

start_all() {
  [ -f "$STATE/linux-1.tar" ] || fail "this Mac is not linked to GitHub yet; run connect."
  mkdir -p "$(dirname "$AGENT_PLIST")"
  agent_definition >"$AGENT_PLIST"
  unload_service "gui/$(id -u)/$AGENT_LABEL"
  launchctl bootstrap "gui/$(id -u)" "$AGENT_PLIST"
  if [ -f "$MAC_DAEMON_PLIST" ]; then
    unload_service "system/$MAC_DAEMON_LABEL" sudo
    sudo launchctl bootstrap system "$MAC_DAEMON_PLIST"
  fi
  say "Started. It also starts by itself when you log in to this Mac."
}

stop_all() {
  unload_service "gui/$(id -u)/$AGENT_LABEL"
  if [ -f "$MAC_DAEMON_PLIST" ]; then
    say "Stopping the Mac checks needs your Mac password."
    unload_service "system/$MAC_DAEMON_LABEL" sudo
  fi
  local slot=1
  while [ "$slot" -le "$MAX_JOBS" ]; do
    [ ! -x "$LIMACTL" ] || remove_vm "s$slot"
    slot=$((slot + 1))
  done
  say "Stopped. Waiting checks stay in GitHub's queue for up to 24 hours."
}

show_status() {
  local slot=1 age state now built_at
  if launchctl print "gui/$(id -u)/$AGENT_LABEL" >/dev/null 2>&1; then say "Linux checks: on"; else say "Linux checks: off"; fi
  while [ -f "$STATE/linux-$slot.tar" ]; do
    state=$(grep -E 'Running job|Listening for Jobs|completed with result|not private' "$LOGS/linux-$slot.log" 2>/dev/null | tail -1 || true)
    say "  place $slot: ${state:-starting}"
    slot=$((slot + 1))
  done
  if [ -f "$MAC_DAEMON_PLIST" ]; then
    state=$(grep -E 'Running job|Listening for Jobs|completed with result|not private' "$MAC_SUPPORT/log/runner.log" 2>/dev/null | tail -1 || true)
    say "Mac checks: ${state:-starting}"
  else
    say "Mac checks: not installed"
  fi
  if repository_is_private; then say "Repository: private"; else say "Repository: public, or GitHub did not answer. No check runs here until it is private."; fi
  say "Free disk: $(($(df -Pk "$HOME" | awk 'NR == 2 { print $4 }') / 1048576)) GB"
  if [ -f "$STATE/built-at" ]; then
    now=$(date +%s)
    built_at=$(cat "$STATE/built-at")
    age=$((now - built_at))
    age=$((age / 86400))
    say "Virtual machine: $age days old"
    if [ "$age" -ge "$UPDATE_AFTER_DAYS" ]; then
      say "  Update it now: git pull, then bash scripts/ci-mac-runner.sh update"
      say "  GitHub stops sending checks to a runner program that is more than 63 days behind."
    fi
  fi
}

uninstall_all() {
  local answer
  say "This removes the virtual machine, the hidden account and every file this script added."
  printf 'Type remove to go on: ' >/dev/tty
  IFS= read -r answer </dev/tty
  [ "$answer" = remove ] || fail "nothing was removed."
  stop_all
  rm -f "$AGENT_PLIST"
  if [ -f "$MAC_DAEMON_PLIST" ] || dscl . -read "/Users/$MAC_USER" >/dev/null 2>&1; then
    sudo rm -rf "$MAC_DAEMON_PLIST" "$MAC_SUPPORT" "$MAC_HOME"
    sudo dscl . -delete "/Users/$MAC_USER" >/dev/null 2>&1 || true
    sudo dscl . -delete "/Groups/$MAC_USER" >/dev/null 2>&1 || true
  fi
  if [ -x "$LIMACTL" ]; then
    remove_vm next
    remove_vm base
  fi
  rm -rf "$ROOT"
  say "Removed. On GitHub, delete the offline runners at"
  say "https://github.com/organizations/${ORGANIZATION_URL##*/}/settings/actions/runners"
  say "and set the repository variable AGI_RUNNERS back to github, or checks will wait for this Mac."
}

prepare() {
  inspect_mac build
  mkdir -p "$ROOT" "$STATE" "$LOGS"
  chmod 700 "$ROOT" "$STATE"
  if [ "$0" != "$SCRIPT_COPY" ]; then cp -f "$0" "$SCRIPT_COPY"; fi
  install_lima
  build_base
  say "Ready. Nothing runs yet. When the repository is private, run: bash scripts/ci-mac-runner.sh connect"
}

connect() {
  inspect_mac
  inspect_xcode
  vm_exists base || fail "run prepare first."
  repository_is_private ||
    fail "https://github.com/$REPOSITORY is still public, or GitHub did not answer. While it is public a stranger could run code on this Mac, so nothing was linked."
  local code
  code=$(read_code)
  unload_service "gui/$(id -u)/$AGENT_LABEL"
  connect_linux "$code"
  if $WITH_MACOS; then connect_macos "$code"; fi
  code=""
  start_all
}

update() {
  local running=false
  [ -d "$STATE" ] || fail "run prepare first."
  inspect_mac build
  launchctl print "gui/$(id -u)/$AGENT_LABEL" >/dev/null 2>&1 && running=true
  stop_all
  if $running && $CHECKS_FIT; then
    trap 'say "The rebuild failed, so the checks go on with the machine there was."; start_all' EXIT
  fi
  prepare
  trap - EXIT
  say "The Mac checks keep their old runner program until you run connect again."
  if $running && $CHECKS_FIT; then start_all; fi
}

main() {
  local command="${1:-}"
  [ $# -eq 0 ] || shift
  while [ $# -gt 0 ]; do
    case "$1" in
      --jobs)
        [ $# -ge 2 ] || fail "--jobs needs a number."
        JOBS="$2"
        shift 2
        ;;
      --no-macos)
        WITH_MACOS=false
        shift
        ;;
      *) fail "unknown option $1" ;;
    esac
  done
  case "$command" in
    check)
      inspect_mac
      inspect_xcode
      ;;
    prepare) prepare ;;
    connect) connect ;;
    start) start_all ;;
    stop) stop_all ;;
    status) show_status ;;
    update) update ;;
    uninstall) uninstall_all ;;
    supervise) supervise ;;
    *)
      sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'
      exit 2
      ;;
  esac
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then main "$@"; fi
