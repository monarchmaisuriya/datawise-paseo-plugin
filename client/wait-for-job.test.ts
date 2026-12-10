import { afterEach, describe, expect, it, vi } from "vitest";
import type { JobView } from "../shared/contracts";
import { waitForJob } from "./wait-for-job";

const running = { id: "j", status: "running" } as JobView;

afterEach(() => {
  vi.useRealTimers();
});

describe("waiting for a job", () => {
  it("stops polling once its signal aborts", async () => {
    vi.useFakeTimers();
    const jobStatus = vi.fn(async () => running);
    const controller = new AbortController();
    const waiting = waitForJob({ jobStatus }, running, undefined, controller.signal);
    const outcome = expect(waiting).rejects.toThrow("Stopped waiting");
    await vi.advanceTimersByTimeAsync(400);
    const polls = jobStatus.mock.calls.length;
    controller.abort();
    await vi.advanceTimersByTimeAsync(5000);
    await outcome;
    expect(jobStatus.mock.calls.length).toBe(polls);
  });

  it("returns the finished job", async () => {
    const jobStatus = vi.fn(async () => ({ ...running, status: "done" }) as JobView);
    expect((await waitForJob({ jobStatus }, running)).status).toBe("done");
  });
});
