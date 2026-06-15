#!/usr/bin/env bash
#
# Initializes a fresh git repository with a single baseline commit so a
# candidate's changes are easy to see (git status / git diff) while
# screensharing. Intended to be run after unzipping the repo.
#
# If the directory is already a git repo, it does nothing.

set -uo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")/.." && pwd)"
cd "$ROOT_DIR"

# Ephemeral identity so we never read or modify the candidate's global git
# config. It only labels this one baseline commit.
COMMIT_NAME="Legora Case"
COMMIT_EMAIL="case@legora.local"

if [ ! -x "$(command -v git)" ]; then
  echo "git is not installed — skipping git initialization."
  echo "Install git from https://git-scm.com/ and re-run 'pnpm run init-git'."
  exit 0
fi

# Skip if this directory is already a repo root.
if [ -e "$ROOT_DIR/.git" ]; then
  echo "Already a git repository — leaving history as-is."
  exit 0
fi

# Belt-and-suspenders: also skip if we're anywhere inside an existing work tree
# (e.g. unzipped into a folder that is itself under a git repo). This avoids
# accidentally creating commits in a parent repository.
if existing_top="$(git -C "$ROOT_DIR" rev-parse --show-toplevel 2>/dev/null)" \
  && [ -n "$existing_top" ]; then
  echo "Inside an existing git repository ($existing_top) — leaving it as-is."
  echo "Skipping git initialization to avoid touching that repo."
  exit 0
fi

echo "Initializing a fresh git repository for the case..."

# -b main keeps the default branch predictable across git versions.
if ! git init -b main >/dev/null 2>&1; then
  git init >/dev/null 2>&1
  git symbolic-ref HEAD refs/heads/main >/dev/null 2>&1 || true
fi

git add -A
git -c user.name="$COMMIT_NAME" -c user.email="$COMMIT_EMAIL" \
  commit -q -m "Baseline: Legora live coding case starting point"

echo "Done — created a baseline commit on 'main'."
echo "Your changes will now show up with 'git status' and 'git diff'."
