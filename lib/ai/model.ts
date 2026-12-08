import { google } from "@ai-sdk/google";
import { anthropic } from "@ai-sdk/anthropic";
import type { JSONObject } from "@ai-sdk/provider";
import { createMockModel } from "./mockModel";

const GEMINI_MODEL = "gemini-3.1-flash-lite"; // Google retires models quickly; update here if requests start failing
const CLAUDE_MODEL = "claude-haiku-5-5";

export function getModelConfig() {
  let providerOptions: Record<string, JSONObject> = {};
  const provider = process.env.AI_PROVIDER ?? "google";

  // UI testing without API calls, see mockModel.ts
  if (provider === "mock") {
    return { model: createMockModel(), providerOptions };
  }

  if (provider === "anthropic") {
    if (!process.env.ANTHROPIC_API_KEY) {
      throw new Error("AI_PROVIDER=anthropic but ANTHROPIC_API_KEY is not set");
    }
    return { model: anthropic(CLAUDE_MODEL), providerOptions };
  }

  if (provider === "google") {
    if (!process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
      throw new Error("AI_PROVIDER=google but GOOGLE_GENERATIVE_AI_API_KEY is not set");
    }
    providerOptions = { google: { thinkingConfig: { thinkingLevel: "low" } } };
    return {
      model: google(GEMINI_MODEL),
      // Thinking tokens count against maxOutputTokens, so keep thinking low
      providerOptions,
    };
  }

  throw new Error(`Unknown AI_PROVIDER "${provider}" (use "google", "anthropic" or "mock")`);
}
