// Derive live orders from the existing menu; no separate order storage.
export function buildOrders(items, currentName='') {
  const people=new Map();
  function person(name){
    const key=name.toLowerCase();
    if(!people.has(key))people.set(key,{key,name,dishes:[],bringing:[]});
    return people.get(key);
  }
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
