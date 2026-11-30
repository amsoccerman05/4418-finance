import type {Notification} from './email.ts';
import type {Account} from './worker.ts';
type Api=(path:string,body?:unknown)=>Promise<any>;
export async function deliveryAllowed(api:Api,n:Notification):Promise<boolean>{
 if(n.source==='attendance')return (await api('/rest/v1/rpc/team_attendance_delivery_allowed',{notification_id:n.id}))===true;
 if(n.source==='hub')return (await api('/rest/v1/rpc/team_announcement_delivery_allowed',{notification_id:n.id}))===true;
 if(n.source!==undefined&&n.source!=='finance')return false;
 return (await api('/rest/v1/rpc/finance_notification_delivery_allowed',{notification_id:n.id,token:n.lease_token}))===true;
}
export async function resolveAccount(api:Api,id:string,n?:Notification):Promise<Account>{
 const user=await api('/auth/v1/admin/users/'+encodeURIComponent(id));
 // This existing RPC checks active membership and both queued/current audiences.
 // Hub delivery does not require a direct service-role SELECT on shared profiles.
 if(n?.source==='attendance')return {...user,active:(await api('/rest/v1/rpc/team_attendance_delivery_allowed',{notification_id:n.id}))===true};
 if(n?.source==='hub')return {...user,active:(await api('/rest/v1/rpc/team_announcement_delivery_allowed',{notification_id:n.id}))===true};
 // Check account availability here. The lease-bound Finance RPC enforces
 // current roles, PO visibility, and event audience immediately before delivery.
 // A second role list here can silently skip eligible users after role changes.
 const profiles=await api('/rest/v1/profiles?id=eq.'+encodeURIComponent(id)+'&select=active');
 return {...user,active:profiles[0]?.active===true};
}
