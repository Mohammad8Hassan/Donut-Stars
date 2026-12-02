import { NextResponse } from "next/server";
import { streamText, Output, toTextStream, createTextStreamResponse } from "ai";
import { getModelConfig } from "@/lib/ai/model";
import { buildSystemPrompt } from "@/lib/ai/prompt";
import { assistantSchema, requestSchema } from "@/lib/ai/schema";
import { checkRateLimit, getClientIp } from "@/lib/rateLimit";

// Never cache: every request is a fresh AI call.
export const dynamic = "force-dynamic";

/* ---------- Cost guardrails (tune these numbers) ---------- */
const PER_IP_LIMIT = 8; // requests...
const PER_IP_WINDOW_MS = 10 * 60 * 1000; // ...per 10 minutes, per IP
const PER_IP_DAILY_LIMIT = 30; // hard daily cap per IP
const DAY_MS = 24 * 60 * 60 * 1000;
const GLOBAL_DAILY_LIMIT = 500; // whole-site cap: protects the wallet from many different IPs
const MAX_OUTPUT_TOKENS = 300; // NEW CONCEPT - "token": roughly 3/4 of a word. Models charge per token in AND out.

function tooManyRequests(retryAfterSeconds: number) {
  return NextResponse.json(
    { error: `Too many requests. Please try again in ${retryAfterSeconds}s.` },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
  );
}

export async function POST(req: Request) {
  try {
    // 0) Kill switch.
    if (process.env.AI_ASSISTANT_ENABLED === "false") {
      return NextResponse.json({ error: "The assistant is currently unavailable." }, { status: 503 });
    }

    // 1) Rate limit by IP (reuses the same helper the login route uses).
    //    Order matters: check the per-IP limits first so a blocked visitor
    //    doesn't use up the global budget.
    //    Skipped in mock mode: fake answers cost nothing, and you'd hit the
    //    limit fast while clicking around the UI (type "#429" to test it instead).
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

    // 2) Validate the body with zod. Never trust what the browser sends.
    //    safeParse returns { success, data | error } instead of throwing.
    const body = await req.json().catch(() => null);
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Please describe what you're craving (max 300 characters)." }, { status: 400 });
    }

    // Mock-only: let the UI's 429 handling be tested without spamming requests.
    if (isMock && parsed.data.message.toLowerCase().includes("#429")) return tooManyRequests(42);

    // 3) Ask the model. streamText starts the request and gives us a stream back
    //    right away instead of waiting for the full answer.
    const { model, providerOptions } = getModelConfig();
    const result = streamText({
      model,
      providerOptions,
      instructions: await buildSystemPrompt(), // the "system prompt" (`system` is the deprecated name for this option)
      prompt: parsed.data.message,
      // `output` tells the SDK: the answer must be JSON matching this zod schema.
      output: Output.object({ schema: assistantSchema }),
      maxOutputTokens: MAX_OUTPUT_TOKENS, // cost guardrail: hard cap on the answer size
      temperature: 0.3, // low = more consistent, less "creative"
      // No automatic retries. Each retry is another real request against the
      // (tiny) free-tier quota, and the usual failure - a 503 "high demand" - is
      // unlikely to clear up within the ~2s the SDK waits before retrying.
      // The customer can just press "Ask" again.
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(20_000), // give up after 20s so a hung model can't leave the UI spinning forever (note: an abort is silent - it is NOT reported to onError)
      // streamText reports failures THROUGH the stream, not by throwing, so our
      // try/catch below never sees them. Without this callback an upstream error
      // (bad model name, provider overloaded...) is completely silent.
      onError: ({ error }) => console.error("POST /api/assistant stream error:", error),
      // An abort (our 20s timeout, or the browser closing the request) is NOT an
      // error, so onError never fires for it. Log it separately so a "silent"
      // failure leaves a trace.
      onAbort: () => console.warn("POST /api/assistant aborted (20s timeout or client disconnected)"),
      // Log only the unusual endings (empty text or a finish reason other than "stop")
      // so a model that "succeeds" with no usable output is visible in the terminal.
      onFinish: (e) => {
        if (e.finishReason !== "stop" || !e.text) {
          console.warn("POST /api/assistant unusual finish:", e.finishReason, "textLength:", e.text?.length ?? 0, "usage:", JSON.stringify(e.usage));
        }
      },
    });

    // 4) Stream the partial JSON to the browser as it's generated.
    //    The client hook `useObject` knows how to read this format.
    //    `result.stream` is every event (text, finish, errors...); toTextStream
    //    keeps only the text pieces, and createTextStreamResponse wraps them in
    //    an HTTP response. (Replaces the deprecated result.toTextStreamResponse().)
    return createTextStreamResponse({ stream: toTextStream({ stream: result.stream }) });
  } catch (err) {
    console.error("POST /api/assistant error:", err);
    return NextResponse.json({ error: "The assistant had a problem. Please try again." }, { status: 500 });
  }
}
