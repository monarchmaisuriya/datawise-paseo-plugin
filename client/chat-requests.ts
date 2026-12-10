import type { AgentRequestSummary } from "../shared/contracts";

export function waitingForAgent(requests: AgentRequestSummary[], agentId: string): number {
  return requests.filter((request) => request.agentId === agentId && request.status === "pending").length;
}
