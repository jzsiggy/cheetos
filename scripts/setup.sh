#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]:-$0}")" && pwd)"

# Make sure the unzipped project is git-tracked so changes are easy to follow.
bash "$SCRIPT_DIR/init-git.sh"

ENV_FILE=".env"

if [ ! -f "$ENV_FILE" ]; then
  cat > "$ENV_FILE" <<'EOF'
DATABASE_URL=postgresql://postgres:postgrespassword@localhost:5433/chat_dev
OPENROUTER_API_KEY=
PORT=4001
EOF
  echo "Created $ENV_FILE — add your OPENROUTER_API_KEY"
else
  echo "$ENV_FILE already exists, skipping"
fi

echo "Starting Postgres..."
docker compose up -d db

echo "Waiting for Postgres to be ready..."
until docker compose exec db pg_isready -U postgres -q 2>/dev/null; do
  sleep 0.5
done

echo "Pushing database schema..."
pnpm db:push

echo "Seeding database..."
pnpm db:seed

echo "Done!"
