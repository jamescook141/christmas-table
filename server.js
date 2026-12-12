import http from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, renameSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { mergeGuestNames, moveDish } from './public/orders.js';

const root = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(process.env.DATA_DIR || join(root, 'data'));
const dataFile = join(dataDir, 'menu.json');
const port = Number(process.env.PORT || 8080);
const categories = ['Starters', 'Mains', 'Sides', 'Desserts', 'Drinks', 'Other'];
const sample = [
  ['Starters','Pigs in blankets','A little something to nibble on.'],
  ['Starters','Smoked salmon','With lemon and brown bread.'],
  ['Mains','Roast turkey','The Christmas centrepiece.'],
  ['Mains','Vegetarian Wellington','A meat-free main.'],
  ['Sides','Roast potatoes','Golden and crispy, please!'],
  ['Sides','Brussels sprouts','Love them or leave them.'],
  ['Sides','Yorkshire puddings','Because why not?'],
  ['Sides','Stuffing','Sage and onion or your favourite.'],
  ['Sides','Gravy','Plenty for everyone.'],
  ['Desserts','Christmas pudding','With custard or brandy sauce.'],
  ['Desserts','Mince pies','For after lunch.'],
  ['Drinks','Festive drinks','Alcohol-free options welcome.']
];
function save(next) {
  writeFileSync(dataFile + '.tmp', JSON.stringify(next, null, 2) + '\n', {mode: 0o600});
  renameSync(dataFile + '.tmp', dataFile);
}
mkdirSync(dataDir, {recursive:true});
let state;
try { state = JSON.parse(readFileSync(dataFile,'utf8')); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  state = {revision:0, guests:[], event:{title:'Christmas lunch', date:'', note:''}, items:sample.map(([category,name,detail])=>({id:randomUUID(),category,name,detail,votes:[],bring:[]}))};
  save(state);
}
if (!Array.isArray(state.items) || !state.event || !Number.isSafeInteger(state.revision)) throw new Error('Invalid data file');
// Upgrade legacy menus without changing dish IDs, requests or contributions.
const previousGuests=Array.isArray(state.guests)?state.guests:[];
const migratedGuests=mergeGuestNames(previousGuests,state.items);
if(!Array.isArray(state.guests)||JSON.stringify(previousGuests)!==JSON.stringify(migratedGuests)){
  state={...state,guests:migratedGuests,revision:state.revision+1};
  save(state);
}
const clients = new Set();
const common = {'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'};
const assets = new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/app.js',['app.js','text/javascript; charset=utf-8']],
  ['/orders.js',['orders.js','text/javascript; charset=utf-8']],
  ['/style.css',['style.css','text/css; charset=utf-8']],
  ['/favicon.svg',['favicon.svg','image/svg+xml']]
].map(([url,[file,type]])=>[url,{body:readFileSync(join(root,'public',file)),type}]));
function json(res,status,body) { res.writeHead(status,{...common,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}); res.end(JSON.stringify(body)); }
function fail(message,status=400){throw Object.assign(new Error(message),{status});}
function clean(value,max,required=false){if(typeof value!=='string')fail('Expected text.'); const s=value.trim().replace(/\s+/g,' '); if(s.length>max || (required&&!s)) fail(`Please enter ${required?'1–':'up to '}${max} characters.`); return s;}
function person(value){return clean(value,50,true);}
function same(a,b){return a.toLowerCase()===b.toLowerCase();}
function category(value){if(!categories.includes(value))fail('Choose a valid course.');return value;}
function date(value){if(value==='')return value;if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))fail('Choose a valid date.'); const d=new Date(value+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(0,10)!==value)fail('Choose a valid date.');return value;}
function operation(action) {
  if(!action || typeof action!=='object' || Array.isArray(action))fail('Invalid request.');
  const next=structuredClone(state);
  if(action.type==='register') {
    const name=person(action.name);
    if(next.guests.some(n=>same(n,name)))return state;
    if(next.guests.length>=500)fail('The guest list has reached 500 names.');
    next.guests.push(name);
  } else if(action.type==='move') {
    if(action.direction!=='up'&&action.direction!=='down')fail('Choose up or down.');
    if(!next.items.some(item=>item.id===action.id))fail('This dish no longer exists. The menu has been updated.',404);
    if(!moveDish(next.items,action.id,action.direction))return state;
  } else if(action.type==='event') {
    next.event={title:clean(action.title,80,true),date:date(action.date),note:clean(action.note,300)};
  } else if(action.type==='add') {
    if(next.items.length>=200)fail('The menu has reached 200 dishes.');
    next.items.push({id:randomUUID(),name:clean(action.name,100,true),detail:clean(action.detail,240),category:category(action.category),votes:[],bring:[]});
  } else {
    const item=next.items.find(i=>i.id===action.id);
    if(!item)fail('This dish no longer exists. The menu has been updated.',404);
    switch(action.type){
      case 'edit': Object.assign(item,{name:clean(action.name,100,true),detail:clean(action.detail,240),category:category(action.category)});break;
      case 'delete': next.items=next.items.filter(i=>i.id!==item.id);break;
      case 'vote': {
        const name=person(action.name); if(typeof action.value!=='boolean')fail('Invalid vote.');
        if(action.value&&!item.votes.some(n=>same(n,name))){if(item.votes.length>=200)fail('Too many votes.');item.votes.push(name);}
        if(!action.value)item.votes=item.votes.filter(n=>!same(n,name));break;
      }
      case 'bring': {
        const name=person(action.name); const amount=clean(action.amount,100);
        if(action.oldName!=null){
          const old=person(action.oldName);
          const index=item.bring.findIndex(b=>same(b.name,old));
          if(index<0)fail('This contribution has changed or been removed. Close this window and check the menu.',409);
          if(item.bring.some((b,i)=>i!==index&&same(b.name,name)))fail('This person already has a contribution. Edit their existing entry.',409);
          item.bring[index]={name,amount};
        }else{
          if(item.bring.length)fail('This dish is already being brought by '+item.bring.map(b=>b.name).join(', ')+'. Choose a different dish or edit the existing contribution.',409);
          item.bring.push({name,amount});
        }
        break;
      }
      case 'unbring': {const name=person(action.name);item.bring=item.bring.filter(b=>!same(b.name,name));break;}
      default: fail('Unknown action.');
    }
  }
  next.guests=mergeGuestNames(next.guests,next.items);
  next.revision=state.revision+1;
  save(next);state=next;
  const message=`event: menu\ndata: ${JSON.stringify(state)}\n\n`;
  for(const res of clients){if(res.writableLength>1024*1024){res.destroy();clients.delete(res);}else res.write(message);}
  return state;
}
const server=http.createServer(async(req,res)=>{
  try {
    const path=new URL(req.url,'http://localhost').pathname;
    if(req.method==='GET'&&path==='/health')return json(res,200,{ok:true});
    if(req.method==='GET'&&path==='/api/state')return json(res,200,state);
    if(req.method==='GET'&&path==='/api/events'){
      if(clients.size>=250)return json(res,503,{error:'Too many live connections.'});
      res.writeHead(200,{...common,'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','Connection':'keep-alive','X-Accel-Buffering':'no'});
      res.write(`retry: 2000\nevent: menu\ndata: ${JSON.stringify(state)}\n\n`);clients.add(res);res.on('close',()=>clients.delete(res));return;
    }
    if(req.method==='POST'&&path==='/api/action'){
      if(req.headers['sec-fetch-site']==='cross-site')return json(res,403,{error:'Cross-site requests are not permitted.'});
      if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']||''))return json(res,415,{error:'JSON required.'});
      let size=0;const chunks=[];
      for await(const chunk of req){size+=chunk.length;if(size>16384){json(res,413,{error:'Request too large.'});return;}chunks.push(chunk);}
      let action;try{action=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail('Invalid JSON.');}
      return json(res,200,operation(action));
    }
    if((req.method==='GET'||req.method==='HEAD')&&assets.has(path)){
      const a=assets.get(path);res.writeHead(200,{...common,'Content-Type':a.type,'Cache-Control':'no-cache','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"});return res.end(req.method==='HEAD'?undefined:a.body);
    }
    json(res,404,{error:'Not found.'});
  }catch(error){if(!error.status)console.error(error);if(!res.headersSent)json(res,error.status||500,{error:error.status?error.message:'Could not save your changes. Please try again.'});else res.end();}
});
const heartbeat=setInterval(()=>{for(const res of clients)res.write(': heartbeat\n\n');},15000);heartbeat.unref();
server.listen(port,'0.0.0.0',()=>console.log(`Christmas Table listening on port ${server.address().port}`));
function stop(){for(const res of clients)res.end();clearInterval(heartbeat);server.close(()=>process.exit(0));setTimeout(()=>process.exit(0),4000).unref();}
process.on('SIGTERM',stop);process.on('SIGINT',stop);
