import { env } from "../env";
import { EMBEDDING_DIMENSIONS } from "../db/schema";

// Model name kept in one place; changing it (and the dimension in schema)
// means re-embedding all chunks.
export const EMBEDDING_MODEL = "voyage-law-2";

// Voyage distinguishes document vs. query embeddings for asymmetric retrieval.
export type EmbeddingInputType = "document" | "query";

export interface Embedder {
  readonly dimension: number;
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
}

// Real embeddings via the Voyage REST API.
class VoyageEmbedder implements Embedder {
  readonly dimension = EMBEDDING_DIMENSIONS;

  constructor(private readonly apiKey: string) {}

  private async embed(
    texts: string[],
    inputType: EmbeddingInputType,
  ): Promise<number[][]> {
    const res = await fetch("https://api.voyageai.com/v1/embeddings", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        input: texts,
        model: EMBEDDING_MODEL,
        input_type: inputType,
      }),
    });

    if (!res.ok) {
      // Throwing lets BullMQ retry (e.g. a 429 rate limit) before the file is
      // ultimately marked failed.
      throw new Error(`Voyage API ${res.status}: ${await res.text()}`);
    }

    const json = (await res.json()) as { data: { embedding: number[] }[] };
    return json.data.map((d) => d.embedding);
  }

  embedDocuments(texts: string[]): Promise<number[][]> {
    return this.embed(texts, "document");
  }

  async embedQuery(text: string): Promise<number[]> {
    const [vec] = await this.embed([text], "query");
    return vec;
  }
}

// Deterministic local fallback used when no Voyage key is configured. It's a
// hashing bag-of-words vectorizer: texts that share words get higher cosine
// similarity, so retrieval is lexically meaningful (not semantic) and the
// pipeline is fully runnable without a key.
export class FakeEmbedder implements Embedder {
  readonly dimension = EMBEDDING_DIMENSIONS;

  private vec(text: string): number[] {
    const v = new Array<number>(this.dimension).fill(0);
    const tokens = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
    for (const tok of tokens) {
      let h = 2166136261;
      for (let i = 0; i < tok.length; i++) {
        h ^= tok.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      const idx = (h >>> 0) % this.dimension;
      const sign = (h >>> 8) & 1 ? 1 : -1;
      v[idx] += sign;
    }
    let norm = Math.sqrt(v.reduce((a, b) => a + b * b, 0));
    if (norm === 0) {
      v[0] = 1; // empty text -> a fixed unit vector
      norm = 1;
    }
    return v.map((x) => x / norm);
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    return texts.map((t) => this.vec(t));
  }

  async embedQuery(text: string): Promise<number[]> {
    return this.vec(text);
  }
}

export const usingRealEmbeddings = Boolean(env.VOYAGE_API_KEY);

export const embedder: Embedder = env.VOYAGE_API_KEY
  ? new VoyageEmbedder(env.VOYAGE_API_KEY)
  : new FakeEmbedder();
