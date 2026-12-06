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

/*
 * NEW CONCEPT - "mode" (intent classification):
 * The customer just types naturally ("box of 6 for a party", "something
 * fruity"). The model decides WHICH task that is and reports it in `mode`.
 * The UI then shows a different result for each mode.
 *
 * The schema is "flat": every mode's fields live side by side and are optional,
 * and only the fields for the chosen mode get filled. (Zod also has
 * discriminatedUnion for "exactly one of these shapes", but flat schemas work
 * more reliably across AI providers.)
 *
 * Add a mode here ONLY once its UI exists - the prompt lists these, so the
 * model would otherwise pick a mode the app can't show yet.
 */
export const ASSISTANT_MODES = ["picks", "box", "clarify"] as const;
export type AssistantMode = (typeof ASSISTANT_MODES)[number];

export const assistantSchema = z.object({
  // Listed FIRST so it streams first: the UI knows what to render early.
  mode: z.enum(ASSISTANT_MODES),

  // One short friendly sentence. In "clarify" mode this IS the follow-up question.
  intro: z.string().max(160),

  // mode "picks": 2-3 recommendations. NOTE: only an `id` and a `reason` -
  // name / price / image are looked up from the real menu using that id, so the
  // AI can never invent a product or a price.
  picks: z
    .array(
      z.object({
        id: z.string(), // must match a product id from the menu we gave the model
        reason: z.string().max(120), // why this item fits what the customer asked
      })
    )
    .max(MAX_PICKS)
    .optional(),

  // mode "box": a pre-filled box. `size` picks the box product (3/6/12);
  // `donuts` are donut ids with how many of each. The UI double-checks all of
  // it (unknown ids dropped, total trimmed/padded to the box size).
  box: z
    .object({
      size: z.number().int(),
      donuts: z
        .array(
          z.object({
            id: z.string(),
            quantity: z.number().int().min(1),
          })
        )
        .max(12),
    })
    .optional(),
});

// The TypeScript type derived from the schema above.
export type AssistantResult = z.infer<typeof assistantSchema>;

// What the browser sends to the API. Capping length here is a cost guardrail:
// shorter input = fewer input tokens = cheaper.
export const MAX_MESSAGE_CHARS = 300;

export const requestSchema = z.object({
  message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
});
