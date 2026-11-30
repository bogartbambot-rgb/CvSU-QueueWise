// Run with node --test tests/test_notification_modal.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/static/js/app.js'),'utf8').replace(/^start\(\);$/m,'');
function setup(){
  const nodes=new Map(), listeners={};
  function get(id){if(!nodes.has(id)){
    const callbacks={};
    nodes.set(id,{innerHTML:'',textContent:'',open:false,dataset:{},hidden:false,returnValue:'',focus(){},addEventListener(type,fn){callbacks[type]=fn;},showModal(){this.open=true;},close(value=''){this.open=false;this.returnValue=value;callbacks.close?.();listeners.close?.();},click(){callbacks.click?.();}});
  }return nodes.get(id);}
  const doc={hidden:false,querySelector:s=>s==='dialog[open]'?[...nodes.values()].find(n=>n.open):get(s.slice(1)),querySelectorAll:()=>[],getElementById:get,addEventListener(type,fn){listeners[type]=fn;}};
  const context=vm.createContext({document:doc,window:{addEventListener(){}},queueMicrotask});
  vm.runInContext(source,context);
  return {get,run:s=>vm.runInContext(s,context),listeners};
}
test('all three roles use shared feedback; errors are rendered as plain text, queue dismisses in sequence',()=>{
  const {run,get}=setup();
  for(const role of ['Registrar','Student','Alumni']){
    run(`state.user={role:'${role}',id:1};notify('Saved');notify('<img src=x onerror=alert(1)>',true)`);
    assert.equal(get('notificationModal').open,true);assert.equal(get('notificationModal').dataset.kind,'success');
    assert.equal(get('notificationAccept').hidden,true);get('notificationDismiss').click();
    assert.equal(get('notificationModal').dataset.kind,'error');assert.equal(get('notificationMessage').textContent,'<img src=x onerror=alert(1)>');
    get('notificationDismiss').click();assert.equal(get('notificationModal').open,false);
  }
});
test('confirmation preserves cancellation and explicit acceptance, nested workflow remains open',async()=>{
  const {run,get}=setup();run("openModal('reviewModal')");
  const cancelled=run("confirmAction('Approve request?')");assert.equal(get('notificationModal').dataset.kind,'warning');
  get('notificationDismiss').click();assert.equal(await cancelled,false);assert.equal(get('reviewModal').open,true);
  const escaped=run("confirmAction('Approve request?')");get('notificationModal').close();assert.equal(await escaped,false);
  const approved=run("confirmAction('Approve request?')");get('notificationAccept').click();assert.equal(await approved,true);
});
test('new activity only, deferred during workflow, no duplicate or cross-account activity',()=>{
  const {run,get}=setup();run(`state.user={role:'Registrar',id:1}; const first={id:1,title:'New document request',message:'Old'};const second={id:2,title:'New document request',message:'New REQ-0002'};observeActivity({notifications:[first]});`);
  assert.equal(get('notificationModal').open,false);
  run("openModal('reviewModal');observeActivity({notifications:[second,first]});");assert.equal(get('notificationModal').open,false);
  run("closeModal('reviewModal');pumpNotices()");assert.equal(get('notificationModal').open,true);assert.match(get('notificationMessage').textContent,/New REQ-0002/);get('notificationDismiss').click();
  run("observeActivity({notifications:[second,first]})");assert.equal(get('notificationModal').open,false);
  run("state.user={role:'Student',id:2};observeActivity({notifications:[{public_id:'REQ-0001',status:'Approved',created_at:'1',message:'Old private update'}]})");assert.equal(get('notificationModal').open,false);
  run("observeActivity({notifications:[{public_id:'REQ-0001',status:'Approved',created_at:'2',message:'New private update'}]})");assert.match(get('notificationMessage').textContent,/New private update/);get('notificationDismiss').click();
  run("state.user={role:'Alumni',id:2};observeActivity({notifications:[]});observeActivity({notifications:[{public_id:'REQ-0002',status:'Pending',created_at:'3',message:'Request submitted'}]})");assert.equal(get('notificationModal').open,false);
  run("observeActivity({notifications:[{public_id:'REQ-0002',status:'Pickup Rescheduled',created_at:'4',message:'New pickup'}]})");assert.match(get('notificationMessage').textContent,/New pickup/);
});
test('registrar mutation is never sent if confirmation is cancelled',async()=>{
  const {run,get}=setup();run("state.user={role:'Registrar',id:1};let calls=0;api=async()=>{calls++;return {message:'Approved'}};refreshCurrent=async()=>{};");
  const pending=run("executeAction('approve-request',{dataset:{id:'REQ-0001'}})");get('notificationDismiss').click();await pending;assert.equal(run('calls'),0);
  const accepted=run("executeAction('approve-request',{dataset:{id:'REQ-0001'}})");get('notificationAccept').click();await accepted;assert.equal(run('calls'),1);assert.equal(get('notificationMessage').textContent,'Approved');
});
