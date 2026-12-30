#!/usr/bin/env bash
# Signs the programs in the CLI's macOS archives as AGI AUTOMATION LLC, has Apple check them, and
# packs them again under the same names.
#
# Usage: scripts/release/sign-cli-mac.sh <agiworkforce-darwin-*.tar.gz>...
#
# Apple's answer cannot be attached to a bare program, so macOS asks Apple for it when it needs it.
# AGI_CLI_REHEARSAL_IDENTITY signs with another identity ("-" for none) and leaves Apple out. It is
# for trying the steps on this Mac: publish-cli-local.sh refuses what it makes.
set -euo pipefail

[ "$#" -gt 0 ] || { sed -n '5p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 2; }
archives=()
for archive in "$@"; do
  [ -f "$archive" ] || { echo "ERROR: ${archive} does not exist" >&2; exit 1; }
  archives+=("$(cd "$(dirname "$archive")" && pwd)/$(basename "$archive")")
done
cd "$(git -C "$(dirname "$0")" rev-parse --show-toplevel)"
# shellcheck source=scripts/release/lib/mac-release.sh
. scripts/release/lib/mac-release.sh

rehearsal="${AGI_CLI_REHEARSAL_IDENTITY:-}"
if [ -z "$rehearsal" ]; then
  require_release_identity
  load_notary_credentials
fi

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

sign_program() {
  local program="$1" timestamp=(--timestamp)
  [ -z "$rehearsal" ] || timestamp=(--timestamp=none)
  # Both names are one program to macOS, which ties what it allows to signer and identifier.
  codesign --force --options runtime "${timestamp[@]}" --identifier agi \
    --entitlements apps/cli/entitlements.mac.plist --sign "${rehearsal:-$RELEASE_IDENTITY}" "$program"
  codesign --verify --strict "$program"
}

require_release_signature() {
  local program="$1" signature
  signature="$(codesign -d --verbose=4 "$program" 2>&1)"
  if ! grep -qF "TeamIdentifier=${RELEASE_TEAM_ID}" <<<"$signature" ||
    ! grep -qE 'flags=.*runtime' <<<"$signature" || ! grep -q '^Timestamp=' <<<"$signature"; then
    release_fail "$(basename "$program") is not signed for release by AGI AUTOMATION LLC"
  fi
  codesign --verify --strict --check-notarization -R=notarized "$program" ||
    release_fail "Apple does not know $(basename "$program") as checked"
}

number=0
for archive in "${archives[@]}"; do
  number=$((number + 1))
  folder="${work}/${number}"
  mkdir "$folder"
  tar -xzf "$archive" -C "$folder"
  for name in agi agiworkforce; do
    [ -f "${folder}/${name}" ] || release_fail "$(basename "$archive") does not contain ${name}"
    sign_program "${folder}/${name}"
  done
  if [ -z "$rehearsal" ]; then
    ditto -c -k "$folder" "${work}/${number}.zip"
    answer="$(xcrun notarytool submit "${work}/${number}.zip" --wait --output-format json \
      --key "$APPLE_API_KEY" --key-id "$APPLE_API_KEY_ID" --issuer "$APPLE_API_ISSUER")"
    [ "$(jq -r .status <<<"$answer")" = Accepted ] ||
      release_fail "Apple refused $(basename "$archive"): ${answer}"
    require_release_signature "${folder}/agi"
    require_release_signature "${folder}/agiworkforce"
  fi
  tar -czf "${work}/${number}.tar.gz" -C "$folder" .
  mv -f "${work}/${number}.tar.gz" "$archive"
  echo "signed $(basename "$archive")"
done
