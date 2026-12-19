#!/usr/bin/env bash
# Use the contributor's GitHub login when Actions cannot open PRs.
set -euo pipefail
branch=$(git symbolic-ref --short HEAD)
case "$branch" in
  main|backup-main) echo "Push changes from a short-lived branch." >&2; exit 1 ;;
esac
gh auth status --active >/dev/null
git push -u origin "HEAD:refs/heads/$branch"
pr=$(gh pr list --head "$branch" --base main --state open --json url -q '.[0].url')
if [[ -z "$pr" ]]; then
  gh pr create --base main --head "$branch" --fill
else
  echo "$pr"
fi
