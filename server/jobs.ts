import { randomUUID } from "node:crypto";
import type { ImportReceipt, JobView, QueryResult } from "../shared/contracts";
import { errorMessage } from "./errors";
import { CommitUnknown, PartialRunError } from "./adapters/sql-base";

// A finished job is kept long enough for a client to come back for it, then forgotten. Rows are in memory.
const KEEP_FINISHED_MS = 10 * 60 * 1000;
const MAX_JOBS = 200;
// Each running job can hold a database session and rows in memory, so one connection cannot take them all.
const MAX_RUNNING_PER_CONNECTION = 8;

export interface JobOutcome {
  // The owner has confirmed completion; a late cancellation cannot undo it.
  completed?: boolean;
  results?: QueryResult[];
  affected?: number;
  count?: number;
  text?: string;
  truncated?: boolean;
  message?: string;
}

interface Job {
  connectionId: string;
  view: JobView;
  controller: AbortController;
  finishedAt: number | null;
  finished: Promise<JobView>;
}

// Every statement, write, count, import and export runs as a job the client polls. Paseo stops waiting
// for an RPC after 30 seconds without telling the handler. A statement waited on directly would report
// a failure and then commit anyway, and the user would run it again.
export class Jobs {
  private readonly jobs = new Map<string, Job>();

  start(connectionId: string, kind: JobView["kind"], path: string | null, work: (job: { id: string; startedAt: string; signal: AbortSignal; setRows(rows: number): void; setPath(path: string): void; setImportReceipt(receipt: ImportReceipt): void; setImportReceiptWarning(warning: string): void }) => Promise<JobOutcome>): JobView {
    this.checkRoom(connectionId);
    const job: Job = {
      connectionId,
      controller: new AbortController(),
      finishedAt: null,
      finished: Promise.resolve(null as never),
      view: { id: randomUUID(), kind, status: "running", rows: 0, message: null, path, startedAt: new Date().toISOString(), results: null, affected: null, count: null, text: null, truncated: false, error: null },
    };
    this.jobs.set(job.view.id, job);
    job.finished = Promise.resolve()
      .then(() =>
        work({
          id: job.view.id,
          startedAt: job.view.startedAt,
          setImportReceipt: (receipt) => { job.view.importReceipt = receipt; },
          setImportReceiptWarning: (warning) => { job.view.importReceiptWarning = warning; },
          signal: job.controller.signal,
          setRows: (rows) => {
            job.view.rows = rows;
          },
          setPath: (next) => {
            job.view.path = next;
          },
        }),
      )
      .then((outcome) => {
        job.view.status = job.controller.signal.aborted && !outcome.completed ? "cancelled" : "done";
        job.view.results = outcome.results ?? null;
        job.view.affected = outcome.affected ?? null;
        job.view.count = outcome.count ?? null;
        job.view.text = outcome.text ?? null;
        job.view.truncated = outcome.truncated ?? false;
        job.view.message = outcome.message ?? null;
      })
      .catch((error: unknown) => {
        job.view.status = job.controller.signal.aborted && !(error instanceof CommitUnknown) ? "cancelled" : "failed";
        job.view.error = errorMessage(error);
        if (error instanceof PartialRunError) job.view.results = error.results;
      })
      .finally(() => {
        job.finishedAt = Date.now();
      })
      .then(() => job.view);
    return job.view;
  }

  // Throws when the connection is at its limit. For a caller that must know before it changes anything else.
  checkRoom(connectionId: string): void {
    this.forgetOld();
    const running = [...this.jobs.values()].filter((item) => item.connectionId === connectionId && item.finishedAt === null).length;
    if (running >= MAX_RUNNING_PER_CONNECTION) throw new Error(`This connection already has ${MAX_RUNNING_PER_CONNECTION} jobs running. Wait for one to finish, or stop one.`);
  }

  status(id: string): JobView {
    this.forgetOld();
    const job = this.jobs.get(id);
    // Jobs live in memory. Say what that means instead of a bare "not found": a write may have landed.
    if (!job) throw new Error("This job is gone, because the plugin restarted or too much time passed. If it was changing data, check the database before running it again.");
    return job.view;
  }

  // For a run an agent proposed: the request reports how the job ended, not that it started.
  wait(id: string): Promise<JobView> {
    this.forgetOld();
    const job = this.jobs.get(id);
    if (!job) return Promise.reject(new Error("This job is gone."));
    return job.finished;
  }

  cancel(id: string): void {
    this.jobs.get(id)?.controller.abort();
  }

  private forgetOld() {
    const now = Date.now();
    for (const [id, job] of this.jobs) if (job.finishedAt !== null && now - job.finishedAt > KEEP_FINISHED_MS) this.jobs.delete(id);
    if (this.jobs.size < MAX_JOBS) return;
    for (const [id, job] of this.jobs) if (job.finishedAt !== null) this.jobs.delete(id);
  }

  cancelAll(): void {
    for (const job of this.jobs.values()) job.controller.abort();
  }
}
