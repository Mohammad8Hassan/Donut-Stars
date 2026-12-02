import { z } from "zod";

/*
 * NEW CONCEPT - "zod":
 * Zod is a library for describing the *shape* of data in code, e.g.
 * "an object with a string `intro` and an array of up to 3 picks".
 * One zod schema gives you three things at once:
 *   1. a runtime validator   (schema.safeParse(data) tells you if data matches)
 *   2. a TypeScript type     (z.infer<typeof schema>) - no need to write it twice
 *   3. a description the AI SDK can send to the model ("answer in this shape")
 *
 * NEW CONCEPT - "structured output":
 * Instead of letting the AI write free text, we hand it this schema and the SDK
 * forces/validates a JSON answer in exactly this shape. That's why the UI can
 * safely render cards from it.
 *
 * This file is imported by BOTH the API route (server) and the React component
 * (browser), so keep it free of server-only imports (no db, no env vars).
 */

export const MAX_PICKS = 3;

export const assistantSchema = z.object({
  // One short friendly sentence shown above the cards.
  intro: z.string().max(160),

  // The recommendations. NOTE: the model only gives us an `id` and a `reason`.
  // Name / price / image are looked up from the real menu using that id, so the
  // AI can never invent a product or a price.
  picks: z
    .array(
      z.object({
        id: z.string(), // must match a product id from the menu we gave the model
        reason: z.string().max(120), // why this item fits what the customer asked
      })
    )
    .max(MAX_PICKS),
});

// The TypeScript type derived from the schema above.
export type AssistantResult = z.infer<typeof assistantSchema>;

// What the browser sends to the API. Capping length here is a cost guardrail:
// shorter input = fewer input tokens = cheaper.
export const MAX_MESSAGE_CHARS = 300;

export const requestSchema = z.object({
  message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
});
