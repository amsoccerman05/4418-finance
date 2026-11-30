# PO review feedback

- Returned requests surface the latest note for that revision and link the requester to the existing editor. Saving remains a draft; resubmission is explicit and resets the approval cycle.
- Resubmitted requests show changed Finance fields from the previous submitted snapshot. Finance does not retrieve or compare external Google Sheet contents. Pending approvals use the current revision only. Team approval is distinct from school submission.
- An active Mentor can expand **Submitter email status** for a PO they can access. The read-only RPC shows status, review event, revision and timestamps for the submitter’s changes-requested and final-approval notices only. It does not return addresses, IDs, provider errors, or message contents. **Sent** means accepted by the provider, not delivered to the inbox. Nothing on that panel sends or retries an email.

## Release and verification

Run the script checks, notification/database checks, and PO detail browser checks. Apply only the new `finance_po_review_email_status` migration in Supabase and verify the authenticated-only role grant before deploying Finance Pages through the existing manual workflow. Leave the mail worker and other migrations unchanged. Do not create real POs or send real notices for a release smoke test.
