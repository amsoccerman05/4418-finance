import {expect,test} from '@playwright/test';
import {base,ids,installedDatabase,read,uid} from './fixtures/finance-role-db.mjs';

const migration='supabase/migrations/20261130204812_finance_po_review_email_status.sql';
let db:Awaited<ReturnType<typeof installedDatabase>>;
function as(person:string|null,role='authenticated'){
 return db.exec(`reset role; select set_config('test.uid','${person??''}',false); set role ${role}`);
}
async function status(po:string|null){
 return (await db.query('select * from public.finance_po_review_email_status(pid => $1)',[po])).rows;
}
async function mutate(person:string,action:string,id?:string,payload:Record<string,unknown>={}){
 await db.exec('reset role');
 const version=id?(await db.query<{version:number}>('select version from public.finance_purchase_orders where id=$1',[id])).rows[0].version:undefined;
 await as(person);
 return (await db.query<{id:string}>('select public.finance_mutate($1,$2) id',[action,id?{id,version,...payload}:{...base,...payload}])).rows[0].id;
}
async function submit(){
 const id=await mutate(ids.student,'create');
 await mutate(ids.student,'submit',id);
 return id;
}
async function outbox(){
 await db.exec('reset role');
 return (await db.query('select * from public.team_notifications order by id')).rows;
}

test.beforeEach(async()=>{
 db=await installedDatabase();
 await db.exec(read('tests/fixtures/student-role-position-eligibility.sql'));
 await db.exec(read('supabase/migrations/20261028160500_finance_student_roles_readonly_privacy.sql'));
 await db.exec(read(migration));
});
test.afterEach(()=>db?.close());

test('mentor sees only submitter review delivery through the PO RPC, across review revisions',async()=>{
 const first=await submit();
 const other=await submit();
 await mutate(ids.finance,'request_changes',other,{slot:'finance_approver',reason:'Other PO fixture'});
 await as(ids.mentor);
 expect(await status(first)).toEqual([]);
 await mutate(ids.finance,'request_changes',first,{slot:'finance_approver',reason:'Private reason'});
 await mutate(ids.student,'submit',first);
 await mutate(ids.finance,'approve',first,{slot:'finance_approver'});
 await as(ids.mentor);
 expect(await status(first)).toEqual([
  {event:'changes_requested',status:'pending',created_at:expect.any(Date),sent_at:null,revision:1},
 ]);
 await mutate(ids.coach,'approve',first,{slot:'po_approver'});
 await db.exec('reset role');
 await db.query(`update public.team_notifications set status='sent',sent_at=now(),provider_request='{"to":"private@example.test"}',provider_id='private-id',last_error='internal detail' where entity_id=$1 and event='ready_for_school' and recipient_id=$2`,[first,ids.student]);
 const before=await outbox();
 expect(before.some((n:any)=>n.entity_id===first&&n.event==='ready_for_school'&&n.recipient_id!==ids.student)).toBe(true);
 await as(ids.mentor);
 const rows=await status(first);
 expect(rows).toEqual([
  {event:'ready_for_school',status:'sent',created_at:expect.any(Date),sent_at:expect.any(Date),revision:2},
  {event:'changes_requested',status:'pending',created_at:expect.any(Date),sent_at:null,revision:1},
 ]);
 expect(JSON.stringify(rows)).not.toMatch(/private|recipient|payload|provider|error|lease/i);
 await expect(db.query('select * from public.team_notifications')).rejects.toMatchObject({code:'42501'});
 expect(await outbox()).toEqual(before);
});

test('only the active Mentor role passes; invalid PO errors are indistinguishable',async()=>{
 const po=await submit();
 const missing=uid(999);
 const projectLead=uid(998);
 await db.exec(`reset role; alter table public.profiles drop constraint profiles_role_check; alter table public.profiles add constraint profiles_role_check check(role in ('readonly','student','project_lead','lead','admin_lead','mentor','admin')); insert into public.profiles(id,role,active) values ('${projectLead}','project_lead',true)`);
 const denied={code:'42501',message:'Purchase order review email status unavailable'};
 for(const person of [ids.student,ids.readonly,ids.admin,ids.adminLead,ids.coach,ids.lead,ids.financeAdmin,ids.submitter,projectLead,null]){
  await as(person);
  for(const id of [po,missing])await expect(status(id)).rejects.toMatchObject(denied);
 }
 await as(ids.mentor);
 for(const id of [missing,null])await expect(status(id)).rejects.toMatchObject(denied);
 // Fail closed if the existing Finance visibility boundary denies even an active mentor.
 await db.exec(`reset role; begin; create or replace function finance_private.visible(pid uuid) returns boolean language sql stable as $$ select false $$`);
 await as(ids.mentor);
 await expect(status(po)).rejects.toMatchObject(denied);
 await db.exec('rollback; reset role');
 await db.query('update public.profiles set active=false where id=$1',[ids.mentor]);
 await as(ids.mentor);
 await expect(status(po)).rejects.toMatchObject(denied);
 for(const role of ['anon','service_role']){
  await as(ids.mentor,role);
  await expect(status(po)).rejects.toMatchObject({code:'42501',message:expect.stringMatching(/permission denied for function/)});
 }
});

test('event metadata fixed to PO, email channel, and requester at review time; manual-review status is retained',async()=>{
 const po=await submit();
 await mutate(ids.finance,'request_changes',po,{slot:'finance_approver',reason:'Private reason'});
 await db.exec('reset role');
 await db.query(`update public.team_notifications set status='review' where entity_id=$1 and event='changes_requested'`,[po]);
 await db.query(`insert into public.team_notifications(source_event_id,event,recipient_id,entity_id,channel,payload) select source_event_id,event,recipient_id,entity_id,'in_app','{}' from public.team_notifications where entity_id=$1 and event='changes_requested'`,[po]);
 await as(ids.mentor);
 expect(await status(po)).toEqual([{event:'changes_requested',status:'review',created_at:expect.any(Date),sent_at:null,revision:1}]);
 await db.exec('reset role');
 await db.query('update public.finance_purchase_orders set requester_id=$1 where id=$2',[ids.other,po]);
 await db.query(`insert into public.team_notifications(source_event_id,event,recipient_id,entity_id,payload) select source_event_id,event,$2,entity_id,'{}' from public.team_notifications where entity_id=$1 and event='changes_requested' and channel='email'`,[po,ids.other]);
 await as(ids.mentor);
 expect(await status(po)).toEqual([]);
});
