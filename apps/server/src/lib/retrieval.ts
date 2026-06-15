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

// Ambient retrieval: nearest chunks across all of the chat's ready, non-deleted
// documents, greedily filling the token budget up to topK.
export async function retrieveContext(
  database: typeof db,
  embedder: Embedder,
  params: { chatId: string; queryText: string },
): Promise<RetrievedChunk[]> {
  const queryVec = await embedder.embedQuery(params.queryText);
  const literal = `[${queryVec.join(",")}]`;

  const result = await database.execute(sql`
    SELECT dc.id AS chunk_id, dc.file_id, f.name AS file_name,
           dc.section_path, dc.page, dc.content, dc.token_count,
           1 - (dc.embedding <=> ${literal}::vector) AS similarity
    FROM document_chunks dc
    JOIN files f ON f.id = dc.file_id
    WHERE f.chat_id = ${params.chatId}
      AND f.deleted_at IS NULL
      AND f.status = 'ready'
    ORDER BY dc.embedding <=> ${literal}::vector
    LIMIT ${RETRIEVAL_CONFIG.candidatePool}
  `);

  const rows = (result.rows ?? []) as unknown as ChunkRow[];

  const selected: RetrievedChunk[] = [];
  let tokens = 0;
  for (const r of rows) {
    if (selected.length >= RETRIEVAL_CONFIG.topK) break;
    const tc = Number(r.token_count);
    if (tokens + tc > RETRIEVAL_CONFIG.tokenBudget && selected.length > 0) break;
    selected.push({
      chunkId: r.chunk_id,
      fileId: r.file_id,
      fileName: r.file_name,
      sectionPath: r.section_path,
      page: r.page,
      content: r.content,
      tokenCount: tc,
      similarity: Number(r.similarity),
    });
    tokens += tc;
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
