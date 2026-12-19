#!/bin/sh
set -eu
cd "$(git rev-parse --show-toplevel)"
if git config --get core.hooksPath >/dev/null; then
  echo 'Custom hooks path configured. Integrate scripts/reference-transaction into your existing hooks.' >&2
  exit 1
fi
hook=$(git rev-parse --git-path hooks/reference-transaction)
if [ -e "$hook" ] && ! cmp -s scripts/reference-transaction "$hook"; then
  echo "Preserving existing hook at $hook" >&2
  exit 1
fi
gh auth status --active >/dev/null
mkdir -p "$(dirname "$hook")"
install -m 755 scripts/reference-transaction "$hook"
