import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { defaultSettingsMiddleware, wrapLanguageModel, type LanguageModel } from "ai";

// CLINICLOVE_MODEL: "lmstudio:<model>" for local runs, "openai:<model>" (needs OPENAI_API_KEY),
// otherwise an AI Gateway model id.
export function getModel(id = process.env.CLINICLOVE_MODEL ?? (process.env.VERCEL ? "openai:gpt-5.4-mini" : "lmstudio:google/gemma-4-12b-qat")): LanguageModel {
  if (id.startsWith("lmstudio:")) {
    const lmstudio = createOpenAICompatible({
      name: "lmstudio",
      baseURL: process.env.LMSTUDIO_URL ?? "http://localhost:1234/v1",
      supportsStructuredOutputs: true,
    });
    // Gemma's hidden reasoning can use the whole output budget before any answer
    // (seen on long papers), so local runs turn it off.
    return wrapLanguageModel({
      model: lmstudio(id.slice("lmstudio:".length)),
      middleware: defaultSettingsMiddleware({
        settings: { temperature: 0, providerOptions: { lmstudio: { reasoningEffort: "none" } } },
      }),
    });
  }
  if (id.startsWith("openai:")) {
    if (!process.env.OPENAI_API_KEY) throw new Error("OPENAI_API_KEY is not set (put it in .env.local)");
    return createOpenAI()(id.slice("openai:".length)); // GPT-5 models reject temperature, so none is set
  }
  return id;
}
