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

test('registrar search accepts copied IDs with whitespace, invisible marks and Unicode dashes',()=>{
  const {run,get}=setup();
  for(const pasted of ['REQ-0001','  REQ-0001  ','\u200BREQ\u20110001\uFEFF','REQ – 0001','Request ID: REQ-0001','ＲＥＱ－０００１','\nREQ-0001\t']){
    run(`state.staffTab='all';state.search=${JSON.stringify(pasted)};renderStaffRows()`);
    assert.equal(get('recordCount').textContent,'1 record',pasted);
    assert.match(get('staffTable').innerHTML,/REQ-0001/);
    assert.doesNotMatch(get('staffTable').innerHTML,/REQ-0002/);
  }
  run("state.search='  certificate   of grades  ';renderStaffRows()");
  assert.equal(get('recordCount').textContent,'1 record');
  run("state.adminData.claimed=[b];state.claimSearch=' REQ–0002 ';renderClaimedRows()");
  assert.equal(get('claimedCount').textContent,'1 record');
  assert.match(get('claimedTable').innerHTML,/REQ-0002/);
  run("state.search='REQ-0001';state.filter='Claimed';renderStaffRows()");
  assert.equal(get('recordCount').textContent,'0 records');
});

test('approved legacy requests display Processing in registrar rows and filters, without authorizing pickup',()=>{
  const {run,get}=setup();
  run("a.status='Processed';state.filter='Pending';renderStaffRows()");
  assert.equal(get('recordCount').textContent,'1 record');
  run("a.decision_at='2026-11-30T09:00:00+08:00';renderStaffRows()");
  assert.equal(get('recordCount').textContent,'0 records');
  run("state.filter='Processing';renderStaffRows()");
  assert.equal(get('recordCount').textContent,'1 record');
  assert.match(get('staffTable').innerHTML,/Processing/);
  assert.match(run('reviewRequestHtml(a)'),/Schedule document collection/);
  assert.doesNotMatch(run('reviewRequestHtml(a)'),/Mark as Claimed/);
  assert.equal(run("effectiveStatus({...a,status:'Awaiting Approval'})"),'Processing');
  assert.equal(run("effectiveStatus({...a,status:'Ready for Release',approved_at:'2026-11-30T10:00:00+08:00',pickup_at:'2099-01-01T08:00:00+08:00'})"),'Pickup Scheduled');
});

test('older polling response cannot overwrite a newer registrar snapshot',async()=>{
  const {run}=setup();
  run("state.user={role:'Registrar',id:1}; const pendingLoads=[]; api=path=>path==='/api/admin/requests'?new Promise(resolve=>pendingLoads.push(resolve)):Promise.resolve({notifications:[],unread:0});");
  const old=run('loadAdmin()');const recent=run('loadAdmin()');
  run("pendingLoads[1]({requests:[{public_id:'REQ-0001',status:'Processing'}]})");await recent;
  run("pendingLoads[0]({requests:[{public_id:'REQ-0001',status:'Processed'}]})");await old;
  assert.equal(run('state.adminData.requests[0].status'),'Processing');
});


test('process next opens highest-priority review without approval or mutation',async()=>{
 const {run,get}=setup();
 run("state.view='dashboard';state.adminData.next_id='REQ-0001';state.search='other';state.filter='Claimed';state.staffTab='arrival';state.requesterFilter='Alumni';globalThis.calls=[];api=async(path,opts)=>{calls.push([path,opts.method]);return {request_id:'REQ-0001'}};navigateDirect=async view=>{state.view=view;};confirmAction=()=>{throw Error('unexpected confirmation')}");
 await run("executeAction('process-next',{})");
 assert.equal(run('state.view'),'dashboard');assert.equal(run('state.search'),'other');assert.equal(run('state.filter'),'Claimed');assert.equal(run('state.requesterFilter'),'Alumni');assert.equal(run('state.staffTab'),'arrival');
 assert.equal(run('calls.length'),1);assert.equal(run('calls[0][0]'),'/api/admin/process-next');assert.equal(run('a.status'),'Pending');
 assert.equal(get('reviewModal').open,true);assert.match(get('reviewContent').innerHTML,/REQ-0001/);assert.match(get('reviewContent').innerHTML,/Approve request/);assert.match(get('reviewContent').innerHTML,/Decline request/);
 run("state.user={role:'Student',id:2}");await assert.rejects(run("executeAction('process-next',{})"),/Registrar access required/);
});

 test('compact decision design is isolated from scheduling and finalized reviews',()=>{
 const {run}=setup();const html=run('reviewRequestHtml(a)');
 assert.match(html,/review-card-decision/);assert.match(html,/id="reviewDeclineReason"/);assert.match(html,/Approve request/);assert.match(html,/Decline request/);
 assert.doesNotMatch(run('reviewRequestHtml(b)'),/review-card-decision/);
 const scheduling=run("reviewRequestHtml({...a,status:'Processing',decision_at:'2026-12-01'})");
 assert.match(scheduling,/review-card-scheduling/);assert.doesNotMatch(scheduling,/review-card-decision/);assert.match(scheduling,/schedule-confirm/);
 });
