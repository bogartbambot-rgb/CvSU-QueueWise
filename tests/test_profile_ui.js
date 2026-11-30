const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/static/js/app.js'),'utf8').replace(/^start\(\);$/m,'');
function setup(){
  const nodes=new Map(), calls=[]; let blocked=false;
  const get=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:'',value:'',dataset:{},hidden:false,open:false,classList:{toggle(){}},addEventListener(){},focus(){},showModal(){this.open=true;}});return nodes.get(id);};
  const document={querySelector:s=>s.startsWith('#')&&!s.includes(',')?get(s.slice(1)):blocked?{}:null,querySelectorAll:()=>[],getElementById:get,addEventListener(){},hidden:false,activeElement:null};
  const context=vm.createContext({document,window:{addEventListener(){}},fetch:async(url,init)=>{calls.push({url,init});return {ok:true,json:async()=>({message:'Saved',photo_version:init.method==='PUT'?'a'.repeat(32):null})};}});
  vm.runInContext(source,context);const run=s=>vm.runInContext(s,context);
  run("state.user={id:1,role:'Registrar',display_name:'Test User',username:'admin'};state.csrf='token';state.view='profile';");
  return {run,get,calls,document,block:()=>blocked=true};
}
test('all authenticated roles share centered account page, circular photo controls and security form',()=>{
  const {run}=setup();
  for(const role of ['Registrar','Student','Alumni']){
    run(`state.user.role='${role}';state.user.student_number='2026-001';state.user.email='test@example.com'`);
    const markup=run('profilePage()');
    for(const x of ['account-profile','account-avatar-large','profilePhotoInput','Security settings','profileCurrentPassword','profileConfirmPassword',role==='Registrar'?'Private to your account':'Visible to you and authorized registrar staff after submission'])assert.ok(markup.includes(x),x);
    assert.match(markup,/id="removeProfilePhoto"[^>]*hidden/);
    assert.equal(run('workspaceEditing()'),true);
  }
  run('state.user=null');assert.doesNotMatch(run('profilePage()'),/profilePhotoInput/);
});
test('photo updates both header and profile with versioned private URL; removal restores initial',async()=>{
  const {run,get,calls}=setup();
  await run("mutateProfilePhoto({type:'image/png',size:1024})");
  for(const id of ['topAvatar','profilePhoto'])assert.match(get(id).innerHTML,/\/api\/profile\/photo\?v=a{32}/);
  assert.equal(get('removeProfilePhoto').hidden,false);assert.equal(calls[0].init.headers['X-CSRF-Token'],'token');
  await run('mutateProfilePhoto()');assert.equal(calls[1].init.method,'DELETE');
  assert.equal(get('removeProfilePhoto').hidden,true);
  for(const id of ['topAvatar','profilePhoto']){assert.doesNotMatch(get(id).innerHTML,/<img/);assert.match(get(id).innerHTML,/>T</);}
  await assert.rejects(run("mutateProfilePhoto({type:'image/svg+xml',size:100})"),/JPG/);
  await assert.rejects(run("mutateProfilePhoto({type:'image/png',size:6000000})"),/5 MB/);
  assert.equal(calls.length,2);
});
test('avatar uses escaped initial, valid token only, no unsafe external photo URL',()=>{
  const {run}=setup();run("state.user.display_name='<Test';state.user.photo_version='\" onerror=\"alert(1)' ");
  assert.match(run('avatarMarkup()'),/&lt;/);assert.doesNotMatch(run('avatarMarkup()'),/<img|onerror/);
});
test('automatic refresh protects new request drafts, profile form and active modal',()=>{
  const {run,document,block}=setup();run("state.user.role='Student';state.view='requests';state.requestMode='new'");assert.equal(run('workspaceEditing()'),true);
  run("state.requestMode='mine'");assert.equal(run('workspaceEditing()'),false);
  document.activeElement={matches:()=>true};assert.equal(run('workspaceEditing()'),true);
  document.activeElement=null;block();assert.equal(run('workspaceEditing()'),true);
});
