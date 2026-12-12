import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';

async function start(dir){const child=spawn(process.execPath,['server.js'],{env:{...process.env,PORT:'0',DATA_DIR:dir},stdio:['ignore','pipe','pipe']});let buf='';const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('server timeout')),5000);child.stdout.on('data',c=>{buf+=c;const m=buf.match(/port (\d+)/);if(m){clearTimeout(timer);resolve(m[1]);}});child.on('error',reject);child.on('exit',code=>{clearTimeout(timer);reject(Error('server exit '+code));});});return {child,url:`http://127.0.0.1:${port}`};}
async function stop(s){if(s.child.exitCode!==null)return;const done=once(s.child,'exit');s.child.kill('SIGTERM');await done;}
async function post(s,payload){const r=await fetch(s.url+'/api/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});return {status:r.status,data:await r.json()};}
async function state(s){return (await fetch(s.url+'/api/state')).json();}
async function nextEvent(reader){let text='';const decoder=new TextDecoder();for(let i=0;i<50;i++){const {value,done}=await reader.read();if(done)throw Error('stream ended');text+=decoder.decode(value,{stream:true});const m=text.match(/data: (.+)\n\n/);if(m)return JSON.parse(m[1]);}throw Error('no event');}
test('shared menu, atomic operations, SSE, validation and persistence', {timeout:15000},async()=>{const dir=await mkdtemp(join(tmpdir(),'christmas-table-'));let s;try{s=await start(dir);assert.equal((await fetch(s.url+'/health')).status,200);let menu=await state(s);assert.equal(menu.items.length,12);const id=menu.items[0].id;const stream=await fetch(s.url+'/api/events');const reader=stream.body.getReader();assert.equal((await nextEvent(reader)).revision,0);let result=await post(s,{type:'vote',id,name:'Alex',value:true});assert.equal(result.status,200);assert.equal((await nextEvent(reader)).items[0].votes[0],'Alex');await reader.cancel();await Promise.all([post(s,{type:'vote',id,name:'Mum',value:true}),post(s,{type:'bring',id,name:'Dad',amount:'For 8'})]);await post(s,{type:'vote',id,name:'alex',value:true});menu=await state(s);assert.deepEqual(menu.items[0].votes,['Alex','Mum']);assert.equal(menu.items[0].bring[0].amount,'For 8');assert.equal((await post(s,{type:'bring',id,name:'Gran',amount:'For 4'})).status,409);await post(s,{type:'bring',id,oldName:'Dad',name:'Grandad',amount:'For 6'});assert.deepEqual((await state(s)).items[0].bring,[{name:'Grandad',amount:'For 6'}]);await post(s,{type:'vote',id,name:'Mum',value:false});await post(s,{type:'edit',id,name:'A better starter',category:'Starters',detail:'Notes'});assert.equal((await state(s)).items[0].votes[0],'Alex');result=await post(s,{type:'add',name:'Cheese',category:'Other',detail:''});const newId=result.data.items.at(-1).id;await post(s,{type:'delete',id:newId});assert.equal((await post(s,{type:'vote',id:newId,name:'Alex',value:true})).status,404);assert.equal((await post(s,{type:'add',name:'',category:'Other',detail:''})).status,400);assert.equal((await post(s,{type:'event',title:'Lunch',date:'2026-02-30',note:''})).status,400);await post(s,{type:'event',title:'Family lunch',date:'2026-12-25',note:'1pm'});const before=await state(s);await stop(s);s=await start(dir);assert.deepEqual(await state(s),before);assert.equal((await fetch(s.url+'/data/menu.json')).status,404);}finally{if(s)await stop(s);await rm(dir,{recursive:true,force:true});}});

test('legacy migration, persistent guests and shared menu ordering', {timeout:15000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'christmas-guests-'));let s;
  try{
    const legacy={revision:12,event:{title:'Lunch',date:'',note:''},items:[
      {id:'turkey',name:'Turkey',category:'Mains',detail:'',votes:['Mum'],bring:[{name:'Dad',amount:'For 8'}]},
      {id:'gravy',name:'Gravy',category:'Sides',detail:'',votes:[],bring:[]},
      {id:'beef',name:'Beef',category:'Mains',detail:'',votes:['Gran'],bring:[]}
    ]};
    await writeFile(join(dir,'menu.json'),JSON.stringify(legacy));
    s=await start(dir);
    const migrated=await state(s);
    assert.deepEqual(migrated.items,legacy.items);
    assert.deepEqual(migrated.guests,['Mum','Dad','Gran']);
    const duplicate=await post(s,{type:'register',name:'  mUM  '});
    assert.equal(duplicate.status,200);assert.deepEqual(duplicate.data.guests,['Mum','Dad','Gran']);
    const fresh=await post(s,{type:'register',name:'Alex'});
    assert.deepEqual(fresh.data.guests,['Mum','Dad','Gran','Alex']);
    const stream=await fetch(s.url+'/api/events');const reader=stream.body.getReader();
    assert.equal((await nextEvent(reader)).revision,fresh.data.revision);
    const moved=await post(s,{type:'move',id:'beef',direction:'up'});
    assert.equal(moved.status,200);
    assert.deepEqual(moved.data.items.map(i=>i.id),['beef','gravy','turkey']);
    assert.deepEqual(moved.data.items[2].bring,legacy.items[0].bring);
    assert.deepEqual((await nextEvent(reader)).items.map(i=>i.id),['beef','gravy','turkey']);
    await reader.cancel();
    assert.equal((await post(s,{type:'move',id:'beef',direction:'up'})).data.revision,moved.data.revision);
    assert.equal((await post(s,{type:'move',id:'beef',direction:'sideways'})).status,400);
    assert.equal((await post(s,{type:'move',id:'missing',direction:'up'})).status,404);
    await post(s,{type:'vote',id:'turkey',name:'Mum',value:false});
    assert.deepEqual((await state(s)).guests,['Mum','Dad','Gran','Alex']);
    assert.equal((await post(s,{type:'register',name:'  '})).status,400);
    const before=await state(s);await stop(s);s=await start(dir);
    assert.deepEqual(await state(s),before);
  }finally{if(s)await stop(s);await rm(dir,{recursive:true,force:true});}
});

test('one volunteer per dish, concurrent claims, explicit edits and release', {timeout:15000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'christmas-claims-'));let s;
  try{
    s=await start(dir);
    const id=(await state(s)).items[0].id;
    const results=await Promise.all([
      post(s,{type:'bring',id,name:'Mum',amount:'For 8'}),
      post(s,{type:'bring',id,name:'Dad',amount:'For 4'})
    ]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    let item=(await state(s)).items[0];
    assert.equal(item.bring.length,1);
    const winner=item.bring[0].name;
    assert.equal((await post(s,{type:'bring',id,name:winner,amount:'Changed without edit'})).status,409);
    assert.equal((await post(s,{type:'bring',id,oldName:'Missing',name:'Gran',amount:''})).status,409);
    assert.equal((await post(s,{type:'bring',id,oldName:winner,name:'Gran',amount:'For 6'})).status,200);
    item=(await state(s)).items[0];assert.deepEqual(item.bring,[{name:'Gran',amount:'For 6'}]);
    assert.equal((await post(s,{type:'unbring',id,name:'Gran'})).status,200);
    assert.equal((await post(s,{type:'bring',id,name:'Dad',amount:'For 10'})).status,200);
    assert.deepEqual((await state(s)).items[0].bring,[{name:'Dad',amount:'For 10'}]);
  }finally{if(s)await stop(s);await rm(dir,{recursive:true,force:true});}
});
test('legacy multiple volunteers are preserved and editable, but new claims are blocked',{timeout:15000},async()=>{
  const dir=await mkdtemp(join(tmpdir(),'christmas-legacy-bring-'));let s;
  try{
    const legacy={revision:12,event:{title:'Lunch',date:'',note:''},items:[{id:'turkey',name:'Turkey',category:'Mains',detail:'',votes:['Mum'],bring:[{name:'Mum',amount:'One'},{name:'Dad',amount:'Two'}]}]};
    await writeFile(join(dir,'menu.json'),JSON.stringify(legacy));
    s=await start(dir);
    assert.deepEqual((await state(s)).items,legacy.items);
    assert.equal((await post(s,{type:'bring',id:'turkey',name:'Gran',amount:''})).status,409);
    assert.equal((await post(s,{type:'bring',id:'turkey',oldName:'Mum',name:'Dad',amount:''})).status,409);
    assert.equal((await post(s,{type:'bring',id:'turkey',oldName:'Mum',name:'Mum',amount:'Three'})).status,200);
    assert.equal((await state(s)).items[0].bring.length,2);
    await post(s,{type:'unbring',id:'turkey',name:'Dad'});
    assert.deepEqual((await state(s)).items[0].bring,[{name:'Mum',amount:'Three'}]);
  }finally{if(s)await stop(s);await rm(dir,{recursive:true,force:true});}
});
