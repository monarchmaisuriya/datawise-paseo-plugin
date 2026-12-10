import { describe, expect, it } from "vitest";
import type { AgentRequestSummary } from "../shared/contracts";
import { waitingForAgent } from "./chat-requests";

const request = (agentId: string, status: AgentRequestSummary["status"]) => ({ agentId, status }) as AgentRequestSummary;

describe("requests waiting for a chat", () => {
  it("counts only this agent's requests that still wait for an answer", () => {
    const list = [request("a", "pending"), request("a", "pending"), request("a", "done"), request("a", "running"), request("b", "pending")];
    expect(waitingForAgent(list, "a")).toBe(2);
    expect(waitingForAgent(list, "c")).toBe(0);
  });
});
