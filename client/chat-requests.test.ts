import { describe, expect, it } from "vitest";
import type { AgentRequestSummary } from "../shared/contracts";
import { FOOTER_INSET, turnInProgress, waitingForAgent } from "./chat-requests";

const request = (agentId: string, status: AgentRequestSummary["status"]) => ({ agentId, status }) as AgentRequestSummary;

describe("requests waiting for a chat", () => {
  it("counts only this agent's requests that still wait for an answer", () => {
    const list = [request("a", "pending"), request("a", "pending"), request("a", "done"), request("a", "running"), request("b", "pending")];
    expect(waitingForAgent(list, "a")).toBe(2);
    expect(waitingForAgent(list, "c")).toBe(0);
  });
});

describe("turns", () => {
  it("chat footers wait while the turn runs, starts or is not known yet", () => {
    expect([turnInProgress("running"), turnInProgress("initializing"), turnInProgress(null), turnInProgress(undefined)]).toEqual([true, true, true, true]);
    expect([turnInProgress("idle"), turnInProgress("error"), turnInProgress("closed")]).toEqual([false, false, false]);
  });
});

describe("footer placement", () => {
  it("sits 24 px below the last row and 8 px in from the chat column", () => {
    expect(FOOTER_INSET).toEqual({ marginTop: 24, paddingHorizontal: 8 });
  });
});
