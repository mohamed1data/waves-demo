import pg from 'pg';
import { randomBytes } from 'node:crypto';
let pool, initialization;
export function missingConfig(){return ['DATABASE_URL','SESSION_SECRET','CASHIER_PIN'].filter(k=>!process.env[k]||process.env[k].startsWith('REPLACE_')||process.env[k].includes('USER:PASSWORD@HOST'))}
export function configProblem(){
 const missing=missingConfig();if(missing.length)return 'ناقص إعدادات: '+missing.join('، ')+'. افتح /setup واتبع الخطوات.';
 if(process.env.SESSION_SECRET.length<32)return 'SESSION_SECRET لازم يكون عشوائيًا وطوله ٣٢ حرفًا على الأقل.';
 if(process.env.CASHIER_PIN.length<6)return 'CASHIER_PIN لازم يكون ٦ أحرف أو أرقام على الأقل.';return '';
}
export function getPool(){
 if(!pool){pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:2,idleTimeoutMillis:5000,connectionTimeoutMillis:10000,maxLifetimeSeconds:120,allowExitOnIdle:true,query_timeout:15000});pool.on('error',()=>{})}return pool;
}
export async function transaction(fn){const c=await getPool().connect();try{await c.query('BEGIN');const r=await fn(c);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}}
export async function ensureSchema(){
 if(!initialization)initialization=transaction(async c=>{
  await c.query('SELECT pg_advisory_xact_lock(1809012302)');
  await c.query(`
  CREATE TABLE IF NOT EXISTS waves_tables(id INTEGER PRIMARY KEY,token TEXT NOT NULL UNIQUE);
  CREATE TABLE IF NOT EXISTS waves_sessions(id TEXT PRIMARY KEY,table_id INTEGER NOT NULL REFERENCES waves_tables(id),code TEXT NOT NULL,state TEXT NOT NULL CHECK(state IN ('open','closed')),created DOUBLE PRECISION NOT NULL,closed DOUBLE PRECISION);
  CREATE UNIQUE INDEX IF NOT EXISTS waves_one_active ON waves_sessions(table_id) WHERE state='open';
  CREATE TABLE IF NOT EXISTS waves_participants(session_id TEXT REFERENCES waves_sessions(id),guest TEXT NOT NULL,name TEXT NOT NULL,PRIMARY KEY(session_id,guest));
  CREATE TABLE IF NOT EXISTS waves_orders(id TEXT PRIMARY KEY,session_id TEXT NOT NULL REFERENCES waves_sessions(id),guest TEXT NOT NULL,idem TEXT NOT NULL,name TEXT NOT NULL,items JSONB NOT NULL,total INTEGER NOT NULL CHECK(total>0),note TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('submitted','accepted','ready','paid','cancelled')),reward INTEGER NOT NULL CHECK(reward IN (0,1)),created DOUBLE PRECISION NOT NULL,UNIQUE(guest,idem));
  CREATE INDEX IF NOT EXISTS waves_orders_guest ON waves_orders(guest,created DESC);
  CREATE INDEX IF NOT EXISTS waves_orders_session ON waves_orders(session_id);
  CREATE TABLE IF NOT EXISTS waves_login_attempts(id TEXT PRIMARY KEY,attempts INTEGER NOT NULL,expires DOUBLE PRECISION NOT NULL);
  CREATE TABLE IF NOT EXISTS waves_customers(guest TEXT PRIMARY KEY,nick TEXT NOT NULL,phone TEXT NOT NULL,offers BOOLEAN NOT NULL,updated DOUBLE PRECISION NOT NULL);
  ALTER TABLE waves_customers ENABLE ROW LEVEL SECURITY;
  `);
  for(let i=1;i<=6;i++)await c.query('INSERT INTO waves_tables(id,token) VALUES($1,$2) ON CONFLICT(id) DO NOTHING',[i,randomBytes(12).toString('base64url')]);
 }).catch(e=>{initialization=null;throw e});return initialization;
}
export async function closePool(){if(pool){await pool.end();pool=null;initialization=null}}
