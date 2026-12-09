import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { SideFile } from "./side-file";

describe("data file shutdown", () => {
  it("reports an accepted update failure instead of claiming cleanup succeeded", async () => {
    const folder = await mkdtemp(join(tmpdir(), "datawise-side-file-"));
    const blocked = join(folder, "not-a-folder");
    await writeFile(blocked, "occupied");
    const file = new SideFile(async () => blocked, "state.json", z.object({ count: z.number() }), () => ({ count: 0 }));
    const update = expect(file.update((state) => { state.count = 1; })).rejects.toThrow();
    try {
      await expect(file.close()).rejects.toBeInstanceOf(AggregateError);
      await update;
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it("drains accepted updates including their initial load in order", async () => {
    const folder = await mkdtemp(join(tmpdir(), "datawise-side-file-"));
    let release!: () => void;
    const ready = new Promise<string>((resolve) => { release = () => resolve(folder); });
    const file = new SideFile(() => ready, "state.json", z.object({ count: z.number() }), () => ({ count: 0 }));
    const first = file.update((state) => { state.count += 1; });
    const second = file.update((state) => { state.count += 1; });
    let stopped = false;
    const stopping = file.close().then(() => { stopped = true; });
    try {
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(stopped).toBe(false);
      release();
      await stopping;
      await Promise.all([first, second]);
      expect(JSON.parse(await readFile(join(folder, "state.json"), "utf8"))).toEqual({ count: 2 });
      await expect(file.update((state) => { state.count = 3; })).rejects.toThrow("closed");
      expect(JSON.parse(await readFile(join(folder, "state.json"), "utf8"))).toEqual({ count: 2 });
    } finally {
      release();
      await stopping;
      await rm(folder, { recursive: true, force: true });
    }
  });
});
