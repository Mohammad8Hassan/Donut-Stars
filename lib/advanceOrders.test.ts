import { describe, it, expect, vi, beforeEach } from "vitest";
import { advanceOrders } from "@/lib/advanceOrders";
import { db } from "@/lib/db";

// Replace the real MySQL pool with a fake. vi.mock is hoisted above the
// imports, so advanceOrders.ts receives this fake when it imports "@/lib/db".
vi.mock("@/lib/db", () => ({
  db: { query: vi.fn() },
}));

// `db.query` is now a spy. TypeScript doesn't know that, so we cast once here.
const query = db.query as unknown as ReturnType<typeof vi.fn>;

// mysql2 resolves `db.query` to a tuple: [resultHeader, fields].
// This helper builds the fake version so each test stays short.
const fakeResult = (affectedRows: number) => [{ affectedRows }, undefined];

describe("advanceOrders", () => {
  beforeEach(() => {
    // Wipe calls and canned answers so tests don't leak into each other.
    query.mockReset();
  });

  it("returns the affectedRows of each UPDATE under the right key", async () => {
    // TODO: arrange -> query.mockResolvedValueOnce(fakeResult(?)) twice,
    //       using DIFFERENT numbers (1st call = completed, 2nd = out_for_delivery)
    // TODO: act     -> await advanceOrders()
    // TODO: assert  -> toEqual({ advancedToCompleted: ?, advancedToOutForDelivery: ? })
  });

  it("runs exactly two UPDATE queries", async () => {
    // TODO: what does query need to return so the function doesn't crash?
    // TODO: assert on query's call count (hint: expect(query).toHaveBeenCalledTimes)
  });

  it("completes delivered orders BEFORE promoting preparing ones", async () => {
    // TODO: look at query.mock.calls[0][0] and query.mock.calls[1][0] (the SQL strings)
    // TODO: assert the first contains "'completed'" and the second "'out_for_delivery'"
    //       (hint: expect(string).toContain(...))
  });

  it("returns 0 for both counts when the result has no affectedRows", async () => {
    // TODO: make query resolve to something without affectedRows, e.g. [{}, undefined]
    // TODO: assert both counts are 0
  });
});
