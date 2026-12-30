#!/usr/bin/env bash
# Prepares this Mac to sign and publish AGI Desktop and the CLI, and says what is missing.
#
# Usage:
#   scripts/release/mac-release.sh check
#   scripts/release/mac-release.sh notary <AuthKey file> <key id> <issuer id>
#   scripts/release/mac-release.sh store
#   scripts/release/mac-release.sh cli-key <private key file>
#   scripts/release/mac-release.sh copy <tag of a release published on GitHub>
#   scripts/release/mac-release.sh withdraw <tag>
#
# check     changes nothing.
# notary    copies the App Store Connect key into ~/.agi-release and asks Apple whether it works.
# store     asks for the four values of the downloads store and tries them.
# cli-key   keeps the CLI's signing key in the keychain, after comparing it with install.sh.
# copy      puts an older GitHub release on the downloads address, unchanged.
# withdraw  stops offering a version; its files stay for whoever asks for that version.
set -euo pipefail
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
# shellcheck source=scripts/release/lib/mac-release.sh
. scripts/release/lib/mac-release.sh

usage() {
  sed -n '4,10p' "$0" | sed 's/^# \{0,1\}//' >&2
  exit 2
}

check() {
  local missing=0 problem name
  ready() { echo "ready    $1"; }
  lacks() {
    echo "missing  $1"
    echo "         $2"
    missing=$((missing + 1))
  }

  if has_release_identity; then
    ready "certificate that signs the Mac programs"
  else
    lacks "certificate that signs the Mac programs" \
      "Xcode, Settings, Accounts, AGI AUTOMATION LLC, Manage Certificates, +, Developer ID Application"
  fi

  problem="$(notary_file_problem)"
  if [ -z "$problem" ]; then
    ready "key that has Apple check the programs"
  else
    lacks "key that has Apple check the programs" \
      "${problem}: scripts/release/mac-release.sh notary <AuthKey file> <key id> <issuer id>"
  fi

  if has_release_value "$RELEASE_STORE_ENTRY"; then
    ready "key of the downloads store on Cloudflare"
  else
    lacks "key of the downloads store on Cloudflare" "scripts/release/mac-release.sh store"
  fi

  if has_release_value "$RELEASE_CLI_KEY_ENTRY"; then
    ready "key that signs the CLI's list of checksums"
  else
    lacks "key that signs the CLI's list of checksums" \
      "scripts/release/mac-release.sh cli-key <private key file>"
  fi

  for name in gh cosign; do
    if command -v "$name" >/dev/null 2>&1; then
      ready "the program ${name}"
    else
      lacks "the program ${name}" "brew install ${name}"
    fi
  done
  [ "$missing" -eq 0 ]
}

save_notary() {
  local source="$1" key_id="$2" issuer="$3" file folder key others=""
  [ -f "$source" ] && grep -q 'BEGIN PRIVATE KEY' "$source" ||
    release_fail "${source} is not an App Store Connect key file"
  [[ "$key_id" =~ ^[A-Z0-9]{10}$ ]] || release_fail "a key id is ten capital letters and digits"
  [[ "$issuer" =~ ^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$ ]] ||
    release_fail "the issuer id is the long id above the list of keys"
  xcrun notarytool history --key "$source" --key-id "$key_id" --issuer "$issuer" >/dev/null ||
    release_fail "Apple does not accept this key for checking programs; nothing was saved"
  file="$(release_env_file)"
  folder="$(dirname "$file")"
  key="${folder}/AuthKey_${key_id}.p8"
  (
    umask 077
    mkdir -p "$folder"
    [ "$source" -ef "$key" ] || cp "$source" "$key"
    # The file may also hold the address for the CLI's crash reports.
    [ ! -f "$file" ] || others="$(grep -v '^APPLE_API_' "$file" || true)"
    {
      printf 'APPLE_API_KEY=%q\nAPPLE_API_KEY_ID=%q\nAPPLE_API_ISSUER=%q\n' "$key" "$key_id" "$issuer"
      [ -z "$others" ] || printf '%s\n' "$others"
    } >"$file"
  )
  chmod 700 "$folder"
  chmod 600 "$file" "$key"
  echo "Apple accepts the key. It is in ${folder}, readable by you only; the file you gave is unchanged."
}

ask_shown() {
  printf '%s: ' "$2" >/dev/tty
  IFS= read -r "$1" </dev/tty
}

ask() {
  printf '%s: ' "$2" >/dev/tty
  IFS= read -rs "$1" </dev/tty
  printf '\n' >/dev/tty
}

save_store() {
  ask_shown release_endpoint "The store's address, https://....r2.cloudflarestorage.com"
  until [[ "$release_endpoint" =~ ^https?://[^/[:space:]]+/?$ ]]; do
    ask_shown release_endpoint "That is no full address. It starts with https:// and names no bucket"
  done
  release_endpoint="${release_endpoint%/}"
  ask_shown release_bucket "The name of the downloads bucket"
  ask release_access_key_id "Access Key ID (not shown as you paste it)"
  ask release_secret_access_key "Secret Access Key (not shown as you paste it)"
  try_store || release_fail "the store refuses these values; nothing was saved"
  save_store_keys
  echo "The store lets this key write and delete. It is in the keychain as \"${RELEASE_KEYCHAIN_ITEM}\"."
}

save_cli_key() {
  [ -f "$1" ] || release_fail "$1 does not exist"
  node scripts/release/sign-release-manifest.mjs --check <"$1"
  save_release_value "$RELEASE_CLI_KEY_ENTRY" "$(base64 <"$1" | tr -d '\n')"
  echo "The key is in the keychain. Keep the copy in your password manager, and delete the file you gave."
}

case "${1:-}:$#" in
check:1) check ;;
notary:4) save_notary "$2" "$3" "$4" ;;
store:1) save_store ;;
cli-key:2) save_cli_key "$2" ;;
copy:2)
  load_store_keys
  GITHUB_REPOSITORY="$RELEASE_REPOSITORY" with_store_keys \
    node scripts/release/publish-downloads.mjs --tag "$2"
  ;;
withdraw:2)
  load_store_keys
  with_store_keys node scripts/release/publish-downloads.mjs --withdraw "$2"
  ;;
*) usage ;;
esac
