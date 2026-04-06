import OpenAI from "openai";
import { openai } from "./openai";
import { logger } from "./logger";

const EMBEDDING_MODEL = "text-embedding-3-small";
const MAX_BATCH_SIZE = 100;

export async function generateEmbedding(text: string): Promise<number[]> {
  const maxRetries = 3;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await openai.embeddings.create({
        model: EMBEDDING_MODEL,
        input: text,
      });
      return response.data[0].embedding;
    } catch (err: unknown) {
      if (attempt >= maxRetries) throw err;
      const isRateLimit = err instanceof OpenAI.APIError && err.status === 429;
      const delay = isRateLimit ? 5000 * attempt : 1000 * attempt;
      logger.warn({ attempt, delay }, "Retrying single embedding");
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw new Error("Unreachable");
}

export async function generateEmbeddings(texts: string[]): Promise<number[][]> {
  const results: number[][] = [];

  for (let i = 0; i < texts.length; i += MAX_BATCH_SIZE) {
    const batch = texts.slice(i, i + MAX_BATCH_SIZE);

    let retries = 0;
    const maxRetries = 3;

    while (retries < maxRetries) {
      try {
        const response = await openai.embeddings.create({
          model: EMBEDDING_MODEL,
          input: batch,
        });

        if (response.data.length !== batch.length) {
          throw new Error(
            `Embedding response count mismatch: expected ${batch.length}, got ${response.data.length}`
          );
        }
        const sorted = response.data.sort((a, b) => a.index - b.index);
        results.push(...sorted.map((d) => d.embedding));
        break;
      } catch (err: unknown) {
        retries++;
        if (retries >= maxRetries) {
          logger.error({ err, batchStart: i, batchSize: batch.length }, "Embedding batch failed after retries");
          throw err;
        }
        const isRateLimit = err instanceof OpenAI.APIError && err.status === 429;
        const delay = isRateLimit ? 5000 * retries : 1000 * retries;
        logger.warn({ retries, delay, batchStart: i }, "Retrying embedding batch");
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }

  return results;
}
