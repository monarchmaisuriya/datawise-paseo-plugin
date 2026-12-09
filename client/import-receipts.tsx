import { useEffect, useState } from "react";
import { Text, View } from "react-native";
import type { ImportReceipt, ObjectRef } from "../shared/contracts";
import { Btn, errorText, Message, useApi, useUi } from "./kit";
import { importReceiptText } from "./import-receipt-text";

export function ImportReceiptMessage({ receipt }: { receipt: ImportReceipt }) {
  const message = importReceiptText(receipt);
  return <Message kind={message.kind} text={message.text} />;
}

export function RecentImportReceipts({ refObject, revision }: { refObject: ObjectRef; revision: string }) {
  const api = useApi();
  const ui = useUi();
  const [receipts, setReceipts] = useState<ImportReceipt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    setError(null);
    setReceipts([]);
    void api.listImportReceipts(refObject).then((answer) => {
      if (live) setReceipts(answer.receipts);
    }).catch((failure) => {
      if (live) setError(errorText(failure));
    }).finally(() => {
      if (live) setLoading(false);
    });
    return () => { live = false; };
    // Only target, job completion and explicit refresh change the requested history.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refObject.connectionId, refObject.database, refObject.schema, refObject.name, revision, refresh]);
  return <View style={{ gap: 8 }}>
    <View style={[ui.row, { flexWrap: "wrap", justifyContent: "space-between" }]}>
      <Text style={ui.label}>Recent imports for this target</Text>
      <Btn label="Refresh receipts" disabled={loading} onPress={() => setRefresh((value) => value + 1)} />
    </View>
    <Text style={ui.muted}>Local outcome metadata only. Up to 100 receipts across all targets; unfinished and unknown outcomes are kept. Connection settings may have changed since an import.</Text>
    {loading ? <Text style={ui.muted}>Loading import receipts…</Text> : null}
    {error ? <Message kind="error" text={error} /> : null}
    {!loading && !error && receipts.length === 0 ? <Text style={ui.muted}>No retained imports for this target. Older jobs may have no receipt.</Text> : null}
    {receipts.map((receipt) => <View key={receipt.id} style={{ gap: 4 }}>
      <Text selectable style={ui.muted}>{receipt.target.name} · Started {receipt.startedAt}{receipt.finishedAt ? ` · Finished ${receipt.finishedAt}` : " · Completion not recorded"} · Receipt {receipt.id}</Text>
      <ImportReceiptMessage receipt={receipt} />
    </View>)}
  </View>;
}
