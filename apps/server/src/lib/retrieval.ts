import { sql } from "drizzle-orm";
import { db } from "../db";
import type { Embedder } from "./embedder";

// Retrieval parameters — tune here.
export const RETRIEVAL_CONFIG = {
  topK: 12, // max chunks fed to the model
  tokenBudget: 4000, // max retrieved-context tokens
  candidatePool: 30, // nearest neighbours to consider before budgeting
  snippetLength: 240, // chars of a chunk shown in a citation
};

export interface RetrievedChunk {
  chunkId: string;
  fileId: string;
  fileName: string;
  sectionPath: string | null;
  page: number | null;
  content: string;
  tokenCount: number;
  similarity: number;
}

interface ChunkRow {
  chunk_id: string;
  file_id: string;
  file_name: string;
  section_path: string | null;
  page: number | null;
  content: string;
  token_count: number;
  similarity: number;
}

// Nearest chunks across the chat's ready, non-deleted documents, optionally
// scoped to a set of files.
async function searchChunks(
  database: typeof db,
  literal: string,
  chatId: string,
  opts: { fileIds?: string[]; limit: number },
): Promise<ChunkRow[]> {
  const fileFilter =
    opts.fileIds && opts.fileIds.length > 0
      ? sql`AND dc.file_id IN (${sql.join(
          opts.fileIds.map((id) => sql`${id}`),
          sql`, `,
        )})`
      : sql``;

  const result = await database.execute(sql`
    SELECT dc.id AS chunk_id, dc.file_id, f.name AS file_name,
           dc.section_path, dc.page, dc.content, dc.token_count,
           1 - (dc.embedding <=> ${literal}::vector) AS similarity
    FROM document_chunks dc
    JOIN files f ON f.id = dc.file_id
    WHERE f.chat_id = ${chatId}
      AND f.deleted_at IS NULL
      AND f.status = 'ready'
      ${fileFilter}
    ORDER BY dc.embedding <=> ${literal}::vector
    LIMIT ${opts.limit}
  `);

  return (result.rows ?? []) as unknown as ChunkRow[];
}

function toRetrieved(r: ChunkRow): RetrievedChunk {
  return {
    chunkId: r.chunk_id,
    fileId: r.file_id,
    fileName: r.file_name,
    sectionPath: r.section_path,
    page: r.page,
    content: r.content,
    tokenCount: Number(r.token_count),
    similarity: Number(r.similarity),
  };
}

// Retrieval with additive-guaranteed forcing: force-referenced documents get up
// to half the token budget reserved for their top chunks; the rest is filled
// ambiently across all ready documents and deduplicated. Forced chunks come
// first so their citation markers are stable and prominent.
export async function retrieveContext(
  database: typeof db,
  embedder: Embedder,
  params: { chatId: string; queryText: string; forcedFileIds?: string[] },
): Promise<RetrievedChunk[]> {
  const queryVec = await embedder.embedQuery(params.queryText);
  const literal = `[${queryVec.join(",")}]`;
  const { topK, tokenBudget, candidatePool } = RETRIEVAL_CONFIG;
  const forcedFileIds = params.forcedFileIds ?? [];

  const selected: RetrievedChunk[] = [];
  const seen = new Set<string>();
  let tokens = 0;

  const tryAdd = (r: ChunkRow, cap: number): boolean => {
    if (selected.length >= topK) return false;
    if (seen.has(r.chunk_id)) return true; // already included; keep scanning
    const tc = Number(r.token_count);
    if (tokens + tc > cap && selected.length > 0) return false;
    selected.push(toRetrieved(r));
    seen.add(r.chunk_id);
    tokens += tc;
    return true;
  };

  // 1. Forced documents: reserve up to half the budget for their top chunks.
  if (forcedFileIds.length > 0) {
    const forcedBudget = Math.floor(tokenBudget / 2);
    const forcedRows = await searchChunks(database, literal, params.chatId, {
      fileIds: forcedFileIds,
      limit: candidatePool,
    });
    for (const r of forcedRows) {
      if (!tryAdd(r, forcedBudget)) break;
    }
  }

  // 2. Ambient over all ready documents, filling the remaining budget.
  const ambientRows = await searchChunks(database, literal, params.chatId, {
    limit: candidatePool,
  });
  for (const r of ambientRows) {
    if (selected.length >= topK) break;
    tryAdd(r, tokenBudget);
  }

  return selected;
}

// Render retrieved chunks as numbered, source-labeled context blocks.
export function buildContextBlocks(chunks: RetrievedChunk[]): string {
  return chunks
    .map((c, i) => {
      const loc = [
        c.fileName,
        c.sectionPath,
        c.page != null ? `p.${c.page}` : null,
      ]
        .filter(Boolean)
        .join(" — ");
      return `[${i + 1}] (${loc})\n${c.content}`;
    })
    .join("\n\n");
}

// Extract the unique, in-range bracketed markers the model actually cited.
// Out-of-range numbers are ignored so a citation can't point at a block that
// wasn't retrieved.
export function parseCitedMarkers(content: string, maxMarker: number): number[] {
  const found = new Set<number>();
  for (const m of content.matchAll(/\[(\d+)\]/g)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= maxMarker) found.add(n);
  }
  return [...found].sort((a, b) => a - b);
}

export function snippetOf(content: string): string {
  const s = content.trim().replace(/\s+/g, " ");
  return s.length > RETRIEVAL_CONFIG.snippetLength
    ? s.slice(0, RETRIEVAL_CONFIG.snippetLength) + "…"
    : s;
}
