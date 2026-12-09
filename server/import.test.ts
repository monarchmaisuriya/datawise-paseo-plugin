import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { columnInfo, objectDetails, rpc, type JobView } from "../shared/contracts";
import { ADAPTERS } from "./adapters";
import { CommitUnknown, PlanRefused, SqlAdapter, type SqlDriver, type SqlSession } from "./adapters/sql-base";
import { Jobs } from "./jobs";
import { contributeServer } from "./plugin";
import { setDriverRoot } from "./drivers";
import { ImportReceipts } from "./import-receipts";

setDriverRoot(join(__dirname, ".."));

const ref = { connectionId: "test", name: "items" };

// Models transaction state, not SQL execution. No database or driver is loaded.
function importSession() {
  const state = { pending: 0, kept: 0, committed: false, rolledBack: false, closed: false };
  const session: SqlSession = {
    begin: async () => undefined,
    open: async () => {
      state.pending += 1;
      return { columns: [], affected: 1, next: async () => [], close: async () => undefined };
    },
    commit: async () => {
      state.kept += state.pending;
      state.pending = 0;
      state.committed = true;
    },
    rollback: async () => {
      state.pending = 0;
      state.rolledBack = true;
    },
    cancel: async () => undefined,
    close: async () => { state.closed = true; },
  };
  const driver: SqlDriver = {
    rules: {
      name: "sqlite", quote: (name) => name, placeholder: () => "?", table: (table) => table.name,
      page: (text) => text, asText: (name) => name, emptyInsert: (table) => table,
      bind: (value) => value, truncate: (table) => table, drop: (table) => table,
    },
    transactional: true,
    dedicated: async () => session,
    pooled: async () => session,
    describe: async () => objectDetails.parse({ name: "items", kind: "table", columns: [columnInfo.parse({ name: "id" })], keyColumns: [], keyReason: null, indexes: [], foreignKeys: [], definition: null, facts: [] }),
    serverVersion: async () => "fake", listDatabases: async () => [], listSchemas: async () => [], listObjects: async () => [], closeAll: async () => undefined,
  };
  return { adapter: new SqlAdapter(driver), driver, session, state };
}

describe("transactional import", () => {
  it("rejects a target whose storage metadata cannot guarantee rollback before opening a write session", async () => {
    const { adapter, driver, state } = importSession();
    const describe = driver.describe;
    driver.describe = async (target) => ({ ...await describe(target), facts: [{ label: "Storage engine", value: "MyISAM" }] });
    driver.rules.batchBlocker = (details) => details.facts.find((fact) => fact.label === "Storage engine")?.value === "InnoDB" ? null : "Target cannot undo a partial write.";
    const dedicated = vi.spyOn(driver, "dedicated");
    const produce = vi.fn(async (insert: (rows: unknown[][]) => Promise<void>) => insert([[1]]));
    await expect(adapter.importInto(ref, ["id"], produce)).rejects.toBeInstanceOf(PlanRefused);
    expect(dedicated).not.toHaveBeenCalled();
    expect(produce).not.toHaveBeenCalled();
    expect(state).toEqual({ pending: 0, kept: 0, committed: false, rolledBack: false, closed: false });
  });

  it("imports a transactional target accepted by its storage metadata check", async () => {
    const { adapter, driver, state } = importSession();
    const describe = driver.describe;
    driver.describe = async (target) => ({ ...await describe(target), facts: [{ label: "Storage engine", value: "InnoDB" }] });
    driver.rules.batchBlocker = (details) => details.facts.find((fact) => fact.label === "Storage engine")?.value === "InnoDB" ? null : "Target cannot undo a partial write.";
    await adapter.importInto(ref, ["id"], (insert) => insert([[1]]));
    expect(state).toEqual({ pending: 0, kept: 1, committed: true, rolledBack: false, closed: true });
  });

  it("rolls back cancellation during the final batch instead of committing", async () => {
    const { adapter, session, state } = importSession();
    const controller = new AbortController();
    const open = session.open;
    session.open = async (...args) => {
      const cursor = await open(...args);
      controller.abort();
      return cursor;
    };
    await expect(adapter.importInto(ref, ["id"], (insert) => insert([[1]]), controller.signal)).rejects.toThrow("Cancelled.");
    expect(state).toEqual({ pending: 0, kept: 0, committed: false, rolledBack: true, closed: true });
  });

  it("preserves uncertainty when commit lands but its acknowledgement is lost", async () => {
    const { adapter, session, state } = importSession();
    const commit = session.commit;
    session.commit = async () => {
      await commit();
      throw new Error("Connection lost.");
    };
    await expect(adapter.importInto(ref, ["id"], (insert) => insert([[1]]))).rejects.toBeInstanceOf(CommitUnknown);
    expect(state.kept).toBe(1);
    expect(state.rolledBack).toBe(false);
    expect(state.closed).toBe(true);
  });

  it("does not report rollback as confirmed when rollback fails", async () => {
    const { adapter, session, state } = importSession();
    session.rollback = async () => { throw new Error("Rollback disconnected."); };
    await expect(adapter.importInto(ref, ["id"], async (insert) => {
      await insert([[1]]);
      throw new Error("Source failed.");
    })).rejects.toBeInstanceOf(CommitUnknown);
    expect(state.rolledBack).toBe(false);
    expect(state.closed).toBe(true);
  });
});

const stops: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const stop of stops.splice(0)) await stop();
  vi.restoreAllMocks();
});

function importServer(adapter: SqlAdapter, engine: "sqlite" | "clickhouse" | "neo4j" = "sqlite") {
  const folder = mkdtempSync(join(tmpdir(), "datawise-import-"));
  const handlers = new Map<string, (input: never) => Promise<unknown>>();
  const inputs = new Map<string, { parse(value: unknown): unknown }>();
  vi.spyOn(ADAPTERS, engine).mockResolvedValue(adapter);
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
  return {
    call,
    folder,
    cancel: () => (start.mock.contexts[0] as Jobs).cancel(start.mock.results[0]!.value.id),
    run: async () => {
      const saved = await call(rpc.saveConnection.name, { name: "Test", engine, file: join(folder, "unused.db"), host: "127.0.0.1", safety: "open" }) as { id: string };
      const started = await call(rpc.startImport.name, { ref: { connectionId: saved.id, name: "items" }, source: { text: "id\n1\n" }, options: { format: "csv", mapping: { id: "id" } } }) as { job: JobView };
      return (start.mock.contexts[0] as Jobs).wait(started.job.id);
    },
  };
}

describe("import job reporting", () => {
  it("preserves partial-write reporting for a nontransactional import", async () => {
    const { adapter, driver, session, state } = importSession();
    driver.transactional = false;
    const blocker = vi.fn(() => "Target cannot undo a partial write.");
    driver.rules.batchBlocker = blocker;
    const server = importServer(adapter, "clickhouse");
    session.open = async () => {
      state.kept += 1;
      return { columns: [], affected: 1, next: async () => [], close: async () => undefined };
    };
    // Cancellation is observed after the completed batch, before import returns.
    const open = session.open;
    session.open = async (...args) => {
      const cursor = await open(...args);
      server.cancel();
      return cursor;
    };
    const job = await server.run();
    expect(job).toMatchObject({ status: "cancelled", rows: 1, error: "Cancelled. At least 1 rows were acknowledged before failure; the final committed count is unknown. Check the database before importing again." });
    expect(job.importReceipt).toMatchObject({ outcome: "partial", progressRows: 1, committedRows: null });
    expect(blocker).not.toHaveBeenCalled();
    expect(state.kept).toBe(1);
    expect(state.committed).toBe(false);
    expect(state.rolledBack).toBe(false);
  });

  it("does not claim rollback when a commit acknowledgement is lost", async () => {
    const { adapter, session, state } = importSession();
    const commit = session.commit;
    session.commit = async () => {
      await commit();
      throw new Error("Connection lost.");
    };
    const server = importServer(adapter);
    const job = await server.run();
    expect(job.status).toBe("failed");
    expect(job.importReceipt).toMatchObject({ outcome: "unknown", progressRows: 1, committedRows: null });
    expect(job.error).toContain("may or may not have landed");
    expect(job.error).not.toContain("No rows were kept.");
    expect(state.kept).toBe(1);
  });

  it("reports committed rows as success when cancellation arrives during commit", async () => {
    const { adapter, session, state } = importSession();
    const server = importServer(adapter);
    const commit = session.commit;
    session.commit = async () => {
      await commit();
      server.cancel();
    };
    const job = await server.run();
    expect(job).toMatchObject({ status: "done", rows: 1, message: "Imported 1 rows.", error: null });
    expect(job.importReceipt).toMatchObject({ outcome: "completed", progressRows: 1, committedRows: 1 });
    expect(state.kept).toBe(1);
    expect(state.rolledBack).toBe(false);
  });

  it("checks cancellation after the handler sends its final batch", async () => {
    const { adapter, session, state } = importSession();
    const server = importServer(adapter);
    const open = session.open;
    session.open = async (...args) => {
      const cursor = await open(...args);
      server.cancel();
      return cursor;
    };
    const job = await server.run();
    expect(job).toMatchObject({ status: "cancelled", error: "Cancelled. No rows were kept." });
    expect(job.importReceipt).toMatchObject({ outcome: "rolledback", progressRows: 1, committedRows: 0 });
    expect(state).toEqual({ pending: 0, kept: 0, committed: false, rolledBack: true, closed: true });
  });

  it("keeps an uncertain commit failed when cancellation arrives during commit", async () => {
    const { adapter, session, state } = importSession();
    const server = importServer(adapter);
    const commit = session.commit;
    session.commit = async () => {
      await commit();
      server.cancel();
      throw new Error("Connection lost.");
    };
    const job = await server.run();
    expect(job.status).toBe("failed");
    expect(job.error).toContain("may or may not have landed");
    expect(job.error).not.toContain("No rows were kept.");
    expect(state.kept).toBe(1);
  });

  it("reports failed rollback as uncertain even when cancellation was requested", async () => {
    const { adapter, session } = importSession();
    const server = importServer(adapter);
    const open = session.open;
    session.open = async (...args) => {
      const cursor = await open(...args);
      server.cancel();
      return cursor;
    };
    session.rollback = async () => { throw new Error("Rollback disconnected."); };
    const job = await server.run();
    expect(job.status).toBe("failed");
    expect(job.error).toContain("did not confirm the rollback");
    expect(job.error).not.toContain("No rows were kept.");
  });

  it("does not admit database work when the pending receipt cannot persist", async () => {
    const { adapter, state } = importSession();
    vi.spyOn(ImportReceipts.prototype, "save").mockRejectedValue(new Error("Receipt disk full."));
    const job = await importServer(adapter).run();
    expect(job).toMatchObject({ status: "failed", importReceipt: { outcome: "notstarted", committedRows: 0 }, importReceiptWarning: expect.stringContaining("No database work was started") });
    expect(state).toEqual({ pending: 0, kept: 0, committed: false, rolledBack: false, closed: false });
  });

  it("keeps confirmed commit success when the terminal receipt cannot persist", async () => {
    const { adapter, state } = importSession();
    const save = ImportReceipts.prototype.save;
    vi.spyOn(ImportReceipts.prototype, "save").mockImplementation(function (this: ImportReceipts, receipt) {
      return receipt.finishedAt === null ? save.call(this, receipt) : Promise.reject(new Error("Receipt disk full."));
    });
    const server = importServer(adapter);
    const job = await server.run();
    expect(job).toMatchObject({ status: "done", error: null, importReceipt: { outcome: "completed", committedRows: 1 }, importReceiptWarning: expect.stringContaining("could not be saved") });
    expect(state.kept).toBe(1);
    expect(await new ImportReceipts(async () => server.folder).list(job.importReceipt!.target)).toMatchObject([{ outcome: "unknown", committedRows: null, finishedAt: null }]);
  });

  it("reports first-batch nontransactional acknowledgement failure as unknown even with zero progress", async () => {
    const { adapter, driver, session, state } = importSession();
    driver.transactional = false;
    session.open = async () => {
      state.kept = 1;
      throw new Error("First batch disconnected after write.");
    };
    const job = await importServer(adapter, "clickhouse").run();
    expect(job).toMatchObject({ status: "failed", rows: 0, importReceipt: { outcome: "unknown", progressRows: 0, committedRows: null } });
    expect(state.kept).toBe(1);
  });

  it("lists retained receipts through the target-scoped RPC without exposing another connection", async () => {
    const { adapter } = importSession();
    const server = importServer(adapter);
    const job = await server.run();
    expect(await server.call(rpc.listImportReceipts.name, job.importReceipt!.target)).toMatchObject({ receipts: [{ id: job.id, outcome: "completed", committedRows: 1 }] });
    expect(await server.call(rpc.listImportReceipts.name, { ...job.importReceipt!.target, name: "other" })).toEqual({ receipts: [] });
    await expect(server.call(rpc.listImportReceipts.name, { connectionId: "outsider", name: "items" })).rejects.toThrow();
  });

  it("keeps first-batch unknown failure failed even if cancellation arrives", async () => {
    const { adapter, driver, session } = importSession();
    driver.transactional = false;
    const server = importServer(adapter, "clickhouse");
    session.open = async () => {
      server.cancel();
      throw new Error("Write acknowledgement lost.");
    };
    const job = await server.run();
    expect(job).toMatchObject({ status: "failed", importReceipt: { outcome: "unknown", progressRows: 0, committedRows: null } });
  });

  it("records a proven pre-write target refusal as not started", async () => {
    const { adapter, driver } = importSession();
    driver.rules.batchBlocker = () => "Target cannot undo writes.";
    const job = await importServer(adapter).run();
    expect(job).toMatchObject({ status: "failed", importReceipt: { outcome: "notstarted", progressRows: 0, committedRows: 0 } });
  });

  it("keeps an untyped Neo4j rejection unknown rather than guessing rollback", async () => {
    const { adapter, driver } = importSession();
    driver.describe = async () => { throw new Error("Untyped transaction rejection."); };
    const job = await importServer(adapter, "neo4j").run();
    expect(job).toMatchObject({ status: "failed", importReceipt: { outcome: "unknown", progressRows: 0, committedRows: null } });
  });
});
