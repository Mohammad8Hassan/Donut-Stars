import { google } from "@ai-sdk/google";
import { anthropic } from "@ai-sdk/anthropic";
import type { JSONObject } from "@ai-sdk/provider";
import { createMockModel } from "./mockModel";

/*
 * NEW CONCEPT - "provider":
 * The Vercel AI SDK ("ai" package) gives one common API (streamText, etc.).
 * Each AI company has a small adapter package called a *provider*
 * (@ai-sdk/google, @ai-sdk/anthropic). `google("model-id")` returns a model
 * object the SDK knows how to talk to. Because everything else in the app only
 * sees that model object, switching AI companies = changing ONE line, here.
 *
 * Both providers read their API key from an env var automatically:
 *   google    -> GOOGLE_GENERATIVE_AI_API_KEY
 *   anthropic -> ANTHROPIC_API_KEY
 */

// Model IDs live in constants so they're easy to find and change.
// NOTE: the Gemini free tier only allows ~20 requests PER DAY per model per Google project - dev testing can use it up fast.
const GEMINI_MODEL = "gemini-3.1-flash-lite"; // free tier friendly, good for dev (Google retires old models fast - if you see "no longer available", change this)
const CLAUDE_MODEL = "claude-haiku-5-5"; // cheap + fast, used in production

export function getModelConfig() {
  // Provider-specific extra settings; typed explicitly so both branches match.
  let providerOptions: Record<string, JSONObject> = {};
  const provider = process.env.AI_PROVIDER ?? "google";

  // Fake model for UI testing - no API calls, no quota. See lib/ai/mockModel.ts.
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
      // Gemini 3 models "think" before answering, and hidden thinking tokens
      // count against our maxOutputTokens cap (a small cap could cut the JSON
      // off). "low" keeps thinking minimal. (Older 2.5 models used
      // `thinkingBudget: 0` for this; Gemini 3 uses `thinkingLevel` instead,
      // and not every level is supported by every model - "minimal" is rejected
      // by gemini-3.5-flash.)
      providerOptions,
    };
  }

  // Fail loudly on typos like AI_PROVIDER=gemini instead of silently picking one.
  throw new Error(`Unknown AI_PROVIDER "${provider}" (use "google", "anthropic" or "mock")`);
}
