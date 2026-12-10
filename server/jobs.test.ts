import { describe, expect, it, vi } from "vitest";
import { CommitUnknown, PartialRunError } from "./adapters/sql-base";
import { Jobs } from "./jobs";

describe("job cancellation", () => {
  it("keeps a completed import successful when cancellation arrives before its result", async () => {
    const jobs = new Jobs();
    const job = jobs.start("c1", "import", null, async () => {
      jobs.cancel(job.id);
      return { completed: true, message: "Imported 1 rows." };
    });
    expect(await jobs.wait(job.id)).toMatchObject({ status: "done", message: "Imported 1 rows.", error: null });
  });

  it("keeps an uncertain commit failed even when cancellation was requested", async () => {
    const jobs = new Jobs();
    const job = jobs.start("c1", "import", null, async () => {
      jobs.cancel(job.id);
      throw new CommitUnknown("Commit outcome unknown. Check before retrying.");
    });
    expect(await jobs.wait(job.id)).toMatchObject({ status: "failed", error: "Commit outcome unknown. Check before retrying." });
  });

  it("keeps ordinary query cancellation even if work returns", async () => {
    const jobs = new Jobs();
    const job = jobs.start("c1", "query", null, async () => {
      jobs.cancel(job.id);
      return { results: [] };
    });
    expect(await jobs.wait(job.id)).toMatchObject({ status: "cancelled", results: [] });
  });

  it("keeps ordinary export cancellation even if work returns", async () => {
    const jobs = new Jobs();
    const job = jobs.start("c1", "export", null, async () => {
      jobs.cancel(job.id);
      return {};
    });
    expect(await jobs.wait(job.id)).toMatchObject({ status: "cancelled" });
  });

  it("keeps partial query results after cancellation", async () => {
    const jobs = new Jobs();
    const job = jobs.start("c1", "query", null, async () => {
      jobs.cancel(job.id);
      throw new PartialRunError("Cancelled.", []);
    });
    expect(await jobs.wait(job.id)).toMatchObject({ status: "cancelled", results: [], error: "Cancelled." });
  });
});

describe("job limits", () => {
  it("refuses a new job past the running limit on one connection, and not on another", async () => {
    const jobs = new Jobs();
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const running = Array.from({ length: 8 }, () => jobs.start("c1", "query", null, async () => {
      await held;
      return {};
    }));
    expect(() => jobs.start("c1", "query", null, async () => ({}))).toThrow("This connection already has 8 jobs running. Wait for one to finish, or stop one.");
    expect(jobs.start("c2", "query", null, async () => ({})).status).toBe("running");
    release();
    await Promise.all(running.map((job) => jobs.wait(job.id)));
    expect(jobs.start("c1", "query", null, async () => ({})).status).toBe("running");
  });

  it("forgets an old finished job when it is read, without starting another", async () => {
    const jobs = new Jobs();
    const job = jobs.start("c1", "query", null, async () => ({}));
    await jobs.wait(job.id);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 11 * 60 * 1000);
    expect(() => jobs.status(job.id)).toThrow("This job is gone");
    vi.restoreAllMocks();
  });
});
