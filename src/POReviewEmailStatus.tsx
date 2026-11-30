import { useEffect, useState } from "react";
import { rpc, when } from "./service";

type Notice = {
  event: "changes_requested" | "ready_for_school";
  status: string;
  created_at: string;
  sent_at: string | null;
  revision: number;
};

const labels: Record<string, string> = {
  pending: "Queued", sending: "Sending", sent: "Sent", skipped: "Skipped",
  failed: "Failed", review: "Needs delivery review",
};
type State = Notice[] | "loading" | "unavailable";

export function POReviewEmailStatus({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>("loading");
  useEffect(() => {
    if (!open) return;
    let current = true;
    const timer = setTimeout(() => { if (current) { current = false; setState("unavailable"); } }, 10000);
    void rpc("finance_po_review_email_status", { pid: id }).then(result => {
      if (current) setState(Array.isArray(result) ? result as Notice[] : "unavailable");
    }, () => { if (current) setState("unavailable"); }).finally(() => clearTimeout(timer));
    return () => { current = false; clearTimeout(timer); };
  }, [id, open, attempt]);
  return <details className="panel po-review-email" onToggle={e => {
    const expanded = e.currentTarget.open;
    if (expanded !== open) {
      setState("loading");
      setOpen(expanded);
    }
  }}>
    <summary>Submitter email status</summary>
    {open && <>
      <p className="muted">Review notices only. Sent means the email provider accepted the message, not that it reached the inbox.</p>
      {state === "loading" ? <p role="status">Checking email status…</p> :
        state === "unavailable" ? <p role="status">Email status is unavailable.</p> :
        !state.length ? <p>No review emails recorded for the submitter.</p> :
        <ul>{state.map((notice, index) => <li key={`${notice.revision}-${notice.event}-${notice.created_at}-${index}`}>
          <strong>{labels[notice.status] || "Unknown"}</strong> · {notice.event === "changes_requested" ? "Changes requested" : "Fully approved"} · Revision {notice.revision}
          <small>{when(notice.sent_at || notice.created_at)}</small>
        </li>)}</ul>}
      {state !== "loading" && <button className="secondary" type="button" onClick={() => {
        setState("loading");
        setAttempt(n => n + 1);
      }}>Refresh email status</button>}
    </>}
  </details>;
}
