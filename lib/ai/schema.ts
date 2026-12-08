import { z } from "zod";

// Shared by the API route and the client: no server-only imports here.

export const MAX_PICKS = 3;

// The model reports which task the message is in `mode`. The schema is flat (rather
// than a discriminated union) because that works more reliably across providers.
// Only list modes that have UI: the prompt offers all of them to the model.
// "clear" has no fields: the client confirms and clears the cart itself
export const ASSISTANT_MODES = ["picks", "box", "clarify", "clear"] as const;
export type AssistantMode = (typeof ASSISTANT_MODES)[number];

export const assistantSchema = z.object({
  // First, so it streams first
  mode: z.enum(ASSISTANT_MODES),

  // In "clarify" mode this is the follow-up question
  intro: z.string().max(160),

  // Ids only, so the model can't invent products or prices
  picks: z
    .array(
      z.object({
        id: z.string(),
        reason: z.string().max(120),
      })
    )
    .max(MAX_PICKS)
    .optional(),

  // The client drops unknown ids and caps the total at the box size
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

export type AssistantResult = z.infer<typeof assistantSchema>;

// Capped to limit input cost
export const MAX_MESSAGE_CHARS = 300;

export const requestSchema = z.object({
  message: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
});
