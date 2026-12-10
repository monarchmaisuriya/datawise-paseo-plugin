import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerSecret } from "../errors";
import type { StoredConnection } from "../store";
import { createMysql } from "./mysql";
import { createPostgres } from "./postgres";
import { createRedis } from "./redis";

const emitters: EventEmitter[] = [];

class FakePgPool extends EventEmitter {
  constructor() {
    super();
    emitters.push(this);
  }
  async query() {
    return { rows: [{ version: "PostgreSQL 16" }] };
  }
}

class FakeRedis extends EventEmitter {
  constructor() {
    super();
    emitters.push(this);
  }
  async connect() {}
  async info() {
    return "redis_version:7.2";
  }
}

const drivers: Record<string, unknown> = {
  pg: { Pool: FakePgPool, types: { getTypeParser: () => (value: unknown) => value } },
  ioredis: { default: FakeRedis },
  "mysql2/promise": {
    createPool: () => {
      const pool = new EventEmitter() as EventEmitter & { query(): Promise<unknown> };
      pool.query = async () => [[["8.0"]]];
      emitters.push(pool);
      return pool;
    },
  },
};

vi.mock("../drivers", () => ({ loadDriver: async (name: string) => drivers[name] }));

const connection = { id: "c", engine: "postgres", host: "db", port: 1, user: "u", password: "s3cret-pw", database: "", tls: "off", caCertificate: "" } as unknown as StoredConnection;
const context = { connection, endpoint: { host: "db", port: 1, tlsServername: "db" }, onLost: vi.fn() };

afterEach(() => {
  emitters.length = 0;
  vi.restoreAllMocks();
});

describe("a driver error on a shared connection", () => {
  it("is logged without its secret, and leaves the adapter in the pool", async () => {
    registerSecret("s3cret-pw");
    for (const create of [createPostgres, createRedis]) {
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const adapter = await create(context);
      await adapter.ping();
      const emitter = emitters.at(-1) as EventEmitter;
      emitter.emit("error", new Error("socket closed for s3cret-pw"));
      expect(log).toHaveBeenCalledWith(expect.stringContaining("Datawise:"), "socket closed for [hidden]");
      expect(context.onLost).not.toHaveBeenCalled();
      log.mockRestore();
    }
  });

  it("from a MySQL pool connection never goes unheard", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const adapter = await createMysql({ ...context, connection: { ...connection, engine: "mysql" } });
    await adapter.ping();
    const pooled = new EventEmitter();
    (emitters.at(-1) as EventEmitter).emit("connection", pooled);
    pooled.emit("error", new Error("PROTOCOL_CONNECTION_LOST"));
    pooled.emit("error", new Error("Can't add new command when connection is in closed state"));
    expect(log).toHaveBeenCalledTimes(2);
  });
});
