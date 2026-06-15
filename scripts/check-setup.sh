#!/usr/bin/env bash
#
# Legora live coding case — environment check.
#
# Send this single file to a candidate to run BEFORE the interview

set -uo pipefail

# ---- requirements -----------------------------------------------------------
NODE_MIN_MAJOR=18
PNPM_MIN_MAJOR=9
DB_PORT="${DB_PORT:-5433}"
API_PORT=4001
WEB_PORT=5173

# ---- pretty output ----------------------------------------------------------
if [ -t 1 ]; then
  RED=$'\033[0;31m'; GREEN=$'\033[0;32m'; YELLOW=$'\033[0;33m'
  BLUE=$'\033[0;34m'; BOLD=$'\033[1m'; RESET=$'\033[0m'
else
  RED=''; GREEN=''; YELLOW=''; BLUE=''; BOLD=''; RESET=''
fi

failures=0
warnings=0

ok()   { printf "  ${GREEN}\xE2\x9C\x93${RESET} %s\n" "$1"; }
fail() { printf "  ${RED}\xE2\x9C\x97${RESET} %s\n" "$1"; failures=$((failures + 1)); }
warn() { printf "  ${YELLOW}!${RESET} %s\n" "$1"; warnings=$((warnings + 1)); }
info() { printf "  ${BLUE}i${RESET} %s\n" "$1"; }
hint() { printf "      ${BLUE}\xE2\x86\xB3${RESET} %s\n" "$1"; }
section() { printf "\n${BOLD}%s${RESET}\n" "$1"; }

# Extracts the leading integer (major version) from a version string.
major_version() {
  printf "%s" "$1" | grep -oE '[0-9]+' | head -n1
}

# These instructions target macOS. Homebrew is preferred when available.
if command -v brew >/dev/null 2>&1; then
  HAS_BREW=1
else
  HAS_BREW=0
fi

# ---- install / debug instructions per tool (macOS) --------------------------
how_to_install_node() {
  hint "How to install Node.js >= ${NODE_MIN_MAJOR} (macOS):"
  if [ "$HAS_BREW" -eq 1 ]; then
    hint "  brew install node"
  else
    hint "  install Homebrew first (https://brew.sh), then: brew install node"
    hint "  or download the LTS installer from https://nodejs.org/"
  fi
  hint "  verify with: node --version"
}

how_to_install_pnpm() {
  hint "How to install pnpm >= ${PNPM_MIN_MAJOR} (macOS):"
  if [ "$HAS_BREW" -eq 1 ]; then
    hint "  brew install pnpm"
  else
    hint "  corepack enable && corepack prepare pnpm@latest --activate"
    hint "  or: npm install -g pnpm"
  fi
  hint "  verify with: pnpm --version"
}

how_to_install_git() {
  hint "How to install git (macOS):"
  if [ "$HAS_BREW" -eq 1 ]; then
    hint "  brew install git"
  else
    hint "  xcode-select --install   (or install Homebrew, then: brew install git)"
  fi
  hint "  verify with: git --version"
}

how_to_install_docker() {
  hint "How to install Docker (macOS, includes 'docker compose'):"
  if [ "$HAS_BREW" -eq 1 ]; then
    hint "  brew install --cask docker"
  else
    hint "  download Docker Desktop: https://www.docker.com/products/docker-desktop/"
  fi
  hint "  then open Docker Desktop once to finish setup"
  hint "  verify with: docker --version && docker compose version"
}

how_to_start_docker() {
  hint "How to start the Docker daemon (macOS):"
  hint "  open -a Docker    (or launch Docker Desktop), then wait for it to say 'running'"
  hint "  verify with: docker info"
}

# Detect whether we're running inside the cloned repo so we can run the
# repo-specific checks (.env, ports). When sent standalone these are skipped.
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"
REPO_DIR=""
for candidate in "$SCRIPT_DIR/.." "$PWD"; do
  if [ -f "$candidate/pnpm-workspace.yaml" ] && [ -d "$candidate/apps" ]; then
    REPO_DIR="$(cd "$candidate" && pwd)"
    break
  fi
done

printf "${BOLD}Legora live coding case — environment preflight${RESET}\n"
printf "Checking that your machine is ready for the interview.\n"
printf "${YELLOW}Note:${RESET} you'll receive the OpenRouter API key at the start of the\n"
printf "interview, so a missing/empty key below is expected and not a problem.\n"

# ---- Node.js ----------------------------------------------------------------
section "Node.js (>= ${NODE_MIN_MAJOR})"
if command -v node >/dev/null 2>&1; then
  node_version="$(node --version 2>/dev/null)"
  node_major="$(major_version "$node_version")"
  if [ -n "$node_major" ] && [ "$node_major" -ge "$NODE_MIN_MAJOR" ]; then
    ok "node $node_version"
  else
    fail "node $node_version is too old (need >= ${NODE_MIN_MAJOR})"
    how_to_install_node
  fi
else
  fail "node is not installed"
  how_to_install_node
fi

# ---- pnpm -------------------------------------------------------------------
section "pnpm (>= ${PNPM_MIN_MAJOR})"
if command -v pnpm >/dev/null 2>&1; then
  pnpm_version="$(pnpm --version 2>/dev/null)"
  pnpm_major="$(major_version "$pnpm_version")"
  if [ -n "$pnpm_major" ] && [ "$pnpm_major" -ge "$PNPM_MIN_MAJOR" ]; then
    ok "pnpm $pnpm_version"
  else
    fail "pnpm $pnpm_version is too old (need >= ${PNPM_MIN_MAJOR})"
    how_to_install_pnpm
  fi
else
  fail "pnpm is not installed"
  how_to_install_pnpm
fi

# ---- git --------------------------------------------------------------------
section "git"
if command -v git >/dev/null 2>&1; then
  git_version="$(git --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n1)"
  ok "git ${git_version:-installed}"
else
  fail "git is not installed"
  how_to_install_git
fi

# ---- Docker -----------------------------------------------------------------
section "Docker"
if command -v docker >/dev/null 2>&1; then
  docker_version="$(docker --version 2>/dev/null | grep -oE '[0-9]+\.[0-9]+\.[0-9]+' | head -n1)"
  ok "docker ${docker_version:-installed}"

  # `docker compose` (v2) is what the project's setup uses.
  if docker compose version >/dev/null 2>&1; then
    compose_version="$(docker compose version --short 2>/dev/null)"
    ok "docker compose ${compose_version:-available}"
  else
    fail "docker compose (v2) is not available"
    hint "Update Docker Desktop to a recent version (compose v2 is bundled)"
  fi

  # The daemon has to actually be running for `docker compose up` to work.
  if docker info >/dev/null 2>&1; then
    ok "docker daemon is running"
  else
    fail "docker is installed but the daemon is not running"
    how_to_start_docker
  fi
else
  fail "docker is not installed"
  how_to_install_docker
fi

# ---- Repo-specific checks (only when run inside the cloned repo) -------------
if [ -n "$REPO_DIR" ]; then
  section "OpenRouter API key (provided at the interview)"
  ENV_FILE="$REPO_DIR/.env"
  if [ -f "$ENV_FILE" ]; then
    api_key="$(grep -E '^OPENROUTER_API_KEY=' "$ENV_FILE" | head -n1 | cut -d= -f2- | tr -d '[:space:]')"
    if [ -n "$api_key" ]; then
      ok "OPENROUTER_API_KEY is set"
    else
      info "OPENROUTER_API_KEY is empty — expected before the interview."
      hint "You'll be given the key at the start; paste it into .env then."
    fi
  else
    info ".env not created yet — expected (it's created by 'pnpm run setup')."
    hint "During setup you'll paste the key we provide into OPENROUTER_API_KEY."
  fi

  section "Ports"
  port_in_use() {
    if command -v lsof >/dev/null 2>&1; then
      lsof -i ":$1" -sTCP:LISTEN >/dev/null 2>&1
    elif command -v nc >/dev/null 2>&1; then
      nc -z localhost "$1" >/dev/null 2>&1
    else
      return 1
    fi
  }

  for entry in "$DB_PORT:Postgres" "$API_PORT:API server" "$WEB_PORT:Web frontend"; do
    port="${entry%%:*}"
    label="${entry#*:}"
    if port_in_use "$port"; then
      warn "port $port ($label) is already in use"
      hint "Stop whatever is using it, or it may be this app already running"
    else
      ok "port $port ($label) is free"
    fi
  done
else
  section "Repo checks"
  printf "  ${BLUE}i${RESET} Not running inside the cloned repo — skipping .env and port checks.\n"
  hint "After cloning, run 'pnpm run check' from the repo for the full check."
fi

# ---- Summary ----------------------------------------------------------------
section "Summary"
if [ "$failures" -eq 0 ] && [ "$warnings" -eq 0 ]; then
  printf "  ${GREEN}All checks passed — your machine is ready for the interview.${RESET}\n\n"
  exit 0
elif [ "$failures" -eq 0 ]; then
  printf "  ${YELLOW}Tooling looks good, with %d warning(s) to look at above.${RESET}\n\n" "$warnings"
  exit 0
else
  printf "  ${RED}%d required check(s) failed${RESET}" "$failures"
  [ "$warnings" -gt 0 ] && printf "${YELLOW} and %d warning(s)${RESET}" "$warnings"
  printf ".\n  Please fix the items marked ${RED}\xE2\x9C\x97${RESET} above before the interview and re-run.\n\n"
  exit 1
fi
