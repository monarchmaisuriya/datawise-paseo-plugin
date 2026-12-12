// One line per provider whose Paseo tool policy blocks Datawise tools, as of that provider's latest session open.
export function toolPolicyLines(blocked: readonly { provider: string; tools: readonly string[] }[]): string[] {
  return blocked.filter((entry) => entry.tools.length > 0).map((entry) => `Blocked by tool policy for ${entry.provider}: ${entry.tools.join(", ")}`);
}
