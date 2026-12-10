import { ENGINES } from "../shared/engines";
import { ADAPTERS } from "./adapters";
import type { Adapter, Endpoint } from "./adapters/types";
import { errorMessage } from "./errors";
import type { Store, StoredConnection } from "./store";
import { openTunnel, type Tunnel } from "./tunnel";

const DEFAULT_IDLE_CLOSE_MS = 10 * 60 * 1000;

interface Built {
  adapter: Adapter;
  tunnel: Tunnel | null;
}

interface Live {
  built: Promise<Built>;
  lastUsed: number;
  busy: number;
}

// Owns the tunnel until the adapter exists, so a failure after it opened never leaves it open. beforeUse runs
// before the adapter is made: a connection is never used until it succeeds.
async function build(connection: StoredConnection, onLost: () => void, beforeUse?: (tunnel: Tunnel) => Promise<void>): Promise<Built> {
  const engine = ENGINES[connection.engine];
  let endpoint: Endpoint | null = null;
  let tunnel: Tunnel | null = null;
  if (engine.fields.includes("host")) {
    if (!connection.host) throw new Error(`${engine.label} needs a host.`);
    const port = connection.port ?? engine.defaultPort;
    if (port === null) throw new Error(`${engine.label} needs a port.`);
    endpoint = { host: connection.host, port, tlsServername: connection.host };
    if (connection.ssh && engine.supportsSsh) {
      tunnel = await openTunnel(connection, { host: connection.host, port }, onLost);
      endpoint = { host: tunnel.host, port: tunnel.port, tlsServername: connection.host };
    }
  }
  try {
    if (tunnel && beforeUse) await beforeUse(tunnel);
    return { adapter: await ADAPTERS[connection.engine]({ connection, endpoint, onLost }), tunnel };
  } catch (error) {
    tunnel?.close();
    throw error;
  }
}

// One live adapter per connection. Idle ones close. A lost one is dropped, and the next request builds
// a new one, so a server restart does not need any action from the user.
export class Pool {
  private readonly live = new Map<string, Live>();
  private readonly timer: NodeJS.Timeout;
  private idleCloseMs = DEFAULT_IDLE_CLOSE_MS;

  constructor(private readonly store: Store) {
    this.timer = setInterval(() => this.closeIdle(), 60000);
    this.timer.unref();
  }

  private closeIdle() {
    const now = Date.now();
    for (const [id, entry] of this.live) if (entry.busy === 0 && now - entry.lastUsed > this.idleCloseMs) void this.disconnect(id);
  }

  setIdleCloseMinutes(minutes: number) {
    this.idleCloseMs = minutes * 60 * 1000;
  }

  // For callers that must not cause a connection, such as a search on every keystroke.
  isOpen(connectionId: string): boolean {
    return this.live.has(connectionId);
  }

  async use<T>(connectionId: string, work: (adapter: Adapter, connection: StoredConnection) => Promise<T>): Promise<T> {
    const connection = await this.store.getConnection(connectionId);
    if (connection.password === null && !connection.rememberPassword) throw new Error("This connection keeps its password for the session only. Enter it to connect.");
    let entry = this.live.get(connectionId);
    if (!entry) {
      const fresh: Live = {
        built: build(
          connection,
          () => void this.disconnect(connectionId),
          (tunnel) => this.pinSshKey(connection, tunnel),
        ),
        lastUsed: Date.now(),
        busy: 0,
      };
      this.live.set(connectionId, fresh);
      fresh.built.catch(() => {
        if (this.live.get(connectionId) === fresh) this.live.delete(connectionId);
      });
      entry = fresh;
    }
    entry.busy += 1;
    entry.lastUsed = Date.now();
    try {
      return await work((await entry.built).adapter, connection);
    } finally {
      entry.busy -= 1;
      entry.lastUsed = Date.now();
    }
  }

  // The first key seen is saved before the connection is used, so a later change of key is always caught.
  private async pinSshKey(connection: StoredConnection, tunnel: Tunnel): Promise<void> {
    if (connection.sshHostFingerprint !== null) return;
    try {
      await this.store.setSshFingerprint(connection.id, tunnel.fingerprint);
    } catch (error) {
      throw new Error(`The SSH server's key could not be saved, so the connection was closed: ${errorMessage(error)}`);
    }
  }

  // True while a query, import, export or other job holds the connection. Checked outside use(), which counts too.
  isBusy(connectionId: string): boolean {
    return (this.live.get(connectionId)?.busy ?? 0) > 0;
  }

  async disconnect(connectionId: string): Promise<void> {
    const entry = this.live.get(connectionId);
    if (!entry) return;
    this.live.delete(connectionId);
    // A build that failed closed its own tunnel, and its error went to the request that started it.
    const built = await entry.built.catch(() => null);
    if (!built) return;
    try {
      await built.adapter.close();
    } catch {
      // Closing a connection that already failed has nothing further to report.
    }
    built.tunnel?.close();
  }

  // Tries a connection that may not be saved, and always cleans up after itself.
  async test(connection: StoredConnection): Promise<{ serverVersion: string; latencyMs: number; fingerprint: string | null }> {
    const started = Date.now();
    const { adapter, tunnel } = await build(connection, () => undefined);
    try {
      const { serverVersion } = await adapter.ping();
      return { serverVersion, latencyMs: Date.now() - started, fingerprint: tunnel?.fingerprint ?? null };
    } finally {
      await adapter.close().catch(() => undefined);
      tunnel?.close();
    }
  }

  async closeAll(): Promise<void> {
    clearInterval(this.timer);
    await Promise.allSettled([...this.live.keys()].map((id) => this.disconnect(id)));
  }
}
