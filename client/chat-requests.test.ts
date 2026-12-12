import { describe, expect, it } from "vitest";
import type { AgentRequestSummary } from "../shared/contracts";
import { requestWhat } from "../shared/agent-display";
import { chatRequestsLine, FOOTER_INSET, turnInProgress, waitingForAgent } from "./chat-requests";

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

describe("the chat footer's line", () => {
  const at = Date.parse("2026-12-10T12:00:00.000Z");
  const waiting = (id: string, fields: Partial<AgentRequestSummary> = {}) =>
    ({ id, agentId: "a1", status: "pending", headline: null, unit: "rows", rows: 12, place: "orders", expiresAt: new Date(at + 18 * 60_000).toISOString(), ...fields }) as AgentRequestSummary;

  it("says what a request asks for: its headline, else its size and where", () => {
    expect(requestWhat({ headline: null, unit: "rows", rows: 12, place: "orders" })).toBe("change 12 rows in orders");
    expect(requestWhat({ headline: null, unit: "statements", rows: 1, place: "analytics" })).toBe("run 1 statement in analytics");
    expect(requestWhat({ headline: "add the connection Team PG", unit: "rows", rows: 0, place: "" })).toBe("add the connection Team PG");
  });

  it("leads with the request that expires first, counts the rest, and says when it expires", () => {
    const line = chatRequestsLine([waiting("late", { expiresAt: new Date(at + 25 * 60_000).toISOString() }), waiting("first"), waiting("other chat", { agentId: "a2", expiresAt: new Date(at + 60_000).toISOString() })], "a1", at);
    expect(line).toEqual({ lead: "change 12 rows in orders", rest: " · 1 more · expires in 18m", soon: false, firstId: "first" });
  });

  it("marks a request close to expiring, and says when it is about to go", () => {
    expect(chatRequestsLine([waiting("r", { expiresAt: new Date(at + 4 * 60_000).toISOString() })], "a1", at)).toMatchObject({ rest: " · expires in 4m", soon: true });
    expect(chatRequestsLine([waiting("r", { expiresAt: new Date(at + 30_000).toISOString() })], "a1", at)?.rest).toBe(" · expires in under a minute");
    expect(chatRequestsLine([waiting("r", { expiresAt: new Date(at - 1).toISOString() })], "a1", at)?.rest).toBe(" · expiring now");
  });

  it("is absent when this chat has nothing waiting", () => {
    expect(chatRequestsLine([waiting("r", { status: "done" }), waiting("x", { agentId: "a2" })], "a1", at)).toBeNull();
  });
});
