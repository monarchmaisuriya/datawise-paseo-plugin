import { EventEmitter } from "node:events";
import { describe, expect, it, vi } from "vitest";
import type { StoredConnection } from "./store";
import { openTunnel } from "./tunnel";

const clients: FakeClient[] = [];

class FakeClient extends EventEmitter {
  end = vi.fn();
  constructor() {
    super();
    clients.push(this);
  }
  connect() {
    setImmediate(() => this.emit("ready"));
  }
}

vi.mock("./drivers", () => ({ loadDriver: async () => ({ Client: FakeClient }) }));

vi.mock("node:net", () => ({
  createServer: () => {
    const server = new EventEmitter() as EventEmitter & { listen(): void; close: () => void; address: () => null };
    server.listen = () => setImmediate(() => server.emit("error", new Error("EADDRNOTAVAIL")));
    server.close = vi.fn();
    server.address = () => null;
    return server;
  },
}));

describe("an SSH tunnel", () => {
  it("ends the SSH session when no local port can be opened", async () => {
    const connection = { ssh: { host: "jump", port: 22, user: "u" }, sshHostFingerprint: null, sshPassword: "pw", sshPrivateKey: null, sshPassphrase: null } as unknown as StoredConnection;
    await expect(openTunnel(connection, { host: "db", port: 5432 }, () => undefined)).rejects.toThrow("EADDRNOTAVAIL");
    expect(clients[0]?.end).toHaveBeenCalled();
  });
});
