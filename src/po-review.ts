import { approved, label, money, slots, type Approval, type Data, type PO } from "./service";

export type RevisionChange = { label: string; before: string; after: string };

/** The latest change request for the submission being corrected, including its saved draft. */
export function reviewerChangeRequest(d: Data, p: PO): Approval | null {
  if (!["changes_requested", "draft"].includes(p.status) || p.revision < 1) return null;

  return d.approvals
    .filter((a) => a.po_id === p.id && a.revision === p.revision && a.action === "changes_requested")
    .sort((a, b) => b.acted_at.localeCompare(a.acted_at))[0] ?? null;
}

const reviewFields = [
  ["vendor", "Vendor"],
  ["amount", "Total amount"],
  ["area_id", "Functional area"],
  ["purpose", "Purpose"],
  ["needed_by", "Needed by"],
  ["notes", "Notes"],
  ["sheet_url", "Google Sheet link"],
] as const;
type ReviewField = (typeof reviewFields)[number][0];

function comparable(field: ReviewField, value: unknown) {
  if (field === "amount") return typeof value === "number" && Number.isFinite(value);
  return typeof value === "string" || (field === "needed_by" && value === null);
}

function displayValue(d: Data, field: ReviewField, value: PO[ReviewField]): string {
  if (typeof value === "number") return money(value);
  if (!value) return "—";
  if (field === "area_id") return d.context.areas.find((a) => a.id === value)?.name ?? value;
  return value;
}

/** Compare Finance metadata only; a saved Sheet link is not a snapshot of the Sheet. */
export function revisionChanges(d: Data, p: PO): RevisionChange[] | null {
  if (p.revision < 1 || p.status === "cancelled") return null;

  const snapshot = (revision: number) =>
    d.revisions.find((r) => r.po_id === p.id && r.revision === revision)?.metadata;

  const draft = p.status === "draft";
  const before = snapshot(draft ? p.revision : p.revision - 1);
  const after = draft ? p : snapshot(p.revision);
  if (!before || !after) return null;

  const changes: RevisionChange[] = [];
  for (const [field, fieldLabel] of reviewFields) {
    const oldValue = before[field];
    const newValue = after[field];
    if (!comparable(field, oldValue) || !comparable(field, newValue)) return null;
    if (oldValue !== newValue) {
      changes.push({
        label: fieldLabel,
        before: displayValue(d, field, oldValue),
        after: displayValue(d, field, newValue),
      });
    }
  }
  return changes;
}

export function pendingApprovalLabels(d: Data, p: PO): string[] {
  if (p.status !== "awaiting_approval") return [];
  return slots.filter((slot) => !approved(d, p, slot)).map(label);
}
