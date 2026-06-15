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

export const OPENROUTER_MODEL = 'meta-llama/llama-3.1-70b-instruct';
