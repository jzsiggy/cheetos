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

# Object storage (MinIO locally; S3-compatible)
S3_ENDPOINT=http://localhost:9000
S3_REGION=us-east-1
S3_ACCESS_KEY_ID=minioadmin
S3_SECRET_ACCESS_KEY=minioadmin
S3_BUCKET=chat-documents

# Redis (BullMQ job queue for document processing)
REDIS_URL=redis://localhost:6379

# Optional: set to embed documents with the real Voyage API (voyage-law-2).
# When unset, a deterministic local fake embedder is used so the pipeline runs.
# VOYAGE_API_KEY=
EOF
  echo "Created $ENV_FILE — add your OPENROUTER_API_KEY"
else
  echo "$ENV_FILE already exists, skipping"
fi

echo "Starting Postgres, MinIO and Redis..."
docker compose up -d db minio redis

echo "Waiting for Postgres to be ready..."
until docker compose exec db pg_isready -U postgres -q 2>/dev/null; do
  sleep 0.5
done

echo "Enabling pgvector extension..."
docker compose exec -T db psql -U postgres -d chat_dev -c "CREATE EXTENSION IF NOT EXISTS vector;"

echo "Pushing database schema..."
pnpm db:push

echo "Seeding database..."
pnpm db:seed

echo "Done!"
