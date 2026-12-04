// Public, fictional presentation data. These credentials grant no server permissions.
export function createDemoSession(username,password,{now=()=>new Date()}={}){
 if(username!=='demo'||password!=='test123')throw Error('Use the demo username and password supplied by your administrator.');
 const stamp=offset=>new Date(now().getTime()+offset*60000).toISOString();
 const owner={id:'demo-owner',name:'Demo Owner',role:'admin',canManageWorksites:true,mode:'simulated'};
 const site={id:'demo-site',name:'Sample Indianapolis Warehouse',latitude:39.80869,longitude:-86.05169,radius_feet:500,geofence_enabled:0,enabled:1};
 const employees=[{id:owner.id,display_name:owner.name,email:'owner@example.test',active:1},
  {id:'demo-alex',display_name:'Alex Sample',email:'alex@example.test',active:1},
  {id:'demo-jordan',display_name:'Jordan Sample',email:'jordan@example.test',active:1,is_supervisor:1}];
 const events=[{id:'sample-out',employee_id:owner.id,event_type:'OUT',occurred_at:stamp(-900),worksite_id:site.id,provider_state:'SIMULATED'},
  {id:'sample-in',employee_id:owner.id,event_type:'IN',occurred_at:stamp(-1380),worksite_id:site.id,provider_state:'SIMULATED'}];
 const requests=[{id:'sample-request',employee_id:'demo-alex',display_name:'Alex Sample',event_type:'OUT',requested_at:stamp(-930),reason:'Sample: forgot to clock out at the end of the shift.',status:'PENDING',source:'ONLINE'}];
 const schedules=[{id:'sample-shift',employee_id:owner.id,start_at:stamp(60),end_at:stamp(540)}];
 const notifications=[{id:'sample-notice',event_kind:'Owner demo',detail:'Fictional records only. Changes stay in this tab and reset when you leave.',created_at:stamp(0)}];
 let enabled=false,active=true;let sequence=0;
 const clone=value=>JSON.parse(JSON.stringify(value));
 const fail=message=>{throw Object.assign(Error(message),{status:400})};
 function totals(){
  let last=null,paid=0,lunch=0,onLunch=false;
  for(const e of [...events].reverse()){
   const at=Date.parse(e.occurred_at);
   if(last){if(onLunch)lunch+=Math.max(0,at-last);else paid+=Math.max(0,at-last)}
   if(e.event_type==='OUT'){last=null;onLunch=false}else{last=at;if(e.event_type==='LUNCH_START')onLunch=true;if(e.event_type==='LUNCH_END')onLunch=false}
  }
  return {paidHours:Math.round(paid/36000)/100,unpaidLunchMinutes:Math.round(lunch/60000),incompleteShift:events[0]?.event_type!=='OUT'};
 }
 function payPeriod(){return {label:'Sample timecard · '+now().toLocaleDateString(),payday:'Demonstration only'}}
 const post=options=>{try{return JSON.parse(options.body||'{}')}catch{return fail('Invalid sample request.')}};
 return Object.freeze({
  close(){active=false;events.length=0;requests.length=0;employees.length=0;schedules.length=0;notifications.length=0},
  async request(path,options={}){
   if(!active)throw Error('DEMO_SIGN_IN_REQUIRED');
   const method=options.method||'GET';
   const url=new URL(path,'https://demo.invalid');const route=url.pathname;
   const body=method==='GET'?{}:post(options);let result;
   if(method==='GET'){
    switch(route){
     case '/me':result=owner;break;
     case '/sites':case '/admin/sites':result={sites:[site]};break;
     case '/attendance/profile':result={role:'admin',previewLocationBypass:true,previewRates:true};break;
     case '/attendance/events':result={events};break;
     case '/attendance/requests':result={requests};break;
     case '/attendance/schedules':result={schedules};break;
     case '/attendance/notifications':result={items:notifications};break;
     case '/attendance/admin/employees':result={employees};break;
     case '/attendance/email-preference':result={enabled};break;
     case '/attendance/admin/delivery':result={states:[]};break;
     case '/attendance/timecard':result={payPeriod:payPeriod(),totals:totals(),estimates:{overtimeMinutes:0},daily:[]};break;
     case '/attendance/report':{
      const filter=(url.searchParams.get('filter')||'').toLowerCase(),id=url.searchParams.get('employeeId');
      result={payPeriod:payPeriod(),asOf:stamp(0),next:null,employees:employees.filter(e=>(!id||e.id===id)&&e.display_name.toLowerCase().includes(filter)).map(e=>({
       id:e.id,name:e.display_name,latest:{status:'Sample shift',at:stamp(-900),providerState:'SIMULATED'},paidMinutes:e.id===owner.id?Math.round(totals().paidHours*60):450,plannedMinutes:480,missedShifts:0,pendingCorrections:requests.filter(r=>r.employee_id===e.id&&r.status==='PENDING').length,geofenceExceptions:0,workweek:{paidMinutes:1920,overtimeMinutes:0},schedules:schedules.filter(s=>s.employee_id===e.id).map(s=>({...s,arrivalDifferenceMinutes:null,workedMinutes:0})),events:events.filter(v=>v.employee_id===e.id),corrections:requests.filter(r=>r.employee_id===e.id),exceptions:[]
      }))};break;
     }
     default:return fail('This action is unavailable in the sample workspace.');
    }
   }else if(route==='/attendance/events'&&method==='POST'){
    const previous=events.find(e=>e.client_request_id===body.requestId&&body.requestId);
    if(previous){if(previous.event_type!==body.type||previous.worksite_id!==body.worksiteId)return fail('Sample request ID was already used.');return clone({event:previous})}
    const last=events[0]?.event_type,clocked=last&&last!=='OUT';
    const allowed=body.type==='IN'?!clocked:body.type==='OUT'?clocked:body.type==='LUNCH_START'||body.type==='PAID_BREAK_START'?clocked&&!['LUNCH_START','PAID_BREAK_START'].includes(last):body.type==='LUNCH_END'?last==='LUNCH_START':body.type==='PAID_BREAK_END'?last==='PAID_BREAK_START':false;
    if(!allowed)return fail('INVALID_PUNCH_SEQUENCE');
    if(body.worksiteId!==site.id)return fail('Unknown sample worksite.');
    const event={id:'demo-event-'+(++sequence),employee_id:owner.id,event_type:body.type,occurred_at:stamp(0),worksite_id:site.id,client_request_id:body.requestId,provider_state:'SIMULATED',provider_message:'Sample only. Not saved to the server.'};events.unshift(event);result={event};
   }else if(route==='/attendance/requests'&&method==='POST'){
    if(typeof body.reason!=='string'||body.reason.trim().length<10)return fail('Enter a sample correction reason of at least 10 characters.');
    const row={id:'demo-request-'+(++sequence),employee_id:owner.id,display_name:owner.name,event_type:body.type,requested_at:body.requestedAt,reason:body.reason,status:'PENDING',source:'ONLINE'};requests.unshift(row);result={request:row};
   }else if(route==='/attendance/review'&&method==='POST'){
    const row=requests.find(r=>r.id===body.id);if(!row||!['APPROVED','REJECTED'].includes(body.decision))return fail('Unknown sample correction.');row.status=body.decision;result={ok:true};
   }else if(route==='/attendance/schedules'&&method==='POST'){
    if(!employees.some(e=>e.id===body.employeeId))return fail('Choose a sample employee ID from the roster.');schedules.push({id:'demo-shift-'+(++sequence),employee_id:body.employeeId,start_at:body.startAt,end_at:body.endAt});result={ok:true};
   }else if(route==='/attendance/admin/employees'&&method==='POST'){
    const id='demo-employee-'+(++sequence);employees.push({id,display_name:String(body.name||'Sample employee'),email:String(body.email||''),active:0,is_supervisor:body.role==='supervisor'});result={id};
   }else if(route==='/admin/sites'&&method==='POST'){
    if(body.id!==site.id)return fail('Choose the sample worksite.');Object.assign(site,{name:String(body.name),latitude:body.latitude,longitude:body.longitude,radius_feet:body.radiusFeet,geofence_enabled:body.geofenceEnabled?1:0});result={ok:true};
   }else if(route==='/attendance/email-preference'&&method==='PUT'){enabled=Boolean(body.enabled);result={enabled}}
   else if(route.startsWith('/attendance/notifications/')&&method==='DELETE'){const i=notifications.findIndex(n=>n.id===route.split('/').pop());if(i>=0)notifications.splice(i,1);result={ok:true}}
   else if(['/admin/assignments','/attendance/admin/supervisor-assignment','/attendance/admin/classification','/attendance/admin/rate'].includes(route))return fail('This configuration is view-only in the owner demo. No server changes were made.');
   else return fail('This action is unavailable in the sample workspace.');
   return clone(result);
  }
 });
}
