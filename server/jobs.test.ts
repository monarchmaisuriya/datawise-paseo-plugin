import { describe, expect, it } from "vitest";
import { CommitUnknown, PartialRunError } from "./adapters/sql-base";
import { Jobs } from "./jobs";

describe("job cancellation", () => {
  it("keeps a completed import successful when cancellation arrives before its result", async () => {
    const jobs = new Jobs();
    const job = jobs.start("import", null, async () => {
      jobs.cancel(job.id);
      return { completed: true, message: "Imported 1 rows." };
    });
    expect(await jobs.wait(job.id)).toMatchObject({ status: "done", message: "Imported 1 rows.", error: null });
  });

  it("keeps an uncertain commit failed even when cancellation was requested", async () => {
    const jobs = new Jobs();
    const job = jobs.start("import", null, async () => {
      jobs.cancel(job.id);
      throw new CommitUnknown("Commit outcome unknown. Check before retrying.");
    });
    expect(await jobs.wait(job.id)).toMatchObject({ status: "failed", error: "Commit outcome unknown. Check before retrying." });
  });

  it("keeps ordinary query cancellation even if work returns", async () => {
    const jobs = new Jobs();
    const job = jobs.start("query", null, async () => {
      jobs.cancel(job.id);
      return { results: [] };
    });
    expect(await jobs.wait(job.id)).toMatchObject({ status: "cancelled", results: [] });
  });

  it("keeps ordinary export cancellation even if work returns", async () => {
    const jobs = new Jobs();
    const job = jobs.start("export", null, async () => {
      jobs.cancel(job.id);
      return {};
    });
    expect(await jobs.wait(job.id)).toMatchObject({ status: "cancelled" });
  });

  it("keeps partial query results after cancellation", async () => {
    const jobs = new Jobs();
    const job = jobs.start("query", null, async () => {
      jobs.cancel(job.id);
      throw new PartialRunError("Cancelled.", []);
    });
    expect(await jobs.wait(job.id)).toMatchObject({ status: "cancelled", results: [], error: "Cancelled." });
  });
});
