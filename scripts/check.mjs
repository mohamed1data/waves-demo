import {MENU,EXTRAS} from '../lib/menu.js';
import {writeFileSync} from 'node:fs';
writeFileSync('public/catalog.json',JSON.stringify({menu:MENU,extras:EXTRAS}));
import {existsSync,readFileSync} from 'node:fs';import {spawnSync} from 'node:child_process';
for(const p of ['api/index.js','lib/db.js','lib/menu.js','lib/auth.js','public/index.html','public/cashier.html','public/setup.html','public/app.js','public/style.css','public/assets/logo.png','vercel.json'])if(!existsSync(p))throw Error('Missing required file: '+p);
JSON.parse(readFileSync('vercel.json','utf8'));
for(const p of ['api/index.js','public/app.js','lib/db.js','lib/auth.js','scripts/dev.mjs']){const r=spawnSync(process.execPath,['--check',p],{stdio:'inherit'});if(r.status)process.exit(r.status)}
console.log('Build OK: static frontend + Vercel Node.js API. Database is configured at runtime, not during build.');
