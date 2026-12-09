import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { ImportReceipts, newImportReceipt } from "./import-receipts";

const ref = { connectionId: "owner", name: "items" };
const at = "2026-12-09T00:00:00.000Z";

it("leaves corrupt authoritative receipts intact and rejects admission", async () => {
  const folder = await mkdtemp(join(tmpdir(), "datawise-receipts-"));
  const path = join(folder, "import-receipts.json");
  await writeFile(path, "{broken");
  const receipts = new ImportReceipts(async () => folder);
  await expect(receipts.save(newImportReceipt("one", ref, at))).rejects.toThrow();
  expect(await readFile(path, "utf8")).toBe("{broken");
});

it("recovers a pending receipt as unknown after restarting without retaining source data", async () => {
  const folder = await mkdtemp(join(tmpdir(), "datawise-receipts-"));
  const receipts = new ImportReceipts(async () => folder);
  await receipts.save({ ...newImportReceipt("pending", ref, at), source: "private imported row", password: "dummy-secret" } as never);
  await receipts.close();
  const restarted = new ImportReceipts(async () => folder);
  expect(await restarted.list(ref)).toMatchObject([{ id: "pending", outcome: "unknown", finishedAt: null, committedRows: null }]);
  expect(await restarted.list({ connectionId: "outsider", name: "items" })).toEqual([]);
  expect(await restarted.list({ ...ref, database: "other" })).toEqual([]);
  expect(await restarted.list({ ...ref, name: "other" })).toEqual([]);
  const raw = await readFile(join(folder, "import-receipts.json"), "utf8");
  expect(raw).not.toContain("private imported row");
  expect(raw).not.toContain("dummy-secret");
  expect((await stat(join(folder, "import-receipts.json"))).mode & 0o777).toBe(0o600);
});

it("keeps concurrent receipts and refuses admission rather than evicting protected unknowns", async () => {
  const folder = await mkdtemp(join(tmpdir(), "datawise-receipts-"));
  const receipts = new ImportReceipts(async () => folder);
  await Promise.all(Array.from({ length: 100 }, (_, index) => receipts.save(newImportReceipt(String(index), ref, at))));
  await expect(receipts.save(newImportReceipt("overflow", ref, at))).rejects.toThrow("full of unfinished or unknown");
  expect(await receipts.list(ref)).toHaveLength(100);
  expect((await receipts.list(ref))[99]?.id).toBe("0");
});

it("evicts only the oldest settled receipt at the retention bound", async () => {
  const folder = await mkdtemp(join(tmpdir(), "datawise-receipts-"));
  const receipts = new ImportReceipts(async () => folder);
  await receipts.save({ ...newImportReceipt("settled", ref, at), outcome: "completed", finishedAt: at, committedRows: 0 });
  await Promise.all(Array.from({ length: 100 }, (_, index) => receipts.save(newImportReceipt(String(index), ref, at))));
  expect(await receipts.list(ref)).toHaveLength(100);
  expect((await receipts.list(ref)).find((item) => item.id === "settled")).toBeUndefined();
});

it.each(["{\"version\":2,\"receipts\":[]}", " ".repeat(1024 * 1024 + 1)])("leaves unsupported or oversized receipt files intact", async (raw) => {
  const folder = await mkdtemp(join(tmpdir(), "datawise-receipts-"));
  const path = join(folder, "import-receipts.json");
  await writeFile(path, raw);
  await expect(new ImportReceipts(async () => folder).list(ref)).rejects.toThrow("left intact");
  expect(await readFile(path, "utf8")).toBe(raw);
});
