#!/usr/bin/env bash
# Verifies a signed, notarized AGI Desktop macOS release before anything is
# published. The release workflow and the local Mac release both run this, so a
# build made on either side passes the same checks.
#
# Usage: scripts/release/verify-desktop-mac-release.sh <release-dir> <version>
set -euo pipefail
shopt -s nullglob

if [ "$#" -ne 2 ]; then
  echo "Usage: $0 <release-dir> <version>" >&2
  exit 2
fi
out="${1%/}"
EXPECTED_VERSION="$2"

dmgs=("$out"/*.dmg)
if [ "${#dmgs[@]}" -ne 2 ]; then
  echo "ERROR: expected two architecture-specific .dmg installers; got ${#dmgs[@]}" >&2
  exit 1
fi

zips=("$out"/*.zip)
if [ "${#zips[@]}" -ne 2 ]; then
  echo "ERROR: expected two architecture-specific .zip update archives; got ${#zips[@]}" >&2
  exit 1
fi

# AGI Code's build signs its own programs and electron-builder leaves them as
# they are, so each one is looked at here by itself.
verify_agi_code() {
  local folder="$1" expected_arch="$2" checked=0 file signature
  if [ ! -x "${folder}/agi-code-server" ]; then
    echo "ERROR: ${folder} does not carry the AGI Code server" >&2
    exit 1
  fi
  while IFS= read -r -d '' file; do
    file -b "$file" | grep -q '^Mach-O' || continue
    codesign --verify --strict "$file"
    signature=$(codesign -d --verbose=4 "$file" 2>&1)
    if ! grep -qF 'TeamIdentifier=D2PR62RLT4' <<<"$signature" ||
      ! grep -qE 'flags=.*runtime' <<<"$signature" || ! grep -q '^Timestamp=' <<<"$signature"; then
      echo "ERROR: ${file} is not signed for release by AGI AUTOMATION LLC" >&2
      exit 1
    fi
    if ! lipo -archs "$file" | tr ' ' '\n' | grep -qx "$expected_arch"; then
      echo "ERROR: ${file} is $(lipo -archs "$file"), expected ${expected_arch}" >&2
      exit 1
    fi
    checked=$((checked + 1))
  done < <(find "$folder" -type f -print0)
  local expected_commit commit
  expected_commit=$(node -p 'require("./apps/desktop/electron/agiCodeSource.json").commit')
  commit=$(node -p 'JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).commit' "${folder}/source.json")
  if [ "$commit" != "$expected_commit" ]; then
    echo "ERROR: ${folder} is AGI Code ${commit}, expected ${expected_commit}" >&2
    exit 1
  fi
  echo "AGI Code: ${checked} signed programs for ${expected_arch}"
}

verify_app() {
  local app_path="$1" expected_arch="$2"
  local plist="${app_path}/Contents/Info.plist"
  local bundle_version
  bundle_version=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "$plist")
  if [ "$bundle_version" != "$EXPECTED_VERSION" ]; then
    echo "ERROR: bundle version ${bundle_version} does not match ${EXPECTED_VERSION}" >&2
    exit 1
  fi
  local protocol_info
  protocol_info=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleURLTypes' "$plist")
  if ! printf '%s\n' "$protocol_info" | grep -F 'agiworkforce-cloud'; then
    echo "ERROR: packaged app is missing the agiworkforce-cloud URL protocol" >&2
    exit 1
  fi
  local executable
  executable=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$plist")
  local archs
  archs=$(lipo -archs "${app_path}/Contents/MacOS/${executable}")
  if [ "$archs" != "$expected_arch" ]; then
    echo "ERROR: ${app_path} is ${archs}, expected ${expected_arch}" >&2
    exit 1
  fi
  codesign --verify --deep --strict --verbose=2 "$app_path"
  local signature_info
  signature_info=$(codesign -d --verbose=4 "$app_path" 2>&1)
  printf '%s\n' "$signature_info" | grep -F 'Authority=Developer ID Application: AGI AUTOMATION LLC (D2PR62RLT4)'
  printf '%s\n' "$signature_info" | grep -F 'TeamIdentifier=D2PR62RLT4'
  printf '%s\n' "$signature_info" | grep -E 'flags=.*runtime'
  spctl --assess --type execute --verbose=4 "$app_path"
  local helper
  for name in agi-input agi-quick-write; do
    helper="${app_path}/Contents/Resources/${name}"
    if [ ! -x "$helper" ]; then
      echo "ERROR: ${app_path} does not carry the ${name} helper" >&2
      exit 1
    fi
    if ! lipo -archs "$helper" | tr ' ' '\n' | grep -x "$expected_arch" >/dev/null; then
      echo "ERROR: ${helper} is $(lipo -archs "$helper"), which cannot run as ${expected_arch}" >&2
      exit 1
    fi
  done
  local cli="${app_path}/Contents/Resources/agi-cli/agi"
  if [ ! -x "$cli" ]; then
    echo "ERROR: ${app_path} does not carry the agi CLI" >&2
    exit 1
  fi
  if [ "$(lipo -archs "$cli")" != "$expected_arch" ]; then
    echo "ERROR: ${cli} is $(lipo -archs "$cli"), expected ${expected_arch}" >&2
    exit 1
  fi
  codesign --verify --strict --verbose=2 "$cli"
  local cli_signature
  cli_signature=$(codesign -d --verbose=4 "$cli" 2>&1)
  printf '%s\n' "$cli_signature" | grep -F 'TeamIdentifier=D2PR62RLT4'
  printf '%s\n' "$cli_signature" | grep -E 'flags=.*runtime'
  local agi_code="${app_path}/Contents/Resources/agi-code"
  if [ -d "$agi_code" ]; then verify_agi_code "$agi_code" "$expected_arch"; fi
  xcrun stapler validate "$app_path" || {
    xcrun stapler staple "$app_path"
    xcrun stapler validate "$app_path"
  }
}

verify_app "$out/mac/AGI Desktop.app" x86_64
verify_app "$out/mac-arm64/AGI Desktop.app" arm64

# A forgotten archive would take the Code window away from people who have it.
in_release=$(node -p 'require("./apps/desktop/electron/agiCodeSource.json").inRelease')
for folder in mac mac-arm64; do
  carried=false
  if [ -d "$out/$folder/AGI Desktop.app/Contents/Resources/agi-code" ]; then carried=true; fi
  if [ "$carried" != "$in_release" ]; then
    echo "ERROR: ${folder} carries AGI Code: ${carried}, agiCodeSource.json says: ${in_release}" >&2
    exit 1
  fi
done
echo "The released apps carry AGI Code: ${in_release}"

for dmg in "${dmgs[@]}"; do
  [ -s "$dmg" ] || { echo "ERROR: empty artifact $dmg" >&2; exit 1; }
  xcrun stapler validate "$dmg" || {
    xcrun stapler staple "$dmg"
    xcrun stapler validate "$dmg"
  }
done

for zip in "${zips[@]}"; do
  [ -s "$zip" ] || { echo "ERROR: empty artifact $zip" >&2; exit 1; }
done

# Local coding sessions spawn `agi app-server` from the bundle, so the CLI the
# signed app carries must speak the protocol this commit declares. It starts
# the arm64 copy, so this check needs an Apple silicon Mac.
node scripts/release/verify-cli-protocol-handshake.mjs \
  "$out/mac-arm64/AGI Desktop.app/Contents/Resources/agi-cli/agi"

# Notarization proves who built the installer, not which bytes arrived.
# /api/download/checksums serves this file, so the download page can only show
# a digest the release itself published.
(
  cd "$out"
  shasum -a 256 ./*.dmg ./*.zip | sed 's| \./| |' > SHA256SUMS
  shasum -a 256 -c SHA256SUMS
  cat SHA256SUMS
)

node --test scripts/lib/rollout/release-guards.test.mjs
node scripts/release/scan-release-artifact.mjs \
  "$out/mac/AGI Desktop.app" \
  "$out/mac-arm64/AGI Desktop.app"
