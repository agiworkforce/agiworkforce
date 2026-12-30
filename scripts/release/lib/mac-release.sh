# shellcheck shell=bash
# What the releases signed on this Mac share. Source it from the repository root.
#
# No key of these releases is ever on GitHub: the certificate, the CLI's signing key and the
# downloads store's key are in the login keychain, the notarization key in a file only its owner
# can read.

RELEASE_REPOSITORY="agiworkforce/agiworkforce"
RELEASE_TEAM_ID="D2PR62RLT4"
RELEASE_IDENTITY="Developer ID Application: AGI AUTOMATION LLC (${RELEASE_TEAM_ID})"
RELEASE_KEYCHAIN_ITEM="AGI downloads store"
RELEASE_STORE_ENTRY="store"
RELEASE_CLI_KEY_ENTRY="cli-signing-key"

release_fail() {
  echo "ERROR: $1" >&2
  exit 1
}

release_env_file() { printf '%s' "${AGI_RELEASE_ENV_FILE:-$HOME/.agi-release/notary.env}"; }

has_release_value() {
  security find-generic-password -s "$RELEASE_KEYCHAIN_ITEM" -a "$1" >/dev/null 2>&1
}

# Each reading brings up a question from macOS, so a script reads an entry once and keeps it.
open_release_value() {
  echo "macOS asks for \"${RELEASE_KEYCHAIN_ITEM}\" ($1). Choose Allow: with Always Allow, every program could read it." >&2
  security find-generic-password -s "$RELEASE_KEYCHAIN_ITEM" -a "$1" -w 2>/dev/null
}

save_release_value() {
  if ! printf '%s' "$2" | LC_ALL=C grep -Eq '^[A-Za-z0-9:/._+= -]+$'; then
    release_fail "that is not a value the keychain entry \"$1\" can hold; nothing was saved for it"
  fi
  # An entry that is only changed keeps the programs it trusted before.
  security delete-generic-password -s "$RELEASE_KEYCHAIN_ITEM" -a "$1" >/dev/null 2>&1 || true
  # The empty -T trusts no program, not even the one that saves it. Typed into the program, so the
  # value is on no command line.
  printf 'add-generic-password -s "%s" -a "%s" -T "" -w "%s"\n' "$RELEASE_KEYCHAIN_ITEM" "$1" "$2" |
    security -i >/dev/null && has_release_value "$1" ||
    release_fail "the keychain did not keep \"$1\""
}

has_release_identity() {
  security find-identity -v -p codesigning | grep -qF "\"${RELEASE_IDENTITY}\""
}

require_release_identity() {
  has_release_identity || release_fail "the keychain has no valid \"${RELEASE_IDENTITY}\" certificate"
}

# Says what is wrong with the notarization key file, or nothing.
notary_file_problem() {
  local file
  file="$(release_env_file)"
  if [ ! -f "$file" ]; then
    echo "${file} is missing"
  elif [ "$(stat -f '%Lp' "$file")" != "600" ]; then
    echo "${file} must be readable by its owner only (chmod 600)"
  fi
}

load_notary_credentials() {
  local file problem name
  file="$(release_env_file)"
  problem="$(notary_file_problem)"
  [ -z "$problem" ] || release_fail "$problem"
  set -a
  # shellcheck disable=SC1090
  . "$file"
  set +a
  for name in APPLE_API_KEY APPLE_API_KEY_ID APPLE_API_ISSUER; do
    [ -n "${!name:-}" ] || release_fail "${file} does not set ${name}"
  done
  [ -f "$APPLE_API_KEY" ] || release_fail "APPLE_API_KEY must be the path to the App Store Connect .p8 key"
}

with_store_keys() {
  AGI_DOWNLOADS_ENDPOINT="$release_endpoint" \
    AGI_DOWNLOADS_BUCKET="$release_bucket" \
    AGI_DOWNLOADS_ACCESS_KEY_ID="$release_access_key_id" \
    AGI_DOWNLOADS_SECRET_ACCESS_KEY="$release_secret_access_key" \
    "$@"
}

try_store() { with_store_keys node scripts/release/publish-downloads.mjs --try-store; }

load_store_keys() {
  has_release_value "$RELEASE_STORE_ENTRY" ||
    release_fail "the keychain has no key of the downloads store; run scripts/release/mac-release.sh store"
  IFS=' ' read -r release_endpoint release_bucket release_access_key_id release_secret_access_key \
    < <(open_release_value "$RELEASE_STORE_ENTRY") || true
  [ -n "${release_secret_access_key:-}" ] || release_fail "the key of the downloads store was not handed over"
  try_store || release_fail "the downloads store refuses the saved key; run scripts/release/mac-release.sh store"
}

save_store_keys() {
  save_release_value "$RELEASE_STORE_ENTRY" \
    "${release_endpoint} ${release_bucket} ${release_access_key_id} ${release_secret_access_key}"
}

load_cli_key() {
  has_release_value "$RELEASE_CLI_KEY_ENTRY" ||
    release_fail "the keychain has no key that signs the CLI; run scripts/release/mac-release.sh cli-key <private key file>"
  release_cli_key="$(open_release_value "$RELEASE_CLI_KEY_ENTRY")" ||
    release_fail "the key that signs the CLI was not handed over"
  with_cli_key node scripts/release/sign-release-manifest.mjs --check
}

with_cli_key() { printf '%s' "$release_cli_key" | "$@"; }

# The tag must name the checked-out commit, and that commit must be on origin/main.
require_released_commit() {
  local tag="$1" commit
  commit="$(git rev-parse HEAD)"
  if [ "$(git rev-parse --verify --quiet "refs/tags/${tag}^{commit}")" != "$commit" ]; then
    release_fail "${tag} does not name the checked-out commit ${commit}"
  fi
  git fetch --quiet origin main
  git merge-base --is-ancestor "$commit" FETCH_HEAD ||
    release_fail "${commit} is not on origin/main, so its checks never counted"
}

require_clean_tree() {
  [ -z "$(git status --porcelain)" ] ||
    release_fail "the working tree has uncommitted changes; release from a clean commit"
}

# A release goes only where the website looks for it, or it would be published and never offered.
require_own_downloads_address() {
  local address
  address="$(node scripts/release/downloads-base.mjs show)"
  case "$address" in
  https://github.com/*)
    release_fail "the website still offers downloads from GitHub; switch the address first (docs/runbooks/private-repository.md)"
    ;;
  esac
}
