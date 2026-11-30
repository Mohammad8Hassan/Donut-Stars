import { describe, it, expect } from "vitest";
import { getStatusLabel, isTerminalStatus } from "./orderStatus";

describe("getStatusLabel", () => {
  it("returns the label for a known status", () => {
    expect(getStatusLabel("preparing")).toBe("Preparing");
  });

  it("returns 'Out for Delivery' for 'out_for_delivery'", () => {
    expect(getStatusLabel("out_for_delivery")).toBe("Out for Delivery");
  });
  it("returns the input string with underscores replaced and capitalized for unknown statuses", () => {
    expect(getStatusLabel("unknown_status")).toBe("Unknown Status");
  });
});

describe("isTerminalStatus", () => {
  it.each([
    ["completed", true],
    ["cancelled", true],
    ["preparing", false],
    ["out_for_delivery", false],
    ["unknown_status", false],
  ])("isTerminalStatus(%s) -> %s", (status, expected) => {
    expect(isTerminalStatus(status)).toBe(expected);
  });
});
