import OpenAI from 'openai';
import { env } from '../env';

export const openai = new OpenAI({
  apiKey: env.OPENROUTER_API_KEY,
  baseURL: 'https://openrouter.ai/api/v1',
  defaultHeaders: {
    'HTTP-Referer': 'http://localhost:5173',
    'X-Title': 'Legora Live Coding Case',
  },
});

export const SYSTEM_PROMPT = 'You are a helpful legal assistant.';

// Appended when document context is supplied for a turn.
export const CITATION_INSTRUCTIONS =
  'You are given numbered context blocks drawn from the documents in this chat. ' +
  'When a statement in your answer is supported by a block, cite it inline using its ' +
  'bracketed number, e.g. [1] or [2]. Only cite numbers that appear in the provided ' +
  'context, and cite the specific block(s) you actually used. If the context does not ' +
  'contain the answer, say so rather than guessing.';

export const OPENROUTER_MODEL = 'meta-llama/llama-3.1-70b-instruct';
