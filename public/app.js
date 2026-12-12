import {buildOrders} from './orders.js';
const $=id=>document.getElementById(id);
const categories=['Starters','Mains','Sides','Desserts','Drinks','Other'];
const icons={heart:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 8.6c0 4.2-8.8 9.8-8.8 9.8S3.2 12.8 3.2 8.6a4.6 4.6 0 0 1 8.8-2 4.6 4.6 0 0 1 8.8 2Z"/></svg>',bring:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10h16l-2 10H6L4 10Zm4 0 4-6 4 6M3 10h18"/></svg>',more:'<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>'};
let state={revision:-1,guests:[],event:{title:'Christmas lunch',date:'',note:''},items:[]};
let name='';try{name=localStorage.getItem('christmas-table-name')||'';}catch{}
let course='All', status='all', dialogHandler=null, toastTimer, pending=false, initial=false;
let view='menu', orderPerson='', guideVisible=true;
let reorderMode=false,reorderBusy=false;
try{guideVisible=localStorage.getItem('christmas-table-guide-dismissed')!=='yes';}catch{}
const same=(a,b)=>a.toLowerCase()===b.toLowerCase();
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function btn(text,cls,fn){const b=el('button',cls,text);b.type='button';b.addEventListener('click',fn);return b;}
function iconBtn(text,cls,icon,fn){const b=btn('',cls,fn);b.innerHTML=icons[icon];if(text)b.append(document.createTextNode(text));return b;}
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3600);}
function connection(live){$('live').classList.toggle('connected',live);$('live-text').textContent=live?'Live updates':'Reconnecting';$('live').title=live?'Live updates are connected':'Reconnecting to the shared menu';}
function update(next){
  if(!next||next.revision<state.revision)return;
  const first=!initial,changed=next.revision!==state.revision;
  state=next;
  if(changed||first){
    initial=true;render();refreshGuestPicker();
    if(first&&!name&&!$('dialog').open)nameDialog();
    if(first&&name&&!(state.guests||[]).some(n=>same(n,name)))quick({type:'register',name});
  }
}
async function action(payload){const r=await fetch('/api/action',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});let data;try{data=await r.json();}catch{throw Error('Could not reach the server. Please try again.');}if(!r.ok)throw Error(data.error||'Could not save your changes.');update(data);return data;}
async function quick(payload,msg){try{await action(payload);if(msg)toast(msg);}catch(e){toast(e.message);}}
function setName(value){name=value.trim().replace(/\s+/g,' ');try{localStorage.setItem('christmas-table-name',name);}catch{}render();}
function dateLabel(value){if(!value)return '';return new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(value+'T00:00:00Z'));}
function render(){
  const focused=document.activeElement;const key=focused?.dataset?.focus;
  $('name-label').textContent=name||'Set your name';$('name-button').title=name?'Switch to another family member':'Choose your name';
  $('event-title').replaceChildren(document.createTextNode(state.event.title.replace(/\.$/,'')),el('span','','.'));
  const description=[dateLabel(state.event.date),state.event.note].filter(Boolean).join(' · ');
  $('event-subtitle').textContent=description||"A little planning, a lot of good food. Let everyone know what you'd love to eat and what you can bring.";
  const count=state.items.length,covered=state.items.filter(i=>i.bring.length).length;
  $('dish-count').textContent=count;$('vote-count').textContent=state.items.reduce((n,i)=>n+i.votes.length,0);$('bring-count').textContent=covered;$('progress-text').textContent=`${covered} of ${count}`;$('progress').max=count||1;$('progress').value=covered;$('progress-hint').textContent=count===0?'Add a dish to get started.':covered===count?'Everything has a volunteer!':`${count-covered} ${count-covered===1?'dish still needs':'dishes still need'} a volunteer.`;
  renderTabs();renderMenu();renderViews();
  if(key&&!$('dialog').open){const next=[...document.querySelectorAll('[data-focus]')].find(n=>n.dataset.focus===key);if(next)next.focus({preventScroll:true});}
}
function renderTabs(){const tabs=$('tabs'),old=tabs.scrollLeft;tabs.replaceChildren();for(const c of ['All',...categories]){const b=btn(c,'tab'+(c===course?' active':''),()=>{course=c;render();});b.setAttribute('aria-pressed',String(c===course));b.dataset.focus='tab-'+c;tabs.append(b);}tabs.scrollLeft=old;}
function renderMenu(){const list=$('menu-list');
  $('reorder-button').textContent=reorderMode?'Done reordering':'Reorder menu';
  $('reorder-button').setAttribute('aria-pressed',String(reorderMode));
  $('reorder-note').hidden=!reorderMode;
  $('status-filter').disabled=reorderMode;list.replaceChildren();list.setAttribute('aria-busy','false');let items=state.items.filter(i=>(course==='All'||i.category===course)&& (status==='all'||status==='needed'&&!i.bring.length||status==='covered'&&i.bring.length||status==='mine'&&name&&i.bring.some(b=>same(b.name,name))||status==='liked'&&name&&i.votes.some(v=>same(v,name))));
  if(!items.length){const box=el('div','empty');box.append(el('p','',!name&&['mine','liked'].includes(status)?'Set your name to see your dishes.':state.items.length?'No dishes match this filter.':'The menu is empty. Add something delicious!'));box.append(btn(!name&&['mine','liked'].includes(status)?'Set your name':state.items.length?'Show all dishes':'Add a dish','button secondary',()=>{if(!name&&['mine','liked'].includes(status))nameDialog();else if(state.items.length){course='All';status='all';$('status-filter').value='all';render();}else dishDialog();}));list.append(box);return;}
  let firstGuided=guideVisible&&!reorderMode;
  for(const c of categories){const group=items.filter(i=>i.category===c);if(!group.length)continue;const section=el('section','course'),heading=el('div','course-heading');heading.append(el('h3','',c),el('span','course-count',`${group.length} ${group.length===1?'dish':'dishes'}`),el('span','course-line'));const rows=el('div','dish-list');for(const item of group){rows.append(reorderMode?reorderRow(item,group):dishRow(item,firstGuided));firstGuided=false;}section.append(heading,rows);list.append(section);}
}
function dishRow(item,guided=false){const row=el('article','dish');const info=el('div','dish-info');info.append(el('h4','',item.name));if(item.detail)info.append(el('p','dish-detail',item.detail));if(item.votes.length){const short=item.votes.slice(0,3).join(', ')+(item.votes.length>3?` +${item.votes.length-3} more`:'');const v=el('div','vote-summary',`Requested by ${short}`);v.title=item.votes.join(', ');info.append(v);}const bringing=el('div','bring-state');if(item.bring.length){bringing.append(el('span','covered','✓  Being brought by'));for(const b of item.bring){const p=btn(b.name,'bring-person',()=>bringDialog(item.id,b.name));if(b.amount)p.append(el('span','bring-amount',` · ${b.amount}`));p.title=`Edit ${b.name}'s contribution`;bringing.append(p);}}else bringing.append(el('span','need','○  Needs someone'));
  const controls=el('div','dish-actions');const liked=!!name&&item.votes.some(n=>same(n,name));const mine=name&&item.bring.find(b=>same(b.name,name));const like=iconBtn(liked?'Liked':"I'd like this",'vote-button'+(liked?' selected':''),'heart',()=>withName(()=>{const fresh=state.items.find(i=>i.id===item.id);if(fresh)quick({type:'vote',id:item.id,name,value:!fresh.votes.some(n=>same(n,name))});}));like.setAttribute('aria-pressed',String(liked));like.setAttribute('aria-label',`${liked?'Remove request for':"I'd like"} ${item.name}`);like.dataset.focus=item.id+'-vote';if(item.votes.length)like.append(el('span','',String(item.votes.length)));
  const covered=item.bring.length>0;const bring=iconBtn(mine?'I’m bringing':covered?'Already covered':'I can bring','bring-button'+(mine?' selected':covered?' covered-button':''),'bring',()=>withName(()=>bringDialog(item.id,name)));bring.disabled=covered&&!mine;bring.setAttribute('aria-label',mine?'Edit your contribution for '+item.name:covered?item.name+' is already being brought by '+item.bring.map(b=>b.name).join(', '):'Volunteer to bring '+item.name);bring.dataset.focus=item.id+'-bring';const more=iconBtn('','icon-button','more',()=>manageDialog(item.id));more.setAttribute('aria-label',`Manage ${item.name}`);more.title='Edit dish, requests and contributions';more.dataset.focus=item.id+'-more';like.title=liked?'Remove this dish from your menu':'Choose this dish for your plate';bring.title=mine?'Edit what you are bringing':covered?'Being brought by '+item.bring.map(b=>b.name).join(', '):'Volunteer to bring this dish';if(guided){controls.classList.add('guided-actions');const voteWrap=el('div','action-with-tip');voteWrap.append(el('span','action-hint','↓ For your plate'),like);const bringWrap=el('div','action-with-tip');bringWrap.append(el('span','action-hint',covered?'↓ Already arranged':'↓ To bring along'),bring);controls.append(voteWrap,bringWrap,more);}else controls.append(like,bring,more);row.append(info,bringing,controls);return row;}
function reorderRow(item,group){
  const row=el('article','reorder-row');const index=group.findIndex(i=>i.id===item.id);
  const number=el('span','reorder-position',String(index+1));number.setAttribute('aria-hidden','true');
  const label=el('span','reorder-name',item.name);const controls=el('div','reorder-actions');
  for(const [direction,symbol,disabled] of [['up','↑',index===0],['down','↓',index===group.length-1]]){
    const b=btn(symbol,'button secondary reorder-arrow',()=>moveItem(item.id,direction));
    b.disabled=disabled||reorderBusy;b.title='Move '+item.name+' '+direction;b.setAttribute('aria-label',b.title);b.dataset.focus=item.id+'-move-'+direction;controls.append(b);
  }
  row.append(number,label,controls);return row;
}
async function moveItem(id,direction){
  if(reorderBusy)return;reorderBusy=true;render();
  try{await action({type:'move',id,direction});toast('Menu order saved.');}catch(error){toast(error.message);}finally{reorderBusy=false;render();const buttons=[...document.querySelectorAll('.reorder-arrow')];const next=buttons.find(b=>b.dataset.focus===id+'-move-'+direction&&!b.disabled)||buttons.find(b=>b.dataset.focus?.startsWith(id+'-move-')&&!b.disabled);next?.focus({preventScroll:true});}
}
function toggleReorder(){
  reorderMode=!reorderMode;status='all';$('status-filter').value='all';render();
}
$('reorder-button').addEventListener('click',toggleReorder);
function withName(fn){if(name)fn();else nameDialog(fn);}
function field(label,id,value='',options={}){const wrap=el('label','field',label);let input;if(options.choices){input=el('select');for(const choice of options.choices){const o=el('option','',choice);o.value=choice;input.append(o);}}else{input=el(options.multiline?'textarea':'input');if(!options.multiline)input.type=options.type||'text';if(options.max)input.maxLength=options.max;if(options.placeholder)input.placeholder=options.placeholder;}input.id=id;input.name=id;input.value=value;input.required=!!options.required;wrap.append(input);return wrap;}
function helper(text){return el('p','helper',text);}
function showDialog(title,contents,submit,handler,extra){const d=$('dialog');$('dialog-title').textContent=title;$('dialog-body').replaceChildren(...contents);$('dialog-error').hidden=true;$('dialog-submit').textContent=submit||'Save';$('dialog-submit').hidden=!handler;$('dialog-cancel').textContent=handler?'Cancel':'Done';$('dialog-actions').querySelectorAll('.extra').forEach(n=>n.remove());if(extra){extra.classList.add('extra');$('dialog-actions').prepend(extra);}dialogHandler=handler;pending=false;$('dialog-submit').disabled=false;if(!d.open)d.showModal();const target=$('dialog-body').querySelector('input,select,textarea')||$('dialog-cancel');target.focus();}
function closeDialog(){if(!$('dialog').open)return;$('dialog').close();dialogHandler=null;}

function chooseGuest(value,after){
  setName(value);closeDialog();if(after)after();
}
let pickerAfter=null;
function refreshGuestPicker(){
  const list=$('guest-list');if(!list||!$('dialog').open)return;
  if(!initial){list.replaceChildren(helper('Getting the family names…'));return;}
  const guests=buildOrders(state.items,'',state.guests||[]);
  const signature=JSON.stringify(guests.map(g=>g.name));
  if(list.dataset.signature===signature)return;
  list.dataset.signature=signature;
  const focused=document.activeElement?.dataset?.guestKey;
  list.replaceChildren();
  if(!guests.length){list.append(helper('No names have been added yet. Choose “I’m someone new” to get started.'));return;}
  list.append(el('p','guest-list-label','RETURNING GUESTS'));
  for(const guest of guests){
    const selected=!!name&&same(name,guest.name);
    const b=btn('','guest-option',()=>chooseGuest(guest.name,pickerAfter));
    b.dataset.guestKey=guest.key;
    const initial=el('span','guest-initial',Array.from(guest.name)[0]?.toUpperCase()||'');
    initial.setAttribute('aria-hidden','true');
    const label=el('span','guest-name',guest.name);
    if(selected)label.append(el('span','guest-current','Current selection'));
    const arrow=el('span','guest-arrow',selected?'✓':'›');arrow.setAttribute('aria-hidden','true');
    b.append(initial,label,arrow);list.append(b);
    if(focused===guest.key)b.focus({preventScroll:true});
  }
}
function nameDialog(after){
  pickerAfter=after;
  const list=el('div','guest-list');list.id='guest-list';
  const fresh=btn('＋  I’m someone new','button primary guest-new',()=>newGuestDialog(after));
  showDialog('Who’s joining us for lunch?',[helper('Choose your name to continue with your Christmas menu. No password or account needed.'),list,fresh,helper('Using another device? Just select the same name. Anyone can choose a name to help with someone else’s menu.')],null,null);
  $('dialog-cancel').textContent='Just browse';
  refreshGuestPicker();
  (list.querySelector('button')||fresh).focus({preventScroll:true});
}
function newGuestDialog(after){
  const back=btn('← Back to names','button secondary',()=>nameDialog(after));
  showDialog('Add your name',[helper('If you’ve used the menu before, pick your existing name instead. Use distinct names for two guests with the same first name.'),field('Your name','person-name','',{required:true,max:50,placeholder:'e.g. Mum, Alex, Grandad'})],'Continue',async()=>{
    const value=$('person-name').value.trim().replace(/\s+/g,' ');
    if(!value)throw Error('Please enter your name.');
    const next=await action({type:'register',name:value});
    const canonical=buildOrders(next.items,'',next.guests||[]).find(g=>same(g.name,value))?.name||value;
    chooseGuest(canonical,after);
  },back);
}

function dishDialog(id){const item=id?state.items.find(i=>i.id===id):null;if(id&&!item)return closeDialog();showDialog(item?'Edit dish':'Add a dish',[field('Dish name','dish-name',item?.name||'',{required:true,max:100,placeholder:'e.g. Cauliflower cheese'}),field('Course','dish-category',item?.category||(course==='All'?'Sides':course),{choices:categories}),field('Notes (optional)','dish-detail',item?.detail||'',{max:240,multiline:true,placeholder:'Ingredients, dietary needs or serving ideas'})],item?'Save changes':'Add to menu',async()=>{await action({type:item?'edit':'add',id,name:$('dish-name').value,category:$('dish-category').value,detail:$('dish-detail').value});if(!item){course=$('dish-category').value;status='all';$('status-filter').value='all';render();}toast(item?'Dish updated.':'Dish added to the menu.');});}
function bringDialog(id,oldName){const item=state.items.find(i=>i.id===id);if(!item)return closeDialog();const existing=item.bring.find(b=>same(b.name,oldName||''));if(!existing&&item.bring.length){toast('This dish is already being brought by '+item.bring.map(b=>b.name).join(', ')+'.');return;}const remove=existing?btn('Remove','button danger',()=>confirmDialog('Remove contribution?',`${existing.name} will no longer be listed as bringing ${item.name}.`,async()=>{await action({type:'unbring',id,name:existing.name});toast('Contribution removed.');})):null;showDialog(`Bring ${item.name}`,[helper(existing?'Edit the existing contribution, change who is bringing it or remove it to free up the dish.':'Once you volunteer, the dish is covered and no one else can claim it. Add a quantity or note if it helps.'),field('Who is bringing it?','bring-name',existing?.name||oldName||name,{required:true,max:50}),field('Quantity or note (optional)','bring-amount',existing?.amount||'',{max:100,placeholder:'e.g. Enough for 8, or one large bowl'})],existing?'Save changes':'I’ll bring it',async()=>{await action({type:'bring',id,oldName:existing?.name,name:$('bring-name').value,amount:$('bring-amount').value});toast('Contribution saved.');},remove);}
function manageDialog(id){const item=state.items.find(i=>i.id===id);if(!item)return closeDialog();const contents=[helper('Anyone can edit this dish, requests and contributions.'),btn('Edit dish details','button secondary',()=>dishDialog(id))];contents.push(el('h3','manage-heading','Food requests'));const votes=el('div','manage-list');if(!item.votes.length)votes.append(helper('No requests yet.'));for(const n of item.votes){const row=el('div','manage-row');row.append(el('span','',n),btn('Remove','button secondary',()=>confirmDialog('Remove request?',`Remove ${n}’s request for ${item.name}?`,async()=>{await action({type:'vote',id,name:n,value:false});toast('Request removed.');})));votes.append(row);}contents.push(votes,btn('Add a request','button secondary',()=>showDialog(`Request ${item.name}`,[field('Name','request-name',name,{required:true,max:50})],'Add request',async()=>{await action({type:'vote',id,name:$('request-name').value,value:true});toast('Request added.');})),el('h3','manage-heading','Contributions'));const brings=el('div','manage-list');if(!item.bring.length)brings.append(helper('No volunteers yet.'));for(const b of item.bring){const row=el('div','manage-row');row.append(el('span','',b.name+(b.amount?` · ${b.amount}`:'')),btn('Edit','button secondary',()=>bringDialog(id,b.name)));brings.append(row);}contents.push(brings);if(!item.bring.length)contents.push(btn('Add a contribution','button secondary',()=>bringDialog(id,'')));else contents.push(helper('This dish is covered. Edit the existing contribution to change who is bringing it, or remove it to make the dish available again.'));showDialog(item.name,contents,null,null,btn('Delete dish','button danger',()=>confirmDialog('Delete this dish?',`This removes ${item.name}, all its requests and contributions for everyone.`,async()=>{await action({type:'delete',id});toast('Dish removed.');})));}
function confirmDialog(title,message,handler){showDialog(title,[helper(message)],'Remove',handler);$('dialog-submit').textContent=title.startsWith('Delete')?'Delete dish':'Remove';}
$('dialog-form').addEventListener('submit',async e=>{e.preventDefault();if(pending||!dialogHandler)return;const handler=dialogHandler;pending=true;$('dialog-submit').disabled=true;$('dialog-error').hidden=true;try{await handler();if(dialogHandler===handler)closeDialog();}catch(error){$('dialog-error').textContent=error.message;$('dialog-error').hidden=false;}finally{pending=false;$('dialog-submit').disabled=false;}});
$('dialog-close').addEventListener('click',closeDialog);$('dialog-cancel').addEventListener('click',closeDialog);$('dialog').addEventListener('cancel',()=>{dialogHandler=null;});$('name-button').addEventListener('click',()=>nameDialog());$('add-button').addEventListener('click',()=>dishDialog());$('status-filter').addEventListener('change',e=>{status=e.target.value;render();});
$('event-button').addEventListener('click',()=>showDialog('Lunch details',[field('Title','event-name',state.event.title,{required:true,max:80}),field('Date (optional)','event-date',state.event.date,{type:'date'}),field('Message to the family (optional)','event-note',state.event.note,{multiline:true,max:300,placeholder:'e.g. Lunch at 1pm. Let us know about allergies.'})],'Save changes',async()=>{await action({type:'event',title:$('event-name').value,date:$('event-date').value,note:$('event-note').value});toast('Lunch details updated.');}));
$('share-button').addEventListener('click',async()=>{const url=location.origin+location.pathname;try{if(navigator.share){await navigator.share({title:state.event.title,text:'What would you like for Christmas lunch? Add your requests and what you can bring.',url});return;}if(navigator.clipboard){await navigator.clipboard.writeText(url);toast('Menu link copied.');return;}}catch(e){if(e.name==='AbortError')return;}showDialog('Share the menu',[helper('Copy this link and send it to your family. Everyone who can access it can edit.'),field('Menu link','share-url',url)],null,null);$('share-url').readOnly=true;$('share-url').select();});

function setView(next,focusHeading=false){
  if(next!=='menu'&&reorderMode){reorderMode=false;renderMenu();}
  view=next;
  renderViews();
  if(focusHeading){
    const heading=$({menu:'menu-title',personal:'personal-title',orders:'orders-title'}[view]);
    heading.tabIndex=-1;heading.focus({preventScroll:true});
  }
}
function resetMenu(){
  reorderMode=false;
  course='All';status='all';$('status-filter').value='all';
  view='menu';if(initial)render();else renderViews();
}
function applyGuide(){
  $('welcome-guide').hidden=!guideVisible;
  $('guide-open').setAttribute('aria-expanded',String(guideVisible&&view==='menu'));
  $('guide-open').setAttribute('aria-controls','welcome-guide');
  $('guide-name').textContent=name?'Switch person ↗':'Choose your name ↗';
}
function toggleGuide(show){
  guideVisible=show;
  try{if(show)localStorage.removeItem('christmas-table-guide-dismissed');else localStorage.setItem('christmas-table-guide-dismissed','yes');}catch{}
  if(show)view='menu';
  if(initial)render();else renderViews();
  if(show){$('guide-title').tabIndex=-1;$('guide-title').focus({preventScroll:true});$('welcome-guide').scrollIntoView({block:'nearest'});}
  else $('guide-open').focus({preventScroll:true});
}
function pointToDish(kind){
  resetMenu();
  const target=$('menu-list').querySelector(kind==='vote'?'.vote-button':'.bring-button:not(:disabled):not(.selected)');
  if(!target){toast(!initial?'The menu is still loading.':kind==='bring'&&state.items.length?'All dishes are covered!':'Add a dish to the menu first.');$('add-button').focus();return;}
  target.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
  target.focus({preventScroll:true});target.classList.add('guide-target');
  setTimeout(()=>target.classList.remove('guide-target'),3000);
}
function groupedDishes(items,makeRow){
  const wrapper=el('div','order-courses');
  for(const category of categories){
    const dishes=items.filter(i=>i.category===category);
    if(!dishes.length)continue;
    const section=el('div','order-course');
    section.append(el('h4','order-course-name',category));
    const list=el('ul','order-dishes');
    for(const dish of dishes)list.append(makeRow(dish));
    section.append(list);wrapper.append(section);
  }
  return wrapper;
}
function renderPersonal(){
  const content=$('personal-content');content.replaceChildren();
  if(!initial){content.append(el('p','empty','Getting your menu ready…'));return;}
  $('personal-subtitle').textContent=name?'Everything selected for '+name+'’s plate, plus what you’re bringing.':'Your chosen dishes and what you’re bringing.';
  if(!name){
    const box=el('div','empty');box.append(el('p','','Set your name to see your own Christmas lunch.'),btn('Set your name','button primary',()=>nameDialog()));content.append(box);return;
  }
  const order=buildOrders(state.items,name,state.guests||[]).find(o=>o.key===name.toLowerCase());
  const grid=el('div','personal-grid');
  const card=el('article','order-card personal-card'),heading=el('div','order-card-heading');
  heading.append(el('h3','','Your Christmas menu'),el('span','order-card-count',order.dishes.length+' '+(order.dishes.length===1?'dish':'dishes')));card.append(heading);
  if(order.dishes.length){
    card.append(groupedDishes(order.dishes,dish=>{
      const row=el('li','personal-dish');const label=el('span','',dish.name);
      const remove=btn('Remove','text-button',()=>quick({type:'vote',id:dish.id,name,value:false},'Removed from your menu.'));
      remove.setAttribute('aria-label','Remove '+dish.name+' from your menu');remove.dataset.focus='personal-'+dish.id;
      row.append(label,remove);return row;
    }));
  }else card.append(el('p','order-empty','You haven’t chosen any dishes yet. Pick the dishes you’d like to eat from the menu.'));
  card.append(btn('Choose more dishes','button secondary',resetMenu));
  const bringing=el('article','order-card personal-card');
  const bringHeading=el('div','order-card-heading');
  bringHeading.append(el('h3','','What you’re bringing'),el('span','order-card-count',String(order.bringing.length)));bringing.append(bringHeading);
  if(order.bringing.length){
    const list=el('ul','order-dishes personal-bringing');
    for(const {item,amount} of order.bringing){
      const row=el('li','personal-dish'),description=el('div','');
      description.append(el('span','',item.name));if(amount)description.append(el('span','contribution-note',amount));
      const edit=btn('Edit','text-button',()=>bringDialog(item.id,name));edit.setAttribute('aria-label','Edit contribution for '+item.name);
      row.append(description,edit);list.append(row);
    }bringing.append(list);
  }else bringing.append(el('p','order-empty','You haven’t volunteered to bring anything yet.'));
  bringing.append(btn('Find something to bring','button secondary',()=>{resetMenu();status='needed';$('status-filter').value=status;render();}));
  grid.append(card,bringing);content.append(grid);
}
function renderOrders(){
  const content=$('orders-content');const select=$('order-person');
  content.replaceChildren();
  $('print-title').textContent=state.event.title;
  $('print-subtitle').textContent='Kitchen orders'+(state.event.date?' · '+dateLabel(state.event.date):'');
  if(!initial){content.append(el('p','empty','Getting everyone’s orders ready…'));$('orders-print').disabled=true;return;}
  const orders=buildOrders(state.items,'',state.guests||[]);
  const options=[el('option','','Everyone')];options[0].value='';
  for(const order of orders){const option=el('option','',order.name);option.value=order.key;options.push(option);}
  if(orderPerson&&!orders.some(o=>o.key===orderPerson))orderPerson='';
  select.replaceChildren(...options);select.value=orderPerson;select.disabled=!orders.length;
  const visible=orders.filter(o=>!orderPerson||o.key===orderPerson);
  const count=visible.filter(o=>o.dishes.length>0).length;
  $('order-summary').textContent=count+' of '+visible.length+' '+(visible.length===1?'person has':'people have')+' chosen dishes';
  $('orders-print').disabled=!visible.length;
  if(!visible.length){content.append(el('p','empty','No orders yet. As people choose dishes, their Christmas menus will appear here.'));return;}
  for(const order of visible){
    const card=el('article','order-card kitchen-card'),heading=el('div','order-card-heading');
    heading.append(el('h3','',order.name),el('span','order-card-count',order.dishes.length?order.dishes.length+' '+(order.dishes.length===1?'dish':'dishes'):'No choices yet'));
    card.append(heading);
    if(order.dishes.length){
      card.append(groupedDishes(order.dishes,dish=>{
        const row=el('li','plate-dish');const box=el('span','plate-box');box.setAttribute('aria-hidden','true');row.append(box,el('span','',dish.name));return row;
      }));
    }else card.append(el('p','order-empty','No food choices yet — check with '+order.name+' before preparing their plate.'));
    content.append(card);
  }
}
function renderViews(){
  document.body.dataset.view=view;
  for(const b of document.querySelectorAll('.view-button')){
    const active=b.dataset.view===view;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
  }
  $('menu-view').hidden=view!=='menu';$('personal-view').hidden=view!=='personal';$('orders-view').hidden=view!=='orders';
  const count=name?state.items.filter(i=>i.votes.some(v=>same(v,name))).length:0;
  $('my-choice-count').hidden=!name||!initial;$('my-choice-count').textContent=String(count);
  applyGuide();
  if(view==='personal')renderPersonal();
  if(view==='orders')renderOrders();
}
for(const b of document.querySelectorAll('.view-button'))b.addEventListener('click',()=>setView(b.dataset.view,true));
$('guide-open').addEventListener('click',()=>toggleGuide(true));
$('guide-dismiss').addEventListener('click',()=>toggleGuide(false));
$('guide-name').addEventListener('click',()=>nameDialog());
$('guide-vote').addEventListener('click',()=>pointToDish('vote'));
$('guide-bring').addEventListener('click',()=>pointToDish('bring'));
$('personal-edit').addEventListener('click',resetMenu);
$('order-person').addEventListener('change',e=>{orderPerson=e.target.value;renderOrders();});
$('orders-print').addEventListener('click',()=>window.print());
renderViews();

const events=new EventSource('/api/events');events.addEventListener('open',()=>connection(true));events.addEventListener('menu',e=>{try{update(JSON.parse(e.data));connection(true);}catch{connection(false);}});events.addEventListener('error',()=>{connection(false);if(!initial){$('menu-list').setAttribute('aria-busy','false');$('menu-list').replaceChildren(el('p','empty','Unable to connect yet. Reconnecting automatically…'));}});
fetch('/api/state').then(r=>{if(!r.ok)throw Error();return r.json();}).then(update).catch(()=>{});
