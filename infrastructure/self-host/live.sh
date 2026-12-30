#!/bin/bash
# Runs the live product on this Mac, or on a rented server. You type these on the Mac.
#
#   bash infrastructure/self-host/live.sh check             look at everything and change nothing
#   bash infrastructure/self-host/live.sh prepare           get the machine ready; asks a few questions
#   bash infrastructure/self-host/live.sh update <commit>   put a version live; goes back by itself if it is not well
#   bash infrastructure/self-host/live.sh migrate <commit>  bring the database to a version, after a backup
#   bash infrastructure/self-host/live.sh move-data         copy the database here from Neon, and prove it is the same
#   bash infrastructure/self-host/live.sh move-back         copy it to Neon again
#   bash infrastructure/self-host/live.sh status            is it well, when was the last backup
#   bash infrastructure/self-host/live.sh logs [name]       what it said lately; add full for all of it
#   bash infrastructure/self-host/live.sh start | stop
#   bash infrastructure/self-host/live.sh quiet             visitors and scheduled jobs out, for the last backup of a move
#   bash infrastructure/self-host/live.sh setting <NAME>    change or remove one setting or key; asks for the value
#   bash infrastructure/self-host/live.sh settings          the names of the app's settings, never a value
#   bash infrastructure/self-host/live.sh check-data        after a power cut: looks for damage, makes the search indexes anew
#   bash infrastructure/self-host/live.sh enlarge [GB]      a larger disk for the virtual machine on this Mac
#   bash infrastructure/self-host/live.sh start-jobs        this is the live home now: its scheduled jobs begin
#   bash infrastructure/self-host/live.sh backup            one more backup now
#   bash infrastructure/self-host/live.sh test-backup       fetch the newest backup, open it, restore it, throw it away
#   bash infrastructure/self-host/live.sh fetch-settings    on a new machine: the app's settings out of the newest backup
#   bash infrastructure/self-host/live.sh copy-to-neon [name]   the machine is gone: a backup into Neon, from any computer
#   bash infrastructure/self-host/live.sh recover [name]    put the newest backup, or the one named, in place of the live database
#   bash infrastructure/self-host/live.sh newer-settings    after recover: the app's settings from before it
#   bash infrastructure/self-host/live.sh new-backup-key    another key for the backups from now on; the old one is kept
#   bash infrastructure/self-host/live.sh list-backups      the names of the stored backups
#   bash infrastructure/self-host/live.sh accept-small-backup   the newest one is rightly small; old ones may go again
#   bash infrastructure/self-host/live.sh open-database     look into it by hand: asks why, writes it down, reads only
#   bash infrastructure/self-host/live.sh access-log        who used the machine for what
#   bash infrastructure/self-host/live.sh lock              close the server's last open port
#   bash infrastructure/self-host/live.sh uninstall         remove everything from that machine
#
# From a new Mac to the first day: docs/MAC_STUDIO_SETUP.md. After that: docs/runbooks/self-host.md.

set -euo pipefail

HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
REPO=$(cd "$HERE/../.." && pwd)
# The virtual machine tool, its checksums and the plain-words helpers have one home.
# shellcheck source=../../scripts/ci-mac-runner.sh
. "$REPO/scripts/ci-mac-runner.sh"

RUNNERS_LIMA_HOME="$LIMA_HOME"
RUNNERS_LIMACTL="$LIMACTL"
ROOT="$HOME/.agi-live"
export LIMA_HOME="$ROOT/lima"
LIMACTL="$ROOT/lima-dist/bin/limactl"
SETTINGS="$ROOT/live.env"
ON_MACHINE=/usr/local/sbin/agi-host
PUBLIC_BUILD="$ROOT/build.env"
DAEMON_LABEL="com.agiworkforce.live"
DAEMON_PLIST="/Library/LaunchDaemons/$DAEMON_LABEL.plist"
KEY_NAME="AGI backup key"
# ci-mac-runner.sh reads this file too, so the checks leave the memory alone.
MEMORY_NOTE="$ROOT/memory-gb"
LIVE_MEMORY_GB=8
SCANNER_MEMORY_GB=4
LIVE_CPUS=4
# It takes from this Mac only what is written to it.
LIVE_DISK_GB=120
DATABASE_PORT=55432
RELEASE_FILES="vercel.json infrastructure/self-host scripts/lib/object-store.mjs apps/web/db/neon"

setting() { sed -n "s/^$1=//p" "$SETTINGS" 2>/dev/null | tail -1; }
change_setting() {
  grep -v "^$1=" "$SETTINGS" >"$SETTINGS.part" || true
  printf '%s=%s\n' "$1" "$2" >>"$SETTINGS.part"
  mv -f "$SETTINGS.part" "$SETTINGS"
}

ask() {
  local answer=""
  printf '%s ' "$1" >/dev/tty
  IFS= read -r answer </dev/tty
  printf '%s' "$answer"
}
ask_hidden() {
  local answer=""
  printf '%s (it stays invisible): ' "$1" >/dev/tty
  IFS= read -rs answer </dev/tty
  printf '\n' >/dev/tty
  printf '%s' "$answer"
}
show() { cat >/dev/tty; }
confirm() {
  [ "$(ask "$1 Type $2 to go on:")" = "$2" ] || fail "nothing was changed."
}

# This account reaches everything the product has. A folder another account can change, as Homebrew's
# is for every administrator, could hold somebody else's node.
safe_path() {
  local folder kept="" IFS=:
  for folder in $PATH; do
    [ -n "$(/usr/bin/find -H "$folder" -prune \( -user root -o -user "$(/usr/bin/id -u)" \) ! -perm -0020 ! -perm -0002 2>/dev/null)" ] || continue
    kept="${kept:+$kept:}$folder"
  done
  printf '%s' "$kept"
}
need_tools() {
  local tool
  for tool in "$@"; do
    command -v "$tool" >/dev/null 2>&1 ||
      fail "$tool is missing, or lies in a folder that another account of this Mac can change. Install it as step 2 of docs/MAC_STUDIO_SETUP.md says."
  done
}

# ---------------------------------------------------------------- reaching the machine

on_this_mac() { [ "$(setting AGI_HOME)" = mac ]; }

choose_way() {
  if on_this_mac; then
    SSH=(ssh -F "$LIMA_HOME/live/ssh.config" -o LogLevel=ERROR lima-live)
    return 0
  fi
  local target
  target=$(setting AGI_SSH)
  printf '%s' "$target" | grep -Eq '^[a-z_][a-z0-9_-]*@[A-Za-z0-9.:-]+$' ||
    fail "AGI_SSH in $SETTINGS should look like root@203.0.113.10."
  SSH=(ssh -o ServerAliveInterval=30 -o ConnectTimeout=20 -o StrictHostKeyChecking=accept-new)
  if [ -f "$ROOT/through-tunnel" ]; then
    SSH+=(-o "ProxyCommand=cloudflared access ssh --hostname %h" "${target%@*}@$(setting AGI_SSH_TUNNEL_HOST)")
  else
    SSH+=("$target")
  fi
}

on_machine() {
  local word
  for word in "$@"; do
    printf '%s' "$word" | grep -Eq '^[A-Za-z0-9._/-]+$' || fail "\"$word\" has a character that is not allowed here."
  done
  choose_way
  # An empty script would do nothing and end well.
  "${SSH[@]}" "test -s $ON_MACHINE || exit 97; exec sudo -n $ON_MACHINE $*" || {
    word=$?
    [ "$word" != 97 ] || fail "the machine has lost its own script. Run: live.sh prepare, then live.sh update <commit>"
    return "$word"
  }
}

need_prepared() { [ -s "$SETTINGS" ] || fail "run prepare first."; }

# ---------------------------------------------------------------- this Mac as the home

live_vm() {
  # shellcheck disable=SC2034
  VM_MEMORY_GB=$LIVE_MEMORY_GB VM_CPUS=$LIVE_CPUS VM_DISK_GB=$LIVE_DISK_GB
  vm_definition | sed -e 's/^  name: runner$/  name: agi/' -e 's#^  home: /home/runner$#  home: /home/agi#'
  # Lima else gives it the zone of this Mac.
  printf 'timezone: UTC\n'
}

# A system service of this account, not a login item: it starts once the disk is unlocked, whether
# at the login window, over SSH or after a planned restart, and does not wait for a login.
live_daemon() {
  cat <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$DAEMON_LABEL</string>
  <key>UserName</key><string>$(id -un)</string>
  <key>EnvironmentVariables</key><dict><key>LIMA_HOME</key><string>$LIMA_HOME</string></dict>
  <key>ProgramArguments</key>
  <array>
    <string>$LIMACTL</string><string>--tty=false</string>
    <string>start</string><string>live</string><string>--foreground</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ExitTimeOut</key><integer>120</integer>
  <key>StandardOutPath</key><string>$ROOT/live.log</string>
  <key>StandardErrorPath</key><string>$ROOT/live.log</string>
</dict>
</plist>
PLIST
}

vm_answers() { choose_way && "${SSH[@]}" true >/dev/null 2>&1 </dev/null; }

switch_vm() {
  if [ "$1" = on ] && launchctl print "system/$DAEMON_LABEL" >/dev/null 2>&1 && vm_answers; then
    if [ "$(live_daemon)" = "$(cat "$DAEMON_PLIST" 2>/dev/null)" ]; then return 0; fi
    confirm "The virtual machine has to restart, so the product is away for about two minutes." restart
  fi
  say "macOS asks for your password to $([ "$1" = off ] && echo stop || echo start) the system service $DAEMON_LABEL."
  unload_service "system/$DAEMON_LABEL" sudo
  if [ "$1" = off ]; then
    lima stop live >/dev/null 2>&1 || true
    return 0
  fi
  live_daemon | sudo tee "$DAEMON_PLIST" >/dev/null
  sudo chown root:wheel "$DAEMON_PLIST"
  sudo chmod 644 "$DAEMON_PLIST"
  sudo launchctl bootstrap system "$DAEMON_PLIST"
  local tries=0
  until vm_answers; do
    tries=$((tries + 1))
    [ "$tries" -lt 60 ] || fail "the virtual machine did not start. Look at $ROOT/live.log"
    sleep 5
  done
}

note_memory() {
  local memory_gb note
  memory_gb=$(($(sysctl -n hw.memsize) / 1073741824))
  if [ "$(setting AGI_SCANNER)" = on ]; then
    LIVE_MEMORY_GB=$((LIVE_MEMORY_GB + SCANNER_MEMORY_GB))
    [ $((memory_gb - LIVE_MEMORY_GB - BUILD_KEEP_GB)) -ge "$VM_MEMORY_GB" ] ||
      fail "with the malware scanner a new version can no longer be built beside the product on $memory_gb GB. Write AGI_SCANNER=off in $SETTINGS."
  fi
  printf '%s\n' "$LIVE_MEMORY_GB" >"$MEMORY_NOTE"
  # The checks may run in another account, which cannot look into this folder.
  if note=$(mktemp "$SHARED_MEMORY_NOTE.XXXXXX"); then
    cp "$MEMORY_NOTE" "$note"
    chmod 644 "$note"
    mv -f "$note" "$SHARED_MEMORY_NOTE" && return 0
  fi
  say "Look at this: the checks of another account do not know that the product takes $LIVE_MEMORY_GB GB here."
}

# Also after AGI_SCANNER was switched on: a machine that exists keeps its memory until this.
enlarge_vm() {
  need_prepared
  on_this_mac || fail "a rented server is made larger at the provider."
  local disk="${1:-}" free outcome=0
  if [ -n "$disk" ]; then
    printf '%s' "$disk" | grep -Eq '^[1-9][0-9]{1,3}$' || fail "give the size in GB, for example: live.sh enlarge 200"
    free=$(($(df -Pk "$HOME" | awk 'NR == 2 { print $4 }') / 1048576))
    [ "$disk" -le "$free" ] || fail "this Mac has $free GB of free disk, so the machine cannot have $disk GB."
  fi
  confirm "The product is away for about five minutes." enlarge
  note_memory
  on_machine stop || true
  switch_vm off
  lima edit live --memory "$LIVE_MEMORY_GB" ${disk:+--disk "$disk"} || outcome=$?
  switch_vm on
  on_machine start
  [ "$outcome" -eq 0 ] || fail "the size was not accepted, so it runs again as it was. A disk can only grow."
}

prepare_vm() {
  local memory_gb
  memory_gb=$(($(sysctl -n hw.memsize) / 1073741824))
  [ "$memory_gb" -ge 32 ] || fail "this Mac has $memory_gb GB of memory. To run the product beside your own work it needs 32 GB."
  if [ "$(fdesetup isactive 2>/dev/null || true)" != true ]; then
    fail "the disk of this Mac is not encrypted. Turn on FileVault in System Settings, Privacy & Security, then try again."
  fi
  note_memory
  # Time Machine would keep readable copies of the database for longer than we promise.
  tmutil addexclusion "$ROOT" >/dev/null 2>&1 || true
  install_lima
  if ! vm_exists live; then
    say "Building the Linux virtual machine: $LIVE_CPUS cores, $LIVE_MEMORY_GB GB of memory. It takes about 5 minutes."
    live_vm >"$ROOT/vm.yaml"
    lima create --name=live "$ROOT/vm.yaml"
  elif [ "$(lima list --format '{{.Memory}}' live)" != $((LIVE_MEMORY_GB * 1073741824)) ]; then
    say "Look at this: the virtual machine should have $LIVE_MEMORY_GB GB of memory. Run: live.sh enlarge"
  fi
  switch_vm on
  # Never sleep, and switch on again when the power returns.
  sudo pmset -a sleep 0 disksleep 0 powernap 0 autorestart 1
  say "After a power cut this Mac switches on and waits for your password, because its disk is"
  say "encrypted. The product stays down until you type it."
}

# What keeps the product up on this Mac, looked at without changing it.
check_mac() {
  local problems=0 power free name ports
  warn() {
    problems=$((problems + 1))
    say "  Look at this: $1"
  }
  power=$(pmset -g custom 2>/dev/null || true)
  [ "$(fdesetup isactive 2>/dev/null || true)" = true ] || warn "FileVault is off, so whoever takes this Mac can read customers' data."
  printf '%s\n' "$power" | grep -Eq '^ *sleep +0' || warn "this Mac may fall asleep. Run: sudo pmset -a sleep 0"
  printf '%s\n' "$power" | grep -Eq '^ *autorestart +1' || warn "it stays off after a power cut. Run: sudo pmset -a autorestart 1"
  launchctl print "system/$DAEMON_LABEL" >/dev/null 2>&1 || warn "the product does not start by itself. Run: live.sh start"
  [ "$(defaults read /Library/Preferences/com.apple.SoftwareUpdate AutomaticallyInstallMacOSUpdates 2>/dev/null || echo 0)" = 0 ] ||
    warn "macOS installs updates and restarts by itself, and then waits for your password. Turn that off in System Settings, General, Software Update."
  case "$(tmutil isexcluded "$ROOT" 2>/dev/null || true)" in
    *"[Excluded]"*) ;;
    *) warn "Time Machine would copy customers' data to its disk. System Settings, General, Time Machine, Options: add the folder $ROOT." ;;
  esac
  for name in $(dscl . -read /Groups/admin GroupMembership 2>/dev/null | sed 's/^[^:]*://'); do
    case "$name" in
      root | "$(id -un)") ;;
      *) warn "$name is an administrator too, so a program in that account can reach the product. System Settings, Users & Groups: make it Standard." ;;
    esac
  done
  free=$(($(df -Pk "$HOME" | awk 'NR == 2 { print $4 }') / 1048576))
  [ "$free" -ge 40 ] || warn "only $free GB of disk is free. Stop the check machines (scripts/ci-mac-runner.sh stop) and delete old builds."
  ports=$(netstat -an -p tcp 2>/dev/null | awk '$NF == "LISTEN" && $4 !~ /^(127\.|::1\.|localhost)/ { sub(/.*\./, "", $4); print $4 }' | sort -un | tr '\n' ' ')
  [ -z "$ports" ] || say "Open to your home network: port ${ports% }"
  [ "$problems" -gt 0 ] || say "This Mac: encrypted, never sleeps, starts the product by itself, $free GB free."
}

# ---------------------------------------------------------------- prepare

ask_settings() {
  local value name
  [ -s "$SETTINGS" ] || grep -v '^#' "$HERE/host.env.example" | grep . >"$SETTINGS"
  while [ ! -f "$ROOT/home-chosen" ]; do
    value=$(ask "Where should the product run, mac or server?")
    case "$value" in
      mac)
        change_setting AGI_HOME mac
        touch "$ROOT/home-chosen"
        ;;
      server)
        change_setting AGI_HOME server
        change_setting AGI_SSH "$(ask "How do you reach the server with SSH, for example root@203.0.113.10?")"
        touch "$ROOT/home-chosen"
        ;;
    esac
  done
  for name in "AGI_PUBLIC_HOST|The address people use, without https://" \
    "AGI_BACKUP_ENDPOINT|The R2 address for backups, https://....r2.cloudflarestorage.com" \
    "AGI_BACKUP_BUCKET|The name of the private R2 bucket for backups"; do
    key=${name%%"|"*}
    question=${name#*"|"}
    [ -n "$(setting "$key")" ] || change_setting "$key" "$(ask "$question:")"
  done
  if [ -z "$(setting AGI_RELAY_HOST)" ]; then
    change_setting AGI_RELAY_HOST "$(ask "The name for Remote Control's relay, for example signaling.example.com, or nothing for none:")"
  fi
  if [ -z "$(setting AGI_EXTRA_HOSTS)" ]; then
    change_setting AGI_EXTRA_HOSTS "$(ask "Other names it answers, separated by spaces, or nothing:")"
  fi
  if [ -z "$(setting AGI_BACKUP_HEARTBEAT_URL)" ]; then
    change_setting AGI_BACKUP_HEARTBEAT_URL "$(ask "The Better Stack address that warns you when backups stop, or nothing for now:")"
  fi
}

saved_key() { security find-generic-password -a agi-live -s "$KEY_NAME" -w 2>/dev/null; }

is_backup_key() { printf '%s' "$1" | grep -Eq '^AGE-SECRET-KEY-1[A-Z0-9]+$'; }

keep_key() { # key, name in the keychain
  # Typed into the security program, so the key is in no process list.
  printf 'add-generic-password -U -a agi-live -s "%s" -w "%s"\n' "$2" "$1" | security -i >/dev/null
  [ "$(security find-generic-password -a agi-live -s "$2" -w 2>/dev/null)" = "$1" ] ||
    fail "the keychain did not keep the backup key, so nothing uses it."
}

# Whichever key this Mac has opens the backups there are, so it stays and the machine uses its
# public half. Only a first installation has none.
create_backup_key() {
  local key recipient
  if ! key=$(saved_key); then
    key=$(ask_hidden "The backup key from your password manager, or nothing if this is the first time")
    if [ -z "$key" ]; then
      [ -z "$(setting AGI_BACKUP_RECIPIENT)" ] ||
        fail "the keychain does not show the key of the backups there are. Unlock it, or paste the key. If it is lost: live.sh new-backup-key"
      make_backup_key
      return 0
    fi
    is_backup_key "$key" || fail "that is not a backup key. It begins with AGE-SECRET-KEY-1."
    keep_key "$key" "$KEY_NAME"
  fi
  recipient=$(printf '%s\n' "$key" | on_machine key-recipient)
  printf '%s' "$recipient" | grep -Eq '^age1[a-z0-9]+$' || fail "the machine could not read the backup key."
  change_setting AGI_BACKUP_RECIPIENT "$recipient"
}

replace_backup_key() {
  local key kept
  say "New backups get a new key. The backups there are still need the old one."
  confirm "" replace
  if key=$(saved_key); then
    :
  elif security find-generic-password -a agi-live -s "$KEY_NAME" >/dev/null 2>&1; then
    fail "the keychain has the old key and does not show it, so it would be lost. Unlock the keychain and try again."
  fi
  if [ -n "$key" ]; then
    kept="$KEY_NAME until $(date -u '+%Y-%m-%d %H%M%S')"
    keep_key "$key" "$kept"
    say "The old key stays in the keychain as \"$kept\". Keep it in your password manager for 35 days too."
  fi
  make_backup_key
  on_machine settings <"$SETTINGS"
  say "Now run: live.sh backup, then live.sh test-backup. Until then no backup opens with the new key."
}

# The private half opens every backup. It is made on the machine, passes through here once and is
# kept in this Mac's keychain; the machine only keeps the public half.
make_backup_key() {
  local pair key recipient
  pair=$(on_machine new-key)
  key=$(printf '%s\n' "$pair" | sed -n '1p')
  recipient=$(printf '%s\n' "$pair" | sed -n '2p')
  is_backup_key "$key" || fail "the machine made no backup key."
  keep_key "$key" "$KEY_NAME"
  change_setting AGI_BACKUP_RECIPIENT "$recipient"
  {
    printf '\nThis key opens your backups. It is in this Mac now, in the keychain, as "%s".\n' "$KEY_NAME"
    printf 'If this Mac is lost, only a copy of it opens them. Put it in your password manager:\n\n  %s\n\n' "$key"
  } | show
  ask "Press Return when it is saved." >/dev/null
}

import_settings() {
  local file taken here gone
  file=$(ask "The file with the app's settings from Vercel (drag it here), or nothing to keep what is there:")
  file=${file%"${file##*[![:space:]]}"}
  [ -n "$file" ] || return 0
  [ -f "$file" ] || fail "there is no file $file."
  taken=$(node "$HERE/settings.mjs" web "$file")
  here=$(on_machine setting-names)
  gone=$(LC_ALL=C comm -23 <(printf '%s\n' "$here") <(printf '%s\n' "$taken" | sed 's/=.*//' | LC_ALL=C sort))
  if [ -n "$gone" ]; then
    confirm "The product has these settings now and that file does not, so they would be gone: $(printf '%s' "$gone" | tr '\n' ' ')." replace
  fi
  printf '%s\n' "$taken" | on_machine secret web
  taken=""
  # Only now: the public ones belong to the settings the machine accepted.
  node "$HERE/settings.mjs" build "$file" >"$PUBLIC_BUILD.part"
  mv -f "$PUBLIC_BUILD.part" "$PUBLIC_BUILD"
  say "Taken over. That file holds every password of the product: delete it now, and empty the Trash."
}

change_one_setting() {
  need_prepared
  local name="${1:-}" value line
  printf '%s' "$name" | grep -Eq '^[A-Z][A-Z0-9_]*$' || fail "name the setting, for example: live.sh setting OPENAI_API_KEY"
  case "$name" in
    AGI_BACKUP_HEARTBEAT_URL | AGI_BACKUP_MAX_MB) ;;
    *)
      ! grep "^$name=" "$HERE/host.env.example" >/dev/null ||
        fail "$name is not one of the app's settings. Change it in $SETTINGS, then run live.sh prepare. infrastructure/self-host/host.env.example says what else it needs."
      ;;
  esac
  case "$name:$(setting AGI_RELAY_HOST):$(setting AGI_SCANNER)" in
    SIGNALING_HTTP_URL:?*:* | UPLOAD_SCAN_WEBHOOK_URL:*:on | UPLOAD_SCAN_REQUIRED:*:on)
      fail "$name is one this machine decides for itself, because our own relay or scanner runs here."
      ;;
  esac
  value=$(ask_hidden "The new value of $name, or nothing to remove it")
  case "$name" in
    AGI_BACKUP_HEARTBEAT_URL | AGI_BACKUP_MAX_MB)
      printf '%s' "$value" | grep -Eqx '[A-Za-z0-9.:/@_-]*' || fail "that value has a character that is not allowed here."
      change_setting "$name" "$value"
      on_machine settings <"$SETTINGS"
      say "Taken over."
      return 0
      ;;
  esac
  line=$(printf '%s' "$value" | node "$HERE/settings.mjs" line "$name")
  [ -n "$value" ] || confirm "$name is removed, and the product runs on without it." remove
  value=""
  printf '%s\n' "$line" | on_machine secret setting
  case "$name" in
    NEXT_PUBLIC_*)
      {
        grep -v "^$name=" "$PUBLIC_BUILD" || true
        [ "$line" = "$name=''" ] || printf '%s\n' "$line"
      } >"$PUBLIC_BUILD.part"
      mv -f "$PUBLIC_BUILD.part" "$PUBLIC_BUILD"
      say "$name is built into the app. Now run: live.sh update <commit>"
      ;;
    *) on_machine apply-settings ;;
  esac
}

prepare_live() {
  [ "$(uname -s)" = Darwin ] || fail "this file is for your Mac. The server is reached from here."
  mkdir -p "$ROOT"
  chmod 700 "$ROOT"
  need_tools node
  ask_settings
  if on_this_mac; then prepare_vm; fi
  choose_way
  local token keys
  "${SSH[@]}" true || fail "the machine did not answer. Check the address, and that your SSH key is on it."
  [ "$("${SSH[@]}" uname -m)" = aarch64 ] ||
    fail "that server has no Arm processor. The product is built on this Mac, for Arm."
  say "Getting the machine ready: tools, firewall, security updates. A few minutes."
  "${SSH[@]}" 'cat >/tmp/agi-host.sh && sudo -n bash /tmp/agi-host.sh install '"$(setting AGI_HOME)"'; code=$?; rm -f /tmp/agi-host.sh; exit $code' <"$HERE/host.sh"
  create_backup_key
  on_machine settings <"$SETTINGS"
  import_settings
  token=$(ask_hidden "Cloudflare tunnel token, or nothing to keep what is there")
  if [ -n "$token" ]; then
    # Cloudflare shows a whole command; the token is its last word.
    printf '%s' "${token##* }" | on_machine secret tunnel
  fi
  token=""
  keys=$(ask_hidden "R2 Access Key ID for the backups bucket, or nothing to keep what is there")
  if [ -n "$keys" ]; then
    printf '%s\n%s\n' "$keys" "$(ask_hidden "R2 Secret Access Key")" | on_machine secret backup-keys
  fi
  keys=""
  say "Ready. Next: live.sh update <commit>. Nobody sees anything until you switch the address in Cloudflare."
}

# ---------------------------------------------------------------- versions

full_commit() {
  git -C "$REPO" rev-parse --verify --quiet "${1:-none}^{commit}" ||
    fail "I do not know the version \"${1:-}\". Give a commit, for example the long number from git log."
}

# The public settings are baked into the image, so the same version with others is another image.
public_settings() { if [ -s "$PUBLIC_BUILD" ]; then sort "$PUBLIC_BUILD" | shasum -a 256 | cut -d' ' -f1; fi; }

room_to_build() {
  local memory_gb busy=0 live=0
  memory_gb=$(($(sysctl -n hw.memsize) / 1073741824))
  if launchctl print "gui/$(id -u)/com.agiworkforce.runners" >/dev/null 2>&1; then
    busy=$(($(find "$HOME/.agi-runners/state" -name 'linux-*.tar' 2>/dev/null | wc -l) * VM_MEMORY_GB))
  fi
  if on_this_mac; then live=$(cat "$MEMORY_NOTE"); fi
  [ $((memory_gb - busy - live - BUILD_KEEP_GB)) -ge "$VM_MEMORY_GB" ] && return 0
  [ "$busy" -gt 0 ] ||
    fail "this Mac has $memory_gb GB of memory. The product takes $live, macOS $BUILD_KEEP_GB, and a build needs $VM_MEMORY_GB."
  fail "the checks use this Mac's memory now. Run: bash scripts/ci-mac-runner.sh stop  then this again, then start them."
}

builder() { (export LIMA_HOME="$RUNNERS_LIMA_HOME" && "$RUNNERS_LIMACTL" --tty=false "$@"); }
remove_builder() { builder delete --force live-build >/dev/null 2>&1 || true; }

build_version() {
  local commit="$1"
  [ -s "$PUBLIC_BUILD" ] || fail "the app's settings are missing. Run prepare first."
  if ! [ -x "$RUNNERS_LIMACTL" ] || ! builder list --quiet 2>/dev/null | grep -x base > /dev/null; then
    fail "building needs the Linux machine of the checks. Run: bash scripts/ci-mac-runner.sh prepare"
  fi
  room_to_build
  say "Building ${commit:0:9} in a fresh virtual machine. This takes about 15 minutes."
  remove_builder
  trap remove_builder EXIT
  builder clone base live-build
  builder start live-build
  git -C "$REPO" archive "$commit" |
    builder shell --workdir / live-build bash -c 'mkdir -p "$HOME/src" && tar -x -C "$HOME/src" -f -'
  builder shell --workdir / live-build bash -c 'cat >"$HOME/public.env"' <"$PUBLIC_BUILD"
  builder shell --workdir / live-build bash -c 'cd "$HOME/src" && export DOCKER_BUILDKIT=1 && docker build --quiet \
    --file apps/web/Dockerfile --secret id=public_env,src="$HOME/public.env" --label "agi.public-settings=$3" \
    --build-arg AGI_RELEASE_SHA="$1" --build-arg AGI_DEPLOY_ENV=production \
    --build-arg DATABASE_URL=postgres://build@127.0.0.1:5432/build --tag "agi-web:$1" . &&
    docker build --quiet --file services/signaling-server/Dockerfile --build-arg AGI_RELEASE_SHA="$1" --tag "agi-relay:$1" . &&
    { [ "$2" != on ] || docker build --quiet --tag "agi-scanner:$1" services/upload-scanner; }' build "$commit" "$(setting AGI_SCANNER)" "$(public_settings)"
  say "Sending it to the machine."
  builder shell --workdir / live-build bash -c 'docker image save $(docker image ls --format "{{.Repository}}:{{.Tag}}" --filter "reference=agi-*:$1") | gzip -1' save "$commit" |
    on_machine image
  remove_builder
  trap - EXIT
}

put_live() {
  need_prepared
  local commit public
  need_tools git
  commit=$(full_commit "${1:-}")
  public=$(public_settings)
  on_machine has-images "$commit" ${public:+"$public"} || build_version "$commit"
  # shellcheck disable=SC2086
  git -C "$REPO" archive "$commit" $RELEASE_FILES | on_machine release "$commit"
  on_machine activate "$commit"
}

close_forward() { "${SSH[@]}" -S "$ROOT/forward" -O exit >/dev/null 2>&1 || true; }

migrate_database() {
  need_prepared
  local commit address url
  need_tools git node pnpm
  commit=$(full_commit "${1:-}")
  git -C "$REPO" diff --quiet "$commit" -- apps/web/db/neon scripts/neon-migrate.mjs scripts/lib/neon-migrations.mjs ||
    fail "the files in this folder are not those of ${commit:0:9}. Run: git switch --detach $commit"
  on_machine backup
  address=$(on_machine database-address)
  url=$(on_machine database-url)
  url="${url%%@*}@127.0.0.1:$DATABASE_PORT/${url##*/}"
  choose_way
  close_forward
  "${SSH[@]}" -f -N -M -S "$ROOT/forward" -o ExitOnForwardFailure=yes -L "127.0.0.1:$DATABASE_PORT:$address:5432"
  trap close_forward EXIT
  cd "$REPO"
  AGI_DATABASE_URL="$url" pnpm db:migrate -- status
  confirm "This changes the live database. A migration is never taken back by itself." migrate
  # The machine itself gave this address, so it is production, also where its record says otherwise.
  AGI_DATABASE_URL="$url" pnpm db:migrate -- apply --target production --confirm-production --tunnel --record-differs
  AGI_DATABASE_URL="$url" pnpm db:migrate -- verify
  url=""
}

# ---------------------------------------------------------------- data

move_data() {
  need_prepared
  local address variables
  say "This copies everything from Neon, compares every table, and puts the copy in place of the database here."
  say "The database here is put aside for seven days and then deleted. Once this is the live home, it refuses."
  say "Neon is only read. Neon answers nothing before its monthly allowance starts again, about January 1."
  confirm "" copy
  address=$(ask_hidden "Paste the direct address of the Neon database")
  variables=$(printf '%s' "$address" | node "$HERE/settings.mjs" database)
  address=""
  printf '%s\n' "$variables" | on_machine take-over
}

move_back() {
  need_prepared
  local address variables name
  say "This stops the product here and copies its database to Neon under a new name."
  confirm "" back
  address=$(ask_hidden "Paste the direct address of the Neon database")
  variables=$(printf '%s' "$address" | node "$HERE/settings.mjs" database)
  address=""
  name="agiworkforce_back_$(date -u +%Y%m%d_%H%M%S)"
  printf '%s\n' "$variables" | on_machine hand-back "$name"
  say "In Vercel set AGI_DATABASE_URL to the same address with /$name at the end, then deploy, then move the address."
}

# Every key that was replaced, the last one first: the copies of its time open with nothing else.
replaced_keys() {
  local name
  { security dump-keychain 2>/dev/null || true; } | sed -n "s/^ *\"svce\"<blob>=\"\($KEY_NAME until [0-9 -]*\)\"\$/\1/p" | sort -r |
    while IFS= read -r name; do
      security find-generic-password -a agi-live -s "$name" -w 2>/dev/null </dev/null || true
    done
}

# The machine that knew where the copies are may be gone, so their place and key are asked for.
fetch_copy() { # the file, still encrypted; the name of one, or nothing for the newest
  local endpoint bucket
  endpoint=$(setting AGI_BACKUP_ENDPOINT)
  [ -n "$endpoint" ] || endpoint=$(ask "The R2 address for backups, https://....r2.cloudflarestorage.com:")
  bucket=$(setting AGI_BACKUP_BUCKET)
  [ -n "$bucket" ] || bucket=$(ask "The name of the private R2 bucket for backups:")
  export AGI_BACKUP_ENDPOINT="$endpoint" AGI_BACKUP_BUCKET="$bucket" AGI_BACKUP_KEYS_FILE=/dev/fd/3
  STORE_KEYS=$(ask_hidden "R2 Access Key ID for the backups bucket")
  STORE_KEYS="$STORE_KEYS"$'\n'$(ask_hidden "R2 Secret Access Key")
  node "$HERE/backup-store.mjs" get "$1" ${2:+"$2"} 3< <(printf '%s\n' "$STORE_KEYS")
}

# A new machine starts nothing without the app's settings, and after a lost Mac only a backup has them.
fetch_settings() {
  need_prepared
  trap 'rm -f "$ROOT/copy.age" "$PUBLIC_BUILD.part"' EXIT
  fetch_copy "$ROOT/copy.age" "$@"
  { saved_key && replaced_keys && echo && cat "$ROOT/copy.age"; } | on_machine settings-from-backup >"$PUBLIC_BUILD.part"
  mv -f "$PUBLIC_BUILD.part" "$PUBLIC_BUILD"
  say "Next: live.sh update with that version. It stops with \"the database is empty\". Then: live.sh recover"
}

agi_db_at_neon() { # the agi-db arguments; the connection is in the file `elsewhere`
  docker run --rm --interactive --user "$(id -u):$(id -g)" --env HOME=/tmp --volume "$COPY:/work" \
    --volume "$HERE/db.sh:/usr/local/bin/agi-db:ro" --entrypoint /bin/bash \
    "$(sed -n 's/^ *image: *\(pgvector[^ ]*\)$/\1/p' "$HERE/compose.yaml")" \
    -c 'set -a; . /work/elsewhere; set +a; exec bash /usr/local/bin/agi-db "$@"' agi-db "$@"
}

# For the day our machine is gone and there is no other. Everything of customers that touches this
# computer lies in one folder and goes at the end; only the app's settings stay, because Vercel needs them.
copy_to_neon() {
  local tool keys address made again marked name charges settings="$HOME/agi-production.env"
  for tool in docker age node; do
    command -v "$tool" >/dev/null 2>&1 || fail "this computer needs $tool. On a Mac: Docker Desktop, and brew install age node@24"
  done
  docker info >/dev/null 2>&1 </dev/null || fail "Docker is installed and does not run. Start it first."
  [ ! -e "$settings" ] || fail "$settings is there already. Move it away first."
  say "This puts a stored backup into Neon under a new name. Use it when our machine is gone; while it lives, use move-back."
  confirm "Customers' data passes through this computer." neon
  mkdir -p "$ROOT"
  chmod 700 "$ROOT"
  COPY=$(mktemp -d "$ROOT/copy.XXXXXX")
  trap 'rm -rf "$COPY"' EXIT
  fetch_copy "$COPY/copy.age" "$@"
  keys=$({ saved_key && replaced_keys; } || ask_hidden "The backup key from your password manager")
  age --decrypt --identity <(printf '%s\n' "$keys") "$COPY/copy.age" | tar -x -C "$COPY" -f -
  rm -f "$COPY/copy.age"
  keys=""
  address=$(ask_hidden "Paste the direct address of the Neon database")
  name="agiworkforce_back_$(date -u +%Y%m%d_%H%M%S)"
  printf '%s' "$address" | node "$HERE/settings.mjs" database >"$COPY/elsewhere"
  printf "PGDATABASE='%s'\nAGI_DB_OWNER=\$PGUSER\n" "$name" >>"$COPY/elsewhere"
  address=""
  made=$(cat "$COPY/made")
  agi_db_at_neon restore /work/database.dump "$name" </dev/null
  agi_db_at_neon accounts </dev/null >"$COPY/accounts"
  AGI_ERASURE_KEY_FILE="$COPY/erasure-key" node "$HERE/erasures.mjs" match "$made" <"$COPY/accounts" >"$COPY/again" \
    3< <(printf '%s\n' "$STORE_KEYS")
  again=$(wc -l <"$COPY/again" | tr -d ' ')
  marked=0
  [ "$again" = 0 ] || marked=$(agi_db_at_neon erase-again <"$COPY/again")
  [ "$marked" = "$again" ] || fail "the people who deleted their account since could not be marked. Do not use $name."
  # Work that goes on there would see a balance from before the last automatic purchase and charge again.
  charges=$(sed -n "s/^STRIPE_CHECKOUT_ENABLED=//p" "$COPY/web.imported.env" | tail -1)
  (umask 077 && {
    printf "STRIPE_CHECKOUT_ENABLED='false'\n"
    sed '/^STRIPE_CHECKOUT_ENABLED=/d' "$COPY/web.imported.env"
  } >"$settings")
  say "The copy of $made is in Neon as $name. $marked accounts or workspaces are marked to be deleted again."
  say "It ran version $(cat "$COPY/release"). The app's settings of that day are in $settings: every password of the product."
  say "In that file STRIPE_CHECKOUT_ENABLED is 'false', so nobody is charged twice; it was ${charges:-not set}. Only step 5 puts it back."
  say "Nobody may visit it yet. Go on with docs/runbooks/database-backup-restore.md, \"When the Mac is gone and there is no other machine\"."
}

with_key() { { saved_key && replaced_keys; } | on_machine "$@"; }

# ---------------------------------------------------------------- looking

public_answer() { curl -s --max-time 20 "$@" "https://$(setting AGI_PUBLIC_HOST)/.well-known/agi-gateway" 2>/dev/null || true; }

# Asks from outside, once honestly and once with every header a visitor could forge.
check_address() {
  local honest forged
  honest=$(public_answer)
  case "$honest" in
    address=*) ;;
    *)
      say "Address: https://$(setting AGI_PUBLIC_HOST) does not lead to this machine yet."
      return 0
      ;;
  esac
  forged=$(public_answer -H 'CF-Connecting-IP: 192.0.2.7' -H 'X-Real-IP: 192.0.2.7' -H 'X-Forwarded-For: 192.0.2.7' \
    -H 'CF-IPCountry: KP' -H 'X-Vercel-IP-Country: KP' -H 'CF-Region-Code: 43' -H 'X-Vercel-IP-Country-Region: 43')
  case "$honest" in
    *"country= "* | *"address= "*) fail "Cloudflare does not say where visitors are. In the domain: Rules, Settings, turn on Add visitor location headers." ;;
  esac
  case "$honest" in
    *region=) fail "Cloudflare does not say which region a visitor is in, so occupied regions of Ukraine are not refused. In the domain: Rules, Settings, turn on Add visitor location headers." ;;
  esac
  # Cloudflare may also refuse the forged request outright, which is as good.
  case "$forged" in
    *192.0.2.7* | *country=KP* | *region=43*)
      fail "a visitor can lie about where they are: a forged header reached the product. Do not go live."
      ;;
  esac
  say "Address: https://$(setting AGI_PUBLIC_HOST) leads here, and forged headers are ignored."
}

check_live() {
  if [ ! -s "$SETTINGS" ]; then
    say "Nothing is prepared yet. This Mac: $(($(sysctl -n hw.memsize) / 1073741824)) GB of memory."
    say "Next: live.sh prepare"
    return 0
  fi
  if on_this_mac; then
    say "Home: this Mac"
    check_mac
  else say "Home: the server $(setting AGI_SSH)"; fi
  on_machine status
  if saved_key >/dev/null; then say "Backup key: in the keychain"; else say "Backup key: MISSING from this Mac's keychain"; fi
  check_address
}

# Looking into customers' data by hand is the exception: the reason is written down first, the log
# leaves the machine every night, and nothing can be changed unless you add the word write.
look_inside() {
  need_prepared
  local reason
  reason=$(ask "Why do you need to look? One sentence, without anybody's name:")
  printf '%s\n' "$reason" | on_machine note-access
  choose_way
  if [ "${1:-}" = write ]; then
    confirm "What you type changes the live database at once." write
    "${SSH[@]}" -t sudo -n /usr/local/sbin/agi-host open-database write
  else
    "${SSH[@]}" -t sudo -n /usr/local/sbin/agi-host open-database
  fi
}

lock_server() {
  need_prepared
  if on_this_mac; then
    say "Nothing to close: the virtual machine has no open port."
    return 0
  fi
  local name
  command -v cloudflared >/dev/null 2>&1 || fail "SSH through the tunnel needs cloudflared here. Install Cloudflare's own package for the Mac: docs/runbooks/self-host.md"
  name=$(setting AGI_SSH_TUNNEL_HOST)
  if [ -z "$name" ]; then
    name=$(ask "The private name you gave SSH in the tunnel, for example ssh.example.com:")
    change_setting AGI_SSH_TUNNEL_HOST "$name"
  fi
  case "$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 "https://$name" || true)" in
    302 | 401 | 403) ;;
    *) fail "$name is not behind a Cloudflare Access login, so anybody could knock on SSH. Add the Access application first." ;;
  esac
  touch "$ROOT/through-tunnel"
  if ! on_machine status; then
    rm -f "$ROOT/through-tunnel"
    fail "SSH through the tunnel does not work yet, so the port stays open."
  fi
  on_machine lock reached-through-tunnel
}

# The newest copy may be of the damage itself, so its time is on the screen before anybody agrees.
recover_copy() {
  local copies line
  copies=$(on_machine list-backups)
  line=$(printf '%s\n' "$copies" | awk -v name="${1:-}" '$1 ~ /^backups\// && (name == "" || $1 == name) && !found++')
  [ -n "$line" ] || fail "there is no such backup. live.sh list-backups shows the names."
  say "The backup: $line"
  confirm "This puts it in place of the live database and of the app's settings." recover
  with_key recover "${line%% *}"
}

uninstall_live() {
  need_prepared
  say "This deletes the product, its database and its secrets from that machine. Backups in R2 stay."
  confirm "" remove
  on_machine uninstall remove-everything
  if on_this_mac; then
    switch_vm off
    remove_vm live
    sudo rm -f "$DAEMON_PLIST"
  fi
  rm -rf "$ROOT"
  rm -f "$SHARED_MEMORY_NOTE"
  say "Removed. The backup key is still in the keychain, because it opens the backups that remain."
}

live_main() {
  local command="${1:-}"
  [ $# -eq 0 ] || shift
  # Only this one runs on a computer that never held production, with the tools it finds there.
  if [ "$command" != copy-to-neon ]; then PATH=$(safe_path); fi
  export PATH
  case "$command" in
    check) check_live ;;
    prepare) prepare_live ;;
    update) put_live "$@" ;;
    migrate) migrate_database "$@" ;;
    move-data) move_data ;;
    move-back) move_back ;;
    status)
      need_prepared
      on_machine status
      check_address
      ;;
    start)
      need_prepared
      if on_this_mac; then switch_vm on; fi
      on_machine start
      ;;
    setting) change_one_setting "$@" ;;
    settings)
      need_prepared
      on_machine setting-names
      ;;
    enlarge) enlarge_vm "$@" ;;
    start-jobs)
      need_prepared
      confirm "Two homes would both send mail and charge cards. Are the scheduled jobs of the old one off?" off
      on_machine start-jobs
      ;;
    new-backup-key)
      need_prepared
      replace_backup_key
      ;;
    fetch-settings) fetch_settings "$@" ;;
    copy-to-neon) copy_to_neon "$@" ;;
    stop | quiet | backup | newer-settings | check-data)
      need_prepared
      on_machine "$command"
      ;;
    logs)
      need_prepared
      on_machine logs "${1:-web}" "${2:-recent}"
      ;;
    test-backup)
      need_prepared
      with_key restore-test
      ;;
    list-backups)
      need_prepared
      on_machine list-backups
      ;;
    accept-small-backup)
      need_prepared
      confirm "Look first: is all the data in the product? After this, older and larger backups are deleted as usual." smaller
      on_machine accept-small-backup
      ;;
    recover)
      need_prepared
      recover_copy "$@"
      ;;
    open-database) look_inside "$@" ;;
    access-log)
      need_prepared
      on_machine access-log
      ;;
    scheduled)
      need_prepared
      on_machine scheduled "$@"
      ;;
    lock) lock_server ;;
    uninstall) uninstall_live ;;
    *)
      sed -n '2,31p' "$0" | sed 's/^# \{0,1\}//'
      exit 2
      ;;
  esac
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then live_main "$@"; fi
