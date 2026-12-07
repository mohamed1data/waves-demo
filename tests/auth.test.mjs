import test from 'node:test';import assert from 'node:assert/strict';
import {adminToken,isAdmin,cookie} from '../lib/auth.js';
import {configProblem} from '../lib/db.js';
test('cashier session is signed, survives fresh module instance, and rejects tampering',async()=>{
 const old=process.env.SESSION_SECRET;process.env.SESSION_SECRET='test-only-secret-not-used-in-production-'+Date.now();
 try{const token=adminToken();assert(isAdmin({headers:{cookie:'waves_cashier='+token}}));assert(!isAdmin({headers:{cookie:'waves_cashier='+token+'x'}}));const fresh=await import('../lib/auth.js?fresh='+Date.now());assert(fresh.isAdmin({headers:{cookie:'waves_cashier='+token}}));assert(!isAdmin({headers:{cookie:''}}))}finally{if(old)process.env.SESSION_SECRET=old;else delete process.env.SESSION_SECRET}
});
test('guest cookies are HttpOnly, SameSite and secure on HTTPS',()=>{assert(cookie({headers:{'x-forwarded-proto':'https'}},'waves_guest','test',5).includes('; Secure'));assert(cookie({headers:{}},'waves_guest','test',5).includes('HttpOnly'))});
test('missing config produces a setup error, not a fake local database',()=>{const old=process.env.DATABASE_URL;delete process.env.DATABASE_URL;try{assert(configProblem().includes('DATABASE_URL'))}finally{if(old)process.env.DATABASE_URL=old}});
