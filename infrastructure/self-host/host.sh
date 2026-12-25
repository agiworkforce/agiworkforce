#!/bin/bash
# Runs the product on one Linux machine, as root. `live.sh` on the Mac calls it; you never need to.
#
#   agi-host install              tools, firewall, updates, secrets and the nightly backup
#   agi-host settings             the file from live.env, on standard input
#   agi-host new-key              a key pair for backups, printed once and kept nowhere here
#   agi-host secret <name>        web, tunnel or backup-keys, on standard input
#   agi-host release <commit>     the release files, on standard input
#   agi-host image                the images, on standard input
#   agi-host activate <commit>    switch to it, check it, and go back by itself if it is not well
#   agi-host start | stop | status | logs [name]
#   agi-host remember-erasures     keeps the list of deleted accounts outside the database
#   agi-host note-access           the reason, on standard input; then open-database [write]
#   agi-host access-log            who used this machine for what
#   agi-host backup | restore-test | recover    the last two read the backup key on standard input
#   agi-host take-over | hand-back [name]       from Neon, or to it; its address on standard input
#   agi-host ledger | database-address | database-url | scheduled <name>
#   agi-host lock | unlock        close or open the SSH port; the tunnel keeps working
#   agi-host uninstall
set -euo pipefail
umask 077

ETC=${AGI_ETC:-/etc/agi-host}
OPT=${AGI_OPT:-/opt/agi-host}
VAR=${AGI_VAR:-/var/lib/agi-host}
SETTINGS="$ETC/host.env"
RELEASES="$OPT/releases"
CURRENT="$OPT/current"
WORK="$VAR/work"
DATABASE=agiworkforce
KEPT_RELEASES=3
# While this file is there the tunnel stays shut: a restored database may hold deleted people.
CLOSED="$VAR/closed"
KEEP_REPLACED_DAYS=7
POSTGRES_ID=999
NODE_ID=1000
REDIS_ID=999

say() { printf '%s\n' "$*"; }
fail() {
  printf 'Stopped: %s\n' "$*" >&2
  exit 1
}
setting() { sed -n "s/^$1=//p" "$SETTINGS" 2>/dev/null | tail -1; }
is_commit() { printf '%s' "$1" | grep -Eq '^[0-9a-f]{40}$'; }
current() { if [ -L "$CURRENT" ]; then basename "$(readlink "$CURRENT")"; fi; }
random() { openssl rand -hex 32; }

# ---------------------------------------------------------------- memory

# Memory of the machine in MB, in; the shares of web, its heap, the database and its cache, out.
share_memory() {
  local total="$1"
  if [ "$total" -lt 3500 ]; then return 1; fi
  if [ "$total" -lt 5000 ]; then
    say "1900m 1280 1000m 256MB 700MB"
  elif [ "$total" -lt 7000 ]; then
    say "2600m 1792 1400m 384MB 1GB"
  elif [ "$total" -lt 14000 ]; then
    say "4000m 3072 2000m 512MB 2GB"
  else
    say "6000m 4608 4000m 1GB 4GB"
  fi
}
machine_memory() { awk '$1 == "MemTotal:" { print int($2 / 1024) }' /proc/meminfo; }

relay_host() { setting AGI_RELAY_HOST; }
scanner_on() { [ "$(setting AGI_SCANNER)" = on ]; }

write_compose_settings() {
  local commit="$1" shares web heap database shared cache memory
  memory=$(machine_memory)
  if [ -n "$(relay_host)" ]; then memory=$((memory - 320)); fi
  if scanner_on; then memory=$((memory - 4096)); fi
  shares=$(share_memory "$memory") ||
    fail "this machine has $(machine_memory) MB of memory. The product needs 4 GB, 8 GB is comfortable, and the scanner needs 4 GB more."
  read -r web heap database shared cache <<<"$shares"
  {
    grep -E '^AGI_(PUBLIC_HOST|EXTRA_HOSTS|REGION|RELAY_HOST)=' "$SETTINGS"
    printf 'AGI_RELEASE_SHA=%s\nAGI_WEB_MEMORY=%s\nAGI_WEB_HEAP_MB=%s\n' "$commit" "$web" "$heap"
    printf 'AGI_DATABASE_MEMORY=%s\nAGI_DATABASE_SHARED_BUFFERS=%s\nAGI_DATABASE_CACHE=%s\n' \
      "$database" "$shared" "$cache"
  } >"$ETC/compose.env.part"
  mv -f "$ETC/compose.env.part" "$ETC/compose.env"
}

compose_for() {
  local commit="$1" profiles=(--profile core)
  shift
  if [ -n "$(relay_host)" ]; then profiles+=(--profile relay); fi
  if scanner_on; then profiles+=(--profile scanner); fi
  docker compose --env-file "$ETC/compose.env" "${profiles[@]}" \
    -f "$RELEASES/$commit/infrastructure/self-host/compose.yaml" "$@"
}
compose() {
  [ -n "$(current)" ] || fail "nothing is running here yet. Use update with a commit first."
  compose_for "$(current)" "$@"
}

# ---------------------------------------------------------------- settings and secrets

save_settings() {
  local host bad
  cat >"$SETTINGS.part"
  bad=$(grep -Ev '^(#.*|[A-Z_]+=[A-Za-z0-9.:/@_ -]*)?$' "$SETTINGS.part" | sed -n '1p' || true)
  if [ -n "$bad" ]; then
    rm -f "$SETTINGS.part"
    fail "the settings have a line this machine does not accept."
  fi
  mv -f "$SETTINGS.part" "$SETTINGS"
  host=$(setting AGI_PUBLIC_HOST)
  printf '%s' "$host" | grep -Eq '^[a-z0-9-]+(\.[a-z0-9-]+)+$' || fail "AGI_PUBLIC_HOST is not a host name."
}

keep_secret() { # name owner; the value on standard input
  cat >"$ETC/secrets/$1.part"
  chown "$2:$2" "$ETC/secrets/$1.part"
  chmod 400 "$ETC/secrets/$1.part"
  mv -f "$ETC/secrets/$1.part" "$ETC/secrets/$1"
}

create_secrets() {
  install -d -m 711 "$ETC" "$ETC/secrets" "$ETC/tls"
  [ -s "$ETC/secrets/admin-password" ] || random | keep_secret admin-password "$POSTGRES_ID"
  [ -s "$ETC/secrets/app-password" ] || random | keep_secret app-password "$POSTGRES_ID"
  [ -s "$ETC/secrets/erasure-key" ] || random | keep_secret erasure-key "$NODE_ID"
  if [ ! -s "$ETC/secrets/redis-password" ]; then
    random | keep_secret redis-password 0
    {
      printf 'bind 0.0.0.0\nport 6379\ndir /data\nappendonly yes\nappendfsync everysec\nsave ""\n'
      printf 'maxmemory 128mb\nmaxmemory-policy volatile-ttl\n'
      printf 'requirepass %s\n' "$(cat "$ETC/secrets/redis-password")"
    } | keep_secret redis.conf "$REDIS_ID"
  fi
  if [ ! -s "$ETC/tls/server.crt" ]; then
    local tls="$ETC/tls"
    openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -noenc -days 3650 \
      -subj '/CN=AGI database authority' -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' \
      -addext 'keyUsage=critical,keyCertSign' -keyout "$tls/ca.key" -out "$tls/ca.crt" 2>/dev/null
    openssl req -new -newkey ec -pkeyopt ec_paramgen_curve:P-256 -noenc -subj '/CN=postgres' \
      -keyout "$tls/server.key" -out "$tls/server.csr" 2>/dev/null
    printf 'subjectAltName=DNS:postgres\nextendedKeyUsage=serverAuth\n' >"$tls/server.ext"
    openssl x509 -req -in "$tls/server.csr" -CA "$tls/ca.crt" -CAkey "$tls/ca.key" -CAcreateserial \
      -days 3650 -extfile "$tls/server.ext" -out "$tls/server.crt" 2>/dev/null
    rm -f "$tls/ca.key" "$tls/ca.srl" "$tls/server.csr" "$tls/server.ext"
    chown "$POSTGRES_ID:$POSTGRES_ID" "$tls/server.key" "$tls/server.crt"
    chmod 600 "$tls/server.key"
    chmod 644 "$tls/ca.crt" "$tls/server.crt"
  fi
}

imported() { sed -n "s/^$1='\(.*\)'$/\1/p" "$ETC/web.imported.env" | tail -1; }

# One secret two services share: the one the app already had, or a new one kept here.
shared_secret() { # setting name, file name
  local value
  value=$(imported "$1")
  if [ "${#value}" -lt 32 ]; then
    [ -s "$ETC/secrets/$2" ] || random | keep_secret "$2" 0
    value=$(cat "$ETC/secrets/$2")
  fi
  printf '%s' "$value"
}

# The settings of the app and the services beside it: what came from the old platform, and the
# addresses only this machine knows.
write_web_settings() {
  [ -s "$ETC/web.imported.env" ] || fail "the app's settings are missing. Run prepare first."
  local database secret relay origins replaced
  replaced='CRON_SECRET'
  relay=$(relay_host)
  if [ -n "$relay" ]; then replaced="$replaced|SIGNALING_HTTP_URL|SIGNALING_INTERNAL_SECRET"; fi
  if scanner_on; then replaced="$replaced|UPLOAD_SCAN_WEBHOOK_URL|UPLOAD_SCAN_WEBHOOK_TOKEN|UPLOAD_SCAN_REQUIRED"; fi
  database="postgresql://agi_app:$(cat "$ETC/secrets/app-password")@postgres:5432/$DATABASE?sslmode=verify-full&sslrootcert=/etc/agi/database-ca.crt"
  secret=$(imported CRON_SECRET)
  if [ "${#secret}" -lt 32 ]; then
    [ -s "$ETC/secrets/cron-secret" ] || random | keep_secret cron-secret "$NODE_ID"
    secret=$(cat "$ETC/secrets/cron-secret")
  else
    printf '%s' "$secret" | keep_secret cron-secret "$NODE_ID"
  fi
  {
    grep -Ev "^($replaced)=" "$ETC/web.imported.env"
    printf "CRON_SECRET='%s'\nAGI_DATABASE_URL='%s'\nDATABASE_URL='%s'\n" "$secret" "$database" "$database"
    printf "AGI_KV_REDIS_URL='redis://:%s@redis:6379'\n" "$(cat "$ETC/secrets/redis-password")"
    if [ -n "$relay" ]; then
      printf "SIGNALING_HTTP_URL='https://%s'\nSIGNALING_INTERNAL_SECRET='%s'\n" "$relay" \
        "$(shared_secret SIGNALING_INTERNAL_SECRET relay-secret)"
    fi
    if scanner_on; then
      printf "UPLOAD_SCAN_WEBHOOK_URL='http://scanner:8080/scan'\nUPLOAD_SCAN_REQUIRED='true'\nUPLOAD_SCAN_WEBHOOK_TOKEN='%s'\n" \
        "$(shared_secret UPLOAD_SCAN_WEBHOOK_TOKEN scanner-token)"
    fi
  } >"$ETC/web.env.part"
  mv -f "$ETC/web.env.part" "$ETC/web.env"
  : >"$ETC/relay.env"
  if [ -n "$relay" ]; then
    origins=$(imported ALLOWED_ORIGINS)
    printf "NEON_DATABASE_URL='%s'\nSIGNALING_INTERNAL_SECRET='%s'\nSIGNALING_HTTP_URL='https://%s'\nSIGNALING_CANONICAL_URL='https://%s'\nSIGNALING_WS_URL='wss://%s/ws'\nSIGNALING_STANDING_URL='https://%s/api/pair/standing'\nALLOWED_ORIGINS='%s'\n" \
      "$database" "$(shared_secret SIGNALING_INTERNAL_SECRET relay-secret)" "$relay" "$relay" "$relay" \
      "$(setting AGI_PUBLIC_HOST)" "${origins:-https://$(setting AGI_PUBLIC_HOST)}" >"$ETC/relay.env"
  fi
  : >"$ETC/scanner.env"
  if scanner_on; then
    printf "UPLOAD_SCAN_WEBHOOK_TOKEN='%s'\n" "$(shared_secret UPLOAD_SCAN_WEBHOOK_TOKEN scanner-token)" >"$ETC/scanner.env"
  fi
}

receive_secret() {
  case "$1" in
    web)
      cat >"$ETC/web.imported.env.part"
      grep -Eqv "^[A-Za-z_][A-Za-z0-9_]*='[^']*'$" "$ETC/web.imported.env.part" &&
        fail "the app's settings are not in the form settings.mjs writes."
      grep -q '^CLERK_SECRET_KEY=' "$ETC/web.imported.env.part" ||
        fail "the app's settings have no CLERK_SECRET_KEY, so nobody could sign in."
      mv -f "$ETC/web.imported.env.part" "$ETC/web.imported.env"
      write_web_settings
      ;;
    tunnel)
      tr -d ' \r\n' | keep_secret tunnel-token 0
      grep -Eq '^[A-Za-z0-9+/=_-]{100,}$' "$ETC/secrets/tunnel-token" || {
        rm -f "$ETC/secrets/tunnel-token"
        fail "that does not look like a tunnel token."
      }
      systemctl restart agi-tunnel
      ;;
    backup-keys) keep_secret backup-keys "$NODE_ID" ;;
    *) fail "unknown secret $1" ;;
  esac
}

# ---------------------------------------------------------------- the machine

tunnel_unit() {
  cat <<'UNIT'
[Unit]
Description=The Cloudflare Tunnel, the only way in
After=network-online.target
Wants=network-online.target
ConditionPathExists=/etc/agi-host/secrets/tunnel-token
ConditionPathExists=!/var/lib/agi-host/closed
[Service]
DynamicUser=yes
LoadCredential=token:/etc/agi-host/secrets/tunnel-token
ExecStart=/usr/bin/cloudflared --no-autoupdate tunnel run --token-file ${CREDENTIALS_DIRECTORY}/token
Restart=always
RestartSec=5
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
NoNewPrivileges=yes
MemoryMax=256M
[Install]
WantedBy=multi-user.target
UNIT
}

# Containers may reach the internet, but not the machine's metadata service or a private network,
# so a request the app is tricked into making finds nothing at home and no cloud credentials.
fence() {
  cat <<'FENCE'
#!/bin/bash
set -euo pipefail
for table in iptables ip6tables; do
  $table -N DOCKER-USER 2>/dev/null || true
  $table -N AGI-FENCE 2>/dev/null || $table -F AGI-FENCE
  $table -C DOCKER-USER -i agi-out -j AGI-FENCE 2>/dev/null || $table -I DOCKER-USER -i agi-out -j AGI-FENCE
done
iptables -A AGI-FENCE -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN
iptables -A AGI-FENCE -p udp --dport 53 -j RETURN
iptables -A AGI-FENCE -p tcp --dport 53 -j RETURN
for network in 10.0.0.0/8 100.64.0.0/10 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16; do
  iptables -A AGI-FENCE -d "$network" -j DROP
done
ip6tables -A AGI-FENCE -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN
for network in fc00::/7 fe80::/10; do ip6tables -A AGI-FENCE -d "$network" -j DROP; done
FENCE
}

unit_files() {
  tunnel_unit >"$1/agi-tunnel.service"
  cat >"$1/agi-fence.service" <<UNIT
[Unit]
Description=Keeps the containers away from private networks
After=docker.service
PartOf=docker.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/bin/bash $OPT/fence.sh
[Install]
WantedBy=multi-user.target docker.service
UNIT
  cat >"$1/agi-backup.service" <<'UNIT'
[Unit]
Description=Encrypted backup that leaves this machine
After=docker.service network-online.target
[Service]
Type=oneshot
Nice=10
Environment=HOME=/root
ExecStart=/usr/local/sbin/agi-host backup
UNIT
  cat >"$1/agi-erasures.service" <<'UNIT'
[Unit]
Description=Remembers deleted accounts outside the database
After=docker.service network-online.target
[Service]
Type=oneshot
Nice=10
Environment=HOME=/root
ExecStart=/usr/local/sbin/agi-host remember-erasures
UNIT
  cat >"$1/agi-erasures.timer" <<'UNIT'
[Unit]
Description=Every ten minutes
[Timer]
OnBootSec=5min
OnUnitActiveSec=10min
[Install]
WantedBy=timers.target
UNIT
  cat >"$1/agi-backup.timer" <<'UNIT'
[Unit]
Description=Nightly backup
[Timer]
OnCalendar=*-*-* 02:35:00 UTC
Persistent=true
[Install]
WantedBy=timers.target
UNIT
}

install_machine() {
  [ "$(id -u)" = 0 ] || fail "this needs root."
  . /etc/os-release
  [ "$ID" = ubuntu ] || [ "$ID" = debian ] || fail "this is $PRETTY_NAME. Use Ubuntu 24.04."
  share_memory "$(machine_memory)" >/dev/null ||
    fail "this machine has $(machine_memory) MB of memory. The product needs 4 GB, and 8 GB is comfortable."
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  apt-get install -yq age ca-certificates curl docker.io docker-compose-v2 iptables openssl ufw unattended-upgrades
  install -d -m 755 /etc/apt/keyrings
  curl -fsSL --proto '=https' -o /etc/apt/keyrings/cloudflare.gpg https://pkg.cloudflare.com/cloudflare-main.gpg
  chmod 644 /etc/apt/keyrings/cloudflare.gpg
  printf 'deb [signed-by=/etc/apt/keyrings/cloudflare.gpg] https://pkg.cloudflare.com/cloudflared any main\n' \
    >/etc/apt/sources.list.d/cloudflared.list
  chmod 644 /etc/apt/sources.list.d/cloudflared.list
  apt-get update -q
  apt-get install -yq cloudflared

  # Security updates for the system and for cloudflared, and a restart at night when one needs it.
  cat >/etc/apt/apt.conf.d/52agi <<'APT'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
Unattended-Upgrade::Origins-Pattern { "site=pkg.cloudflare.com"; };
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:45";
APT
  chmod 644 /etc/apt/apt.conf.d/52agi

  if [ -d /etc/ssh/sshd_config.d ]; then
    printf 'PasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\nMaxAuthTries 3\n' \
      >/etc/ssh/sshd_config.d/01-agi.conf
    chmod 644 /etc/ssh/sshd_config.d/01-agi.conf
    if ! sshd -t; then
      rm -f /etc/ssh/sshd_config.d/01-agi.conf
      fail "the SSH settings were not accepted, so they were taken back."
    fi
    systemctl reload ssh 2>/dev/null || true
  fi

  if [ ! -f /etc/docker/daemon.json ]; then
    install -d -m 755 /etc/docker
    printf '{ "live-restore": true, "ipv6": false, "log-opts": { "max-size": "20m", "max-file": "5" } }\n' \
      >/etc/docker/daemon.json
    systemctl restart docker
  fi
  if [ ! -f /swapfile ] && [ "$(awk 'NR > 1' /proc/swaps | wc -l)" = 0 ]; then
    fallocate -l 2G /swapfile
    mkswap -q /swapfile
    swapon /swapfile
    printf '/swapfile none swap sw 0 0\n' >>/etc/fstab
  fi

  install -d -m 711 "$OPT" "$RELEASES" "$VAR"
  install -d -m 700 -o "$NODE_ID" -g "$NODE_ID" "$VAR/schedule"
  install -d -m 700 -o "$POSTGRES_ID" -g "$POSTGRES_ID" "$WORK"
  create_secrets
  if [ "$0" != /usr/local/sbin/agi-host ]; then install -m 755 "$0" /usr/local/sbin/agi-host; fi
  fence >"$OPT/fence.sh"
  unit_files /etc/systemd/system
  chmod 644 /etc/systemd/system/agi-*
  systemctl daemon-reload
  systemctl enable --now docker agi-fence agi-backup.timer agi-erasures.timer
  systemctl enable agi-tunnel

  ufw default deny incoming >/dev/null
  ufw default allow outgoing >/dev/null
  [ -f "$ETC/locked" ] || ufw allow 22/tcp >/dev/null
  ufw --force enable >/dev/null
  say "This machine is ready: $(machine_memory) MB of memory, $(df -Ph / | awk 'NR == 2 { print $4 }') of free disk."
  say_disk_encryption
}

say_disk_encryption() {
  if lsblk -rno TYPE 2>/dev/null | grep -x crypt > /dev/null; then
    say "Disk: encrypted by this machine."
  else
    say "Disk: not encrypted by this machine. Ask the provider whether it encrypts the disk below it."
  fi
}

lock() {
  systemctl is-active --quiet agi-tunnel || fail "the tunnel is not running, so closing SSH would lock you out."
  [ "${1:-}" = reached-through-tunnel ] || fail "live.sh proves SSH through the tunnel first; use live.sh lock."
  touch "$ETC/locked"
  ufw delete allow 22/tcp >/dev/null
  say "Closed. No port of this machine answers the internet now."
}
unlock() {
  rm -f "$ETC/locked"
  ufw allow 22/tcp >/dev/null
  say "The SSH port answers again."
}

# ---------------------------------------------------------------- releases

receive_release() {
  is_commit "$1" || fail "$1 is not a full commit."
  local target="$RELEASES/$1"
  rm -rf "$target.part"
  install -d -m 755 "$target.part"
  (umask 022 && tar -x --no-same-owner -C "$target.part" -f -)
  [ -f "$target.part/vercel.json" ] && [ -f "$target.part/infrastructure/self-host/compose.yaml" ] ||
    fail "the release files are incomplete."
  rm -rf "$target"
  mv "$target.part" "$target"
}

applied() { compose exec -T -u postgres -e PGDATABASE="$DATABASE" postgres agi-db ledger </dev/null; }

# Every migration of the release must be applied, unchanged. Newer ones in the database are fine:
# that is what a return to the previous version looks like.
check_ledger() {
  local release="$1" ledger="$2" file name wanted missing=""
  for file in "$release"/apps/web/db/neon/*.sql; do
    name=${file##*/}
    wanted="$name $(sha256sum "$file" | cut -d' ' -f1)"
    grep -qxF "$wanted" "$ledger" || missing="$missing $name"
  done
  if [ -n "$missing" ]; then
    printf 'Not applied, or changed since:%s\n' "$missing" >&2
    return 1
  fi
}

ask_gateway() { # path, host; prints the status code, the body goes to $WORK/answer
  curl -s -o "$WORK/answer" -w '%{http_code}' --max-time 40 \
    -H "Host: ${2:-$(setting AGI_PUBLIC_HOST)}" -H 'CF-Connecting-IP: 127.0.0.1' "http://127.0.0.1:8080$1" || true
}

is_well() {
  local commit="$1" code path
  code=$(ask_gateway /api/version)
  if [ "$code" != 200 ] || ! grep -q "$commit" "$WORK/answer"; then
    say "The app does not answer as version ${commit:0:9} (answer $code)."
    return 1
  fi
  for path in / /api/health; do
    code=$(ask_gateway "$path")
    if [ "$code" != 200 ]; then
      say "$path answered $code."
      return 1
    fi
  done
  if [ -n "$(relay_host)" ]; then
    code=$(ask_gateway /ready "$(relay_host)")
    if [ "$code" != 200 ]; then
      say "Remote Control's relay answered $code."
      return 1
    fi
  fi
}

bring_up() {
  write_compose_settings "$1"
  compose_for "$1" up --detach --remove-orphans --wait --wait-timeout 240 && is_well "$1"
}

has_images() {
  docker image inspect "agi-web:$1" "agi-relay:$1" >/dev/null 2>&1 || return 1
  ! scanner_on || docker image inspect "agi-scanner:$1" >/dev/null 2>&1
}

activate() {
  is_commit "$1" || fail "$1 is not a full commit."
  local commit="$1" before
  before=$(current)
  [ -d "$RELEASES/$commit" ] || fail "the files of ${commit:0:9} are not here."
  has_images "$commit" || fail "the images of ${commit:0:9} are not here."
  [ -s "$ETC/web.imported.env" ] || fail "the app's settings are missing. Run prepare first."
  write_web_settings
  if [ -n "$before" ]; then
    applied >"$WORK/ledger"
    check_ledger "$RELEASES/$commit" "$WORK/ledger" ||
      fail "the database is not ready for ${commit:0:9}. Nothing was changed; the old version still runs."
  else
    write_compose_settings "$commit"
    compose_for "$commit" up --detach --wait --wait-timeout 180 postgres redis
    ln -sfn "$RELEASES/$commit" "$CURRENT"
    applied >"$WORK/ledger" 2>/dev/null ||
      fail "the database is empty. Move it here, or restore a backup, then run update again."
    check_ledger "$RELEASES/$commit" "$WORK/ledger" || fail "the database is not ready for ${commit:0:9}."
  fi
  if bring_up "$commit"; then
    ln -sfn "$RELEASES/$commit" "$CURRENT"
    install -m 755 "$RELEASES/$commit/infrastructure/self-host/host.sh" /usr/local/sbin/agi-host
    forget_old_releases
    finish_erasures
    say "Version ${commit:0:9} is live and well."
    return 0
  fi
  compose_for "$commit" logs --tail 40 web >&2 || true
  if [ -z "$before" ] || [ "$before" = "$commit" ]; then
    fail "version ${commit:0:9} is not well, and there is no earlier version here to go back to."
  fi
  say "Going back to ${before:0:9}."
  bring_up "$before" || fail "the earlier version ${before:0:9} is not well either. Run: live.sh logs"
  ln -sfn "$RELEASES/$before" "$CURRENT"
  fail "version ${commit:0:9} was not well, so ${before:0:9} runs again."
}

forget_old_releases() {
  local commit kept=0
  # shellcheck disable=SC2045
  for commit in $(ls -t "$RELEASES"); do
    kept=$((kept + 1))
    [ "$kept" -gt "$KEPT_RELEASES" ] && [ "$commit" != "$(current)" ] || continue
    rm -rf "${RELEASES:?}/$commit"
    docker image rm "agi-web:$commit" "agi-relay:$commit" "agi-scanner:$commit" >/dev/null 2>&1 || true
  done
  docker image prune --force >/dev/null 2>&1 || true
}

# ---------------------------------------------------------------- data

agi_db() { compose exec -T -u postgres "${@}"; }
postgres_image() { compose config --format json | grep -o 'pgvector/pgvector:[^"]*' | sed -n '1p'; }

# A database elsewhere: the internet is only open to a container that lives for this one job.
agi_db_elsewhere() { # variables file, then the agi-db arguments
  local variables="$1"
  shift
  docker run --rm --interactive --network agi_out --user postgres \
    --volume "$WORK:/work" --volume "$variables:/run/agi/elsewhere:ro" \
    --volume "$(readlink "$CURRENT")/infrastructure/self-host/db.sh:/usr/local/bin/agi-db:ro" \
    --entrypoint /bin/bash "$(postgres_image)" \
    -c 'set -a; . /run/agi/elsewhere; set +a; exec agi-db "$@"' agi-db "$@"
}

node_image() { compose config --format json | grep -o 'node:[^"]*@sha256:[^"]*' | sed -n '1p'; }

prune_workflows() {
  docker volume inspect agi-workflows >/dev/null 2>&1 || return 0
  docker run --rm --user "$NODE_ID:$NODE_ID" --memory 512m --network none \
    --volume agi-workflows:/workflows --volume "$(readlink "$CURRENT"):/release:ro" \
    "$(node_image)" node /release/infrastructure/self-host/prune-workflows.mjs /workflows
}

in_node() { # script, then its arguments
  [ -s "$ETC/secrets/backup-keys" ] || fail "no backup store is set up. Run prepare first."
  local script="$1"
  shift
  install -d -m 700 -o "$NODE_ID" -g "$NODE_ID" "$VAR/outbox"
  docker run --rm --interactive --user "$NODE_ID:$NODE_ID" --memory 1g --network agi_out \
    --env-file "$SETTINGS" --env AGI_BACKUP_KEYS_FILE=/run/agi/keys \
    --volume "$ETC/secrets/backup-keys:/run/agi/keys:ro" --volume "$VAR/outbox:/outbox" \
    --env AGI_ERASURE_KEY_FILE=/run/agi/erasure-key --volume "$ETC/secrets/erasure-key:/run/agi/erasure-key:ro" \
    --volume "$(readlink "$CURRENT"):/release:ro" \
    "$(node_image)" node "/release/infrastructure/self-host/$script" "$@"
}
store() { in_node backup-store.mjs "$@" </dev/null; }

# Whose account is gone is written down outside the database every ten minutes, by keyed hash, so a
# restore on this machine or another can delete those people again.
remember_erasures() {
  local lines
  lines=$(agi_db -e PGDATABASE="$DATABASE" postgres agi-db erased </dev/null)
  printf '%s\n' "$lines" | in_node erasures.mjs save
  date -u +%s >"$VAR/last-erasures"
}

# In the restored database, before anybody can reach it: marks everybody on the list again.
mark_erased() {
  local accounts again
  accounts=$(agi_db -e PGDATABASE="$1" postgres agi-db accounts </dev/null)
  again=$(printf '%s\n' "$accounts" | in_node erasures.mjs match "$2")
  if [ -z "$again" ]; then
    say "Nobody in this copy has deleted their account or workspace since."
    return 0
  fi
  say "Marked to be deleted again: $(printf '%s\n' "$again" | agi_db -e PGDATABASE="$1" postgres agi-db erase-again)."
}

shut() {
  touch "$CLOSED"
  systemctl stop agi-tunnel
}

# The app deletes them as it deletes anybody, with nobody else let in. Only then the tunnel opens.
finish_erasures() {
  [ -f "$CLOSED" ] || return 0
  local left tries=0
  while :; do
    left=$(agi_db -e PGDATABASE="$DATABASE" postgres agi-db still-there </dev/null)
    [ "$left" != 0 ] || break
    tries=$((tries + 1))
    [ "$tries" -le "${AGI_ERASE_TRIES:-90}" ] ||
      fail "$left deleted accounts or workspaces still have data, so the product stays shut. Look with: live.sh logs web, then: live.sh start"
    [ "$tries" -gt 1 ] || say "Shut to everybody while $left accounts or workspaces are deleted again."
    scheduled purge-deleted-accounts >/dev/null || true
    scheduled purge-deleted-organizations >/dev/null || true
    scheduled drain-background-jobs >/dev/null || true
    sleep "${AGI_ERASE_PAUSE:-10}"
  done
  rm -f "$CLOSED"
  systemctl start agi-tunnel
  say "Everything deleted since that backup is deleted again. The product is open."
}

# Copies a restore put aside hold people who may be gone from the live database.
drop_replaced() {
  local name day today replaced_at kept_seconds
  today=$(date -u +%s)
  agi_db postgres psql -X -q -At -c "SELECT datname FROM pg_database WHERE datname LIKE '${DATABASE}_before_%'" </dev/null |
    while IFS= read -r name; do
      day=${name##*_before_}
      replaced_at=$(date -u -d "${day:0:8}" +%s)
      kept_seconds=$((today - replaced_at))
      [ $((kept_seconds / 86400)) -ge "$KEEP_REPLACED_DAYS" ] || continue
      agi_db postgres psql -X -q -c "DROP DATABASE \"$name\"" </dev/null
      say "Removed $name, which a restore had replaced."
    done
}

# ---------------------------------------------------------------- who looked

record() { printf '%s %s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${SUDO_USER:-root}" "$*" >>"$VAR/access.log"; }

note_access() {
  local reason
  IFS= read -r reason || true
  [ "${#reason}" -ge 10 ] || fail "write down why, in a sentence."
  record "reason: $(printf '%s' "$reason" | tr -cd '[:print:]' | cut -c1-300)"
  touch "$VAR/access-noted"
}

open_database() {
  local options="-c log_statement=all -c application_name=opened-by-hand"
  [ -n "$(find "$VAR/access-noted" -mmin -5 2>/dev/null)" ] || fail "live.sh asks for the reason first; use live.sh open-database."
  rm -f "$VAR/access-noted"
  if [ "${1:-}" != write ]; then options="$options -c default_transaction_read_only=on"; fi
  compose exec -u postgres -e PGDATABASE="$DATABASE" -e PGOPTIONS="$options" postgres psql
}

clean_work() { rm -rf "${WORK:?}"/* "$VAR/outbox"; }
fresh_work() {
  clean_work
  install -d -m 700 -o "$NODE_ID" -g "$NODE_ID" "$VAR/outbox"
}
drop_check() { agi_db postgres psql -q -c 'DROP DATABASE IF EXISTS agi_restore_check' >/dev/null 2>&1 || true; }

backup() {
  local recipient bundle address outcome=0
  recipient=$(setting AGI_BACKUP_RECIPIENT)
  printf '%s' "$recipient" | grep -Eq '^age1[a-z0-9]+$' || fail "no backup key is set up. Run prepare first."
  exec 9>"$VAR/backup.lock"
  flock -n 9 || fail "a backup is running already."
  trap 'drop_check; clean_work' EXIT
  fresh_work
  drop_check
  prune_workflows
  drop_replaced
  remember_erasures || say "Deleted accounts could not be written down. The backup goes on without."
  date -u +%Y-%m-%dT%H:%M:%SZ >"$WORK/made"
  agi_db -e PGDATABASE="$DATABASE" postgres agi-db dump /work/database.dump </dev/null
  # Restored on this machine before it leaves, so a backup that cannot be restored is never sent.
  agi_db postgres agi-db restore /work/database.dump agi_restore_check </dev/null
  bundle="$VAR/outbox/bundle.age"
  cp "$ETC/web.imported.env" "$SETTINGS" "$ETC/secrets/erasure-key" "$WORK/"
  cp "$VAR/access.log" "$WORK/" 2>/dev/null || : >"$WORK/access.log"
  printf '%s\n' "$(current)" >"$WORK/release"
  # The volume appears with the first start of the app.
  if docker volume inspect agi-workflows >/dev/null 2>&1; then
    tar -C "$(docker volume inspect -f '{{.Mountpoint}}' agi-workflows)" -cf "$WORK/workflows.tar" .
  else
    tar -cf "$WORK/workflows.tar" --files-from /dev/null
  fi
  tar -C "$WORK" -cf - database.dump database.dump.manifest workflows.tar web.imported.env host.env release made erasure-key access.log |
    age --encrypt --recipient "$recipient" --output "$bundle"
  chown "$NODE_ID:$NODE_ID" "$bundle"
  store put /outbox/bundle.age || outcome=$?
  # 3 says: it is stored, but no old copy is deleted until a person has looked.
  [ "$outcome" -eq 0 ] || [ "$outcome" -eq 3 ] || fail "the backup did not reach the store."
  date -u +%s >"$VAR/last-backup"
  if [ "$outcome" -eq 3 ]; then
    say "The monitor is not told that all is well, so that somebody comes and looks."
    return 0
  fi
  address=$(setting AGI_BACKUP_HEARTBEAT_URL)
  [ -z "$address" ] || curl -fsS --max-time 20 -o /dev/null "$address" || true
}

# Reads the private half of the key on standard input. It is never written to this machine.
fetch_backup() {
  local identity
  IFS= read -r identity
  printf '%s' "$identity" | grep -Eq '^AGE-SECRET-KEY-1[A-Z0-9]+$' || fail "that is not the backup key."
  store get /outbox/bundle.age "$@"
  age --decrypt --identity <(printf '%s\n' "$identity") "$VAR/outbox/bundle.age" |
    tar -x --no-same-owner -C "$WORK" -f -
  chown -R "$POSTGRES_ID:$POSTGRES_ID" "$WORK"
}

restore_test() {
  trap 'drop_check; clean_work' EXIT
  fresh_work
  drop_check
  fetch_backup "$@"
  agi_db postgres agi-db restore /work/database.dump agi_restore_check </dev/null
  say "The newest backup came back from the store, opened with your key and restored."
}

# Puts a restored database in place of the live one. The old one stays under another name for a week,
# or goes at once when it still exists elsewhere.
adopt() {
  local name="$1" old="$2" kept
  kept="${DATABASE}_before_$(date -u +%Y%m%d%H%M%S)"
  compose stop web scheduler
  agi_db postgres psql -q -v ON_ERROR_STOP=1 <<SQL
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('$DATABASE', '$name') AND pid <> pg_backend_pid() \g /dev/null
ALTER DATABASE $DATABASE RENAME TO $kept;
ALTER DATABASE $name RENAME TO $DATABASE;
SQL
  if [ "$old" = drop ]; then
    agi_db postgres psql -q -c "DROP DATABASE $kept" </dev/null
  else say "The replaced database is kept as $kept for $KEEP_REPLACED_DAYS days and then removed."; fi
}

take_over() {
  trap 'rm -f "$VAR/elsewhere"; clean_work' EXIT
  fresh_work
  cat >"$VAR/elsewhere"
  chown "$POSTGRES_ID" "$VAR/elsewhere"
  say "Copying the database. The source is only read."
  agi_db_elsewhere "$VAR/elsewhere" dump /work/database.dump </dev/null
  agi_db postgres psql -q -c 'DROP DATABASE IF EXISTS agi_incoming'
  agi_db postgres agi-db restore /work/database.dump agi_incoming </dev/null
  adopt agi_incoming drop
}

hand_back() {
  local name="${1:-agiworkforce_back}"
  trap 'rm -f "$VAR/elsewhere"; clean_work' EXIT
  fresh_work
  { cat && printf "AGI_DB_OWNER=\$PGUSER\n"; } >"$VAR/elsewhere"
  chown "$POSTGRES_ID" "$VAR/elsewhere"
  compose stop web scheduler
  agi_db -e PGDATABASE="$DATABASE" postgres agi-db dump /work/database.dump </dev/null
  agi_db_elsewhere "$VAR/elsewhere" restore /work/database.dump "$name" </dev/null
  say "The data is there as $name, and the app here is stopped so nothing new is written."
}

recover() {
  trap clean_work EXIT
  # What the machine still knows about deleted accounts, when it is this one that is being repaired.
  remember_erasures 2>/dev/null || say "The list of deleted accounts could not be refreshed; the one in the store is used."
  fresh_work
  fetch_backup "$@"
  agi_db postgres psql -q -c 'DROP DATABASE IF EXISTS agi_incoming'
  agi_db postgres agi-db restore /work/database.dump agi_incoming </dev/null
  keep_secret erasure-key "$NODE_ID" <"$WORK/erasure-key"
  mark_erased agi_incoming "$(cat "$WORK/made")"
  install -m 600 -o root -g root "$WORK/web.imported.env" "$ETC/web.imported.env"
  write_web_settings
  shut
  adopt agi_incoming keep
  if docker volume inspect agi-workflows >/dev/null 2>&1; then
    tar -x -C "$(docker volume inspect -f '{{.Mountpoint}}' agi-workflows)" -f "$WORK/workflows.tar"
  fi
  say "Restored, and shut to everybody. Now run: live.sh update with the commit. It deletes again whoever"
  say "deleted their account since this copy, and only then opens the product."
}

# ---------------------------------------------------------------- looking

show_status() {
  local age line now backed_up_at
  if [ -z "$(current)" ]; then
    say "Nothing runs here yet."
    return 0
  fi
  if is_well "$(current)"; then say "The product: well, version $(current | cut -c1-9)"; else say "The product: NOT well"; fi
  compose ps --format '  {{.Service}}: {{.Status}}' 2>/dev/null
  if systemctl is-active --quiet agi-tunnel; then say "Tunnel: on"; else say "Tunnel: OFF, nobody can reach the product"; fi
  if [ -f "$VAR/last-backup" ]; then
    now=$(date +%s)
    backed_up_at=$(cat "$VAR/last-backup")
    age=$((now - backed_up_at))
    age=$((age / 3600))
    line="Last backup: $age hours ago"
    [ "$age" -le 30 ] || line="$line. That is too long; look with: live.sh logs backup"
    say "$line"
  else
    say "Last backup: never"
  fi
  if [ -f "$CLOSED" ]; then say "SHUT: a restore is not finished. Run: live.sh start"; fi
  if [ $(($(date +%s) - $(cat "$VAR/last-erasures" 2>/dev/null || echo 0))) -gt 7200 ]; then
    say "Deleted accounts: not written down in the last two hours, so a restore could bring somebody back."
  fi
  if [ -s "$ETC/secrets/backup-keys" ]; then
    store check 2>/dev/null || say "Oldest backup: the store did not answer"
  fi
  say "Memory: $(free -m | awk '$1 == "Mem:" { print $3 " of " $2 " MB used" }'). Disk: $(df -Ph / | awk 'NR == 2 { print $5 " used, " $4 " free" }')."
  if [ -f "$ETC/locked" ]; then say "SSH port: closed"; else say "SSH port: open, close it with: live.sh lock"; fi
  if [ -f /var/run/reboot-required ]; then say "A security update restarts this machine at 04:45 UTC."; fi
}

show_logs() { # name, and `full` for everything that is still kept
  local lines=150
  if [ "${2:-}" = full ]; then lines=all; fi
  case "${1:-web}" in
    backup | tunnel) journalctl --no-pager -n "$lines" -u "agi-$1" ;;
    web | gateway | scheduler | relay | scanner | postgres | redis) compose logs --no-color --timestamps --tail "$lines" "${1:-web}" ;;
    *) fail "there is no log called $1. Use web, gateway, scheduler, relay, scanner, postgres, redis, tunnel or backup." ;;
  esac
}

scheduled() {
  printf '%s' "$1" | grep -Eq '^[a-z0-9-]+$' || fail "$1 is not the name of a scheduled job."
  compose exec -T scheduler node -e '
    const { readFileSync } = require("node:fs");
    const secret = readFileSync(process.env.AGI_CRON_SECRET_FILE, "utf8").trim();
    fetch(process.env.AGI_SCHEDULER_TARGET + "/api/cron/" + process.argv[1], { headers: { authorization: "Bearer " + secret } })
      .then(async (answer) => { console.log(answer.status, await answer.text()); process.exit(answer.ok ? 0 : 1); });
  ' "$1"
}

uninstall_machine() {
  [ "${1:-}" = remove-everything ] || fail "live.sh asks you first; use live.sh uninstall."
  if [ -n "$(current)" ]; then compose down --volumes --timeout 60 || true; fi
  systemctl disable --now agi-tunnel agi-fence agi-backup.timer agi-erasures.timer 2>/dev/null || true
  rm -f /etc/systemd/system/agi-* /etc/apt/apt.conf.d/52agi
  systemctl daemon-reload
  docker image ls -q 'agi-*' 2>/dev/null | xargs -r docker image rm --force >/dev/null 2>&1 || true
  rm -rf "$ETC" "$OPT" "$VAR" /usr/local/sbin/agi-host
  say "Removed: the product, its database, its secrets and its files. The backups in R2 are still there."
}

main() {
  local command="${1:-}" secret
  [ $# -eq 0 ] || shift
  case "$command" in
    '' | status | list-backups | remember-erasures | ledger | has-images | install | uninstall) ;;
    *) if [ -d "$VAR" ]; then record "$command" "$@"; fi ;;
  esac
  case "$command" in
    install) install_machine ;;
    settings) save_settings ;;
    new-key)
      secret=$(age-keygen 2>/dev/null | grep '^AGE-SECRET-KEY-1')
      printf '%s\n' "$secret"
      printf '%s\n' "$secret" | age-keygen -y
      ;;
    secret) receive_secret "${1:-}" ;;
    release) receive_release "${1:-}" ;;
    image) docker image load --quiet ;;
    has-images) has_images "${1:-}" ;;
    activate) activate "${1:-}" ;;
    start)
      bring_up "$(current)" || fail "it is not well. Look with: live.sh logs"
      finish_erasures
      say "Started, and it is well."
      ;;
    remember-erasures) remember_erasures ;;
    note-access) note_access ;;
    open-database) open_database "$@" ;;
    access-log) cat "$VAR/access.log" ;;
    stop) compose stop && say "Stopped. The data stays, and it does not start again by itself until you say start." ;;
    status) show_status ;;
    logs) show_logs "$@" ;;
    backup) backup ;;
    restore-test) restore_test "$@" ;;
    recover) recover "$@" ;;
    list-backups) store list ;;
    accept-small-backup) store accept ;;
    take-over) take_over ;;
    hand-back) hand_back "$@" ;;
    ledger) applied ;;
    database-address) docker inspect -f '{{(index .NetworkSettings.Networks "agi_inner").IPAddress}}' agi-postgres-1 ;;
    database-url) printf 'postgresql://agi_app:%s@127.0.0.1:5432/%s\n' "$(cat "$ETC/secrets/app-password")" "$DATABASE" ;;
    scheduled) scheduled "${1:-}" ;;
    lock) lock "$@" ;;
    unlock) unlock ;;
    uninstall) uninstall_machine "$@" ;;
    *)
      sed -n '2,21p' "$0" | sed 's/^# \{0,1\}//'
      exit 2
      ;;
  esac
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then main "$@"; fi
