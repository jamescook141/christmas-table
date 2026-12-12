// Derive live orders from the existing menu; no separate order storage.
export function buildOrders(items, currentName='', guests=[]) {
  const people=new Map();
  function person(name){
    const key=name.toLowerCase();
    if(!people.has(key))people.set(key,{key,name,dishes:[],bringing:[]});
    return people.get(key);
  }
  for(const name of guests)person(name);
  if(currentName)person(currentName);
  for(const item of items){
    for(const name of new Set(item.votes.map(n=>n.toLowerCase()))){
      const order=person(item.votes.find(n=>n.toLowerCase()===name));
      order.dishes.push(item);
    }
    for(const contribution of item.bring){
      const order=person(contribution.name);
      order.bringing.push({item,amount:contribution.amount});
    }
  }
  return [...people.values()].sort((a,b)=>a.name.localeCompare(b.name,'en-GB',{sensitivity:'base'}));
}

// Keep existing guests even after all their selections have been removed.
export function mergeGuestNames(guests,items){
  const names=new Map();
  function add(name){const key=name.toLowerCase();if(!names.has(key))names.set(key,name);}
  for(const name of guests)add(name);
  for(const item of items){for(const name of item.votes)add(name);for(const entry of item.bring)add(entry.name);}
  return [...names.values()];
}

// Move a dish relative to the nearest dish in the same course.
export function moveDish(items,id,direction){
  if(direction!=='up'&&direction!=='down')return false;
  const index=items.findIndex(item=>item.id===id);
  if(index<0)return false;
  const step=direction==='up'?-1:1;
  const category=items[index].category;
  let other=index+step;
  while(other>=0&&other<items.length){
    if(items[other].category===category){
      [items[index],items[other]]=[items[other],items[index]];
      return true;
    }
    other+=step;
  }
  return false;
}
