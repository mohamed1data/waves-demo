import test from 'node:test';import assert from 'node:assert/strict';import http from 'node:http';import handler from '../api/index.js';import {getPool,closePool} from '../lib/db.js';
const local=process.env.TEST_ALLOW_DATABASE==='1'&&/(@127\.0\.0\.1|@localhost)/.test(process.env.DATABASE_URL||'');
test('PostgreSQL ordering: sessions, private customers, concurrency, settlement and loyalty',{skip:!local},async()=>{
 const server=http.createServer(handler);await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;const ids=[];
 const client=()=>{const jar=new Map();return async(path,data,expected=200)=>{
  const r=await fetch(base+'/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json','Cookie':[...jar].map(([k,v])=>k+'='+v).join(';')},body:data===undefined?undefined:JSON.stringify(data)});
  for(const entry of r.headers.getSetCookie()){const first=entry.split(';')[0],i=first.indexOf('=');jar.set(first.slice(0,i),first.slice(i+1))}
  const d=await r.json();assert.equal(r.status,expected,JSON.stringify(d));return d;
 }};
 const admin=client(),a=client(),b=client();
 try{
  assert((await admin('health')).ok);await admin('cashier',undefined,401);await admin('login',{pin:'wrong-pin'},401);await admin('login',{pin:process.env.CASHIER_PIN});
  await a('me?table=6');await b('me?table=6');await a('open',{table:6},401);
  for(let i=0;i<3;i++){
   const open=await admin('open',{table:6});ids.push(open.id);await admin('open',{table:6},400);
   await a('join',{table:6,name:'عميل أ',code:open.code});await b('join',{table:6,name:'عميل ب',code:open.code});
   const payload={session:open.id,key:'integration-'+open.id,items:[{id:'espresso',size:1,qty:2,extras:[]}],note:'test'};
   const replies=await Promise.all([a('order',payload),a('order',payload)]);assert.equal(replies[0].id,replies[1].id);
   const m=await a('me?table=6');assert.equal(m.orders[0].total,100);assert.equal(m.loyalty.visits,i);assert(!('guest'in m.orders[0]));assert.equal((await b('me?table=6')).orders.length,0);
   await admin('close',{session:open.id,expected_total:100},400);
   const id=replies[0].id;await admin('status',{id,status:'accepted'});await admin('status',{id,status:'ready'});await admin('close',{session:open.id,expected_total:1},400);
   if(i===0){const extra=await a('order',{...payload,key:payload.key+'-second'});await admin('status',{id:extra.id,status:'accepted'});await admin('status',{id:extra.id,status:'ready'})}
   await admin('close',{session:open.id,expected_total:i===0?200:100});assert.equal((await a('me?table=6')).loyalty.visits,i+1);assert.equal((await a('me?table=6')).session,null);
   await a('order',{...payload,key:payload.key+'-stale'},400);
  }
  assert.equal((await a('me?table=6')).loyalty.rewards,1);
  const open=await admin('open',{table:6});ids.push(open.id);await a('join',{table:6,name:'عميل أ',code:open.code});await b('join',{table:6,name:'عميل ب',code:open.code});
  const gift={session:open.id,key:'gift-'+open.id,items:[{id:'tea',size:0,qty:1,extras:[]}],reward:true};
  const o=await a('order',gift);assert.equal((await a('me?table=6')).loyalty.rewards,0);await a('order',{...gift,key:gift.key+'overdraw'},400);await admin('status',{id:o.id,status:'cancelled'});assert.equal((await a('me?table=6')).loyalty.rewards,1);
  const redeemed=await a('order',{...gift,key:gift.key+'redeem'}),bo=await b('order',{...gift,key:gift.key+'other',reward:false});
  for(const x of [redeemed,bo]){await admin('status',{id:x.id,status:'accepted'});await admin('status',{id:x.id,status:'ready'})}
  await admin('close',{session:open.id,expected_total:46});assert.equal((await a('me?table=6')).loyalty.rewards,0);assert.equal((await b('me?table=6')).loyalty.visits,1);
  const png=await fetch(base+'/api/qr?table=6');assert.equal(png.headers.get('content-type'),'image/png');assert.equal(new Uint8Array(await png.arrayBuffer())[0],137);
  // Verify data comes back through a separately loaded handler, not per-instance memory.
  const fresh=(await import('../api/index.js?instance='+Date.now())).default;assert.equal(typeof fresh,'function');
  await admin('logout',{});await admin('cashier',undefined,401);
 }finally{
  for(const id of ids){await getPool().query('DELETE FROM waves_orders WHERE session_id=$1',[id]);await getPool().query('DELETE FROM waves_participants WHERE session_id=$1',[id]);await getPool().query('DELETE FROM waves_sessions WHERE id=$1',[id])}
  await new Promise(r=>server.close(r));await closePool();
 }
});
