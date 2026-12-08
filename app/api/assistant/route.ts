import { NextResponse } from "next/server";
import { streamText, Output, toTextStream, createTextStreamResponse } from "ai";
import { getModelConfig } from "@/lib/ai/model";
import { buildSystemPrompt } from "@/lib/ai/prompt";
import { assistantSchema, requestSchema } from "@/lib/ai/schema";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

export const dynamic = "force-dynamic";

// Cost guardrails
const PER_IP_LIMIT = 8;
const PER_IP_WINDOW_MS = 10 * 60 * 1000;
const PER_IP_DAILY_LIMIT = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const GLOBAL_DAILY_LIMIT = 500; // across all IPs
const MAX_OUTPUT_TOKENS = 300;

function tooManyRequests(retryAfterSeconds: number) {
  return NextResponse.json(
    { error: `Too many requests. Please try again in ${retryAfterSeconds}s.` },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
  );
}

export async function POST(req: Request) {
  try {
    // Kill switch
    if (process.env.AI_ASSISTANT_ENABLED === "false") {
      return NextResponse.json({ error: "Sprinkle is currently unavailable." }, { status: 503 });
    }

    // Per-IP checks come first so a blocked visitor doesn't use up the global budget.
    // Mock mode is free, so it skips the limits.
    const isMock = process.env.AI_PROVIDER === "mock";
    if (!isMock) {
      const ip = getClientIp(req);
      const checks = [
        checkRateLimit(`assistant:${ip}`, PER_IP_LIMIT, PER_IP_WINDOW_MS),
        checkRateLimit(`assistant-day:${ip}`, PER_IP_DAILY_LIMIT, DAY_MS),
        checkRateLimit("assistant:global", GLOBAL_DAILY_LIMIT, DAY_MS),
      ];
      const blocked = checks.find((c) => !c.allowed);
      if (blocked) return tooManyRequests(blocked.retryAfterSeconds);
    }

    const body = await req.json().catch(() => null);
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Please describe what you're craving (max 300 characters)." }, { status: 400 });
    }

    // Mock-only trigger for testing the 429 UI
    if (isMock && parsed.data.message.toLowerCase().includes("#429")) return tooManyRequests(42);

    const { model, providerOptions } = getModelConfig();
    const result = streamText({
      model,
      providerOptions,
      instructions: await buildSystemPrompt(),
      prompt: parsed.data.message,
      output: Output.object({ schema: assistantSchema }),
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      temperature: 0.3,
      // No retries: each one is another billed request, and the customer can ask again
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(20_000), // aborts don't reach onError
      // Stream errors don't throw, so the catch below never sees them
      onError: ({ error }) => console.error("POST /api/assistant stream error:", error),
      onAbort: () => console.warn("POST /api/assistant aborted (20s timeout or client disconnected)"),
      // Surface empty or truncated answers

      onFinish: (e) => {
        if (e.finishReason !== "stop" || !e.text) {
          console.warn("POST /api/assistant unusual finish:", e.finishReason, "textLength:", e.text?.length ?? 0, "usage:", JSON.stringify(e.usage));
        }
      },
    });

    return createTextStreamResponse({ stream: toTextStream({ stream: result.stream }) });
  } catch (err) {
    console.error("POST /api/assistant error:", err);
    return NextResponse.json({ error: "Sprinkle had a problem. Please try again." }, { status: 500 });
  }
}
