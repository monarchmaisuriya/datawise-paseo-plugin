import type { AgentRequestSummary } from "../shared/contracts";

export function waitingForAgent(requests: AgentRequestSummary[], agentId: string): number {
  return requests.filter((request) => request.agentId === agentId && request.status === "pending").length;
}

// Chat footers wait until the chat's turn has finished, so nothing sits inside a live reply.
export function turnInProgress(status: string | null | undefined): boolean {
  return status === undefined || status === null || status === "running" || status === "initializing";
}
