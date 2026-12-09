import { createHash, randomUUID } from "node:crypto";
import { chmod, mkdir, open, readFile, rename, stat } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { importReceipt, type ImportReceipt, type ObjectRef } from "../shared/contracts";

const RECEIPT_LIMIT = 100;
const receiptFile = z.object({ version: z.literal(1), receipts: z.array(importReceipt).max(RECEIPT_LIMIT) });
type ReceiptFile = z.infer<typeof receiptFile>;
const MAX_FILE_BYTES = 1024 * 1024;

export function importTargetKey(ref: ObjectRef): string {
  return createHash("sha256").update(JSON.stringify([ref.connectionId, ref.database ?? null, ref.schema ?? null, ref.name])).digest("hex");
}

export function newImportReceipt(id: string, ref: ObjectRef, startedAt: string): ImportReceipt {
  return {
    id, targetKey: importTargetKey(ref),
    target: { connectionId: ref.connectionId.slice(0, 128), database: ref.database?.slice(0, 256), schema: ref.schema?.slice(0, 256), name: ref.name.slice(0, 256) },
    startedAt, finishedAt: null, outcome: "unknown", progressRows: 0, committedRows: null,
  };
}

// Only the metadata schema crosses this boundary. Source data and driver errors never do.
export class ImportReceipts {
  private writes: Promise<unknown> = Promise.resolve();
  private closed = false;

  constructor(private readonly findFolder: () => Promise<string>) {}

  private async read(): Promise<ReceiptFile> {
    const path = join(await this.findFolder(), "import-receipts.json");
    try {
      if ((await stat(path)).size > MAX_FILE_BYTES) throw new Error("Receipt file exceeds 1 MB.");
      return receiptFile.parse(JSON.parse(await readFile(path, "utf8")));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return { version: 1, receipts: [] };
      throw new Error("Import receipts could not be read. The file was left intact. Check import-receipts.json in the plugin data folder before importing again.", { cause: error });
    }
  }

  save(receipt: ImportReceipt): Promise<void> {
    if (this.closed) return Promise.reject(new Error("Import receipts are closed; no import can start."));
    const metadata = importReceipt.parse(receipt);
    const operation = this.writes.then(async () => {
      const state = await this.read();
      const remaining = state.receipts.filter((item) => item.id !== metadata.id);
      if (remaining.length >= RECEIPT_LIMIT) {
        const evict = remaining.findLastIndex((item) => item.finishedAt !== null && item.outcome !== "unknown");
        if (evict < 0) throw new Error("Import receipt storage is full of unfinished or unknown imports. Check those database outcomes before starting another import; no database work was started.");
        remaining.splice(evict, 1);
      }
      const folder = await this.findFolder();
      await mkdir(folder, { recursive: true, mode: 0o700 });
      await chmod(folder, 0o700);
      const path = join(folder, "import-receipts.json");
      const temporary = `${path}.${randomUUID()}.tmp`;
      const file = await open(temporary, "wx", 0o600);
      try {
        await file.writeFile(JSON.stringify({ version: 1, receipts: [metadata, ...remaining] }));
        await file.sync();
      } finally {
        await file.close();
      }
      await rename(temporary, path);
      const directory = await open(folder, "r");
      try { await directory.sync(); } finally { await directory.close(); }
    });
    this.writes = operation.catch(() => undefined);
    return operation;
  }

  async list(ref: ObjectRef): Promise<ImportReceipt[]> {
    await this.writes;
    const key = importTargetKey(ref);
    return (await this.read()).receipts.filter((item) => item.targetKey === key).map((item) => importReceipt.parse({ ...item, outcome: item.finishedAt === null ? "unknown" : item.outcome }));
  }

  async close(): Promise<void> {
    this.closed = true;
    await this.writes;
  }
}
