import http from 'node:http';import {readFile,stat} from 'node:fs/promises';import path from 'node:path';import handler from '../api/index.js';
const root=path.resolve('public'),port=Number(process.env.PORT||3000);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
http.createServer(async(req,res)=>{try{let pathname=new URL(req.url,'http://local').pathname;
 if(pathname.startsWith('/api/'))return await handler(req,res);
 if(pathname==='/'||pathname.startsWith('/t/'))pathname='/index.html';if(pathname==='/cashier')pathname='/cashier.html';if(pathname==='/setup')pathname='/setup.html';
 const file=path.resolve(root,'.'+decodeURIComponent(pathname));if(!file.startsWith(root+path.sep)||(await stat(file)).isDirectory()){res.statusCode=404;return res.end('Not found')}
 res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(await readFile(file));
 }catch{res.statusCode=404;res.end('Not found')}}).listen(port,'0.0.0.0',()=>console.log(`Waves Vercel-compatible preview on 0.0.0.0:${port}`));
