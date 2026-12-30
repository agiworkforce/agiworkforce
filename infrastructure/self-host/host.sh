#!/bin/bash
# Runs the product on one Linux machine, as root. `live.sh` on the Mac calls it; you never need to.
#
#   agi-host install [mac]        tools, firewall, updates, secrets and the nightly backup
#   agi-host settings             the file from live.env, on standard input
#   agi-host new-key              a key pair for backups, printed once and kept nowhere here
#   agi-host key-recipient        the public half of the backup key on standard input
#   agi-host secret <name>        web, setting, tunnel or backup-keys, on standard input
#   agi-host setting-names        the names of the app's settings, never a value
#   agi-host apply-settings       runs the live version again with them; the earlier ones return if it is not well
#   agi-host release <commit>     the release files, on standard input
#   agi-host image                the images, on standard input
#   agi-host activate <commit>    switch to it, check it, and go back by itself if it is not well
#   agi-host start | stop | status | logs [name]
#   agi-host quiet                visitors and scheduled jobs out, for the last backup of a move
#   agi-host start-jobs           this is the live home: its scheduled jobs run from now on
#   agi-host newer-settings       the app's settings a restore replaced, back again
#   agi-host remember-erasures     keeps the list of deleted accounts outside the database
#   agi-host note-access           the reason, on standard input; then open-database [write]
#   agi-host access-log            who used this machine for what
#   agi-host backup | restore-test | recover    the last two read the backup key on standard input
#   agi-host check-data            says whether a table is damaged, and makes the search indexes anew
#   agi-host watch                 each minute: an app that answers nobody, and a disk that fills up
#   agi-host units                 the services, timers and firewall rules of this version
#   agi-host settings-from-backup   the backup key, an empty line and the encrypted copy, on standard input
#   agi-host take-over | hand-back [name]       from Neon, or to it; its address on standard input
#   agi-host ledger | database-address | database-url | scheduled <name>
#   agi-host lock | unlock        close or open the SSH port; the tunnel keeps working
#   agi-host uninstall
set -euo pipefail
umask 077

ETC=${AGI_ETC:-/etc/agi-host}
OPT=${AGI_OPT:-/opt/agi-host}
VAR=${AGI_VAR:-/var/lib/agi-host}
SELF=${AGI_OPT:+$AGI_OPT/agi-host}
SELF=${SELF:-/usr/local/sbin/agi-host}
# Tests give a folder of their own, and their services with it.
UNITS=${AGI_ETC:+$AGI_ETC/units}
UNITS=${UNITS:-/etc/systemd/system}
SETTINGS="$ETC/host.env"
RELEASES="$OPT/releases"
CURRENT="$OPT/current"
WORK="$VAR/work"
DATABASE=agiworkforce
KEPT_RELEASES=3
# While this file is there the tunnel stays shut: a restored database may hold deleted people.
# It says when that backup was made.
CLOSED="$VAR/closed"
# While this file is there the scheduler calls the scheduled jobs; a restore puts it aside.
JOBS_ON="$VAR/schedule/on"
JOBS_PAUSED="$VAR/jobs-paused"
# The checksum of the app's settings a restore put here, until that restore is finished.
RESTORED_SETTINGS="$VAR/restored-settings"
# The app's settings from before a change, until a version was well with the new ones.
EARLIER_SETTINGS="$ETC/web.imported.env.previous"
# Written once a version ran well here. Before that there are no settings worth going back to.
WAS_WELL="$VAR/was-well"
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
    printf 'AGI_CRON_SECRET_MARK=%s\n' "$(sha256sum <"$ETC/secrets/cron-secret" | cut -c1-16)"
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
  try_alarm backup "$(setting AGI_BACKUP_HEARTBEAT_URL)" "for backups"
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
# addresses only this machine knows. While a restore is open no card is charged: work that goes on
# would see a balance from before the last automatic purchase.
write_web_settings() { # `paid` once the payments since the backup are applied
  [ -s "$ETC/web.imported.env" ] || fail "the app's settings are missing. Run prepare first."
  local database secret relay origins replaced hold="" address
  replaced='CRON_SECRET'
  if [ -f "$CLOSED" ] && [ "${1:-}" != paid ]; then
    hold=on
    replaced="$replaced|STRIPE_CHECKOUT_ENABLED"
  fi
  relay=$(relay_host)
  if [ -n "$relay" ]; then replaced="$replaced|SIGNALING_HTTP_URL|SIGNALING_INTERNAL_SECRET"; fi
  if scanner_on; then replaced="$replaced|UPLOAD_SCAN_WEBHOOK_URL|UPLOAD_SCAN_WEBHOOK_TOKEN|UPLOAD_SCAN_REQUIRED"; fi
  address="postgres:5432/$DATABASE?sslmode=verify-full&sslrootcert=/etc/agi/database-ca.crt"
  database="postgresql://agi_app:$(cat "$ETC/secrets/app-password")@$address"
  secret=$(imported CRON_SECRET)
  if [ "${#secret}" -lt 32 ]; then
    [ -s "$ETC/secrets/cron-secret" ] || random | keep_secret cron-secret "$NODE_ID"
    secret=$(cat "$ETC/secrets/cron-secret")
  else
    printf '%s' "$secret" | keep_secret cron-secret "$NODE_ID"
  fi
  {
    grep -Ev "^($replaced)=" "$ETC/web.imported.env"
    [ -z "$hold" ] || printf "STRIPE_CHECKOUT_ENABLED='false'\n"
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
    [ -s "$ETC/secrets/relay-password" ] || random | keep_secret relay-password 0
    database="postgresql://agi_relay:$(cat "$ETC/secrets/relay-password")@$address"
    printf "NEON_DATABASE_URL='%s'\nSIGNALING_INTERNAL_SECRET='%s'\nSIGNALING_HTTP_URL='https://%s'\nSIGNALING_CANONICAL_URL='https://%s'\nSIGNALING_WS_URL='wss://%s/ws'\nSIGNALING_STANDING_URL='https://%s/api/pair/standing'\nALLOWED_ORIGINS='%s'\n" \
      "$database" "$(shared_secret SIGNALING_INTERNAL_SECRET relay-secret)" "$relay" "$relay" "$relay" \
      "$(setting AGI_PUBLIC_HOST)" "${origins:-https://$(setting AGI_PUBLIC_HOST)}" >"$ETC/relay.env"
  fi
  : >"$ETC/scanner.env"
  if scanner_on; then
    printf "UPLOAD_SCAN_WEBHOOK_TOKEN='%s'\n" "$(shared_secret UPLOAD_SCAN_WEBHOOK_TOKEN scanner-token)" >"$ETC/scanner.env"
  fi
}

# The relay talks to the internet, so its login reaches its own table and no other. BYPASSRLS, because
# that table refuses every role it governs (apps/web/db/neon/0354_signaling_sessions.sql).
relay_login() { # its password
  cat <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'agi_relay') THEN CREATE ROLE agi_relay; END IF;
END \$\$;
ALTER ROLE agi_relay LOGIN BYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE CONNECTION LIMIT 15 PASSWORD '$1';
GRANT USAGE ON SCHEMA public TO agi_relay;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.signaling_sessions TO agi_relay;
SQL
}

take_settings() { # what arrived, checked, in place of the ones here
  if grep -Ev "^[A-Za-z_][A-Za-z0-9_]*='[^']*'$" "$ETC/web.imported.env.part" >/dev/null; then
    fail "the app's settings are not in the form settings.mjs writes."
  fi
  grep -q '^CLERK_SECRET_KEY=' "$ETC/web.imported.env.part" ||
    fail "the app's settings have no CLERK_SECRET_KEY, so nobody could sign in."
  # After several changes in a row, the ones the app last ran well with.
  if [ -f "$WAS_WELL" ] && [ -s "$ETC/web.imported.env" ] && [ ! -f "$EARLIER_SETTINGS" ]; then
    cp "$ETC/web.imported.env" "$EARLIER_SETTINGS"
  fi
  mv -f "$ETC/web.imported.env.part" "$ETC/web.imported.env"
  write_web_settings
  try_alarm product "$(imported AGI_UPTIME_HEARTBEAT_URL)" "for the product"
}

setting_names() { sed 's/=.*//' "$ETC/web.imported.env" 2>/dev/null | LC_ALL=C sort || true; }

receive_secret() {
  local line
  case "$1" in
    web)
      cat >"$ETC/web.imported.env.part"
      take_settings
      ;;
    setting)
      [ -s "$ETC/web.imported.env" ] || fail "the app's settings are missing. Run prepare first."
      IFS= read -r line || true
      {
        grep -v "^${line%%=*}=" "$ETC/web.imported.env" || true
        [ "$line" = "${line%%=*}=''" ] || printf '%s\n' "$line"
      } >"$ETC/web.imported.env.part"
      take_settings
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
# Its routes are written at Cloudflare. Whoever gets in there finds the gateway, not the home behind
# this machine, and no container beside the gateway.
IPAddressAllow=127.0.0.0/8 ::1/128
IPAddressDeny=10.0.0.0/8 100.64.0.0/10 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16 fc00::/7 fe80::/10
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
names=${1:-/run/systemd/resolve/resolv.conf}
[ -r "$names" ] || names=/etc/resolv.conf
# Every way out in compose.yaml is a bridge whose name begins with agi-.
for table in iptables ip6tables; do
  $table -N DOCKER-USER 2>/dev/null || true
  $table -N AGI-FENCE 2>/dev/null || $table -F AGI-FENCE
  $table -C DOCKER-USER -i agi-+ -j AGI-FENCE 2>/dev/null || $table -I DOCKER-USER -i agi-+ -j AGI-FENCE
  for bridge in agi-+ br-+ docker0; do
    $table -C INPUT -i "$bridge" -p tcp --dport 22 -j DROP 2>/dev/null ||
      $table -I INPUT -i "$bridge" -p tcp --dport 22 -j DROP
  done
done
iptables -A AGI-FENCE -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN
# On a Mac the name server is in a private network too.
for server in $(awk '$1 == "nameserver" && $2 ~ /^[0-9.]+$/ { print $2 }' "$names"); do
  for protocol in udp tcp; do iptables -A AGI-FENCE -d "$server" -p "$protocol" --dport 53 -j RETURN; done
done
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
StartLimitIntervalSec=12h
StartLimitBurst=4
[Service]
Type=oneshot
Restart=on-failure
RestartSec=20min
TimeoutStartSec=2h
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
TimeoutStartSec=9min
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
  cat >"$1/agi-watch.service" <<'UNIT'
[Unit]
Description=Looks for an app that answers nobody and a disk that fills up
After=docker.service
[Service]
Type=oneshot
TimeoutStartSec=3min
ExecStart=/usr/local/sbin/agi-host watch
UNIT
  cat >"$1/agi-watch.timer" <<'UNIT'
[Unit]
Description=Every minute
[Timer]
OnBootSec=5min
OnUnitActiveSec=1min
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

# An update brings these too. The tunnel is only restarted when its own file changed.
install_units() {
  local tunnel wall
  tunnel=$(cat "$UNITS/agi-tunnel.service" 2>/dev/null || true)
  wall=$(cat "$OPT/fence.sh" 2>/dev/null || true)
  mkdir -p "$UNITS"
  fence >"$OPT/fence.sh"
  unit_files "$UNITS"
  chmod 644 "$UNITS"/agi-*
  systemctl daemon-reload
  systemctl enable --now docker agi-fence agi-backup.timer agi-erasures.timer agi-watch.timer
  systemctl enable agi-tunnel
  [ "$wall" = "$(fence)" ] || systemctl restart agi-fence
  [ "$tunnel" = "$(tunnel_unit)" ] || systemctl try-restart agi-tunnel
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

  # Security updates for the system and for cloudflared, and a restart when one needs it: at 09:45
  # UTC it is early morning in the whole United States.
  timedatectl set-timezone UTC
  cat >/etc/apt/apt.conf.d/52agi <<'APT'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
Unattended-Upgrade::Origins-Pattern { "site=pkg.cloudflare.com"; };
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "09:45";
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
  if [ "$0" != "$SELF" ]; then take_script "$0"; fi
  install_units

  ufw default deny incoming >/dev/null
  ufw default allow outgoing >/dev/null
  [ -f "$ETC/locked" ] || ufw allow 22/tcp >/dev/null
  ufw --force enable >/dev/null
  say "This machine is ready: $(machine_memory) MB of memory, $(df -Ph / | awk 'NR == 2 { print $4 }') of free disk."
  say_disk_encryption "${1:-}"
}

say_disk_encryption() { # `mac` for a virtual machine whose disk is a file on the Mac's own
  if [ "${1:-}" = mac ]; then
    say "Disk: encrypted by the Mac, with FileVault."
  elif lsblk -rno TYPE 2>/dev/null | grep -x crypt > /dev/null; then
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

# What was written in the last half minute is empty after a power cut. This script came back like that,
# and then every command and the nightly backup did nothing and called it done.
take_script() {
  install -m 755 "$1" "$SELF.part"
  sync
  mv -f "$SELF.part" "$SELF"
}

receive_release() {
  is_commit "$1" || fail "$1 is not a full commit."
  local target="$RELEASES/$1"
  rm -rf "$target.part"
  install -d -m 755 "$target.part"
  (umask 022 && tar -x --no-same-owner -C "$target.part" -f -)
  [ -f "$target.part/vercel.json" ] && [ -f "$target.part/infrastructure/self-host/compose.yaml" ] ||
    fail "the release files are incomplete."
  rm -rf "$target"
  sync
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

web_runs() { compose ps --status running --services 2>/dev/null </dev/null | grep -x web >/dev/null; }

need_migrations() { # commit
  local now="Nothing was changed; the old version still runs."
  web_runs || now="The app does not run now."
  if ! applied >"$VAR/ledger" 2>"$VAR/ledger.error"; then
    if grep -q 'schema_migrations" does not exist' "$VAR/ledger.error"; then
      fail "the database is empty. Move it here, or restore a backup, then run update again."
    fi
    cat "$VAR/ledger.error" >&2
    fail "the database did not say which migrations it has. $now"
  fi
  check_ledger "$RELEASES/$1" "$VAR/ledger" ||
    fail "the database is not ready for ${1:0:9}. $now Run: live.sh migrate $1, then update again."
}

ask_gateway() { # path, host; prints the status code, the body goes to $VAR/answer
  curl -s -o "$VAR/answer" -w '%{http_code}' --max-time 40 \
    -H "Host: ${2:-$(setting AGI_PUBLIC_HOST)}" -H 'CF-Connecting-IP: 127.0.0.1' "http://127.0.0.1:8080$1" || true
}

is_well() {
  local commit="$1" code path
  code=$(ask_gateway /api/version)
  if [ "$code" != 200 ] || ! grep -q "$commit" "$VAR/answer"; then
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

# A program that keeps falling over is started again by Docker while Compose replaces it, and then the
# new one cannot take its name. These hold no data of their own.
clear_unwell() {
  local service id
  for service in web relay scanner; do
    for id in $(docker ps --all --quiet --filter label=com.docker.compose.project=agi \
      --filter "label=com.docker.compose.service=$service"); do
      [ "$(docker inspect -f '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{end}}' "$id")" = "running healthy" ] ||
        docker rm --force "$id" >/dev/null
    done
  done
}

bring_up() {
  write_compose_settings "$1"
  clear_unwell
  if [ -n "$(relay_host)" ]; then
    compose_for "$1" up --detach --wait --wait-timeout 180 postgres || return 1
    relay_login "$(cat "$ETC/secrets/relay-password")" |
      compose_for "$1" exec -T -u postgres postgres psql -X -q -v ON_ERROR_STOP=1 -d "$DATABASE" || return 1
  fi
  compose_for "$1" up --detach --remove-orphans --wait --wait-timeout 240 && is_well "$1" || return 1
  rm -f "$EARLIER_SETTINGS"
  : >"$WAS_WELL"
}

has_images() { # commit, and the checksum of the public settings the images must be built with
  docker image inspect "agi-web:$1" "agi-relay:$1" >/dev/null 2>&1 || return 1
  if [ -n "${2:-}" ] && [ "$(docker image inspect -f '{{index .Config.Labels "agi.public-settings"}}' "agi-web:$1")" != "$2" ]; then
    say "The public settings changed since ${1:0:9} was built here, so it is built again."
    return 1
  fi
  ! scanner_on || docker image inspect "agi-scanner:$1" >/dev/null 2>&1
}

activate() {
  is_commit "$1" || fail "$1 is not a full commit."
  local commit="$1" before unwell
  before=$(current)
  [ -d "$RELEASES/$commit" ] || fail "the files of ${commit:0:9} are not here."
  has_images "$commit" || fail "the images of ${commit:0:9} are not here."
  [ -s "$ETC/web.imported.env" ] || fail "the app's settings are missing. Run prepare first."
  write_web_settings
  if [ -z "$before" ]; then
    write_compose_settings "$commit"
    compose_for "$commit" up --detach --wait --wait-timeout 180 postgres redis
    ln -sfn "$RELEASES/$commit" "$CURRENT"
  fi
  need_migrations "$commit"
  if bring_up "$commit"; then
    ln -sfn "$RELEASES/$commit" "$CURRENT"
    take_script "$RELEASES/$commit/infrastructure/self-host/host.sh"
    bash "$RELEASES/$commit/infrastructure/self-host/host.sh" units ||
      say "The services of the machine stay those of the version before. Look with: live.sh logs watch"
    forget_old_releases
    finish_erasures
    say "Version ${commit:0:9} is live and well."
    [ -f "$JOBS_ON" ] || say "Its scheduled jobs wait until this is the live home: live.sh start-jobs"
    return 0
  fi
  compose_for "$commit" logs --tail 40 web >&2 || true
  unwell="version ${commit:0:9} is not well"
  if [ -n "$before" ] && [ -f "$EARLIER_SETTINGS" ]; then
    mv -f "$EARLIER_SETTINGS" "$ETC/web.imported.env"
    write_web_settings
    unwell="$unwell with the new settings, so the earlier ones are back"
  elif [ -z "$before" ] || [ "$before" = "$commit" ]; then
    fail "$unwell, and there is no earlier version here to go back to."
  fi
  say "Going back to ${before:0:9}."
  bring_up "$before" || fail "the earlier version ${before:0:9} is not well either. Run: live.sh logs"
  ln -sfn "$RELEASES/$before" "$CURRENT"
  [ "$before" != "$commit" ] || fail "$unwell."
  fail "${unwell/ is / was }, so ${before:0:9} runs again."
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

# Compose makes a network and a volume with the first container that uses it. After a first start
# only the database and the cache are there, so the way out and the place for unfinished work are
# not; made by hand, Compose would refuse them.
complete_machine() {
  docker network inspect agi_out >/dev/null 2>&1 </dev/null &&
    docker volume inspect agi-workflows >/dev/null 2>&1 </dev/null && return 0
  compose create </dev/null >&2
}

# A database elsewhere: the internet is only open to a container that lives for this one job.
agi_db_elsewhere() { # variables file, then the agi-db arguments
  local variables="$1"
  shift
  complete_machine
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
  complete_machine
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
  # The database of an open restore says about deleted people what was true when it was copied.
  [ ! -f "$CLOSED" ] || return 0
  # Callers go on without it, and then the shell does not stop here by itself.
  lines=$(agi_db -e PGDATABASE="$DATABASE" postgres agi-db erased </dev/null) || return 1
  printf '%s\n' "$lines" | in_node erasures.mjs save || return 1
  date -u +%s >"$VAR/last-erasures"
}

# In the restored database, before anybody can reach it: marks everybody on the list again.
mark_erased() {
  local accounts again marked
  accounts=$(agi_db -e PGDATABASE="$1" postgres agi-db accounts </dev/null)
  again=$(printf '%s\n' "$accounts" | in_node erasures.mjs match "$2")
  if [ -z "$again" ]; then
    say "Nobody in this copy has deleted their account or workspace since."
    return 0
  fi
  marked=$(printf '%s\n' "$again" | agi_db -e PGDATABASE="$1" postgres agi-db erase-again) || marked=none
  [ "$marked" = "$(printf '%s\n' "$again" | wc -l | tr -d ' ')" ] ||
    fail "the people who deleted their account since this copy could not be marked. Nothing was changed."
  say "Marked to be deleted again: $marked."
}

shut() { # when the backup was made
  if [ -f "$JOBS_ON" ]; then mv -f "$JOBS_ON" "$JOBS_PAUSED"; fi
  printf '%s\n' "$1" >"$CLOSED"
  systemctl stop agi-tunnel
}

# What was paid after the backup is known only to Stripe. Without it the credits are missing, and
# the automatic purchase that had filled a balance would charge the card again.
apply_payments() { # when the backup was made
  local answer tries=0
  while :; do
    answer=$(scheduled replay-stripe-events "$1") || true
    case "$answer" in
      *'"failed":0,'*'"deferred":0,'* | *stripe_not_configured*) break ;;
    esac
    tries=$((tries + 1))
    # Longer than the ten minutes for which an attempt that was cut short keeps its event.
    [ "$tries" -lt 66 ] ||
      fail "what was paid since that backup is not all applied, so the product stays shut. Look with: live.sh logs web, then: live.sh start. The last answer: $answer"
    [ "$tries" -gt 1 ] || say "Shut to everybody until what was paid since that backup is applied. It can take ten minutes."
    sleep "${AGI_ERASE_PAUSE:-10}"
  done
  case "$answer" in
    *'"failed":0,"needsPerson":0,'*'"listingTruncated":false'* | *stripe_not_configured*)
      say "What was paid since that backup is applied again."
      ;;
    *) say "Some payments since that backup need a person. Compare Stripe's payments since $1 with the product: $answer" ;;
  esac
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
  apply_payments "$(cat "$CLOSED")"
  write_web_settings paid
  bring_up "$(current)" || fail "it is not well, so the product stays shut. Look with: live.sh logs, then: live.sh start"
  if [ -f "$JOBS_PAUSED" ]; then mv -f "$JOBS_PAUSED" "$JOBS_ON"; fi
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

start_jobs() {
  [ ! -f "$CLOSED" ] || fail "a restore is not finished. Run live.sh start first."
  touch "$JOBS_ON"
  say "The scheduled jobs run here from now on, within a minute."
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
# After a power cut the database may still be repairing itself.
wait_for_database() {
  local tries=0
  [ -n "$(current)" ] || fail "nothing is running here yet. Use update with a commit first."
  until agi_db postgres pg_isready -q -U postgres </dev/null >/dev/null 2>&1; do
    tries=$((tries + 1))
    [ "$tries" -lt 60 ] || fail "the database does not answer. Look with: live.sh logs postgres"
    sleep 5
  done
}

# The nightly backup restores a second copy to prove itself, so the database must fit in again.
room_for_copy() {
  local free size
  free=$(df -Pk / | awk 'NR == 2 { print int($4 / 1024) }')
  size=$(agi_db postgres psql -X -q -At -c "SELECT pg_database_size('$DATABASE') / 1048576" </dev/null 2>/dev/null || true)
  case "$size" in
    '' | *[!0-9]*) size=0 ;;
  esac
  [ "$free" -ge $((size * 12 / 10)) ]
}
short_of_disk() { # says why, or fails when there is room
  local used
  used=$(df -Pk / | awk 'NR == 2 { print int($5) }')
  if [ "$used" -ge 80 ]; then
    say "the disk of this machine is $used% full. Make it larger: live.sh enlarge"
  elif ! room_for_copy; then
    say "less disk is free than the nightly backup needs to try itself out. Make it larger: live.sh enlarge"
  else return 1; fi
}

# The addresses outside that write to a person. What each one last said is kept for `status`, with
# which address that was. The app takes only the same plain form (heartbeatUrl in
# apps/web/lib/observability/uptime-heartbeat.ts).
call_alarm() { # backup or product, its address, and nothing when all is well or /fail
  local answer=failed
  [ -n "$2" ] || return 0
  if printf '%s' "$2" | grep -Eq '^https://[^][:space:]?#@]+$' &&
    curl -fsSL --proto '=https' --max-time 20 "$2${3:-}" >/dev/null; then answer=answered; fi
  printf '%s %s\n' "$answer" "$(printf '%s' "$2" | sha256sum)" >"$VAR/alarm-$1"
}
alarm_said() { # backup or product, its address: answered, failed, or nothing for one never called
  [ "$(sed 's/^[a-z]* //' "$VAR/alarm-$1" 2>/dev/null)" != "$(printf '%s' "$2" | sha256sum)" ] ||
    sed 's/ .*//' "$VAR/alarm-$1"
}
try_alarm() { # opens an address that never answered; what this says may not mix with a command's output
  [ "$(alarm_said "$1" "$2")" != answered ] || return 0
  call_alarm "$1" "$2"
  if [ "$(alarm_said "$1" "$2")" = failed ]; then
    say "Look at this: the address of the alarm $3 does not answer, so nobody would hear it. Type it again." >&2
  fi
}
show_alarm() { # backup or product, its address, its name for a person, its setting, what is lost without it
  local how="Run: live.sh setting $4"
  if [ -z "$2" ]; then
    say "Alarm $3: MISSING, $5. $how"
    return 0
  fi
  case "$(alarm_said "$1" "$2")" in
    answered) say "Alarm $3: connected, its address answered on $(date -u -r "$VAR/alarm-$1" '+%Y-%m-%d %H:%M UTC')" ;;
    failed) say "Alarm $3: the address did not answer the last time. Is it typed right? $how" ;;
    *) say "Alarm $3: never tried, so nobody knows whether it rings. $how" ;;
  esac
}

# ---------------------------------------------------------------- watching

recent_restarts() { awk -v after=$(($(date +%s) - 3600)) '$1 > after' "$VAR/restarts" 2>/dev/null || true; }

# Docker only starts a program again that ended. One that runs and answers nobody is marked, no more.
watch_web() {
  local now since="$VAR/unwell-since" recent
  now=$(date +%s)
  if [ "$(docker inspect -f '{{.State.Running}} {{.State.Health.Status}}' agi-web-1 2>/dev/null)" != 'true unhealthy' ]; then
    rm -f "$since"
    return 0
  fi
  [ -s "$since" ] || printf '%s\n' "$now" >"$since"
  # Docker marks it after a minute and a half of silence.
  [ $((now - $(cat "$since"))) -ge 90 ] || return 0
  recent=$(recent_restarts)
  [ "$(printf '%s\n' "$recent" | grep -c .)" -lt 3 ] || return 0
  printf '%s\n%s\n' "$recent" "$now" | grep . >"$VAR/restarts"
  rm -f "$since"
  say "The app answers nobody, so it is started again."
  docker restart -t 30 agi-web-1 >/dev/null
}

watch_disk() {
  local why
  [ -z "$(find "$VAR/disk-looked" -mmin -60 2>/dev/null)" ] || return 0
  touch "$VAR/disk-looked"
  why=$(short_of_disk) || return 0
  say "Look at this: $why"
  call_alarm backup "$(setting AGI_BACKUP_HEARTBEAT_URL)" /fail
}

check_data() {
  local outcome=0
  wait_for_database
  have_folder wait
  agi_db -e PGDATABASE="$DATABASE" postgres psql -X -q -c 'CREATE EXTENSION IF NOT EXISTS amcheck' </dev/null
  agi_db postgres pg_amcheck --heapallindexed --database="$DATABASE" </dev/null || outcome=$?
  agi_db -e PGDATABASE="$DATABASE" postgres psql -X -q -c 'DROP EXTENSION IF EXISTS amcheck' </dev/null || true
  case "$outcome" in
    0) ;;
    2) fail "the database is damaged; the lines above say where. Make no backup now. What to do: docs/runbooks/self-host.md, \"check-data\"" ;;
    *) fail "the look did not finish, so nothing is known about damage. Run it again; if it breaks off again, look with: live.sh logs postgres" ;;
  esac
  rebuild_search_indexes ||
    fail "every table is whole, but a search index could not be made anew, so searches may fail. Run it again."
  say "Every table is whole, and the search indexes were made anew."
}

# pg_amcheck cannot read these kinds of index. The first statement clears what an attempt that broke
# off left behind.
rebuild_search_indexes() {
  agi_db -e PGDATABASE="$DATABASE" postgres psql -X -q -v ON_ERROR_STOP=1 -f - <<SQL
SELECT format('DROP INDEX CONCURRENTLY %s', i.oid::regclass)
  FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid JOIN pg_am a ON a.oid = i.relam
 WHERE a.amname <> 'btree' AND NOT x.indisvalid AND i.relname ~ '_cc(new|old)[0-9]*\$' \\gexec
SELECT format('REINDEX INDEX CONCURRENTLY %s', i.oid::regclass)
  FROM pg_class i JOIN pg_am a ON a.oid = i.relam
 WHERE i.relkind = 'i' AND a.amname <> 'btree' ORDER BY i.relname \\gexec
SQL
}

drop_check() { agi_db postgres psql -q -c 'DROP DATABASE IF EXISTS agi_restore_check' >/dev/null 2>&1 </dev/null || true; }

# Everything that copies uses the one work folder and empties it. The nightly backup makes up a
# missed run as soon as the machine starts, which is when a person may start a restore.
have_folder() { # `wait` when a person asked
  exec 9>"$VAR/backup.lock"
  flock -n 9 && return 0
  if [ "${1:-}" = wait ]; then
    say "A backup or another copy is running already. This waits until it ends, at most half an hour." >&2
    flock -w "${AGI_LOCK_WAIT:-1800}" 9 && return 0
  fi
  fail "a backup or another copy is running already. Nothing was changed."
}

backup() {
  local recipient bundle outcome=0 short room=yes
  recipient=$(setting AGI_BACKUP_RECIPIENT)
  printf '%s' "$recipient" | grep -Eq '^age1[a-z0-9]+$' || fail "no backup key is set up. Run prepare first."
  have_folder
  trap 'drop_check; clean_work' EXIT
  fresh_work
  wait_for_database
  drop_check
  # Before this backup's own files take room.
  short=$(short_of_disk) || short=""
  room_for_copy || room=""
  prune_workflows || say "Old workflow files could not be cleaned. The backup goes on."
  drop_replaced
  find "$ETC" -maxdepth 1 -name 'web.imported.env.before-*' -mtime "+$KEEP_REPLACED_DAYS" -delete
  remember_erasures || say "Deleted accounts could not be written down. The backup goes on without."
  # While a restore is open the data still lacks what was paid since the copy it came from.
  if [ -f "$CLOSED" ]; then cp "$CLOSED" "$WORK/made"; else date -u +%Y-%m-%dT%H:%M:%SZ >"$WORK/made"; fi
  agi_db -e PGDATABASE="$DATABASE" postgres agi-db dump /work/database.dump </dev/null
  # Restored on this machine before it leaves, so a backup that cannot be restored is never sent.
  if [ -n "$room" ]; then
    agi_db postgres agi-db restore /work/database.dump agi_restore_check </dev/null
  else
    say "This backup is not tried out: there is no room for a second copy of the database."
  fi
  bundle="$VAR/outbox/bundle.age"
  cp "$ETC/web.imported.env" "$SETTINGS" "$ETC/secrets/erasure-key" "$WORK/"
  cp "$VAR/access.log" "$WORK/" 2>/dev/null || : >"$WORK/access.log"
  printf '%s\n' "$(current)" >"$WORK/release"
  # The volume appears with the first start of the app.
  if docker volume inspect agi-workflows >/dev/null 2>&1; then
    # 1 says that a file changed or went away while it was read: the app keeps working at night.
    tar -C "$(docker volume inspect -f '{{.Mountpoint}}' agi-workflows)" -cf "$WORK/workflows.tar" . || [ $? -eq 1 ]
  else
    tar -cf "$WORK/workflows.tar" --files-from /dev/null
  fi
  tar -C "$WORK" -cf - database.dump database.dump.manifest workflows.tar web.imported.env host.env release made erasure-key access.log |
    age --encrypt --recipient "$recipient" --output "$bundle"
  chown "$NODE_ID:$NODE_ID" "$bundle"
  store put /outbox/bundle.age || outcome=$?
  # 3 says: it is stored, but a person must look at what the store just said.
  [ "$outcome" -eq 0 ] || [ "$outcome" -eq 3 ] || fail "the backup did not reach the store."
  date -u +%s >"$VAR/last-backup"
  if [ "$outcome" -eq 3 ] || [ -n "$short" ]; then
    [ -z "$short" ] || say "Look at this: $short"
    say "The monitor is not told that all is well, so that somebody comes and looks."
    return 0
  fi
  call_alarm backup "$(setting AGI_BACKUP_HEARTBEAT_URL)"
}

# Reads the private half of the key on standard input, and below it those it replaced, one a line:
# age takes the one that opens this copy. They are never written to this machine.
open_bundle() { # the keys, one a line; the encrypted copy on standard input; the files wanted, or all
  local identities="$1"
  shift
  [ -n "$identities" ] || fail "no backup key arrived. Unlock this Mac's keychain and try again."
  if printf '%s\n' "$identities" | grep -Ev '^AGE-SECRET-KEY-1[A-Z0-9]+$' >/dev/null; then fail "that is not the backup key."; fi
  age --decrypt --identity <(printf '%s\n' "$identities") | tar -x --no-same-owner -C "$WORK" -f - "$@"
}

fetch_backup() {
  local identities
  identities=$(cat)
  store get /outbox/bundle.age "$@"
  open_bundle "$identities" <"$VAR/outbox/bundle.age"
  chown -R "$POSTGRES_ID:$POSTGRES_ID" "$WORK"
}

# On a new machine nothing can start without the app's settings, and only the backup has them.
settings_from_backup() {
  local line identities=""
  [ -z "$(current)" ] || fail "this machine already runs a version. recover brings the settings back with the data."
  have_folder wait
  trap clean_work EXIT
  fresh_work
  while IFS= read -r line && [ -n "$line" ]; do identities="$identities${identities:+$'\n'}$line"; done
  open_bundle "$identities" web.imported.env release made
  receive_secret web <"$WORK/web.imported.env"
  say "The app's settings are here, from the copy of $(cat "$WORK/made"). It ran version $(cat "$WORK/release")." >&2
  sed -n '/^NEXT_PUBLIC_/p' "$ETC/web.imported.env"
}

restore_test() {
  have_folder wait
  trap 'drop_check; clean_work' EXIT
  fresh_work
  drop_check
  fetch_backup "$@"
  agi_db postgres agi-db restore /work/database.dump agi_restore_check </dev/null
  say "The newest backup came back from the store, opened with your key and restored."
}

# Puts a restored database in place of the live one. The old one stays under another name for a week.
adopt() {
  local name="$1" kept
  kept="${DATABASE}_before_$(date -u +%Y%m%d%H%M%S)"
  compose stop web scheduler
  agi_db postgres psql -q -v ON_ERROR_STOP=1 <<SQL
SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('$DATABASE', '$name') AND pid <> pg_backend_pid() \g /dev/null
ALTER DATABASE $DATABASE RENAME TO $kept;
ALTER DATABASE $name RENAME TO $DATABASE;
SQL
  say "The replaced database is kept as $kept for $KEEP_REPLACED_DAYS days and then removed."
}

take_over() {
  if [ -f "$JOBS_ON" ] || [ -f "$JOBS_PAUSED" ]; then
    fail "this is the live home, so the data here is newer than what Neon has. Nothing was changed."
  fi
  have_folder wait
  trap 'rm -f "$VAR/elsewhere"; clean_work' EXIT
  fresh_work
  cat >"$VAR/elsewhere"
  chown "$POSTGRES_ID" "$VAR/elsewhere"
  say "Copying the database. The source is only read."
  agi_db_elsewhere "$VAR/elsewhere" dump /work/database.dump </dev/null
  agi_db postgres psql -q -c 'DROP DATABASE IF EXISTS agi_incoming' </dev/null
  agi_db postgres agi-db restore /work/database.dump agi_incoming </dev/null
  adopt agi_incoming
}

# A copy that did not arrive leaves this the live home, so it opens again.
end_hand_back() {
  local outcome=$?
  rm -f "$VAR/elsewhere"
  clean_work
  if [ "$outcome" -eq 0 ] || [ -z "$REOPEN" ]; then return 0; fi
  if compose start web scheduler </dev/null; then
    say "The data did not arrive there, so the product runs here again, as before."
  else say "The product here is stopped. Open it again with: live.sh start"; fi
}

hand_back() {
  local name="${1:-agiworkforce_back}"
  have_folder wait
  REOPEN=""
  trap end_hand_back EXIT
  fresh_work
  { cat && printf "AGI_DB_OWNER=\$PGUSER\n"; } >"$VAR/elsewhere"
  chown "$POSTGRES_ID" "$VAR/elsewhere"
  if web_runs; then REOPEN=yes; fi
  compose stop web scheduler
  agi_db -e PGDATABASE="$DATABASE" postgres agi-db dump /work/database.dump </dev/null
  agi_db_elsewhere "$VAR/elsewhere" restore /work/database.dump "$name" </dev/null
  rm -f "$JOBS_ON" "$JOBS_PAUSED"
  say "The data is there as $name, and the app here is stopped so nothing new is written."
}

# The settings of the backup open what its rows encrypt, so they come with it. The ones they replace
# may hold a password changed since, and exist nowhere else.
kept_settings() { find "$ETC" -maxdepth 1 -name 'web.imported.env.before-*' | sort | tail -1; }
sum_settings() { sort "$1" | sha256sum; }

keep_newer_settings() {
  local now="$ETC/web.imported.env" newest kept names
  [ -s "$now" ] || return 0
  [ -f "$CLOSED" ] || rm -f "$RESTORED_SETTINGS"
  # In a second restore before the first is finished, those here may be of a backup themselves.
  newest=$(kept_settings)
  if [ -z "$newest" ] || [ "$(sum_settings "$now")" != "$(cat "$RESTORED_SETTINGS" 2>/dev/null)" ]; then newest=$now; fi
  names=$({ diff <(sort "$newest") <(sort "$WORK/web.imported.env") || true; } |
    sed -n 's/^[<>] \([A-Za-z_][A-Za-z0-9_]*\)=.*/\1/p' | sort -u | tr '\n' ' ')
  [ -n "$names" ] || return 0
  if [ "$newest" = "$now" ]; then
    kept="$now.before-$(date -u +%Y%m%d%H%M%S)"
    cp "$now" "$kept"
  fi
  sum_settings "$WORK/web.imported.env" >"$RESTORED_SETTINGS"
  say "These settings of the app are those of the backup again: $names"
  say "If one was changed since, because it leaked for example, run live.sh newer-settings before update."
  say "The newer ones are kept for $KEEP_REPLACED_DAYS days."
}

newer_settings() {
  local kept
  kept=$(kept_settings)
  [ -n "$kept" ] || fail "there are no newer settings here."
  cp "$kept" "$ETC/web.imported.env"
  write_web_settings
  say "The settings from before the restore are back. Run live.sh update with the commit, so the app reads them."
}

recover() {
  local ran unfinished
  have_folder wait
  trap clean_work EXIT
  # What the machine still knows about deleted accounts, when it is this one that is being repaired.
  remember_erasures 2>/dev/null || say "The list of deleted accounts could not be refreshed; the one in the store is used."
  fresh_work
  fetch_backup "$@"
  ran=$(cat "$WORK/release")
  unfinished=$(tar -tf "$WORK/workflows.tar")
  if [ -n "$unfinished" ] && ! docker volume inspect agi-workflows >/dev/null 2>&1 </dev/null; then
    fail "the copy holds unfinished work and this machine has no place for it. Nothing was changed."
  fi
  agi_db postgres psql -q -c 'DROP DATABASE IF EXISTS agi_incoming' </dev/null
  agi_db postgres agi-db restore /work/database.dump agi_incoming </dev/null
  keep_secret erasure-key "$NODE_ID" <"$WORK/erasure-key"
  mark_erased agi_incoming "$(cat "$WORK/made")"
  keep_newer_settings
  install -m 600 -o root -g root "$WORK/web.imported.env" "$ETC/web.imported.env"
  rm -f "$EARLIER_SETTINGS"
  shut "$(cat "$WORK/made")"
  write_web_settings
  adopt agi_incoming
  if docker volume inspect agi-workflows >/dev/null 2>&1; then
    tar -x -C "$(docker volume inspect -f '{{.Mountpoint}}' agi-workflows)" -f "$WORK/workflows.tar"
  fi
  say "Restored, and shut to everybody. This copy ran version $ran. Now run live.sh migrate, then live.sh update,"
  say "both with that commit or a newer one. Update deletes again whoever deleted their account since this"
  say "copy, applies what was paid since, and only then opens the product."
}

# ---------------------------------------------------------------- looking

show_status() {
  local age line now backed_up_at why restarts
  if [ -z "$(current)" ]; then
    say "Nothing runs here yet."
    return 0
  fi
  if is_well "$(current)"; then say "The product: well, version $(current | cut -c1-9)"; else say "The product: NOT well"; fi
  compose ps --format '  {{.Service}}: {{.Status}}' 2>/dev/null
  restarts=$(recent_restarts | grep -c . || true)
  [ "$restarts" -eq 0 ] ||
    say "The app answered nobody and was started again by itself, $restarts times in the last hour. Look with: live.sh logs web full"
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
  if [ -f "$CLOSED" ]; then
    say "SHUT: a restore is not finished. Run: live.sh start"
  elif [ -f "$JOBS_ON" ]; then
    say "Scheduled jobs: on"
  else
    say "Scheduled jobs: waiting. If this is the live home, run: live.sh start-jobs"
  fi
  if [ $(($(date +%s) - $(cat "$VAR/last-erasures" 2>/dev/null || echo 0))) -gt 7200 ]; then
    say "Deleted accounts: not written down in the last two hours, so a restore could bring somebody back."
  fi
  if [ -s "$ETC/secrets/backup-keys" ]; then
    store check 2>/dev/null || say "Oldest backup: the store did not answer"
  fi
  # The app opens this one itself, every ten minutes, and only complains in its log.
  if compose logs --no-color --since 2h web 2>/dev/null </dev/null | grep 'Uptime heartbeat' >/dev/null; then
    say "Alarm for the product: the app could not reach its address, at least once in the last two hours. Is it typed right? Run: live.sh setting AGI_UPTIME_HEARTBEAT_URL"
  else
    show_alarm product "$(imported AGI_UPTIME_HEARTBEAT_URL)" "for the product" AGI_UPTIME_HEARTBEAT_URL \
      "nobody hears when this machine is off"
  fi
  show_alarm backup "$(setting AGI_BACKUP_HEARTBEAT_URL)" "for backups" AGI_BACKUP_HEARTBEAT_URL "nobody hears when they stop"
  if why=$(short_of_disk); then say "Look at this: $why"; fi
  say "Memory: $(free -m | awk '$1 == "Mem:" { print $3 " of " $2 " MB used" }'). Disk: $(df -Ph / | awk 'NR == 2 { print $5 " used, " $4 " free" }')."
  if [ "$(setting AGI_HOME)" = mac ]; then say "SSH: only from this Mac";
  elif [ -f "$ETC/locked" ]; then say "SSH port: closed"; else say "SSH port: open, close it with: live.sh lock"; fi
  if [ -f /var/run/reboot-required ]; then say "A security update restarts this machine at 09:45 UTC."; fi
}

show_logs() { # name, and `full` for everything that is still kept
  local lines=150
  if [ "${2:-}" = full ]; then lines=all; fi
  case "${1:-web}" in
    backup | tunnel | watch) journalctl --no-pager -n "$lines" -u "agi-$1" ;;
    web | gateway | scheduler | relay | scanner | postgres | redis) compose logs --no-color --timestamps --tail "$lines" "${1:-web}" ;;
    *) fail "there is no log called $1. Use web, gateway, scheduler, relay, scanner, postgres, redis, tunnel, backup or watch." ;;
  esac
}

scheduled() { # name, and for replay-stripe-events the moment a restore went back to
  printf '%s' "$1" | grep -Eq '^[a-z0-9-]+$' || fail "$1 is not the name of a scheduled job."
  compose exec -T scheduler node -e '
    const { readFileSync } = require("node:fs");
    const secret = readFileSync(process.env.AGI_CRON_SECRET_FILE, "utf8").trim();
    const since = process.argv[2] ? "?since=" + encodeURIComponent(process.argv[2]) : "";
    fetch(process.env.AGI_SCHEDULER_TARGET + "/api/cron/" + process.argv[1] + since, { headers: { authorization: "Bearer " + secret } })
      .then(async (answer) => { console.log(answer.status, await answer.text()); process.exit(answer.ok ? 0 : 1); });
  ' "$1" "${2:-}" </dev/null
}

uninstall_machine() {
  [ "${1:-}" = remove-everything ] || fail "live.sh asks you first; use live.sh uninstall."
  if [ -n "$(current)" ]; then compose down --volumes --timeout 60 || true; fi
  systemctl disable --now agi-tunnel agi-fence agi-backup.timer agi-erasures.timer agi-watch.timer 2>/dev/null || true
  rm -f "$UNITS"/agi-* /etc/apt/apt.conf.d/52agi
  systemctl daemon-reload
  docker image ls -q 'agi-*' 2>/dev/null | xargs -r docker image rm --force >/dev/null 2>&1 || true
  rm -rf "$ETC" "$OPT" "$VAR" "$SELF"
  say "Removed: the product, its database, its secrets and its files. The backups in R2 are still there."
}

main() {
  local command="${1:-}" secret
  [ $# -eq 0 ] || shift
  case "$command" in
    '' | status | list-backups | remember-erasures | watch | units | setting-names | ledger | has-images | install | uninstall) ;;
    *) if [ -d "$VAR" ]; then record "$command" "$@"; fi ;;
  esac
  case "$command" in
    install) install_machine "$@" ;;
    settings) save_settings ;;
    new-key)
      secret=$(age-keygen 2>/dev/null | grep '^AGE-SECRET-KEY-1')
      printf '%s\n' "$secret"
      printf '%s\n' "$secret" | age-keygen -y
      ;;
    key-recipient) age-keygen -y ;;
    secret) receive_secret "${1:-}" ;;
    setting-names) setting_names ;;
    apply-settings)
      # One of several that are missing cannot be tried alone, so before the first good start none is.
      if [ -f "$WAS_WELL" ]; then activate "$(current)"; else say "It is kept. The next update uses it: live.sh update <commit>"; fi
      ;;
    units) install_units ;;
    watch)
      watch_web
      watch_disk
      ;;
    check-data) check_data ;;
    release) receive_release "${1:-}" ;;
    image) docker image load --quiet ;;
    has-images) has_images "$@" ;;
    activate) activate "${1:-}" ;;
    start)
      bring_up "$(current)" || fail "it is not well. Look with: live.sh logs"
      finish_erasures
      say "Started, and it is well."
      ;;
    start-jobs) start_jobs ;;
    newer-settings) newer_settings ;;
    remember-erasures) remember_erasures ;;
    note-access) note_access ;;
    open-database) open_database "$@" ;;
    access-log) cat "$VAR/access.log" ;;
    quiet)
      compose stop gateway scheduler web
      say "Visitors and scheduled jobs are out, and the database still runs. Now the last backup. To open it again: live.sh start"
      ;;
    stop) compose stop && say "Stopped. The data stays, and it does not start again by itself until you say start." ;;
    status) show_status ;;
    logs) show_logs "$@" ;;
    backup) backup ;;
    restore-test) restore_test "$@" ;;
    settings-from-backup) settings_from_backup ;;
    recover) recover "$@" ;;
    list-backups) store list ;;
    accept-small-backup) store accept ;;
    take-over) take_over ;;
    hand-back) hand_back "$@" ;;
    ledger) applied ;;
    database-address) docker inspect -f '{{(index .NetworkSettings.Networks "agi_data").IPAddress}}' agi-postgres-1 ;;
    database-url) printf 'postgresql://agi_app:%s@127.0.0.1:5432/%s\n' "$(cat "$ETC/secrets/app-password")" "$DATABASE" ;;
    scheduled) scheduled "${1:-}" "${2:-}" ;;
    lock) lock "$@" ;;
    unlock) unlock ;;
    uninstall) uninstall_machine "$@" ;;
    *)
      sed -n '2,29p' "$0" | sed 's/^# \{0,1\}//'
      exit 2
      ;;
  esac
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then main "$@"; fi
