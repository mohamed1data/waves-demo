import {createHmac,timingSafeEqual,randomBytes} from 'node:crypto';
export const randomId=(bytes=16)=>randomBytes(bytes).toString('base64url');
export function cookies(req){const o={};for(const x of (req.headers.cookie||'').split(';')){const i=x.indexOf('=');if(i>0)o[x.slice(0,i).trim()]=x.slice(i+1).trim()}return o}
export const guestId=req=>{const g=cookies(req).waves_guest;return /^[\w-]{43}$/.test(g||'')?g:null};
export function safeEqual(a,b){const x=Buffer.from(String(a)),y=Buffer.from(String(b));return x.length===y.length&&timingSafeEqual(x,y)}
const sign=s=>createHmac('sha256',process.env.SESSION_SECRET).update(s).digest('base64url');
export function adminToken(role='cashier'){const data=Buffer.from(JSON.stringify({role,exp:Math.floor(Date.now()/1000)+8*3600,nonce:randomId(12)})).toString('base64url');return data+'.'+sign(data)}
export function isAdmin(req,role='cashier'){try{const [data,sig,...rest]=(cookies(req)['waves_'+role]||'').split('.');if(rest.length||!data||!sig||!safeEqual(sig,sign(data)))return false;const p=JSON.parse(Buffer.from(data,'base64url').toString());return p.role===role&&p.exp>Math.floor(Date.now()/1000)}catch{return false}}
export function cookie(req,name,value,maxAge){const secure=process.env.VERCEL||req.headers['x-forwarded-proto']==='https';return `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure?'; Secure':''}`}
export const loginKey=req=>createHmac('sha256',process.env.SESSION_SECRET).update(String(req.headers['x-real-ip']||req.socket?.remoteAddress||'unknown')).digest('hex');
