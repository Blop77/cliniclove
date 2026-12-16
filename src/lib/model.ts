import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { defaultSettingsMiddleware, wrapLanguageModel, type LanguageModel } from "ai";

// CLINICLOVE_MODEL: "lmstudio:<model>" for local runs, otherwise an AI Gateway model id.
export function getModel(id = process.env.CLINICLOVE_MODEL ?? "lmstudio:google/gemma-4-12b-qat"): LanguageModel {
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
        settings: { providerOptions: { lmstudio: { reasoningEffort: "none" } } },
      }),
    });
  }
  return id;
}
