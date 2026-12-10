import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rpc, type JobView } from "../shared/contracts";
import { ADAPTERS } from "./adapters";
import type { Adapter } from "./adapters/types";
import { Jobs } from "./jobs";
import { contributeServer } from "./plugin";
import { Store } from "./store";

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
  vi.restoreAllMocks();
});

describe("query history", () => {
  it("logs a history entry that could not be saved, and still reports the query", async () => {
    const folder = mkdtempSync(join(tmpdir(), "datawise-history-"));
    const handlers = new Map<string, (input: never) => Promise<unknown>>();
    const inputs = new Map<string, { parse(value: unknown): unknown }>();
    vi.spyOn(ADAPTERS, "sqlite").mockResolvedValue({ parse: async (text: string) => [{ text, class: "read" }], run: async () => [], close: async () => undefined } as unknown as Adapter);
    vi.spyOn(Store.prototype, "addHistory").mockRejectedValue(new Error("history disk full"));
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const start = vi.spyOn(Jobs.prototype, "start");
    const cleanup = contributeServer({
      handle: (contract: { name: string; input: { parse(value: unknown): unknown } }, handler: (input: never) => Promise<unknown>) => {
        handlers.set(contract.name, handler);
        inputs.set(contract.name, contract.input);
      },
      registerSettings: (definition: { schema: { parse(value: unknown): unknown } }) => ({ read: async () => ({ status: "ready", values: definition.schema.parse({}) }), subscribe: () => () => undefined }),
      addHook: () => () => undefined,
    } as never, folder);
    stops.push(async () => {
      await cleanup();
      rmSync(folder, { recursive: true, force: true });
    });
    const call = (name: string, input: unknown) => handlers.get(name)!(inputs.get(name)!.parse(input) as never);
    const saved = await call(rpc.saveConnection.name, { name: "Test", engine: "sqlite", file: join(folder, "unused.db"), safety: "open" }) as { id: string };
    const started = await call(rpc.runQuery.name, { scope: { connectionId: saved.id }, text: "SELECT 1", confirmed: false, limit: 10, timeoutMs: 1000 }) as { job: JobView };
    const done = await (start.mock.contexts[0] as Jobs).wait(started.job.id);
    expect(done.status).toBe("done");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("Datawise:"), "history disk full");
  });
});
