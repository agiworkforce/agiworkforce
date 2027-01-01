#!/bin/bash
input=$(cat)
file_path=$(echo "$input" | jq -r '.tool_input.file_path // empty')
[ -z "$file_path" ] && exit 0
[ -f "$file_path" ] || exit 0

case "$file_path" in
  *.ts|*.tsx|*.js|*.jsx|*.mjs|*.cjs|*.json|*.css|*.scss|*.md) ;;
  *) exit 0 ;;
esac

# The pinned copy only: npx would download an unpinned version when packages are not installed.
root=$(git -C "$(dirname "$file_path")" rev-parse --show-toplevel 2>/dev/null)
for prettier in "$root/node_modules/.bin/prettier" "$CLAUDE_PROJECT_DIR/node_modules/.bin/prettier"; do
  if [ -x "$prettier" ]; then
    cd "${root:-.}" && "$prettier" --write "$file_path" >/dev/null 2>&1
    break
  fi
done
exit 0
