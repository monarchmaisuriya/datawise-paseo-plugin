import { expect, it } from "vitest";
import { importReceiptText } from "./import-receipt-text";

it("warns to check before retrying unknown outcomes without calling progress committed", () => {
  expect(importReceiptText({ outcome: "unknown", progressRows: 12, committedRows: null, finishedAt: null })).toEqual({ kind: "warning", text: "Outcome unknown. 12 rows reported as progress, not confirmed committed. Check the target database before importing again. Nothing will be retried automatically." });
});

it("labels partial progress as a lower bound rather than an exact committed count", () => {
  expect(importReceiptText({ outcome: "partial", progressRows: 5, committedRows: null, finishedAt: "done" })).toMatchObject({ kind: "warning", text: expect.stringContaining("At least 5 rows") });
  expect(importReceiptText({ outcome: "partial", progressRows: 5, committedRows: null, finishedAt: "done" }).text).toContain("final committed count is unknown");
});

it("shows confirmed rollback and completion counts without using progress as committed", () => {
  expect(importReceiptText({ outcome: "rolledback", progressRows: 5, committedRows: 0, finishedAt: "done" }).text).toContain("No rows were kept");
  expect(importReceiptText({ outcome: "completed", progressRows: 5, committedRows: 5, finishedAt: "done" })).toEqual({ kind: "success", text: "Completed. 5 rows confirmed imported." });
});
