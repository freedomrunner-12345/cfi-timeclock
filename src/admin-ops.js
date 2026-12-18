import { WELCOME_THEMES, normalizeWelcomePlan, validateWelcomePlan, activeWelcomeTheme } from './welcome-themes.js';
const result=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store',...headers}});
const error=(message,status=400)=>result({error:message},status);
const id=()=>crypto.randomUUID();
const csvCell=value=>'"'+String(value??'').replaceAll('"','""').replace(/^([=+@-])/,"'$1")+'"';
const validStamp=(value)=>{const d=new Date(value);return Number.isFinite(d.getTime())&&d.getTime()<=Date.now()?d:null;};
const validBirthDate=value=>{
 if(value==='')return true;
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const date=new Date(value+'T12:00:00Z');
 return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value&&date.getTime()<=Date.now()&&Number(value.slice(0,4))>=1900;
};
const punchesFor=(store,emp,week)=>store.all('SELECT id,kind,at,corrected_at FROM punches WHERE user_id=? ORDER BY at',emp).filter(x=>store.week(store.date(x.at))===week);
// Check the GIF container before storing the original animated bytes.
function validThemeGif(a){
 if(a.length<20||!['GIF87a','GIF89a'].includes(String.fromCharCode(...a.subarray(0,6))))return false;
 const word=i=>a[i]|(a[i+1]<<8),w=word(6),h=word(8),table=f=>f&128?6<<(f&7):0;
 if(!w||!h||w*h>4200000||w>4096||h>4096)return false;
 let i=13+table(a[10]),frames=0;
 while(i<a.length){
  const tag=a[i++];
  if(tag===59)return frames>0&&i===a.length;
  if(tag===33)i++;
  else if(tag===44){
   if(i+9>=a.length||!word(i+4)||!word(i+6)||word(i)+word(i+4)>w||word(i+2)+word(i+6)>h||++frames>600)return false;
   i+=9+table(a[i+8]);
   if(a[i]<2||a[i]>8||!a[i+1])return false;
   i++;
  }else return false;
  while(i<a.length&&a[i])i+=1+a[i];
  i++;
 }
 return false;
}
export async function adminOps(store,request){
 const url=new URL(request.url),route=url.pathname,method=request.method;

 // Read-only, all-history punch backup (not restricted to the selected week).
 if(route==='/api/admin/punch-backup' && method==='GET'){
  const punches=store.all('SELECT p.id,p.user_id,u.name,u.pay_type,u.is_archived,p.kind,p.at,p.created_at,p.corrected_at FROM punches p LEFT JOIN users u ON u.id=p.user_id ORDER BY u.name COLLATE NOCASE,p.at,p.id');
  const clock=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',hour:'numeric',minute:'2-digit',second:'2-digit',hour12:true});
  const rows=['Employee ID,Employee Name,Pay Type,Employee Status,Clock Date (Central),Clock Time (Central),Punch Type,Punch Timestamp (UTC),Punch ID,Recorded At (UTC),Corrected At (UTC)'];
  for(const p of punches){
   const values=[p.user_id,p.name||'[Unknown employee]',p.pay_type||'',p.is_archived===1?'Archived':'Active',store.date(p.at),clock.format(new Date(p.at)),p.kind,p.at,p.id,p.created_at,p.corrected_at||''];
   rows.push(values.map(csvCell).join(','));
  }
  const filename='cfi-full-punch-backup-'+store.date(new Date().toISOString())+'.csv';
  return new Response('\ufeff'+rows.join('\r\n')+'\r\n',{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="'+filename+'"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }
 const customThemes=['thanksgiving','christmas','newyear','fourth'];
 const imageMetadata=async()=>{
  const saved=await store.ctx.storage.get('welcome_theme_images_v1')||{};
  return Object.fromEntries(customThemes.map(theme=>{
   const item=saved[theme];
   return [theme,item?{kind:item.kind,url:item.kind==='url'?item.url:'/api/theme-image/'+theme+'?v='+item.version,version:item.version}:null];
  }));
 };
 if(route==='/api/admin/theme-image' && method==='POST'){
  const gif=request.headers.get('Content-Type')==='image/gif';
  const body=gif?{theme:url.searchParams.get('theme'),action:'gif'}:await request.json().catch(()=>null);
  const theme=body?.theme;
  if(!customThemes.includes(theme))return error('Select a holiday theme.');
  const mode=body?.action;
  const images=await store.ctx.storage.get('welcome_theme_images_v1')||{};
  const oldParts=images[theme]?.gifParts||0;
  const part=i=>'welcome_gif_'+theme+'_'+i;
  if(mode==='gif'){
   const limit=8*1024*1024;
   if(!request.body||Number(request.headers.get('Content-Length'))>limit)return error('Choose a GIF up to 8 MB.');
   const reader=request.body.getReader(),chunks=[];let size=0;
   for(;;){
    const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;if(size>limit){await reader.cancel();return error('Choose a GIF up to 8 MB.')}
    chunks.push(value);
   }
   const data=new Uint8Array(await new Blob(chunks).arrayBuffer());
   if(!validThemeGif(data))return error('Choose a valid GIF up to 4.2 megapixels and 600 frames.');
   const step=512*1024,parts=Math.ceil(size/step);
   await store.ctx.storage.transaction(async tx=>{
    const all=await tx.get('welcome_theme_images_v1')||{};
    for(let i=0;i<parts;i++)await tx.put(part(i),data.slice(i*step,(i+1)*step));
    for(let i=parts;i<(all[theme]?.gifParts||0);i++)await tx.delete(part(i));
    await tx.delete('welcome_theme_upload_'+theme);
    all[theme]={kind:'upload',gifParts:parts,version:Date.now()};
    await tx.put('welcome_theme_images_v1',all);
   });
   return result({ok:true,images:await imageMetadata()});
  }
  if(mode==='restore'){
   delete images[theme];
   await store.ctx.storage.delete('welcome_theme_upload_'+theme);
  }else if(mode==='url'){
   let imageUrl;
   try{
    const input=new URL(String(body.url||'').trim());
    if(input.protocol!=='https:'||input.username||input.password||input.href.length>2048||input.port)throw Error('Use a public HTTPS Pexels or direct GIF link.');
    if(/\.gif$/i.test(input.pathname)){
     if(!input.hostname.includes('.')||input.hostname.endsWith('.local')||/^[\d.]+$/.test(input.hostname))throw Error('Use a public GIF link.');
     input.hash='';imageUrl=input.href;
    }else if(input.hostname==='www.pexels.com'||input.hostname==='pexels.com'){
     const match=input.pathname.match(/^\/photo\/(?:[^/]*-)?(\d+)\/?$/);
     if(!match)throw Error('Paste a link to an individual Pexels photograph.');
     const id=match[1];
     imageUrl='https://images.pexels.com/photos/'+id+'/pexels-photo-'+id+'.jpeg?auto=compress&cs=tinysrgb&w=2200';
    }else if(input.hostname==='images.pexels.com'){
     if(!/^\/photos\/\d+\/pexels-photo-\d+\.jpeg$/i.test(input.pathname))throw Error('Use a Pexels photograph URL.');
     imageUrl=input.origin+input.pathname+'?auto=compress&cs=tinysrgb&w=2200';
    }else throw Error('Use a Pexels link or a direct HTTPS image URL ending in .gif.');
   }catch(e){return error(e.message||'Invalid image URL.')}
   images[theme]={kind:'url',url:imageUrl,version:Date.now()};
   await store.ctx.storage.delete('welcome_theme_upload_'+theme);
  }else if(mode==='upload'){
   const base64=String(body.base64||'');
   if(base64.length>1400000||!base64||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))return error('Upload is too large; choose an image under 1 MB after compression.');
   let bytes;
   try{bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0))}catch(e){return error('Invalid image data.')}
   if(bytes.length>1048576||bytes.length<128||bytes[0]!==82||bytes[1]!==73||bytes[2]!==70||bytes[3]!==70||bytes[8]!==87||bytes[9]!==69||bytes[10]!==66||bytes[11]!==80)return error('Upload a valid compressed WebP image under 1 MB.');
   await store.ctx.storage.put('welcome_theme_upload_'+theme,{mime:'image/webp',base64});
   images[theme]={kind:'upload',version:Date.now()};
  }else return error('Choose a supported image action.');
  await store.ctx.storage.put('welcome_theme_images_v1',images);
  for(let i=0;i<oldParts;i++)await store.ctx.storage.delete(part(i));
  return result({ok:true,images:await imageMetadata()});
 }
 if(route==='/api/admin/welcome-theme'){
  if(method==='GET'){
   const plan=normalizeWelcomePlan(await store.ctx.storage.get('welcome_theme_plan_v2'));
   return result({plan,activeTheme:activeWelcomeTheme(plan),options:WELCOME_THEMES,images:await imageMetadata()});
  }
  if(method==='POST'){
   const submitted=await request.json();
   let plan;
   try{plan=validateWelcomePlan(submitted)}catch(e){return error(e.message)}
   // Durable Object key-value storage only. Punch and payroll SQL untouched.
   await store.ctx.storage.put('welcome_theme_plan_v2',plan);
   return result({ok:true,plan,activeTheme:activeWelcomeTheme(plan)});
  }
  return error('Method not allowed',405);
 }
 const today=store.date(new Date().toISOString());
 const asked=url.searchParams.get('week');
 const week=asked&&/^\d{4}-\d{2}-\d{2}$/.test(asked)&&store.week(asked)===asked?asked:store.week(today);
 const sunday=store.endWeek(week);
 store.db.exec('CREATE TABLE IF NOT EXISTS app_migrations (key TEXT PRIMARY KEY)');
 if(!store.one('SELECT key FROM app_migrations WHERE key=?','salary-initial-v1')){
  for(const name of ['Glenn, Joel','Glenn, Daniel','Nunn, Travis L'])
   store.db.exec('UPDATE users SET pay_type=? WHERE name=?','SALARY',name);
  store.db.exec('INSERT INTO app_migrations(key) VALUES (?)','salary-initial-v1');
 }
 if(route==='/api/admin/state'&&method==='GET'){
  const users=store.all('SELECT id,name,preferred_name,pay_type,birth_date FROM users WHERE is_archived=0 ORDER BY name COLLATE NOCASE');
  // Scan the punch table ONCE for this request. Previously we scanned it once per
  // employee and also ran a correlated MAX(at) subquery for every punch row.
  // That combination can exhaust the Durable Objects rows_read limit.
  const weekPunches=new Map(), lastPunches=new Map();
  for(const row of store.all('SELECT user_id,id,kind,at,corrected_at FROM punches ORDER BY user_id,at')){
   const previous=lastPunches.get(row.user_id);
   if(!previous||row.at>previous.at)lastPunches.set(row.user_id,row);
   if(store.week(store.date(row.at))!==week)continue;
   let list=weekPunches.get(row.user_id);
   if(!list){list=[];weekPunches.set(row.user_id,list);}
   list.push({id:row.id,kind:row.kind,at:row.at,corrected_at:row.corrected_at});
  }
  const enabledById=new Map(store.all('SELECT id,enabled FROM employee_controls').map(r=>[r.id,r.enabled]));
  const ptoById=new Map();
  for(const row of store.all('SELECT user_id,id,date,hours,status,created_at FROM pto WHERE date>=? AND date<=? ORDER BY date',week,sunday)){
   let list=ptoById.get(row.user_id);
   if(!list){list=[];ptoById.set(row.user_id,list);}
   list.push({id:row.id,date:row.date,hours:row.hours,status:row.status,created_at:row.created_at});
  }
  const employeeData=users.map(u=>{
   const punches=weekPunches.get(u.id)||[];
   const totals=store.calculate(punches,week,today);
   const requests=ptoById.get(u.id)||[];
   const approvedPto=requests.filter(p=>p.status==='APPROVED').reduce((sum,p)=>sum+p.hours,0);
   return {id:u.id,name:u.name,preferredName:u.preferred_name||'',birthDate:u.birth_date||'',enabled:enabledById.get(u.id)!==0,payType:u.pay_type==='SALARY'?'SALARY':'HOURLY',totals,requests,approvedPto,punches};
  });
  // Latest recorded punch per employee; no correlated database subqueries.
  // Prior-day open shifts are review exceptions rather than current attendance.
  const presence=users.map(u=>{
   const last=lastPunches.get(u.id)||null;
   const todayPunch=last&&store.date(last.at)===today;
   const status=last?.kind==='IN'?(todayPunch?'in':'review'):'out';
   return {id:u.id,name:u.name,preferredName:u.preferred_name||'',status,lastKind:last?.kind||null,lastAt:last?.at||null};
  });
  return result({week,sunday,today,employees:employeeData,presence,asOf:new Date().toISOString()});
 }
 if(route==='/api/admin/roster-import'&&method==='POST'){
  const data=await request.json();
  const rows=Array.isArray(data.employees)?data.employees:[];
  if(rows.length<1||rows.length>100)return error('Import must contain 1 to 100 employees');
  const ids=new Set();
  const normalized=[];
  for(const entry of rows){
   const employeeId=String(entry.id??'').trim(),name=String(entry.name??'').trim();
   if(!/^\d{1,12}$/.test(employeeId)||name.length<2||name.length>90)return error('Invalid employee in roster');
   if(ids.has(employeeId))return error('Duplicate ID in roster');
   ids.add(employeeId);
   normalized.push({id:employeeId,name,enabled:entry.enabled===true});
  }
  let added=0,existing=0;
  for(const e of normalized){
    const found=store.one('SELECT id FROM users WHERE id=?',e.id);
    if(found){existing++;continue;}
    store.db.exec('INSERT INTO users (id,name,salt,pin_hash,created_at) VALUES (?,?,?,?,?)',e.id,e.name,'','',new Date().toISOString());
    store.db.exec('INSERT OR REPLACE INTO employee_controls (id,enabled) VALUES (?,?)',e.id,e.enabled?1:0);
    added++;
  }
  store.audit('roster-import',{added,existing,total:rows.length},'admin');
  return result({ok:true,added,existing});
 }
 if(route==='/api/admin/employee'&&method==='POST'){
  const data=await request.json(),employeeId=String(data.id||'').trim(),name=String(data.name||'').trim();
  if(!/^\d{1,12}$/.test(employeeId)||name.length<2||name.length>90)return error('Enter a valid employee ID and name');
  if(store.one('SELECT id FROM users WHERE id=?',employeeId))return error('That employee ID is already registered',409);
  store.db.exec('INSERT INTO users (id,name,salt,pin_hash,created_at) VALUES (?,?,?,?,?)',employeeId,name,'','',new Date().toISOString());
  store.db.exec('INSERT OR REPLACE INTO employee_controls(id,enabled) VALUES (?,?)',employeeId,1);
  store.audit('employee-added',{employeeId,name},'admin');
  return result({ok:true});
 }
 if(route==='/api/admin/employee-birthdate'&&method==='POST'){
  const data=await request.json();
  const employeeId=String(data.id??'').trim();
  const birthDate=String(data.birthDate??'').trim();
  if(!/^\d{1,12}$/.test(employeeId))return error('Invalid employee ID');
  if(!validBirthDate(birthDate))return error('Enter a valid birthdate, or clear it to disable birthdate sign-in');
  const employee=store.one('SELECT id FROM users WHERE id=? AND is_archived=0',employeeId);
  if(!employee)return error('Employee not found',404);
  if(birthDate){
   const duplicate=store.one('SELECT id FROM users WHERE birth_date=? AND id!=? AND is_archived=0 LIMIT 1',birthDate,employeeId);
   if(duplicate)return error('Another employee already has this birthdate. Birthdate-only sign-in requires a unique date; please use Paychex IDs for employees who share one.',409);
  }
  store.db.exec('UPDATE users SET birth_date=? WHERE id=?',birthDate,employeeId);
  store.audit('employee-birthdate-updated',{employeeId,configured:!!birthDate},'admin');
  return result({ok:true});
 }
 if(route==='/api/admin/employee-pay-type'&&method==='POST'){
  const data=await request.json(),employeeId=String(data.id??'').trim(),payType=String(data.payType??'');
  if(!/^\d{1,12}$/.test(employeeId)||!['HOURLY','SALARY'].includes(payType))return error('Select Hourly or Salary');
  const employee=store.one('SELECT id,pay_type FROM users WHERE id=? AND is_archived=0',employeeId);
  if(!employee)return error('Employee not found',404);
  store.db.exec('UPDATE users SET pay_type=? WHERE id=?',payType,employeeId);
  store.audit('employee-pay-type',{employeeId,previous:employee.pay_type,updated:payType},'admin');
  return result({ok:true,payType});
 }
 if(route==='/api/admin/employee-delete'&&method==='POST'){
  const data=await request.json(),employeeId=String(data.id??'').trim(),confirmation=String(data.confirmation??'');
  if(!/^\d{1,12}$/.test(employeeId)||confirmation!=='DELETE')return error('Type DELETE to confirm employee removal');
  const employee=store.one('SELECT id,name,is_archived FROM users WHERE id=?',employeeId);
  if(!employee||employee.is_archived===1)return error('Employee not found',404);
  const punchCount=store.one('SELECT COUNT(*) AS n FROM punches WHERE user_id=?',employeeId).n;
  const ptoCount=store.one('SELECT COUNT(*) AS n FROM pto WHERE user_id=?',employeeId).n;
  store.ctx.storage.transactionSync(()=>{
   store.db.exec('UPDATE users SET is_archived=1 WHERE id=?',employeeId);
   store.db.exec('INSERT OR REPLACE INTO employee_controls(id,enabled) VALUES (?,0)',employeeId);
   store.db.exec('DELETE FROM sessions WHERE user_id=?',employeeId);
   store.audit('employee-archived',{employeeId,name:employee.name,punchCount,ptoCount},'admin');
  });
  return result({ok:true,archived:true,punchCount,ptoCount});
 }
 if(route==='/api/admin/preferred-name'&&method==='POST'){
  const data=await request.json();
  const employeeId=String(data.id??'').trim();
  const preferredName=String(data.preferredName??'').trim();
  if(!/^\d{1,12}$/.test(employeeId))return error('Invalid employee ID');
  if(preferredName.length>60||/[<>\r\n\x00-\x1f]/.test(preferredName))return error('Preferred name must be up to 60 characters and contain no control characters');
  const employee=store.one('SELECT id,name,preferred_name FROM users WHERE id=?',employeeId);
  if(!employee)return error('Employee not found',404);
  store.db.exec('UPDATE users SET preferred_name=? WHERE id=?',preferredName,employeeId);
  store.audit('preferred-name-updated',{employeeId,previous:employee.preferred_name||'',updated:preferredName},'admin');
  return result({ok:true});
 }
 if(route==='/api/admin/employee-status'&&method==='POST'){
  const data=await request.json(),employeeId=String(data.id||'');
  if(!store.one('SELECT id FROM users WHERE id=?',employeeId))return error('Employee not found',404);
  const enabled=data.enabled===true?1:0;
  store.db.exec('INSERT OR REPLACE INTO employee_controls (id,enabled) VALUES (?,?)',employeeId,enabled);
  if(!enabled)store.db.exec('DELETE FROM sessions WHERE user_id=?',employeeId);
  store.audit('employee-status',{employeeId,enabled:!!enabled},'admin');
  return result({ok:true});
 }
 if(route==='/api/admin/pto-create'&&method==='POST'){
  const data=await request.json();
  const employeeId=String(data.employeeId??'').trim(),date=String(data.date??''),hours=Number(data.hours);
  const status=data.status==='PENDING'?'PENDING':data.status==='APPROVED'?'APPROVED':null;
  if(!/^\d{1,12}$/.test(employeeId)||!store.one('SELECT id FROM users WHERE id=? AND is_archived=0',employeeId))return error('Choose an active employee',404);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||new Date(date+'T12:00:00Z').toISOString().slice(0,10)!==date)return error('Enter a valid PTO date');
  if(!Number.isFinite(hours)||hours<=0||hours>24||Math.round(hours*4)!==hours*4)return error('PTO hours must be in 0.25-hour increments, up to 24 hours');
  if(!status)return error('Choose Pending or Approved');
  if(store.one("SELECT id FROM pto WHERE user_id=? AND date=? AND status!='DENIED'",employeeId,date))return error('An active PTO request already exists for this employee on that date',409);
  const requestId=id(),now=new Date().toISOString();
  store.db.exec('INSERT INTO pto (id,user_id,date,hours,status,created_at,reviewed_at) VALUES (?,?,?,?,?,?,?)',requestId,employeeId,date,hours,status,now,status==='APPROVED'?now:null);
  store.audit('admin-pto-created',{requestId,employeeId,date,hours,status},'admin');
  return result({ok:true,id:requestId,date,hours,status});
 }
 if(route==='/api/admin/pto-review'&&method==='POST'){
  const data=await request.json(),status=String(data.status||''),requestId=String(data.id||'');
  if(!['APPROVED','DENIED','PENDING'].includes(status))return error('Unknown PTO status');
  const entry=store.one('SELECT id,user_id FROM pto WHERE id=?',requestId);
  if(!entry)return error('PTO request not found',404);
  store.db.exec('UPDATE pto SET status=?,reviewed_at=? WHERE id=?',status,new Date().toISOString(),requestId);
  store.audit('pto-reviewed',{requestId,employeeId:entry.user_id,status},'admin');
  return result({ok:true});
 }
 if(route==='/api/admin/punch-batch'&&method==='POST'){
  // Only authenticated admin sessions can reach this handler.
  const data=await request.json(),employeeId=String(data.employeeId??'').trim();
  if(!/^\d{1,12}$/.test(employeeId)||!store.one('SELECT id FROM users WHERE id=?',employeeId))return error('Employee not found',404);
  const days=Array.isArray(data.days)?data.days:[{date:data.date,punches:data.punches}];
  if(!days.length||days.length>7)return error('Select 1–7 workdays');
  const seenDays=new Set(),normalized=[],taken=new Set(store.all('SELECT at FROM punches WHERE user_id=?',employeeId).map(p=>p.at));
  for(const day of days){
   const date=String(day?.date??'');
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||store.week(date)!==week||date>today||seenDays.has(date))return error('Choose unique dates within the selected payroll week');
   seenDays.add(date);
   const rows=day?.punches;
   if(!Array.isArray(rows)||rows.length<2||rows.length>40||rows.length%2)return error(date+': enter complete IN / OUT pairs (2–40 punches)');
   let previous=0;
   for(let i=0;i<rows.length;i++){
    const row=rows[i]||{},kind=i%2===0?'IN':'OUT',at=validStamp(row.at);
    if(row.kind!==kind)return error(date+': punches must alternate IN and OUT');
    if(!at)return error(date+': invalid or future time on line '+(i+1));
    const iso=at.toISOString();
    if(store.date(iso)!==date)return error(date+': line '+(i+1)+' belongs to a different Central Time day');
    if(at.getTime()<=previous)return error(date+': times must be chronological');
    if(taken.has(iso))return error(date+': duplicate punch at '+iso);
    previous=at.getTime();taken.add(iso);normalized.push({kind,at:iso,punchId:id()});
   }
  }
  if(normalized.length>120)return error('Limit is 120 punches per save');
  const now=new Date().toISOString();
  store.ctx.storage.transactionSync(()=>{
   for(const entry of normalized){
    store.db.exec('INSERT INTO punches(id,user_id,kind,at,created_at,corrected_at) VALUES (?,?,?,?,?,?)',entry.punchId,employeeId,entry.kind,entry.at,now,now);
    store.audit('admin-punch-added',{id:entry.punchId,employeeId,kind:entry.kind,at:entry.at,source:'quick-entry'},'admin');
   }
   store.db.exec('DELETE FROM sessions WHERE user_id=?',employeeId);
  });
  return result({ok:true,added:normalized.length,days:days.length});
 }
 if(route==='/api/admin/punch-add'&&method==='POST'){
  const data=await request.json();
  const employeeId=String(data.employeeId??'').trim();
  const kind=String(data.kind??'');
  const at=validStamp(data.at);
  if(!/^\d{1,12}$/.test(employeeId)||!['IN','OUT'].includes(kind)||!at)return error('Select a valid employee, punch type, date and time');
  if(!store.one('SELECT id FROM users WHERE id=?',employeeId))return error('Employee not found',404);
  const time=at.toISOString();
  const previous=store.all('SELECT kind,at FROM punches WHERE user_id=? ORDER BY at',employeeId);
  if(previous.some(p=>p.at===time))return error('A punch already exists at this exact time',409);
  // Administrators may restore an incomplete historical shift in any order.
  // Conflicting or unmatched punches are flagged by payroll review until resolved.
  const punchId=id(),now=new Date().toISOString();
  store.db.exec('INSERT INTO punches(id,user_id,kind,at,created_at,corrected_at) VALUES (?,?,?,?,?,?)',punchId,employeeId,kind,time,now,now);
  store.audit('admin-punch-added',{id:punchId,employeeId,kind,at:time},'admin');
  store.db.exec('DELETE FROM sessions WHERE user_id=?',employeeId);
  return result({ok:true,id:punchId});
 }
 if(route==='/api/admin/punch-delete'&&method==='POST'){
  const data=await request.json(),punchId=String(data.id??'');
  if(data.confirmation!=='DELETE')return error('Type DELETE to confirm');
  const punch=store.one('SELECT id,user_id,kind,at,created_at,corrected_at FROM punches WHERE id=?',punchId);
  if(!punch)return error('Punch not found',404);
  store.audit('admin-punch-deleted',{...punch},'admin');
  store.db.exec('DELETE FROM punches WHERE id=? AND user_id=?',punch.id,punch.user_id);
  store.db.exec('DELETE FROM sessions WHERE user_id=?',punch.user_id);
  return result({ok:true,deleted:1});
 }
 if(route==='/api/admin/punch-edit'&&method==='POST'){
  const data=await request.json();
  const entry=store.one('SELECT id,user_id,kind,at FROM punches WHERE id=?',String(data.id||''));
  if(!entry)return error('Punch not found',404);
  const next=validStamp(data.at);
  const kind=String(data.kind??'');
  if(!['IN','OUT'].includes(kind))return error('Choose Clock In or Clock Out');
  if(!next||store.date(next.toISOString())!==store.date(entry.at))return error('Correction must remain on the original workday');
  const time=next.toISOString();
  const conflict=store.one('SELECT id FROM punches WHERE user_id=? AND at=? AND id!=?',entry.user_id,time,entry.id);
  if(conflict)return error('Another punch already exists at this exact time',409);
  if(time===entry.at&&kind===entry.kind)return result({ok:true,unchanged:true});
  // Corrections may temporarily create unmatched or consecutive punch types.
  // The timecard calculation flags these sequences for payroll review.
  store.db.exec('UPDATE punches SET at=?,kind=?,corrected_at=? WHERE id=?',time,kind,new Date().toISOString(),entry.id);
  store.audit('punch-corrected',{id:entry.id,employeeId:entry.user_id,from:{kind:entry.kind,at:entry.at},to:{kind,at:time}},'admin');
  store.db.exec('DELETE FROM sessions WHERE user_id=?',entry.user_id);
  return result({ok:true});
 }
 if(route==='/api/admin/export'&&method==='GET'){
  const users=store.all('SELECT id,name FROM users WHERE is_archived=0 AND pay_type=? ORDER BY name COLLATE NOCASE','HOURLY');
  const lines=['Employee ID,Employee,Week Start,Regular Hours,Overtime Hours,Approved PTO,Worked Hours,Needs Review'];
  for(const u of users){
   const t=store.calculate(punchesFor(store,u.id,week),week,today);
   const pto=store.all("SELECT hours FROM pto WHERE user_id=? AND date>=? AND date<=? AND status='APPROVED'",u.id,week,sunday).reduce((sum,r)=>sum+r.hours,0);
   lines.push([csvCell(u.id),csvCell(u.name),week,t.regularHours.toFixed(2),t.overtimeHours.toFixed(2),pto.toFixed(2),t.workedHours.toFixed(2),t.warnings.length?'YES':'NO'].join(','));
  }
  return new Response(lines.join('\r\n'),{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="cfi-payroll-'+week+'.csv"','Cache-Control':'no-store'}});
 }
 if(route==='/api/admin/audit'&&method==='GET'){
  const entries=store.all('SELECT id,user_id,action,detail,at FROM audit ORDER BY at DESC LIMIT 100');
  return result({entries});
 }
 return error('Not found',404);
}
