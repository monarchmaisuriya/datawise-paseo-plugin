import type { ImportReceipt } from "../shared/contracts";

export function importReceiptText(receipt: Pick<ImportReceipt, "outcome" | "progressRows" | "committedRows" | "finishedAt">): { kind: "warning" | "success" | "note"; text: string } {
  switch (receipt.outcome) {
    case "completed": return { kind: "success", text: `Completed. ${receipt.committedRows ?? "Unknown number of"} rows confirmed imported.` };
    case "rolledback": return { kind: "note", text: `Rolled back. No rows were kept. ${receipt.progressRows} rows reported as progress before rollback.` };
    case "notstarted": return { kind: "note", text: "Not started. No database work was admitted." };
    case "partial": return { kind: "warning", text: `Partial import. At least ${receipt.progressRows} rows were acknowledged before failure; the final committed count is unknown. Check the target database before importing again. Nothing will be retried automatically.` };
    case "unknown": return { kind: "warning", text: `Outcome unknown. ${receipt.progressRows} rows reported as progress, not confirmed committed. Check the target database before importing again. Nothing will be retried automatically.` };
  }
}
