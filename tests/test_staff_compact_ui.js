// Run with: node --test tests/test_staff_compact_ui.js
// DOM stubs exercise the actual rendering and action functions without a browser.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/static/js/app.js'),'utf8').replace(/^start\(\);$/m,'');
function setup(){
  const nodes=new Map();
  function get(id){if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:'',open:false,addEventListener(){},showModal(){this.open=true;},close(){this.open=false;},replaceChildren(){this.innerHTML='';}});return nodes.get(id);}
  const context=vm.createContext({document:{querySelector:s=>get(s.slice(1)),querySelectorAll:()=>[],getElementById:get,addEventListener(){}},window:{addEventListener(){}}});
  vm.runInContext(source,context);
  const run=s=>vm.runInContext(s,context);
  run(`state.user={role:'Registrar'}; const a={public_id:'REQ-0001',arrival_number:1,requester_name:'A <script>',requester_type:'Student',documents:['TOR','Certificate of Grades'],deadline:'2026-12-01',date_reason:'Long & important reason',purpose:'Enrollment',status:'Pending',priority_score:45}; const b={public_id:'REQ-0002',arrival_number:2,requester_name:'B Student',requester_type:'Alumni',document_type:'Diploma',deadline:'2026-12-02',pickup_at:'2026-12-02T08:00:00+08:00',status:'Claimed',claimed_at:'2026-12-02T08:00:00+08:00',priority_score:0}; state.adminData={requests:[b,a],arrivals:[a.public_id,b.public_id],priority:[a]};`);
  return {run,get};
}
test('compact table preserves original ordering and filtering in every tab',()=>{
  const {run,get}=setup();
  run("state.staffTab='arrival';renderStaffRows()");let html=get('staffTable').innerHTML;
  assert.ok(html.indexOf('REQ-0001')<html.indexOf('REQ-0002'));assert.match(html,/\+1 more/);assert.match(html,/A &lt;script&gt;/);assert.doesNotMatch(html,/Long &amp; important reason/);assert.equal(get('recordCount').textContent,'2 records');
  run("state.staffTab='all';renderStaffRows()");html=get('staffTable').innerHTML;assert.ok(html.indexOf('REQ-0002')<html.indexOf('REQ-0001'));
  run("state.staffTab='priority';renderStaffRows()");assert.equal(get('recordCount').textContent,'1 record');assert.doesNotMatch(get('staffTable').innerHTML,/REQ-0002/);
  run("state.staffTab='arrival';state.search='Certificate of Grades';renderStaffRows()");assert.equal(get('recordCount').textContent,'1 record');assert.match(get('staffTable').innerHTML,/REQ-0001/);
  run("state.search='';state.requesterFilter='Alumni';renderStaffRows()");assert.match(get('staffTable').innerHTML,/REQ-0002/);assert.doesNotMatch(get('staffTable').innerHTML,/REQ-0001/);
});
test('details retain full information and review remains available to registrar only',async()=>{
  const {run,get}=setup();
  await run("executeAction('request-details',{dataset:{id:'REQ-0001'}})");assert.equal(get('staffDetailsModal').open,true);let html=get('staffDetailsContent').innerHTML;
  for(const v of ['REQ-0001','A &lt;script&gt;','Student','TOR','Certificate of Grades','Long &amp; important reason','Not scheduled','45.00','Pending'])assert.ok(html.includes(v),v);
  await run("executeAction('request-details',{dataset:{id:'REQ-0002'}})");html=get('staffDetailsContent').innerHTML;assert.match(html,/Dec 2, 2026/);assert.match(html,/Claimed/);
  await run("executeAction('review-request',{dataset:{id:'REQ-0001'}})");assert.equal(get('reviewModal').open,true);assert.match(get('reviewContent').innerHTML,/REQ-0001/);
  run("state.user={role:'Student'}");await assert.rejects(run("executeAction('request-details',{dataset:{id:'REQ-0001'}})"),/Registrar access required/);
  await assert.rejects(run("executeAction('review-request',{dataset:{id:'REQ-0001'}})"),/Registrar access required/);
});
