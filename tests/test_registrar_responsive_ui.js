const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/static/js/app.js'),'utf8').replace(/^start\(\);$/m,'');
function setup(){
 const nodes=new Map();const get=id=>{if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:'',open:false,addEventListener(){},classList:{toggle(){}},showModal(){this.open=true;},close(){this.open=false;}});return nodes.get(id);};
 const c=vm.createContext({document:{querySelector:s=>get(s.slice(1)),querySelectorAll:()=>[],getElementById:get,addEventListener(){}},window:{addEventListener(){}}});vm.runInContext(source,c);const run=s=>vm.runInContext(s,c);
 run(`state.user={role:'Registrar'};state.today='2026-11-30';const pending={public_id:'REQ-0001',requester_name:'A Very Long Student Name',requester_type:'Student',documents:['TOR','Certificate of Grades'],deadline:'2026-12-01',date_reason:'A private date reason',purpose:'Enrollment',status:'Pending',priority_score:50,arrival_number:1};const claimed={...pending,public_id:'REQ-0002',status:'Claimed',claimed_at:'2026-11-23T08:26:00+08:00',claimed_by:'Staff <admin>',pickup_at:'2026-11-23T08:00:00+08:00',arrival_number:2};state.adminData={requests:[pending,claimed],priority:[pending],arrivals:[pending.public_id,claimed.public_id],claimed:[claimed],stats:{}};`);
 return {run,get};
}
const headCount=html=>(html.match(/<th scope="col"/g)||[]).length;
test('all registrar lists share four columns and keep name, avatar, status and details visible',()=>{
 const {run,get}=setup();let html=run('adminDashboard()');assert.equal(headCount(html),4);assert.match(html,/registrar-compact-table/);assert.match(html,/requester-avatar/);assert.match(html,/data-action="request-details"/);
 for(const mode of ['all','priority','arrival']){run(`state.staffTab='${mode}';renderStaffRows()`);html=get('staffTable').innerHTML;assert.equal(headCount(html),4);assert.match(html,/data-action="review-request"/);assert.match(html,/A Very Long Student Name/);assert.match(html,/\+1 more/);assert.match(html,/status-Pending/);if(mode==='priority')assert.match(html,/Score: 50.00/);assert.doesNotMatch(html,/A private date reason/);}
 run('renderClaimedRows()');html=get('claimedTable').innerHTML;assert.equal(headCount(html),4);assert.match(html,/status-Claimed/);assert.match(html,/data-action="request-details"/);assert.doesNotMatch(html,/Staff &lt;admin&gt;|data-action="review-request"/);
});
test('claimed information is available in the same authorized details modal and search works',async()=>{
 const {run,get}=setup();run("state.claimSearch='Certificate of Grades';renderClaimedRows()");assert.match(get('claimedTable').innerHTML,/REQ-0002/);run("state.claimSearch='does not exist';renderClaimedRows()");assert.match(get('claimedTable').innerHTML,/No claimed requests/);
 await run("executeAction('request-details',{dataset:{id:'REQ-0002'}})");const html=get('staffDetailsContent').innerHTML;for(const v of ['Claimed / Released at','Nov 23, 2026','Confirmed by','Staff &lt;admin&gt;','Certificate of Grades','A private date reason','Enrollment'])assert.ok(html.includes(v),v);
 run('state.adminData.requests=[]');await run("executeAction('request-details',{dataset:{id:'REQ-0002'}})");assert.match(get('staffDetailsContent').innerHTML,/Staff &lt;admin&gt;/);
 run("state.user={role:'Alumni'}");await assert.rejects(run("executeAction('request-details',{dataset:{id:'REQ-0002'}})"),/Registrar access required/);
});

test('requester heading and every row use a shared alignment rail',()=>{
 const {run}=setup();const html=run("registrarCompactTable([pending,claimed],{heading:'heading'})");
 assert.match(html,/class="registrar-person-heading"><span>Requester \/ documents<\/span>/);
 assert.equal((html.match(/class="registrar-avatar-slot"/g)||[]).length,2);
 const css=fs.readFileSync(path.join(__dirname,'../app/static/css/ui-overhaul.css'),'utf8');
 assert.match(css,/grid-template-columns:var\(--registrar-avatar-size\) minmax\(0,1fr\)/);
 assert.match(css,/max-width:var\(--registrar-identity-width\);margin-inline:auto/);
});
