import { randomBytes,randomInt } from 'node:crypto';
import QRCode from 'qrcode';
import { MENU,EXTRAS } from '../lib/menu.js';
import { configProblem,missingConfig,getPool,transaction,ensureSchema } from '../lib/db.js';
import { randomId,guestId,safeEqual,adminToken,isAdmin,cookie,loginKey } from '../lib/auth.js';
const now=()=>Date.now()/1000;
class HttpError extends Error{constructor(status,message){super(message);this.status=status}}
const check=(condition,message,status=400)=>{if(!condition)throw new HttpError(status,message)};
const query=async(c,sql,args=[]) => (await c.query(sql,args)).rows;
const one=async(c,sql,args=[]) => (await query(c,sql,args))[0];
const clean=r=>{const {guest,idem,...d}=r;return d};
async function credit(c,g){
 const visits=Number((await one(c,"SELECT COUNT(DISTINCT session_id) n FROM waves_orders WHERE guest=$1 AND status='paid' AND total>0",[g])).n);
 const used=Number((await one(c,"SELECT COALESCE(SUM(reward),0) n FROM waves_orders WHERE guest=$1 AND status!='cancelled'",[g])).n);
 return {visits,progress:visits%3,rewards:Math.max(0,Math.floor(visits/3)-used)};
}
function send(res,status,data,headers={}){res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');for(const[k,v]of Object.entries(headers))res.setHeader(k,v);res.end(JSON.stringify(data))}
async function body(req){
 if(req.body!==undefined){const d=typeof req.body==='string'?JSON.parse(req.body):req.body;check(Buffer.byteLength(JSON.stringify(d))<=20000,'الطلب أكبر من المسموح',413);check(d&&typeof d==='object'&&!Array.isArray(d),'بيانات غير صحيحة');return d}
 const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;check(size<=20000,'الطلب أكبر من المسموح',413);chunks.push(chunk)}
 const d=JSON.parse(Buffer.concat(chunks).toString()||'{}');check(d&&typeof d==='object'&&!Array.isArray(d),'بيانات غير صحيحة');return d;
}
function validateOrigin(req){
 const origin=req.headers.origin;if(!origin)return;
 let host=req.headers.host;
 if(process.env.VERCEL&&req.headers['x-forwarded-host'])host=String(req.headers['x-forwarded-host']).split(',')[0].trim();
 check(new URL(origin).host===host,'مصدر الطلب غير مسموح',403);
}
function baseURL(req){
 if(process.env.PUBLIC_URL)return process.env.PUBLIC_URL.replace(/\/$/,'');
 const host=String((process.env.VERCEL&&req.headers['x-forwarded-host'])||req.headers.host).split(',')[0].trim();
 return ((process.env.VERCEL||req.headers['x-forwarded-proto']==='https')?'https':'http')+'://'+host;
}
async function login(req,res,d){
 const key=loginKey(req),stamp=now();
 const entry=await one(getPool(),`INSERT INTO waves_login_attempts(id,attempts,expires) VALUES($1,1,$2)
 ON CONFLICT(id) DO UPDATE SET attempts=CASE WHEN waves_login_attempts.expires<$3 THEN 1 ELSE waves_login_attempts.attempts+1 END,
 expires=CASE WHEN waves_login_attempts.expires<$3 THEN $2 ELSE waves_login_attempts.expires END RETURNING attempts`,[key,stamp+900,stamp]);
 check(entry.attempts<=8,'محاولات كتير. استنى ١٥ دقيقة وحاول تاني.',429);
 check(typeof d.pin==='string'&&d.pin.length<=200&&safeEqual(d.pin,process.env.CASHIER_PIN),'رمز الكاشير مش صحيح',401);
 await getPool().query('DELETE FROM waves_login_attempts WHERE id=$1',[key]);
 return send(res,200,{ok:true},{'Set-Cookie':cookie(req,'waves_cashier',adminToken(),8*3600)});
}
async function managerLogin(req,res,d){
 const pin=process.env.MANAGER_PIN;check(pin&&pin.length>=6,'ضيف MANAGER_PIN (٦ على الأقل) في إعدادات Vercel',503);
 const key='m:'+loginKey(req),stamp=now();
 const e=await one(getPool(),`INSERT INTO waves_login_attempts(id,attempts,expires) VALUES($1,1,$2)
 ON CONFLICT(id) DO UPDATE SET attempts=CASE WHEN waves_login_attempts.expires<$3 THEN 1 ELSE waves_login_attempts.attempts+1 END,
 expires=CASE WHEN waves_login_attempts.expires<$3 THEN $2 ELSE waves_login_attempts.expires END RETURNING attempts`,[key,stamp+900,stamp]);
 check(e.attempts<=8,'محاولات كتير. استنى ١٥ دقيقة.',429);
 check(typeof d.pin==='string'&&d.pin.length<=200&&safeEqual(d.pin,pin),'رمز المدير مش صحيح',401);
 await getPool().query('DELETE FROM waves_login_attempts WHERE id=$1',[key]);
 return send(res,200,{ok:true},{'Set-Cookie':cookie(req,'waves_manager',adminToken('manager'),8*3600)});
}
async function report(pool){
 const week=now()-7*86400,day="(to_timestamp(created) AT TIME ZONE 'Africa/Cairo')::date";
 const s=await one(pool,`SELECT COALESCE(SUM(total) FILTER (WHERE ${day}=(now() AT TIME ZONE 'Africa/Cairo')::date),0)::int today,
 COALESCE(SUM(total) FILTER (WHERE created>$1),0)::int week,COUNT(DISTINCT session_id) FILTER (WHERE created>$1)::int sessions FROM waves_orders WHERE status='paid'`,[week]);
 const top=await query(pool,"SELECT i->>'name' name,SUM((i->>'qty')::int)::int n FROM waves_orders,jsonb_array_elements(items) i WHERE status='paid' AND created>$1 GROUP BY 1 ORDER BY 2 DESC LIMIT 5",[week]);
 const hours=await query(pool,"SELECT EXTRACT(HOUR FROM to_timestamp(created) AT TIME ZONE 'Africa/Cairo')::int h,COUNT(*)::int n FROM waves_orders WHERE status='paid' AND created>$1 GROUP BY 1 ORDER BY 2 DESC LIMIT 5",[week]);
 const customers=await query(pool,"SELECT c.nick,c.phone,c.offers,COUNT(DISTINCT o.session_id) FILTER (WHERE o.status='paid')::int visits,MAX(o.created) last FROM waves_customers c LEFT JOIN waves_orders o ON o.guest=c.guest GROUP BY c.guest ORDER BY last DESC NULLS LAST LIMIT 200");
 const gifts=await one(pool,"SELECT COALESCE(SUM(v/3),0)::int earned,COALESCE(SUM(used),0)::int used FROM (SELECT COUNT(DISTINCT session_id) FILTER (WHERE status='paid') v,SUM(reward) FILTER (WHERE status!='cancelled') used FROM waves_orders GROUP BY guest) x");
 return {...s,top,hours,customers,gifts};
}
async function handleGet(action,req,res,url){
 const pool=getPool();
 if(action==='manager'){check(isAdmin(req,'manager'),'سجّل دخول المدير الأول',401);return send(res,200,await report(pool))}
 if(action==='menu')return send(res,200,{menu:MENU,extras:EXTRAS,tables:await query(pool,'SELECT * FROM waves_tables ORDER BY id')});
 if(action==='me'){
  let g=guestId(req),headers={};if(!g){g=randomId(32);headers['Set-Cookie']=cookie(req,'waves_guest',g,30*86400)}
  const table=Number(url.searchParams.get('table')||1);check(Number.isInteger(table)&&table>=1&&table<=6,'ترابيزة غير صحيحة');
  const s=await one(pool,"SELECT s.id,p.name FROM waves_sessions s JOIN waves_participants p ON p.session_id=s.id AND p.guest=$2 WHERE s.table_id=$1 AND s.state='open'",[table,g]);
  const rows=await query(pool,'SELECT o.*,s.table_id FROM waves_orders o JOIN waves_sessions s ON s.id=o.session_id WHERE o.guest=$1 ORDER BY o.created DESC LIMIT 100',[g]);
  return send(res,200,{session:s?{id:s.id,name:s.name,table}:null,orders:rows.map(clean),loyalty:await credit(pool,g)},headers);
 }
 if(action==='cashier'){
  check(isAdmin(req),'سجّل دخول الكاشير الأول',401);
  const tables=await query(pool,'SELECT * FROM waves_tables ORDER BY id');
  const sessions=await query(pool,"SELECT * FROM waves_sessions WHERE state='open'");
  const orders=await query(pool,"SELECT o.* FROM waves_orders o JOIN waves_sessions s ON s.id=o.session_id WHERE s.state='open' ORDER BY o.created");
  const participants=await query(pool,"SELECT p.session_id,COUNT(*) n FROM waves_participants p JOIN waves_sessions s ON s.id=p.session_id WHERE s.state='open' GROUP BY p.session_id");
  for(const t of tables){t.session=sessions.find(s=>s.table_id===t.id)||null;if(t.session){t.orders=orders.filter(o=>o.session_id===t.session.id).map(clean);t.total=t.orders.filter(o=>o.status!=='cancelled').reduce((s,o)=>s+o.total,0);t.participants=Number(participants.find(p=>p.session_id===t.session.id)?.n||0)}}
  const history=await query(pool,"SELECT s.id,s.table_id,s.closed,COALESCE(SUM(CASE WHEN o.status='paid' THEN o.total ELSE 0 END),0)::INTEGER total FROM waves_sessions s LEFT JOIN waves_orders o ON o.session_id=s.id WHERE s.state='closed' GROUP BY s.id ORDER BY s.closed DESC LIMIT 20");
  return send(res,200,{tables,history});
 }
 if(action==='qr'){
  const table=Number(url.searchParams.get('table')||1);check(Number.isInteger(table),'ترابيزة غير صحيحة');const r=await one(pool,'SELECT token FROM waves_tables WHERE id=$1',[table]);check(r,'ترابيزة غير موجودة',404);
  const png=await QRCode.toBuffer(baseURL(req)+'/t/'+r.token,{width:600,margin:3});res.statusCode=200;res.setHeader('Content-Type','image/png');res.setHeader('Cache-Control','no-store');return res.end(png);
 }
 throw new HttpError(404,'المسار مش موجود');
}
async function write(action,req,d){
 const g=guestId(req);
 if(['open','close','status'].includes(action))check(isAdmin(req),'سجّل دخول الكاشير الأول',401);
 if(['join','order','profile'].includes(action))check(g,'حدّث صفحة المنيو الأول',401);
 return transaction(async c=>{
  if(action==='profile'){
   const nick=String(d.nick||'').trim(),phone=String(d.phone||'').trim();
   check(nick.length>=1&&nick.length<=24&&(!phone||/^01\d{9}$/.test(phone)),'راجع الاسم ورقم الموبايل');
   await c.query('INSERT INTO waves_customers VALUES($1,$2,$3,$4,$5) ON CONFLICT(guest) DO UPDATE SET nick=$2,phone=$3,offers=$4,updated=$5',[g,nick,phone,d.offers===true&&!!phone,now()]);return {ok:true};
  }
  if(action==='open'){
   const table=Number(d.table);check(Number.isInteger(table),'ترابيزة غير صحيحة');
   check(await one(c,'SELECT id FROM waves_tables WHERE id=$1 FOR UPDATE',[table]),'ترابيزة غير موجودة');
   check(!await one(c,"SELECT id FROM waves_sessions WHERE table_id=$1 AND state='open'",[table]),'الترابيزة مفتوحة بالفعل');
   const id=randomId(),code=String(randomInt(1000,10000));await c.query("INSERT INTO waves_sessions VALUES($1,$2,$3,'open',$4,NULL)",[id,table,code,now()]);return {id,code};
  }
  if(action==='join'){
   const table=Number(d.table),name=String(d.name||'').trim(),code=String(d.code||'').trim();check(Number.isInteger(table),'ترابيزة غير صحيحة');check(name.length>=1&&name.length<=24,'اكتب اسمًا مختارًا من ١ إلى ٢٤ حرفًا');
   const s=await one(c,"SELECT * FROM waves_sessions WHERE table_id=$1 AND state='open' FOR UPDATE",[table]);check(s&&safeEqual(s.code,code),'كود القعدة غير صحيح أو القعدة لسه ما اتفتحتش');
   await c.query('INSERT INTO waves_participants VALUES($1,$2,$3) ON CONFLICT(session_id,guest) DO UPDATE SET name=EXCLUDED.name',[s.id,g,name]);return {ok:true};
  }
  if(action==='order'){
   const sid=d.session,idem=d.key,note=String(d.note||'').trim(),items=d.items;
   check(typeof sid==='string'&&typeof idem==='string'&&idem.length>=8&&idem.length<=100&&note.length<=240&&Array.isArray(items)&&items.length>=1&&items.length<=30,'راجع بيانات الطلب');
   // A transaction-scoped guest lock prevents cross-session reward double-spending.
   await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[g]);
   const old=await one(c,'SELECT id FROM waves_orders WHERE guest=$1 AND idem=$2',[g,idem]);if(old)return {id:old.id};
   const s=await one(c,"SELECT * FROM waves_sessions WHERE id=$1 AND state='open' FOR UPDATE",[sid]);check(s,'القعدة انتهت. انضم لقعدة جديدة بالكود الحالي.');
   const p=await one(c,'SELECT name FROM waves_participants WHERE session_id=$1 AND guest=$2',[sid,g]);check(p,'انضم للقعدة الأول');
   let total=0;const cleanItems=[];
   for(const item of items){
    check(item&&typeof item==='object','صنف غير صحيح');const m=MENU.find(m=>m.id===item.id),qty=item.qty,size=item.size,extra=item.extras;
    check(m&&Number.isInteger(qty)&&qty>=1&&qty<=20&&Number.isInteger(size)&&size>=0&&size<m.sizes.length&&Array.isArray(extra)&&new Set(extra).size===extra.length&&extra.every(e=>m.extras.includes(e)),'اختيارات غير صحيحة');
    const unit=m.price+m.sizes[size][1]+extra.reduce((s,e)=>s+EXTRAS[e].price,0);total+=unit*qty;cleanItems.push({id:m.id,name:m.name,size:m.sizes[size][0],size_index:size,extras:extra.map(e=>EXTRAS[e].name),extra_ids:extra,qty,unit});
   }
   const reward=d.reward===true?1:0;if(reward)check((await credit(c,g)).rewards>=1,'مفيش مكافأة متاحة حاليًا');
   const id=randomBytes(5).toString('hex').toUpperCase();await c.query("INSERT INTO waves_orders VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,'submitted',$9,$10)",[id,sid,g,idem,p.name,JSON.stringify(cleanItems),total,note,reward,now()]);return {id};
  }
  if(action==='status'){
   check(typeof d.id==='string','طلب غير صحيح');
   const ref=await one(c,'SELECT session_id FROM waves_orders WHERE id=$1',[d.id]);check(ref,'طلب غير موجود');
   const session=await one(c,'SELECT state FROM waves_sessions WHERE id=$1 FOR UPDATE',[ref.session_id]);
   const row=await one(c,'SELECT status FROM waves_orders WHERE id=$1 FOR UPDATE',[d.id]);const r={status:row.status,state:session.state};
   const allowed={submitted:['accepted','cancelled'],accepted:['ready','cancelled'],ready:['cancelled']};check(r&&r.state==='open'&&allowed[r.status]?.includes(d.status),'تغيير الحالة غير مسموح أو القعدة انتهت');
   await c.query('UPDATE waves_orders SET status=$1 WHERE id=$2',[d.status,d.id]);return {ok:true};
  }
  if(action==='close'){
   check(typeof d.session==='string'&&Number.isInteger(d.expected_total)&&d.expected_total>=0,'راجع بيانات الفاتورة');
   const s=await one(c,"SELECT id FROM waves_sessions WHERE id=$1 AND state='open' FOR UPDATE",[d.session]);check(s,'القعدة مقفولة بالفعل');
   const active=await query(c,'SELECT total,status FROM waves_orders WHERE session_id=$1',[d.session]);check(active.every(o=>['ready','cancelled'].includes(o.status)),'كل طلب لازم يبقى جاهز أو ملغي قبل تسوية الفاتورة');
   const total=active.filter(o=>o.status==='ready').reduce((s,o)=>s+o.total,0);check(total===d.expected_total,'الفاتورة اتغيرت. حدّث الشاشة وراجع المبلغ قبل التأكيد');
   await c.query("UPDATE waves_orders SET status='paid' WHERE session_id=$1 AND status='ready'",[d.session]);await c.query("UPDATE waves_sessions SET state='closed',closed=$2 WHERE id=$1",[d.session,now()]);return {ok:true,total};
  }
  throw new HttpError(404,'المسار مش موجود');
 });
}
export default async function handler(req,res){
 try{
  const url=new URL(req.url,'http://internal');const action=String(url.searchParams.get('action')||url.pathname.split('/').pop());
  const problem=configProblem();
  if(action==='health'){
   if(problem)return send(res,503,{ok:false,missing:missingConfig(),error:problem});
   try{await ensureSchema();await getPool().query('SELECT 1');return send(res,200,{ok:true,database:'connected',storage:'PostgreSQL',cashier:'PIN required'})}catch{return send(res,503,{ok:false,error:'الإعدادات موجودة، لكن الاتصال بقاعدة البيانات فشل. راجع DATABASE_URL وصلاحية الاتصال، ثم حاول تاني.'})}
  }
  if(problem)throw new HttpError(503,problem);await ensureSchema();
  if(req.method==='GET')return await handleGet(action,req,res,url);
  check(req.method==='POST','طريقة غير مسموحة',405);validateOrigin(req);const d=await body(req);
  if(action==='login')return await login(req,res,d);
  if(action==='manager_login')return await managerLogin(req,res,d);
  if(action==='logout')return send(res,200,{ok:true},{'Set-Cookie':cookie(req,'waves_cashier','',0)});
  return send(res,200,await write(action,req,d));
 }catch(e){
  if(e instanceof HttpError)return send(res,e.status,{error:e.message});
  if(e instanceof SyntaxError)return send(res,400,{error:'صيغة البيانات غير صحيحة'});
  if(e.code==='23505')return send(res,409,{error:'البيانات اتغيرت بالفعل. حدّث الشاشة وحاول تاني.'});
  // No raw exception strings: PostgreSQL URLs, SQL, or connection details must not leak.
  console.error('Waves API failure:',e.code||e.name||'error');
  return send(res,503,{error:'تعذر تنفيذ العملية. افتح /setup لفحص اتصال قاعدة البيانات.'});
 }
}
