import { simulateReadableStream } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import type { LanguageModelV4Prompt, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { getAssistantMenu } from "./prompt";
import type { AssistantResult } from "./schema";

/*
 * Fake model for UI work without API calls (AI_PROVIDER=mock).
 * Include one of these in a message to force a state:
 *   #box      box suggestion
 *   #clarify  follow-up question
 *   #clear    clear-cart confirmation
 *   #empty    intro only, no picks
 *   #two      2 picks
 *   #slow     slow first token and streaming
 *   #error    provider failure
 *   #429      rate limited (handled in route.ts)
 */

const MOCK_REASONS = [
  "A crowd favourite that matches what you described.",
  "Light, fresh and easy to love - a great pick for this.",
  "Pairs nicely with the others for a well-rounded order.",
  "Rich and satisfying, perfect if you want a real treat.",
];

function lastUserText(prompt: LanguageModelV4Prompt): string {
  const lastUser = [...prompt].reverse().find((m) => m.role === "user");
  if (!lastUser || lastUser.role !== "user") return "";
  return lastUser.content
    .map((part) => (part.type === "text" ? part.text : ""))
    .join(" ");
}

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
    doStream: async ({ prompt }) => {
      const message = lastUserText(prompt).toLowerCase();

      if (message.includes("#error")) {
        throw new Error("Mock provider error (#error) - simulating a 503 'high demand'");
      }

      // Use real menu ids so the UI can resolve them
      const menu = await getAssistantMenu();
      let result: AssistantResult;

      if (message.includes("#clarify")) {
        result = { mode: "clarify", intro: "(Mock) Sweet or something more savoury - and is it just for you?" };
      } else if (message.includes("#clear")) {
        result = { mode: "clear", intro: "(Mock) Want me to empty your cart?" };
      } else if (message.includes("#box")) {
        const size = shuffle(menu.boxes)[0]?.size ?? 6;
        const counts = new Map<string, number>();
        const flavours = shuffle(menu.donuts).slice(0, 3);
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

      // Chunked so it streams like a real response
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
        stream: simulateReadableStream({
          chunks,
          initialDelayInMs: slow ? 3000 : 500,
          chunkDelayInMs: slow ? 200 : 40,
        }),
      };
    },
  });
}
