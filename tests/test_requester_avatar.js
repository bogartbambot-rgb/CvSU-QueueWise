const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/static/js/app.js'),'utf8').replace(/^start\(\);$/m,'');
function setup(){
 const nodes=new Map();const callbacks={};const get=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:'',addEventListener(){},classList:{toggle(){}}});return nodes.get(id);};
 const c=vm.createContext({document:{querySelector:s=>get(s.slice(1)),querySelectorAll:()=>[],getElementById:get,addEventListener(type,fn){(callbacks[type]??=[]).push(fn);}},window:{addEventListener(){}}});vm.runInContext(source,c);const run=s=>vm.runInContext(s,c);
 run(`state.user={role:'Registrar'};state.today='2026-11-30';const r={public_id:'REQ-0001',portal_user_id:12,requester_photo_version:'${'a'.repeat(32)}',requester_name:'Maria Santos',requester_type:'Student',document_type:'TOR',deadline:'2026-12-01',status:'Pending',priority_score:50,arrival_number:1};state.adminData={requests:[r],priority:[r],arrivals:[r.public_id],claimed:[r],stats:{}};`);
 return {run,get,callbacks};
}
test('photo and initial align on registrar requests, priority, arrival, dashboard, details, review, claimed',()=>{
 const {run,get}=setup();const pattern=/\/api\/admin\/requester-photo\/12\?v=a{32}/;
 for(const tab of ['all','priority','arrival']){run(`state.staffTab='${tab}';renderStaffRows()`);assert.match(get('staffTable').innerHTML,pattern);assert.match(get('staffTable').innerHTML,/requester-avatar avatar-tone-\d/);}
 for(const expression of ['adminDashboard()','staffRequestDetails(r)','reviewRequestHtml(r)'])assert.match(run(expression),pattern);
 run('renderClaimedRows()');assert.match(get('claimedTable').innerHTML,pattern);
});
test('missing, unlinked or invalid photo and non-staff roles use safe initials',()=>{
 const {run,callbacks}=setup();
 for(const expr of ["{...r,requester_photo_version:null}","{...r,portal_user_id:null}","{...r,requester_photo_version:'bad-token'}"]){const html=run(`requesterAvatar(${expr})`);assert.match(html,/>M</);assert.doesNotMatch(html,/<img/);}
 for(const role of ['Student','Alumni']){run(`state.user.role='${role}'`);assert.doesNotMatch(run('requesterAvatar(r)'),/<img/);}
 assert.match(run("requesterAvatar({...r,requester_name:'<script>'})"),/&lt;/);
 let removed=false;callbacks.error.forEach(fn=>fn({target:{classList:{contains:x=>x==='requester-photo'},remove(){removed=true;}}}));assert.equal(removed,true);
});
