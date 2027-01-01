#!/bin/bash
# Prepares a Claude Code cloud session (a new Ubuntu 24.04 machine, the repository cloned, work done
# as root) for `pnpm checks`. Outside a cloud session it does nothing.
#
#   bash scripts/cloud-session-setup.sh --hook   the SessionStart hook: says what is ready, and
#                                                starts the rest in the background
#   bash scripts/cloud-session-setup.sh --wait   installs what is missing and waits for it
#
# Running it again only repeats what is not there or no longer matches the repository. What a cloud
# session offers: https://code.claude.com/docs/en/cloud-environments. The owner's steps:
# docs/development/ci-and-deploys.md, "Checks without GitHub".

REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LANE_USER=agi-checks
# The places can be moved for a test.
LANE_HOME="${AGI_CLOUD_LANE_HOME:-/home/$LANE_USER}"
TOOLS="${AGI_CLOUD_TOOLS:-/opt/agi-tools}"
SUDOERS="${AGI_CLOUD_SUDOERS:-/etc/sudoers.d/$LANE_USER}"
IMAGE_NODE="${AGI_CLOUD_IMAGE_NODE:-/opt/node24}"
VECTOR="${AGI_CLOUD_VECTOR:-/usr/share/postgresql/16/extension/vector.control}"
LOG="${AGI_CLOUD_LOG:-/tmp/agi-cloud-setup.log}"
STATE="$TOOLS/state"
MISSING=()

in_cloud_session() { [ "${CLAUDE_CODE_REMOTE:-}" = true ] && [ "$(uname -s)" = Linux ]; }

pnpm_pin() { sed -n 's/^ *"packageManager": *"pnpm@\([0-9.]*\).*/\1/p' "$REPO/package.json"; }
rust_pin() { sed -n 's/^channel *= *"\(.*\)"/\1/p' "$REPO/rust-toolchain.toml"; }

# Everything the installed tools and packages were made from.
fingerprint() {
  git -C "$REPO" ls-files -z -- '*package.json' pnpm-lock.yaml pnpm-workspace.yaml .npmrc patches \
    .nvmrc rust-toolchain.toml scripts/cloud-session-setup.sh |
    (cd "$REPO" && xargs -0 sha256sum) | sha256sum | cut -d' ' -f1
}

is_ready() {
  [ -d "$REPO/node_modules" ] && [ -f "$STATE/ready" ] && [ "$(cat "$STATE/ready")" = "$(fingerprint)" ]
}

packages() { # packages <name...>: installs what apt does not have yet
  local missing=() name
  for name in "$@"; do dpkg -s "$name" >/dev/null 2>&1 || missing+=("$name"); done
  [ ${#missing[@]} -gt 0 ] || return 0
  DEBIAN_FRONTEND=noninteractive apt-get update -q &&
    DEBIAN_FRONTEND=noninteractive apt-get install -y -q "${missing[@]}"
}

as_lane_user() {
  runuser -u "$LANE_USER" -- env HOME="$LANE_HOME" PATH="$TOOLS/bin:$LANE_HOME/.cargo/bin:$PATH" "$@"
}

# Lanes run as an ordinary user with sudo, as on GitHub's machines: Postgres refuses to start as
# root, and a test that expects "permission denied" never sees it there.
lane_user() {
  local folder="$REPO"
  packages sudo python3-venv || return 1
  id "$LANE_USER" >/dev/null 2>&1 ||
    useradd --create-home --home-dir "$LANE_HOME" --shell /bin/bash "$LANE_USER" || return 1
  # The lanes read the history and the packages of this clone, wherever the session put it.
  while [ "$folder" != / ]; do
    chmod a+rx "$folder"
    folder="$(dirname "$folder")"
  done
  [ -f "$SUDOERS" ] && return 0
  printf '%s\n' "$LANE_USER ALL=(ALL) NOPASSWD:ALL" \
    "Defaults:$LANE_USER env_keep += \"http_proxy https_proxy no_proxy HTTP_PROXY HTTPS_PROXY NO_PROXY\"" \
    >"$SUDOERS" && chmod 440 "$SUDOERS"
}

fits_node_range() { PATH="$1/bin:$PATH" bash "$REPO/scripts/check-node-version.sh" >/dev/null 2>&1; }

download_node() { # the newest version of the pinned major, compared with nodejs.org's checksum
  local major base file folder="$TOOLS/node"
  major="$(tr -dc 0-9 <"$REPO/.nvmrc")"
  base="https://nodejs.org/dist/latest-v$major.x"
  mkdir -p "$folder"
  curl -fsSL --retry 3 "$base/SHASUMS256.txt" -o "$folder/SHASUMS256.txt" || return 1
  file="$(grep -o "node-v$major[0-9.]*-linux-x64.tar.xz" "$folder/SHASUMS256.txt" | head -1)"
  curl -fsSL --retry 3 "$base/$file" -o "$folder/$file" || return 1
  (cd "$folder" && grep " $file\$" SHASUMS256.txt | sha256sum --check --status) || return 1
  tar -xJf "$folder/$file" -C "$folder" --strip-components=1 && rm "$folder/$file"
}

node_and_pnpm() {
  local folder="$IMAGE_NODE" tool
  if ! fits_node_range "$folder"; then
    folder="$TOOLS/node"
    [ -x "$folder/bin/node" ] && fits_node_range "$folder" || download_node || return 1
  fi
  for tool in node npm npx; do ln -sfn "$folder/bin/$tool" "$TOOLS/bin/$tool"; done
  hash -r
  [ "$(pnpm --version 2>/dev/null)" = "$(pnpm_pin)" ] ||
    npm install --global --prefix "$TOOLS" "pnpm@$(pnpm_pin)"
}

history_of_main() { # lanes compare with main and read the dates of old commits
  if [ "$(git -C "$REPO" rev-parse --is-shallow-repository)" = true ]; then
    git -C "$REPO" fetch --quiet --unshallow origin || return 1
  fi
  git -C "$REPO" fetch --quiet origin '+refs/heads/main:refs/remotes/origin/main' ||
    git -C "$REPO" rev-parse --verify --quiet 'origin/main^{commit}' >/dev/null
}

project_packages() {
  # One store for this session and the lanes, so the packages are on the disk once.
  local store="$LANE_HOME/.local/share/pnpm/store"
  mkdir -p "$store" && pnpm config set --location=global store-dir "$store" || return 1
  (cd "$REPO" && HUSKY=0 pnpm install --frozen-lockfile --reporter=append-only) || return 1
  chown -R "$LANE_USER:$LANE_USER" "$LANE_HOME"
}

postgres() { [ -f "$VECTOR" ] || packages postgresql-16 postgresql-16-pgvector; }

rust() { # the repository guards format and generate Rust on every change, so it is always needed
  local base=https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu folder
  if ! as_lane_user rustup --version >/dev/null 2>&1; then
    folder="$(mktemp -d)" || return 1
    curl -fsSL --retry 3 "$base/rustup-init" -o "$folder/rustup-init" || return 1
    curl -fsSL --retry 3 "$base/rustup-init.sha256" -o "$folder/sum" || return 1
    [ "$(cut -d' ' -f1 "$folder/sum")" = "$(sha256sum "$folder/rustup-init" | cut -d' ' -f1)" ] || return 1
    chmod -R a+rx "$folder"
    as_lane_user "$folder/rustup-init" -y --no-modify-path --profile minimal --default-toolchain none || return 1
    rm -rf "$folder"
  fi
  as_lane_user rustup toolchain install "$(rust_pin)" --profile minimal --component clippy,rustfmt
}

chromium() {
  (cd "$REPO" && pnpm exec playwright install-deps chromium) || return 1
  (cd "$REPO" && as_lane_user node node_modules/@playwright/test/cli.js install chromium)
}

# For lanes whose database or image comes as a container. The daemon does not run by itself. It
# outlives this script, so it gets none of its output: whoever reads that would wait for ever.
start_docker() {
  command -v docker >/dev/null 2>&1 || return 0
  usermod -aG docker "$LANE_USER" >/dev/null 2>&1
  docker info >/dev/null 2>&1 || service docker start </dev/null >/dev/null 2>&1 || true
}

part() { # part <name> <what to do when it fails> <command>
  echo "== $1"
  if "$3"; then return 0; fi
  echo "$1: FAILED"
  MISSING+=("$1, $2")
}

describe() {
  printf 'Cloud session ready for pnpm checks: Node %s, pnpm %s, packages, Chromium, Postgres 16 with pgvector, Rust %s.\n' \
    "$(node --version)" "$(pnpm --version)" "$(rust_pin)"
}

install_everything() {
  local wanted list
  if is_ready; then
    start_docker
    describe
    return 0
  fi
  rm -f "$STATE/ready"
  wanted="$(fingerprint)"
  {
    part 'user for the lanes' 'needs the Ubuntu archive' lane_user
    part 'Node and pnpm' 'needs nodejs.org and registry.npmjs.org' node_and_pnpm
    part 'history of main' 'run git fetch --unshallow origin' history_of_main
    part 'packages' 'needs registry.npmjs.org' project_packages
    part 'Postgres' 'needs the Ubuntu archive' postgres
    part 'Rust' 'needs static.rust-lang.org' rust
    part 'Chromium' 'allow cdn.playwright.dev in the cloud environment' chromium
    start_docker
  } </dev/null >>"$LOG" 2>&1
  if [ ${#MISSING[@]} -gt 0 ]; then
    list="$(printf ' %s.' "${MISSING[@]}")"
    echo "Cloud session NOT ready for pnpm checks. Missing:$list Log: $LOG"
    return 1
  fi
  printf '%s\n' "$wanted" >"$STATE/ready"
  describe
}

# One setup at a time. The lock stays with flock and is closed in all that it starts (--close): a
# service that the setup starts, dockerd or the Postgres of a new package, lives on, and with the
# lock open in it every later --wait would wait for ever.
install_alone() {
  mkdir -p "$TOOLS/bin" "$STATE"
  exec flock --close "$STATE/lock" bash "$REPO/scripts/cloud-session-setup.sh" --locked
}

hook() {
  if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
    printf 'export PATH="%s/bin:$PATH"\n' "$TOOLS" >>"$CLAUDE_ENV_FILE"
  fi
  if is_ready; then
    start_docker
    describe
    return 0
  fi
  nohup bash "$REPO/scripts/cloud-session-setup.sh" --wait </dev/null >>"$LOG" 2>&1 &
  echo "Installing Node, pnpm, packages, Chromium, Postgres and Rust in the background (log $LOG). Before pnpm checks or any test run: bash scripts/cloud-session-setup.sh --wait"
}

main() {
  if ! in_cloud_session; then
    [ "${1:-}" = --hook ] || echo 'This is not a cloud session; nothing was changed.'
    return 0
  fi
  export PATH="$TOOLS/bin:$PATH"
  case "${1:-}" in
    --hook) hook ;;
    --wait) install_alone ;;
    --locked) install_everything ;;
    *)
      echo 'usage: scripts/cloud-session-setup.sh --hook | --wait' >&2
      return 2
      ;;
  esac
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then main "$@"; fi
