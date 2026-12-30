#!/usr/bin/env bash
set -euo pipefail
# shellcheck source=_lib.sh
source "$(dirname "${BASH_SOURCE[0]}")/_lib.sh"

usage() {
  printf '%s\n' 'Usage: release:android:smoke --aab /path/to/release.aab --serial emulator-N --version-code N'
}

aab=''
serial=''
expected_version=''
while [[ $# -gt 0 ]]; do
  case "$1" in
    --help|-h) usage; exit 0 ;;
    --aab|--serial|--version-code)
      [[ $# -ge 2 && -n "$2" ]] || die "missing value for $1"
      case "$1" in
        --aab) aab="$2" ;;
        --serial) serial="$2" ;;
        --version-code) expected_version="$2" ;;
      esac
      shift 2
      ;;
    *) die "unknown argument: $1" ;;
  esac
done

[[ "$aab" == /* && "$aab" == *.aab && -f "$aab" ]] || die "supply an absolute path to an AAB"
[[ "$serial" =~ ^emulator-[0-9]+$ ]] || die "select a disposable Android emulator with --serial"
[[ "$expected_version" =~ ^[1-9][0-9]*$ ]] || die "supply the AAB's expected --version-code"
for tool in adb bundletool keytool node python3 shasum; do
  require_cmd "$tool"
done

adb_path="$(command -v adb)"
device=("$adb_path" -s "$serial")
property() { "${device[@]}" shell getprop "$1" | tr -d '\r'; }
package="$(RELEASE_INTEGRITY_MODULE="${MOBILE_DIR}/scripts/release/verify-release-integrity.mjs" \
  node --input-type=module -e \
  'process.stdout.write((await import(process.env.RELEASE_INTEGRITY_MODULE)).CANONICAL_IDENTITY.androidPackage)')"
manifest() { bundletool dump manifest --bundle="$aab" --xpath="$1"; }
[[ "$(manifest '/manifest/@package')" == "$package" ]] || die "AAB package must be $package"
[[ "$(manifest '/manifest/@android:versionCode')" == "$expected_version" ]] ||
  die "AAB version code does not match $expected_version"
launcher="$(manifest '/manifest/application/activity[intent-filter[action/@android:name="android.intent.action.MAIN" and category/@android:name="android.intent.category.LAUNCHER"]]/@android:name')"
[[ "$launcher" == "$package".* ]] || die "AAB does not define an AGI launcher activity"
component="$package/.${launcher#"$package".}"

[[ "$(property ro.kernel.qemu)" == 1 && "$(property sys.boot_completed)" == 1 ]] ||
  die "$serial must be a fully booted emulator"
[[ "$("${device[@]}" shell am get-current-user | tr -d '\r')" == 0 ]] ||
  die "$serial must be using its primary emulator profile"

require_fresh_install() {
  local installed
  installed="$("${device[@]}" shell pm list packages --user 0 "$package" | tr -d '\r')"
  if grep -Fxq "package:$package" <<< "$installed"; then
    die "$package is already installed on $serial. Use a fresh disposable emulator."
  fi
}
require_fresh_install

evidence="$(mktemp -d "${TMPDIR:-/tmp}/agi-android-smoke.XXXXXXXX")"
remote_xml="/data/local/tmp/${evidence##*/}.xml"
log_start=''
cleanup() {
  local status=$?
  set +e
  if [[ -n "$log_start" ]]; then
    if ! "${device[@]}" exec-out screencap -p > "$evidence/launch.png" ||
      [[ ! -s "$evidence/launch.png" ]]; then
      log_err "could not capture Android screenshot"
      status=1
    fi
    if ! "${device[@]}" logcat -d -T "$log_start" -b main -b system -b crash > "$evidence/logcat.txt"; then
      log_err "could not capture Android logcat"
      status=1
    fi
    "${device[@]}" shell rm -f "$remote_xml" >/dev/null 2>&1
  fi
  rm -f "$evidence/device.apks" "$evidence/emulator-test.p12"
  log "Evidence: $evidence"
  exit "$status"
}
trap cleanup EXIT

{
  printf 'Serial: %s\nPackage: %s\nVersion code: %s\nLauncher: %s\n' "$serial" "$package" "$expected_version" "$component"
  printf 'API: %s\nABI: %s\n' "$(property ro.build.version.sdk)" "$(property ro.product.cpu.abilist)"
  printf 'Kernel page size: %s\n' "$("${device[@]}" shell getconf PAGESIZE | tr -d '\r')"
  shasum -a 256 "$aab"
} | tee "$evidence/build.txt"

keytool -genkeypair -keystore "$evidence/emulator-test.p12" -storetype PKCS12 \
  -storepass android -keypass android -alias android-smoke -dname 'CN=Android Smoke Test' \
  -keyalg RSA -keysize 2048 -validity 1 > "$evidence/prepare.txt" 2>&1
bundletool build-apks --bundle="$aab" --output="$evidence/device.apks" \
  --connected-device --device-id="$serial" --adb="$adb_path" \
  --ks="$evidence/emulator-test.p12" --ks-pass=pass:android --ks-key-alias=android-smoke \
  --key-pass=pass:android >> "$evidence/prepare.txt" 2>&1
require_fresh_install
bundletool install-apks --apks="$evidence/device.apks" --device-id="$serial" \
  --adb="$adb_path" >> "$evidence/prepare.txt" 2>&1

"${device[@]}" shell dumpsys package "$package" > "$evidence/package.txt"
grep -Eq "versionCode=${expected_version}([[:space:]]|$)" "$evidence/package.txt" ||
  die "installed package has a different version code"
resolved="$("${device[@]}" shell cmd package resolve-activity --brief \
  -a android.intent.action.MAIN -c android.intent.category.LAUNCHER "$package" | tr -d '\r' | tail -n 1)"
[[ "$resolved" == "$component" || "$resolved" == "$package/$launcher" ]] ||
  die "installed launcher does not match the AAB"

log_start="$("${device[@]}" shell "date '+%m-%d %H:%M:%S'" | tr -d '\r').000"
started=$SECONDS
"${device[@]}" shell am start -W -n "$component" | tee "$evidence/launch.txt"
grep -Eq '^Status: ok[[:space:]]*$' "$evidence/launch.txt" || die "launcher start failed"

ready_control() {
  python3 - "$evidence/window.xml" "$package" <<'PY'
import re
import sys
import xml.etree.ElementTree as ET

try:
    root = ET.parse(sys.argv[1])
except (OSError, ET.ParseError):
    sys.exit(1)

for node in root.iter("node"):
    if node.get("package") != sys.argv[2] or node.get("enabled") != "true":
        continue
    selector = node.get("resource-id", "").rsplit("/", 1)[-1]
    label = node.get("content-desc")
    button = selector in {"hero-cloud-btn", "hero-start-chatting-btn"} or label == "Continue with AGI Cloud"
    age_input = selector == "age-gate-input" or label == "Enter your age in years"
    bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
    if bounds:
        left, top, right, bottom = map(int, bounds.groups())
        if right > left and bottom > top and (
            (button and node.get("clickable") == "true")
            or (age_input and node.get("focusable") == "true")
        ):
            print(selector or label)
            sys.exit(0)
sys.exit(1)
PY
}

while ((SECONDS - started < 45)); do
  "${device[@]}" shell rm -f "$remote_xml"
  if "${device[@]}" shell uiautomator dump "$remote_xml" > "$evidence/ui-dump.txt" 2>&1 &&
    "${device[@]}" exec-out cat "$remote_xml" > "$evidence/window.xml"; then
    "${device[@]}" shell dumpsys activity activities > "$evidence/activity.txt"
    if grep -E 'topResumedActivity|ResumedActivity:' "$evidence/activity.txt" |
      grep -F -e " $component " -e " $package/$launcher " >/dev/null &&
      control="$(ready_control)"; then
      log_ok "Version $expected_version showed a usable control $((SECONDS - started)) s after the start: $control"
      exit 0
    fi
  fi
  sleep 1
done
die "launch did not show a usable onboarding control in the foreground"
