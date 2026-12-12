import type { AgentRequestSummary } from "../shared/contracts";
import { requestWhat } from "../shared/agent-display";

export function waitingForAgent(requests: AgentRequestSummary[], agentId: string): number {
  return requests.filter((request) => request.agentId === agentId && request.status === "pending").length;
}

// Chat footers wait until the chat's turn has finished, so nothing sits inside a live reply.
export function turnInProgress(status: string | null | undefined): boolean {
  return status === undefined || status === null || status === "running" || status === "initializing";
}

// Where a chat footer box sits. Paseo gives a footer no gap and no side inset, unlike chat rows (16 px between items,
// 8 px in from the column). 24 px above matches the 16 px gap under a Morphise step row, which pulls the next item up
// 8 px; boxes from several plugins stack 24 px apart.
export const FOOTER_INSET = { marginTop: 24, paddingHorizontal: 8 } as const;

// The chat footer's line for this chat's waiting requests, soonest to expire first: what the first one asks, how many
// more wait, and how long until the first expires (nothing is written if it does). `soon` under five minutes, so the
// footer can say it plainly. Null when none wait.
export function chatRequestsLine(requests: readonly AgentRequestSummary[], agentId: string, now: number): { lead: string; rest: string; soon: boolean; firstId: string } | null {
  const waiting = requests.filter((request) => request.agentId === agentId && request.status === "pending").sort((a, b) => Date.parse(a.expiresAt) - Date.parse(b.expiresAt));
  const first = waiting[0];
  if (!first) return null;
  const left = Math.max(0, Date.parse(first.expiresAt) - now);
  const minutes = Math.ceil(left / 60_000);
  const expires = left <= 0 ? "expiring now" : minutes <= 1 ? "expires in under a minute" : `expires in ${minutes}m`;
  const more = waiting.length > 1 ? ` · ${waiting.length - 1} more` : "";
  return { lead: requestWhat(first), rest: `${more} · ${expires}`, soon: left < 5 * 60_000, firstId: first.id };
}
