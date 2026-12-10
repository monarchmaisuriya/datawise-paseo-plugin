import { afterEach, describe, expect, it, vi } from "vitest";
import { ADAPTERS } from "./adapters";
import type { Adapter } from "./adapters/types";
import { Pool } from "./pool";
import type { Store, StoredConnection } from "./store";
import { openTunnel } from "./tunnel";

vi.mock("./tunnel", () => ({ openTunnel: vi.fn() }));

const connection = { id: "c1", name: "c1", engine: "postgres", host: "db", port: 5432, ssh: { host: "jump", port: 22, user: "u" }, sshHostFingerprint: null, password: "pw", rememberPassword: true } as unknown as StoredConnection;

function fakeTunnel() {
  return { host: "127.0.0.1", port: 40000, fingerprint: "SHA256:abc", close: vi.fn() };
}

function fakeStore(setSshFingerprint: (id: string, fingerprint: string) => Promise<unknown> = async () => connection) {
  return { getConnection: async () => ({ ...connection }), setSshFingerprint: vi.fn(setSshFingerprint) } as unknown as Store & { setSshFingerprint: ReturnType<typeof vi.fn> };
}

const pools: Pool[] = [];
afterEach(async () => {
  for (const pool of pools.splice(0)) await pool.closeAll();
  vi.restoreAllMocks();
});

function poolFor(store: Store) {
  const pool = new Pool(store);
  pools.push(pool);
  return pool;
}

describe("an SSH tunnel", () => {
  it("is closed when the adapter cannot be made for a pooled connection", async () => {
    const tunnel = fakeTunnel();
    vi.mocked(openTunnel).mockResolvedValue(tunnel);
    vi.spyOn(ADAPTERS, "postgres").mockRejectedValue(new Error("driver missing"));
    await expect(poolFor(fakeStore()).use("c1", async () => "unused")).rejects.toThrow("driver missing");
    expect(tunnel.close).toHaveBeenCalled();
  });

  it("is closed when the adapter cannot be made for a test", async () => {
    const tunnel = fakeTunnel();
    vi.mocked(openTunnel).mockResolvedValue(tunnel);
    vi.spyOn(ADAPTERS, "postgres").mockRejectedValue(new Error("driver missing"));
    await expect(poolFor(fakeStore()).test(connection)).rejects.toThrow("driver missing");
    expect(tunnel.close).toHaveBeenCalled();
  });

  it("pins the first key seen before the connection is used", async () => {
    const tunnel = fakeTunnel();
    vi.mocked(openTunnel).mockResolvedValue(tunnel);
    let saved = false;
    const store = fakeStore(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      saved = true;
      return connection;
    });
    vi.spyOn(ADAPTERS, "postgres").mockResolvedValue({ close: async () => undefined } as unknown as Adapter);
    const savedWhenUsed = await poolFor(store).use("c1", async () => saved);
    expect(savedWhenUsed).toBe(true);
    expect(store.setSshFingerprint).toHaveBeenCalledWith("c1", "SHA256:abc");
  });

  it("is never used when its first key cannot be saved", async () => {
    const tunnel = fakeTunnel();
    vi.mocked(openTunnel).mockResolvedValue(tunnel);
    const factory = vi.spyOn(ADAPTERS, "postgres").mockResolvedValue({ close: async () => undefined } as unknown as Adapter);
    const work = vi.fn(async () => "used");
    await expect(poolFor(fakeStore(async () => { throw new Error("disk full"); })).use("c1", work)).rejects.toThrow("The SSH server's key could not be saved, so the connection was closed: disk full");
    expect(work).not.toHaveBeenCalled();
    expect(factory).not.toHaveBeenCalled();
    expect(tunnel.close).toHaveBeenCalled();
  });
});
