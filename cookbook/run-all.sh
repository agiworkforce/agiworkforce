#!/usr/bin/env bash
# Run every recipe, in TypeScript and in Python, against one gateway, and say which passed.
#
#   ./run-all.sh --base-url "$AGI_BASE_URL" --api-key "$AGI_API_KEY" [--model <id>]
#                [--only 01,02] [--skip 06] [--lang ts|py|both]
#
# Flags beat the environment, and the environment beats a .env file in this folder.
# Each run's output is saved under runs/<time>/ so you can read it afterwards.
# A recipe passes when its script exits with 0. Every script checks its own answer.
set -uo pipefail
cd "$(dirname "$0")"

if [[ -f .env ]]; then set -a; source .env; set +a; fi

only=""; skip=""; lang="both"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --base-url) export AGI_BASE_URL="$2"; shift 2 ;;
    --api-key) export AGI_API_KEY="$2"; shift 2 ;;
    --model) export AGI_MODEL="$2"; shift 2 ;;
    --only) only="$2"; shift 2 ;;
    --skip) skip="$2"; shift 2 ;;
    --lang) lang="$2"; shift 2 ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) echo "Unknown flag: $1" >&2; exit 2 ;;
  esac
done

if [[ -z "${AGI_BASE_URL:-}" || -z "${AGI_API_KEY:-}" ]]; then
  echo "Set AGI_BASE_URL and AGI_API_KEY, or pass --base-url and --api-key." >&2
  exit 2
fi

python="${PYTHON:-python3}"
if [[ -x .venv/bin/python ]]; then python=".venv/bin/python"; fi
tsx="./node_modules/.bin/tsx"
if [[ ! -x "$tsx" ]]; then tsx="npx --yes tsx"; fi

out="runs/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$out"

wanted() {
  local id="${1%%-*}"
  if [[ -n "$only" && ",$only," != *",$id,"* ]]; then return 1; fi
  if [[ -n "$skip" && ",$skip," == *",$id,"* ]]; then return 1; fi
  return 0
}

failed=0
rows=()
for dir in [0-9][0-9]-*/; do
  recipe="${dir%/}"
  wanted "$recipe" || continue
  for kind in ts py; do
    if [[ "$lang" != "both" && "$lang" != "$kind" ]]; then continue; fi
    log="$out/$recipe.$kind.txt"
    start=$SECONDS
    if [[ "$kind" == "ts" ]]; then
      $tsx "$recipe/main.ts" > "$log" 2>&1
    else
      "$python" "$recipe/main.py" > "$log" 2>&1
    fi
    code=$?
    took=$((SECONDS - start))
    if [[ $code -eq 0 ]]; then status="pass"; else status="FAIL"; failed=$((failed + 1)); fi
    rows+=("$(printf '%-28s %-3s %-5s %4ss' "$recipe" "$kind" "$status" "$took")")
    echo "${rows[${#rows[@]}-1]}"
    if [[ $code -ne 0 ]]; then sed 's/^/    | /' "$log" | tail -n 12; fi
  done
done

echo
echo "Output saved in $out"
if [[ $failed -gt 0 ]]; then echo "$failed run(s) failed."; exit 1; fi
echo "All runs passed."
