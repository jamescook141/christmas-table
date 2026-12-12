import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildOrders,mergeGuestNames,moveDish} from '../public/orders.js';

const fixture=[
  {id:'a',name:'Turkey',category:'Mains',votes:['Mum','MUM','Dad'],bring:[{name:'Gran',amount:'For 6'}]},
  {id:'b',name:'Potatoes',category:'Sides',votes:['mum'],bring:[{name:'Dad',amount:'A tray'}]},
  {id:'c',name:'Pudding',category:'Desserts',votes:[],bring:[]}
];

test('orders group names case-insensitively and never count bringing as eating',()=>{
  const orders=buildOrders(fixture,'Mum');
  assert.equal(orders.length,3);
  const mum=orders.find(o=>o.key==='mum');
  assert.deepEqual(mum.dishes.map(i=>i.id),['a','b']);
  const dad=orders.find(o=>o.key==='dad');
  assert.deepEqual(dad.dishes.map(i=>i.id),['a']);
  assert.equal(dad.bringing[0].amount,'A tray');
  const gran=orders.find(o=>o.key==='gran');
  assert.deepEqual(gran.dishes,[]);
  assert.equal(gran.bringing[0].item.id,'a');
});
test('empty orders and changes are derived from the current snapshot',()=>{
  assert.deepEqual(buildOrders([]),[]);
  assert.deepEqual(buildOrders([],'Alex'),[{key:'alex',name:'Alex',dishes:[],bringing:[]}]);
  const changed=fixture.map(i=>({...i,votes:[]}));
  assert.ok(buildOrders(changed).every(o=>o.dishes.length===0));
  assert.equal(buildOrders(fixture).find(o=>o.key==='mum').dishes.length,2);
});

test('guest names are recovered from legacy data and deduplicated case-insensitively',()=>{
  assert.deepEqual(mergeGuestNames(['Alex','mum'],fixture),['Alex','mum','Dad','Gran']);
  assert.deepEqual(mergeGuestNames(['Alex'],[]),['Alex']);
  const orders=buildOrders(fixture,'',['Alex','Mum']);
  assert.equal(orders.find(o=>o.key==='alex').dishes.length,0);
  assert.equal(orders.find(o=>o.key==='mum').name,'Mum');
});
test('moving dishes swaps only neighbours within the same course',()=>{
  const items=[{id:'a',category:'Sides',votes:['Mum']},{id:'b',category:'Mains'},{id:'c',category:'Sides'},{id:'d',category:'Sides'}];
  assert.equal(moveDish(items,'c','up'),true);
  assert.deepEqual(items.map(i=>i.id),['c','b','a','d']);
  assert.equal(moveDish(items,'c','up'),false);
  assert.equal(moveDish(items,'c','down'),true);
  assert.deepEqual(items.map(i=>i.id),['a','b','c','d']);
  assert.equal(moveDish(items,'d','down'),false);
  assert.equal(moveDish(items,'missing','up'),false);
  assert.equal(moveDish(items,'a','wrong'),false);
  assert.deepEqual(items[0].votes,['Mum']);
});
