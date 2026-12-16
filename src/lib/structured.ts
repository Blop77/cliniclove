import { streamText, Output, type LanguageModel } from "ai";
import type { z } from "zod";

// Running token totals for this process (the eval reports cost from these).
export const usageTotals = { calls: 0, inputTokens: 0, outputTokens: 0 };

// Structured output over a streamed response. Streaming matters for slow local
// models: a non-streamed request sends no headers until generation ends, and
// Node's fetch gives up waiting for headers after 300 s.
export async function generateStructured<T>(opts: {
  model: LanguageModel;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  maxOutputTokens: number;
  agent: string; // used in error messages
}): Promise<T> {
  let streamError: unknown;
  const result = streamText({
    model: opts.model,
    maxOutputTokens: opts.maxOutputTokens,
    system: opts.system,
    prompt: opts.prompt,
    output: Output.object({ schema: opts.schema }),
    onError: ({ error }) => { streamError = error; },
  });
  await result.consumeStream();
  if (streamError) throw new Error(`${opts.agent} failed: ${(streamError as Error).message ?? streamError}`);
  const usage = await result.usage;
  usageTotals.calls += 1;
  usageTotals.inputTokens += usage.inputTokens ?? 0;
  usageTotals.outputTokens += usage.outputTokens ?? 0;
  const finishReason = await result.finishReason;
  if (finishReason !== "stop") throw new Error(`${opts.agent} stopped early (finish reason: ${finishReason})`);
  return (await result.output) as T;
}
