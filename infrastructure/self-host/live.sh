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
#   bash infrastructure/self-host/live.sh backup            one more backup now
#   bash infrastructure/self-host/live.sh test-backup       fetch the newest backup, open it, restore it, throw it away
#   bash infrastructure/self-host/live.sh recover [name]    put the newest backup, or the one named, in place of the live database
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
PUBLIC_BUILD="$ROOT/build.env"
DAEMON_LABEL="com.agiworkforce.live"
DAEMON_PLIST="/Library/LaunchDaemons/$DAEMON_LABEL.plist"
KEY_NAME="AGI backup key"
# ci-mac-runner.sh reads this file too, so the checks leave the memory alone.
MEMORY_NOTE="$ROOT/memory-gb"
LIVE_MEMORY_GB=8
SCANNER_MEMORY_GB=4
LIVE_CPUS=4
LIVE_DISK_GB=60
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
confirm() {
  [ "$(ask "$1 Type $2 to go on:")" = "$2" ] || fail "nothing was changed."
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
  "${SSH[@]}" sudo -n /usr/local/sbin/agi-host "$@"
}

need_prepared() { [ -s "$SETTINGS" ] || fail "run prepare first."; }

# ---------------------------------------------------------------- this Mac as the home

live_vm() {
  # shellcheck disable=SC2034
  VM_MEMORY_GB=$LIVE_MEMORY_GB VM_CPUS=$LIVE_CPUS VM_DISK_GB=$LIVE_DISK_GB
  vm_definition | sed -e 's/^  name: runner$/  name: agi/' -e 's#^  home: /home/runner$#  home: /home/agi#'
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

switch_vm() {
  say "macOS asks for your password to $([ "$1" = off ] && echo stop || echo start) the system service $DAEMON_LABEL."
  sudo launchctl bootout "system/$DAEMON_LABEL" >/dev/null 2>&1 || true
  if [ "$1" = off ]; then
    lima stop live >/dev/null 2>&1 || true
    return 0
  fi
  live_daemon | sudo tee "$DAEMON_PLIST" >/dev/null
  sudo chown root:wheel "$DAEMON_PLIST"
  sudo chmod 644 "$DAEMON_PLIST"
  sudo launchctl bootstrap system "$DAEMON_PLIST"
  local tries=0
  choose_way
  until "${SSH[@]}" true >/dev/null 2>&1; do
    tries=$((tries + 1))
    [ "$tries" -lt 60 ] || fail "the virtual machine did not start. Look at $ROOT/live.log"
    sleep 5
  done
}

prepare_vm() {
  local memory_gb
  memory_gb=$(($(sysctl -n hw.memsize) / 1073741824))
  [ "$memory_gb" -ge 32 ] || fail "this Mac has $memory_gb GB of memory. To run the product beside your own work it needs 32 GB."
  if [ "$(fdesetup isactive 2>/dev/null || true)" != true ]; then
    fail "the disk of this Mac is not encrypted. Turn on FileVault in System Settings, Privacy & Security, then try again."
  fi
  if [ "$(setting AGI_SCANNER)" = on ]; then LIVE_MEMORY_GB=$((LIVE_MEMORY_GB + SCANNER_MEMORY_GB)); fi
  printf '%s\n' "$LIVE_MEMORY_GB" >"$MEMORY_NOTE"
  install_lima
  if ! vm_exists live; then
    say "Building the Linux virtual machine: $LIVE_CPUS cores, $LIVE_MEMORY_GB GB of memory. It takes about 5 minutes."
    live_vm >"$ROOT/vm.yaml"
    lima create --name=live "$ROOT/vm.yaml"
  fi
  switch_vm on
  # Never sleep, and switch on again when the power returns.
  sudo pmset -a sleep 0 disksleep 0 powernap 0 autorestart 1
  say "After a power cut this Mac switches on and waits for your password, because its disk is"
  say "encrypted. The product stays down until you type it."
}

# What keeps the product up on this Mac, looked at without changing it.
check_mac() {
  local problems=0 power free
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
  free=$(($(df -Pk "$HOME" | awk 'NR == 2 { print $4 }') / 1048576))
  [ "$free" -ge 40 ] || warn "only $free GB of disk is free."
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
}

saved_key() { security find-generic-password -a agi-live -s "$KEY_NAME" -w 2>/dev/null; }

# The private half opens every backup. It is made on the machine, passes through here once and is
# kept in this Mac's keychain; the machine only keeps the public half.
create_backup_key() {
  if saved_key >/dev/null && [ -n "$(setting AGI_BACKUP_RECIPIENT)" ]; then return 0; fi
  local pair key recipient
  pair=$(on_machine new-key)
  key=$(printf '%s\n' "$pair" | sed -n '1p')
  recipient=$(printf '%s\n' "$pair" | sed -n '2p')
  printf '%s' "$key" | grep -Eq '^AGE-SECRET-KEY-1[A-Z0-9]+$' || fail "the machine made no backup key."
  # Typed into the security program, so the key is in no process list.
  printf 'add-generic-password -U -a agi-live -s "%s" -w "%s"\n' "$KEY_NAME" "$key" | security -i >/dev/null
  [ "$(saved_key)" = "$key" ] || fail "the keychain did not keep the backup key, so nothing uses it."
  change_setting AGI_BACKUP_RECIPIENT "$recipient"
  {
    printf '\nThis key opens your backups. It is in this Mac now, in the keychain, as "%s".\n' "$KEY_NAME"
    printf 'If this Mac is lost, only a copy of it opens them. Put it in your password manager:\n\n  %s\n\n' "$key"
  } >/dev/tty
  ask "Press Return when it is saved." >/dev/null
}

import_settings() {
  local file
  file=$(ask "The file with the app's settings from Vercel (drag it here), or nothing to keep what is there:")
  file=${file%"${file##*[![:space:]]}"}
  [ -n "$file" ] || return 0
  [ -f "$file" ] || fail "there is no file $file."
  node "$HERE/settings.mjs" build "$file" >"$PUBLIC_BUILD"
  node "$HERE/settings.mjs" web "$file" | on_machine secret web
  say "Taken over. That file holds every password of the product: delete it now, and empty the Trash."
}

prepare_live() {
  [ "$(uname -s)" = Darwin ] || fail "this file is for your Mac. The server is reached from here."
  mkdir -p "$ROOT"
  chmod 700 "$ROOT"
  ask_settings
  if on_this_mac; then prepare_vm; fi
  choose_way
  local token keys
  "${SSH[@]}" true || fail "the machine did not answer. Check the address, and that your SSH key is on it."
  [ "$("${SSH[@]}" uname -m)" = aarch64 ] ||
    fail "that server has no Arm processor. The product is built on this Mac, for Arm."
  say "Getting the machine ready: tools, firewall, security updates. A few minutes."
  "${SSH[@]}" 'cat >/tmp/agi-host.sh && sudo -n bash /tmp/agi-host.sh install; code=$?; rm -f /tmp/agi-host.sh; exit $code' <"$HERE/host.sh"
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

room_to_build() {
  local memory_gb busy=0 live=0
  memory_gb=$(($(sysctl -n hw.memsize) / 1073741824))
  if launchctl print "gui/$(id -u)/com.agiworkforce.runners" >/dev/null 2>&1; then
    busy=$(($(find "$HOME/.agi-runners/state" -name 'linux-*.tar' 2>/dev/null | wc -l) * VM_MEMORY_GB))
  fi
  if on_this_mac; then live=$(cat "$MEMORY_NOTE"); fi
  [ $((memory_gb - busy - live - 8)) -ge "$VM_MEMORY_GB" ] ||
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
    --file apps/web/Dockerfile --secret id=public_env,src="$HOME/public.env" \
    --build-arg AGI_RELEASE_SHA="$1" --build-arg AGI_DEPLOY_ENV=production \
    --build-arg DATABASE_URL=postgres://build@127.0.0.1:5432/build --tag "agi-web:$1" . &&
    docker build --quiet --file services/signaling-server/Dockerfile --build-arg AGI_RELEASE_SHA="$1" --tag "agi-relay:$1" . &&
    { [ "$2" != on ] || docker build --quiet --tag "agi-scanner:$1" services/upload-scanner; }' build "$commit" "$(setting AGI_SCANNER)"
  say "Sending it to the machine."
  builder shell --workdir / live-build bash -c 'docker image save $(docker image ls --format "{{.Repository}}:{{.Tag}}" --filter "reference=agi-*:$1") | gzip -1' save "$commit" |
    on_machine image
  remove_builder
  trap - EXIT
}

put_live() {
  need_prepared
  local commit
  commit=$(full_commit "${1:-}")
  on_machine has-images "$commit" || build_version "$commit"
  # shellcheck disable=SC2086
  git -C "$REPO" archive "$commit" $RELEASE_FILES | on_machine release "$commit"
  on_machine activate "$commit"
}

close_forward() { "${SSH[@]}" -S "$ROOT/forward" -O exit >/dev/null 2>&1 || true; }

migrate_database() {
  need_prepared
  local commit address url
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
  AGI_DATABASE_URL="$url" pnpm db:migrate -- apply --target production --confirm-production
  AGI_DATABASE_URL="$url" pnpm db:migrate -- verify
  url=""
}

# ---------------------------------------------------------------- data

move_data() {
  need_prepared
  local address variables
  say "This copies everything from Neon, compares every table, and puts the copy in place here."
  say "Neon is only read. Neon answers nothing before its monthly allowance starts again, about January 1."
  say "Turn off the scheduled jobs of the old home first, or both homes send mail and charge cards."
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
  name="agiworkforce_back_$(date -u +%Y%m%d)"
  printf '%s\n' "$variables" | on_machine hand-back "$name"
  say "In Vercel set AGI_DATABASE_URL to the same address with /$name at the end, then deploy, then move the address."
}

with_key() { saved_key | on_machine "$@"; }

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
  command -v cloudflared >/dev/null 2>&1 || fail "SSH through the tunnel needs cloudflared here. Run: brew install cloudflared"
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
  say "Removed. The backup key is still in the keychain, because it opens the backups that remain."
}

live_main() {
  local command="${1:-}"
  [ $# -eq 0 ] || shift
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
    stop | backup)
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
      confirm "This puts ${1:-the newest backup} in place of the live database." recover
      with_key recover "$@"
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
      sed -n '2,23p' "$0" | sed 's/^# \{0,1\}//'
      exit 2
      ;;
  esac
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then live_main "$@"; fi
