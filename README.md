# Legora — Live Coding Case

Legal AI chat app built as a pnpm monorepo with a React frontend and an Express + tRPC + PostgreSQL backend. Core CRUD for chats/messages works end-to-end. The AI assistant responds synchronously via `openai.chat.completions.create()` against OpenRouter's OpenAI-compatible API.

## Tech Stack

- **Monorepo:** pnpm workspaces
- **Frontend:** React 19, Vite 6, TanStack Query, tRPC client
- **Backend:** Express 5, tRPC v11, Drizzle ORM
- **Database:** PostgreSQL

## Project Structure

```
apps/
  server/   # Express + tRPC API with Drizzle ORM
  web/      # React + Vite frontend
```

## Prerequisites

- [Node.js](https://nodejs.org/) 18+
- [pnpm](https://pnpm.io/) 9+
- [Docker](https://www.docker.com/) (Postgres runs via `docker compose`)
- [OpenRouter](https://openrouter.ai/) API key

## Getting Started

0. **Check your environment** (optional but recommended)
  ```sh
   pnpm run check
  ```
   Verifies Node, pnpm, Docker, your `.env`, and required ports before you start.
   The same check is available as a standalone script (`scripts/check-setup.sh`)
   that can be run on its own, even before getting access to the codebase:
  ```sh
   bash check-setup.sh
  ```
1. **Install dependencies**
  ```sh
   pnpm install
  ```
2. **Set up the database**
  ```sh
   pnpm run setup
  ```
   This initializes a fresh git repo (if one doesn't exist yet) with a baseline
   commit, creates a `.env` file in the repo root, starts Postgres in Docker,
   pushes the schema, and seeds sample chats. The git baseline means any changes
   you make show up cleanly under `git status` / `git diff`.
3. **Add your OpenRouter API key**
  Open `.env` and set `OPENROUTER_API_KEY`. The backend will not start without it.
4. **Start the app**
  ```sh
   pnpm dev
  ```
  - Frontend: [http://localhost:5173](http://localhost:5173)
  - API: [http://localhost:4001](http://localhost:4001)

## Scripts


| Script             | Description                                             |
| ------------------ | ------------------------------------------------------- |
| `pnpm run check`   | Verify prerequisites (Node, pnpm, Docker, env, ports)   |
| `pnpm run init-git`| Initialize a fresh git repo with a baseline commit      |
| `pnpm run setup`   | Init git, create `.env`, database, schema, and seed data |
| `pnpm dev`         | Start both servers in development mode                  |
| `pnpm db:generate` | Generate a new Drizzle migration from schema changes    |
| `pnpm db:migrate`  | Apply pending migrations                                |
| `pnpm db:push`     | Push the current Drizzle schema to the local database   |
| `pnpm db:seed`     | Seed the database with sample chats and messages        |


---

# Interview Cases

> **Format:** 90 min onsite
>
> - 15 min — Intro, problem statement, candidate explores codebase
> - 30 min — Planning & architecture discussion (whiteboard / verbal)
> - 45 min — Build with AI, review and refactor code


