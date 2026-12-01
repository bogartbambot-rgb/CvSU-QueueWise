const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/static/js/app.js'),'utf8').replace(/^start\(\);$/m,'');
function setup(){
 const nodes=new Map(), listeners={},storage=new Map();
 const get=id=>{if(!nodes.has(id))nodes.set(id,{id,innerHTML:'',textContent:'',value:'',dataset:{},open:false,hidden:false,focus(){},reset(){},replaceChildren(){this.innerHTML='';},setAttribute(){},classList:{toggle(){},remove(){},add(){}},addEventListener(){},showModal(){this.open=true;},close(){this.open=false;}});return nodes.get(id);};
 const doc={querySelector:s=>s.startsWith('#')?get(s.slice(1)):null,querySelectorAll:()=>[],getElementById:get,addEventListener:(type,f)=>(listeners[type]??=[]).push(f)};
 const c=vm.createContext({document:doc,window:{addEventListener(){}},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},queueMicrotask,URLSearchParams,location:{hash:'#reset-password?token='+ 'a'.repeat(43),pathname:'/',search:''},history:{replaceState(){},pushState(){}},FormData:class{constructor(form){this.values=form.values||{};}*[Symbol.iterator](){yield* Object.entries(this.values);}getAll(k){return [].concat(this.values[k]||[]);}}});
 vm.runInContext(source,c);const run=s=>vm.runInContext(s,c);
 run(`const messages=[],routes=[],calls=[];notify=(...args)=>messages.push(args);updateChrome=()=>{};navigateDirect=async view=>{routes.push(view);state.view=view;completeNotificationJump();};state.today='2026-11-30';const r={public_id:'REQ-0001',requester_name:'Test Person',requester_type:'Student',documents:['TOR'],status:'Pending',deadline:'2026-12-01',submission_date:'2026-11-30',priority_score:50};`);
 return {run,get,listeners};
}
test('recovery forms support all roles and never place reset token in rendered form',()=>{
 for(const role of ['Student','Alumni','Registrar']){
  const {run}=setup();
  assert.doesNotMatch(run('forgotPasswordPage()'),/name="account_type"/);assert.match(run('forgotPasswordPage()'),/name="identifier"/);
  assert.match(run('forgotPasswordPage()'),/registered email address/i);
  assert.match(run('resetPasswordPage()'),/resetPasswordForm/);assert.doesNotMatch(run('resetPasswordPage()'),/a{43}/);
 }
});
test('unified recovery submits identifier, new password and token; returns to unified login',async()=>{
 for(const role of ['Student','Alumni','Registrar']){
  const {run,get,listeners}=setup();run(`api=async (path,opts)=>{calls.push([path,opts.body]);return {message:'Test reply',role:'${role}'}};render=async()=>{};`);
  const forgot=get('forgotPasswordForm');forgot.values={identifier:role==='Registrar'?'admin':'test@example.com'};
  for(const f of listeners.submit)await f({target:forgot,preventDefault(){}});
  assert.equal(run('calls[0][0]'),'/api/auth/forgot-password');assert.equal(run('calls[0][1].identifier'),forgot.values.identifier);assert.equal(run('calls[0][1].account_type'),undefined);
  const form=get('resetPasswordForm');form.values={new_password:'NewPassword2026!',confirm_password:'NewPassword2026!'};
  for(const f of listeners.submit)await f({target:form,preventDefault(){}});
  assert.equal(run('calls[1][0]'),'/api/auth/reset-password');assert.equal(run('calls[1][1].token'),'a'.repeat(43));assert.doesNotMatch(run('loginModalMarkup()'),/data-auth-tab/);assert.equal(run('state.user'),null);
 }
});
