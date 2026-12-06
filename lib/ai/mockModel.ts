import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import type { LanguageModelV4Prompt, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { getAssistantMenu } from "./prompt";
import type { AssistantResult } from "./schema";

/*
 * NEW CONCEPT - "mock model":
 * A fake AI model that never calls Google/Anthropic, so it costs nothing and
 * uses no quota. `MockLanguageModelV4` comes from the AI SDK itself ("ai/test")
 * and plugs into streamText() exactly like a real model. That means the route,
 * the structured-output parsing and the UI are all exercised for real - only
 * the "brain" is fake.
 *
 * Turn it on with AI_PROVIDER=mock in .env.local (and restart `npm run dev`).
 *
 * Type these "magic words" anywhere in your message to test different UI states:
 *   #box    -> mode "box": a pre-filled box of a random available size
 *   #clarify -> mode "clarify": the assistant asks a follow-up question
 *   #empty  -> intro only, no picks (like an off-topic request)
 *   #two    -> only 2 picks instead of 3
 *   #slow   -> long wait before the first token + slow streaming (loading states)
 *   #error  -> the fake provider fails (like Gemini's 503 "high demand")
 *   #429    -> the route answers "too many requests" (handled in route.ts)
 */

const MOCK_REASONS = [
  "A crowd favourite that matches what you described.",
  "Light, fresh and easy to love - a great pick for this.",
  "Pairs nicely with the others for a well-rounded order.",
  "Rich and satisfying, perfect if you want a real treat.",
];

// The prompt the SDK hands the model is a list of messages; the customer's
// text is in the last "user" message.
function lastUserText(prompt: LanguageModelV4Prompt): string {
  const lastUser = [...prompt].reverse().find((m) => m.role === "user");
  if (!lastUser || lastUser.role !== "user") return "";
  return lastUser.content
    .map((part) => (part.type === "text" ? part.text : ""))
    .join(" ");
}

// Fisher-Yates shuffle: a standard way to randomly reorder an array.
function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function createMockModel() {
  return new MockLanguageModelV4({
    // doStream is what streamText calls to get the model's answer as a stream.
    doStream: async ({ prompt }) => {
      const message = lastUserText(prompt).toLowerCase();

      if (message.includes("#error")) {
        // Behaves like a provider failure: streamText reports it via onError.
        throw new Error("Mock provider error (#error) - simulating a 503 'high demand'");
      }

      // Build a fake answer that uses REAL menu ids, so the UI can resolve them.
      const menu = await getAssistantMenu();
      let result: AssistantResult;

      if (message.includes("#clarify")) {
        result = { mode: "clarify", intro: "(Mock) Sweet or something more savoury - and is it just for you?" };
      } else if (message.includes("#box")) {
        // Random box size, then random donuts whose quantities add up to it.
        const size = shuffle(menu.boxes)[0]?.size ?? 6;
        const counts = new Map<string, number>();
        const flavours = shuffle(menu.donuts).slice(0, 3); // 3 different flavours
        for (let i = 0; i < size && flavours.length > 0; i++) {
          const id = flavours[i % flavours.length].id;
          counts.set(id, (counts.get(id) ?? 0) + 1);
        }
        result = {
          mode: "box",
          intro: `(Mock) Here's a box of ${size} I put together for you!`,
          box: { size, donuts: Array.from(counts, ([id, quantity]) => ({ id, quantity })) },
        };
      } else if (message.includes("#empty")) {
        result = { mode: "picks", intro: "Sorry, I can only help with our donuts and drinks!", picks: [] };
      } else {
        const count = message.includes("#two") ? 2 : 3;
        const picks = shuffle([...menu.donuts, ...menu.drinks])
          .slice(0, count)
          .map((item, i) => ({ id: item.id, reason: MOCK_REASONS[i % MOCK_REASONS.length] }));
        result = { mode: "picks", intro: "(Mock) Here are a few picks I think you'll love!", picks };
      }

      // Split the JSON into small pieces so it "types out" like a real model.
      const json = JSON.stringify(result);
      const pieces = json.match(/.{1,12}/g) ?? [json];
      const slow = message.includes("#slow");

      const chunks: LanguageModelV4StreamPart[] = [
        { type: "text-start", id: "mock-text" },
        ...pieces.map((delta): LanguageModelV4StreamPart => ({ type: "text-delta", id: "mock-text", delta })),
        { type: "text-end", id: "mock-text" },
        {
          type: "finish",
          finishReason: { unified: "stop", raw: undefined },
          usage: {
            inputTokens: { total: 0, noCache: 0, cacheRead: undefined, cacheWrite: undefined },
            outputTokens: { total: 0, text: 0, reasoning: undefined },
          },
        },
      ];

      return {
        // simulateReadableStream emits the chunks with delays, like a network stream.
        stream: simulateReadableStream({
          chunks,
          initialDelayInMs: slow ? 3000 : 500, // "thinking" time before the first token
          chunkDelayInMs: slow ? 200 : 40,
        }),
      };
    },
  });
}
