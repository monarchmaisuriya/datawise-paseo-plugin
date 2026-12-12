import { describe, expect, it } from "vitest";
import { toolPolicyLines } from "./tool-policy";

describe("tool policy note", () => {
  it("names each provider and the Datawise tools its policy blocks, and says nothing when none are", () => {
    expect(toolPolicyLines([])).toEqual([]);
    expect(toolPolicyLines([{ provider: "claude", tools: [] }])).toEqual([]);
    expect(toolPolicyLines([{ provider: "codex", tools: ["datawise_query", "datawise_read"] }])).toEqual(["Blocked by tool policy for codex: datawise_query, datawise_read"]);
  });
});
