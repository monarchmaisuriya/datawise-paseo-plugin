import type { JobView } from "../shared/contracts";

// Polls until the job ends. The daemon limits a single RPC to 30 seconds, so long work is never awaited
// directly. A lost poll is retried a few times, because a reconnect must not look like a failed write.
// The signal stops the polling only; the job itself keeps running on the daemon.
export async function waitForJob(api: { jobStatus(input: { id: string }): Promise<JobView> }, job: JobView, onUpdate?: (job: JobView) => void, signal?: AbortSignal): Promise<JobView> {
  let current = job;
  let missed = 0;
  let delay = 150;
  while (current.status === "running") {
    await new Promise<void>((resolve, reject) => {
      if (signal?.aborted) {
        reject(new Error("Stopped waiting for this job."));
        return;
      }
      const onAbort = () => {
        clearTimeout(timer);
        reject(new Error("Stopped waiting for this job."));
      };
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort);
        resolve();
      }, delay);
      signal?.addEventListener("abort", onAbort, { once: true });
    });
    delay = Math.min(delay * 1.5, 1000);
    try {
      current = await api.jobStatus({ id: job.id });
      missed = 0;
      if (signal?.aborted) throw new Error("Stopped waiting for this job.");
      onUpdate?.(current);
    } catch (error) {
      if (signal?.aborted) throw error;
      missed += 1;
      if (missed > 5) throw error;
    }
  }
  return current;
}
