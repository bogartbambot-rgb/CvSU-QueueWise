const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/static/js/app.js'),'utf8').replace(/^start\(\);$/m,'');
function setup(){
 const nodes=new Map(), listeners={},storage=new Map();
 const get=id=>{if(!nodes.has(id))nodes.set(id,{id,innerHTML:'',textContent:'',value:'',dataset:{},open:false,hidden:false,focus(){},reset(){},replaceChildren(){this.innerHTML='';},setAttribute(){},classList:{toggle(){},remove(){}},addEventListener(){},showModal(){this.open=true;},close(){this.open=false;}});return nodes.get(id);};
 const doc={querySelector:s=>s.startsWith('#')?get(s.slice(1)):null,querySelectorAll:()=>[],getElementById:get,addEventListener:(type,f)=>(listeners[type]??=[]).push(f)};
 const c=vm.createContext({document:doc,window:{addEventListener(){}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},queueMicrotask,FormData:class{constructor(form){this.values=form.values||{};}*[Symbol.iterator](){yield* Object.entries(this.values);}getAll(k){return [].concat(this.values[k]||[]);}}});
 vm.runInContext(source,c);const run=s=>vm.runInContext(s,c);
 run(`const messages=[],routes=[],calls=[];notify=(...args)=>messages.push(args);updateChrome=()=>{};navigateDirect=async view=>{routes.push(view);state.view=view;completeNotificationJump();};state.today='2026-11-30';const r={public_id:'REQ-0001',requester_name:'Test Person',requester_type:'Student',documents:['TOR'],status:'Pending',deadline:'2026-12-01',submission_date:'2026-11-30',priority_score:50};`);
 return {run,get,listeners};
}
test('successful login and logout are silent for all three roles; login errors still show',async()=>{
 for(const role of ['Registrar','Student','Alumni']){
  const {run,get,listeners}=setup();run(`api=async path=>{calls.push(path);return {user:{id:1,role:'${role}'}};}`);
  const form=get('loginForm');form.values={identifier:role==='Registrar'?'admin':'test@example.com',password:'sample'};
  for(const f of listeners.submit)await f({target:form,preventDefault(){}});
  assert.equal(run('calls[0]'),'/api/auth/unified-login');assert.equal(run('state.user.role'),role);assert.equal(run('routes.at(-1)'),'dashboard');assert.equal(run('messages.length'),0);
  await run("executeAction('logout',{})");assert.equal(run('state.user'),null);assert.equal(run('routes.at(-1)'),'login');assert.equal(run('messages.length'),0);
  run("api=async()=>{throw Error('Invalid credentials')}");for(const f of listeners.submit)await f({target:form,preventDefault(){}});assert.equal(run('messages.at(-1)[0]'),'Invalid credentials');
 }
});
test('both requester roles select ordinary and holiday dates silently; submit retains success modal',async()=>{
 for(const role of ['Student','Alumni']){
  const {run,get}=setup();run(`state.user={id:1,role:'${role}'};state.pickerOpen=true;chooseNeededDate('2026-11-30');applyNeededDate()`);
  assert.equal(run('messages.length'),0);assert.match(get('selectedHolidayNote').textContent,/Bonifacio Day/);
  run("chooseNeededDate('2026-12-01');applyNeededDate()");assert.equal(get('dateNeededValue').value,'2026-12-01');assert.equal(run('messages.length'),0);
  run("api=async path=>{calls.push(path);return {request:{id:'REQ-0001'}}};loadRequester=async()=>{};");
  await run("submitRequest({values:{deadline:'2026-12-01',document_types:'TOR'},reset(){}})");assert.equal(get('successModal').open,true);assert.equal(get('successId').textContent,'REQ-0001');assert.equal(run('calls[0]'),'/api/requests');
 }
});
test('clicks open the exact request and clear unread state despite old filters, for all roles',async()=>{
 for(const role of ['Registrar','Student','Alumni']){
  const {run,get}=setup();run(`state.user={id:1,role:'${role}'};state.view='notifications';state.adminData={requests:[r],claimed:[]};state.myRequests=[r];state.staffTab='priority';state.filter='Claimed';Object.assign(ownRequestFilters(),{query:'other',status:'Claimed'});state.notifications=[{id:11,request_public_id:'REQ-0001',public_id:'REQ-0001',title:'Awaiting approval',status:'Pending',message:'REQ-9999 release approval is still required',created_at:'1'}];syncNotificationState()`);
  assert.equal(run('state.unread'),1);await run("executeAction('open-notification',{dataset:{key:notificationKey(state.notifications[0])}})");assert.equal(run('state.unread'),0);assert.equal(run('routes.at(-1)'),'requests');assert.equal(run('isNotificationRead(state.notifications[0])'),true);
  const staff=role==='Registrar';assert.equal(get(staff?'staffDetailsModal':'myRequestDetailsModal').open,true);assert.match(get(staff?'staffDetailsContent':'myRequestDetailsContent').innerHTML,/REQ-0001/);assert.doesNotMatch(get(staff?'staffDetailsContent':'myRequestDetailsContent').innerHTML,/REQ-9999/);
  assert.equal(run(staff?'state.search':'ownRequestFilters().query'),'REQ-0001');assert.equal(run(staff?'state.filter':'ownRequestFilters().status'),staff?'All':'');
 }
});
test('no request link on general notices and no cross-account or missing record disclosure',async()=>{
 const {run,get}=setup();run("state.user={id:1,role:'Student'};state.myRequests=[];state.adminData={requests:[r]};state.notifications=[{public_id:'REQ-0001',created_at:'1',status:'Pending'}];");await run('handleNotificationOpenByKey(notificationKey(state.notifications[0]))');assert.equal(get('myRequestDetailsModal').open,false);assert.match(run('messages.at(-1)[0]'),/no longer available/);
 run("state.pendingNotificationTarget={view:'requests',requestId:'REQ-0001',owner:'Student:1'};state.user.id=2;state.myRequests=[r];completeNotificationJump()");assert.equal(get('myRequestDetailsModal').open,false);
 run("state.user={role:'Registrar',id:1};state.view='notifications';state.notifications=[{id:1,title:'General notice',message:'See REQ-0001'}];patchWorkspaceMarkup=()=>{};");await run('handleNotificationOpenByKey(notificationKey(state.notifications[0]))');assert.equal(run('state.view'),'notifications');assert.equal(get('staffDetailsModal').open,false);
});

test('single login form has no role picker and registration retains Student/Alumni choices',()=>{
 const {run}=setup();
 const markup=run('loginModalMarkup()');
 assert.equal((markup.match(/<form\b/g)||[]).length,1);
 assert.match(markup,/name="identifier"[^>]*autocomplete="username"/);
 assert.match(markup,/name="password"[^>]*autocomplete="current-password"/);
 assert.doesNotMatch(markup,/data-auth-tab|name="account_type"|requesterLoginForm/);
 assert.match(markup,/data-action="forgot-password"/);
 assert.match(markup,/data-action="verify-email"/);
 const registration=run('registerPage()');
 assert.match(registration,/data-register-role="Student"/);
 assert.match(registration,/data-register-role="Alumni"/);
 assert.doesNotMatch(registration,/data-register-role="Registrar"/);
});
