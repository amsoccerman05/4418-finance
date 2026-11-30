-- Read-only delivery diagnostics for the original submitter's review emails.
-- No access is added to the shared notification outbox itself.
begin;

create function public.finance_po_review_email_status(pid uuid)
returns table(event text, status text, created_at timestamptz, sent_at timestamptz, revision integer)
language plpgsql stable security definer set search_path = '' as $$
declare
 caller uuid := auth.uid();
 submitter uuid;
begin
 if caller is null or not exists (
  select 1 from public.profiles p where p.id = caller and p.active and p.role::text = 'mentor'
 ) then
  raise exception 'Purchase order review email status unavailable' using errcode = '42501';
 end if;
 select p.requester_id into submitter from public.finance_purchase_orders p where p.id = pid;
 if not found or not coalesce(finance_private.visible(pid), false) then
  raise exception 'Purchase order review email status unavailable' using errcode = '42501';
 end if;

 return query
 select n.event, n.status, n.created_at, n.sent_at, h.revision
 from finance_private.history h
 join public.team_notifications n
   on n.source = 'finance' and n.source_event_id = h.id and n.entity_type = 'finance_po'
  and n.entity_id = h.po_id and n.recipient_id = submitter and n.channel = 'email'
 where h.po_id = pid
   and h.details->'after'->>'requester_id' = submitter::text
   and ((n.event = 'changes_requested' and h.action = 'request_changes')
     or (n.event = 'ready_for_school' and h.action = 'approve' and h.details->'after'->>'status' = 'approved'))
 order by n.created_at desc, h.id desc;
end;
$$;

revoke all on function public.finance_po_review_email_status(uuid) from public, anon, authenticated, service_role;
grant execute on function public.finance_po_review_email_status(uuid) to authenticated;

commit;
