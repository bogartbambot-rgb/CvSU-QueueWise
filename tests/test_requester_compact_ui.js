// node --test tests/test_requester_compact_ui.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/static/js/app.js'),'utf8').replace(/^start\(\);$/m,'');
function setup(){
  const nodes=new Map();
  function get(id){if(!nodes.has(id)){const callbacks={};nodes.set(id,{innerHTML:'',textContent:'',open:false,addEventListener(type,fn){callbacks[type]=fn;},showModal(){this.open=true;},close(){this.open=false;callbacks.close?.();},replaceChildren(){this.innerHTML='';}});}return nodes.get(id);}
  const context=vm.createContext({document:{querySelector:s=>get(s.slice(1)),querySelectorAll:()=>[],getElementById:get,addEventListener(){}},window:{addEventListener(){}}});
  vm.runInContext(source,context);
  const run=s=>vm.runInContext(s,context);
  run(`const pending={public_id:'REQ-0001',documents:['TOR','Certificate of Grades','Good Moral'],purpose:'<script> & purpose',deadline:'2026-12-10',date_reason:'Need for application',submission_date:'2026-11-30',status:'Pending'};
  const pickup={...pending,public_id:'REQ-0002',status:'Missed Pickup',approved_at:'2026-11-30T08:00:00+08:00',pickup_at:'2026-12-01T09:00:00+08:00',pickup_note:'Bring ID'};
  const declined={...pending,public_id:'REQ-0003',status:'Declined',declined_at:'2026-11-30',declined_reason:'Missing form'};
  const cancelled={...pending,public_id:'REQ-0004',status:'Cancelled',cancelled_at:'2026-11-30',cancelled_reason:'Wrong document'};
  const rescheduled={...pickup,public_id:'REQ-0005',status:'Reschedule Requested',reschedule_requested_at:'2026-12-01',reschedule_reason:'Exam schedule'};
  state.user={role:'Student',display_name:'Test Student',student_number:'2026-12345',id:1};state.myRequests=[pending,pickup,declined,cancelled,rescheduled];`);
  return {get,run};
}
test('both roles use compact shared table on dashboard, requests, and filtered lists',()=>{
  const {run}=setup();
  for(const role of ['Student','Alumni']){
    run(`state.user.role='${role}';state.requestMode='mine'`);
    for(const expression of ['requesterDashboard()','publicRequests()','dashboardDetailPage(\'tracked\')']){
      const html=run(expression);
      assert.match(html,/requester-compact-table/);assert.match(html,/\+2 more/);assert.match(html,/data-action="my-request-details"/);assert.doesNotMatch(html,/Need for application|Missing form|Wrong document|Exam schedule|&lt;script&gt;/);
    }
    const html=run('myRequestsTable(state.myRequests)');assert.ok(html.indexOf('REQ-0001')<html.indexOf('REQ-0002'));assert.match(html,/Dec 1, 2026/);assert.equal((html.match(/data-action="open-cancel"/g)||[]).length,1);assert.equal((html.match(/data-action="open-reschedule"/g)||[]).length,1);
  }
});
test('all original secondary information is available in private modal, escaped and cleared on close',async()=>{
  const {run,get}=setup();
  for(const role of ['Student','Alumni']){
    run(`state.user.role='${role}'`);
    for(const [id,values] of [['REQ-0001',['TOR','Certificate of Grades','Good Moral','&lt;script&gt; &amp; purpose','Need for application','Nov 30, 2026','Dec 10, 2026','Pending','To be scheduled by registrar']],['REQ-0002',['Missed Pickup','Bring ID','Dec 1, 2026','5:00 PM']],['REQ-0003',['Decline reason','Missing form']],['REQ-0004',['Cancellation reason','Wrong document']],['REQ-0005',['New pickup date requested','Exam schedule']]]){
      await run(`executeAction('my-request-details',{dataset:{id:'${id}'}})`);
      assert.equal(get('myRequestDetailsModal').open,true);
      const html=get('myRequestDetailsContent').innerHTML;for(const v of [id,...values])assert.ok(html.includes(v),v);assert.doesNotMatch(html,/<script>/);
      run("closeModal('myRequestDetailsModal')");assert.equal(get('myRequestDetailsContent').innerHTML,'');
    }
  }
});
test('only account-owned records can open, with no access to registrar data',async()=>{
  const {run,get}=setup();run("state.adminData={requests:[{public_id:'REQ-9999'}]}");
  await assert.rejects(run("executeAction('my-request-details',{dataset:{id:'REQ-9999'}})"),/Request not found/);
  for(const role of ['Registrar',null]){run(role?`state.user={role:'${role}'}`:'state.user=null');await assert.rejects(run("executeAction('my-request-details',{dataset:{id:'REQ-0001'}})"),/Student\/Alumni login required/);}
  assert.equal(get('myRequestDetailsModal').open,false);
});
test('existing cancel and reschedule dialogs keep their original guards',async()=>{
  const {run,get}=setup();
  await run("executeAction('open-cancel',{dataset:{id:'REQ-0001'}})");assert.equal(get('cancelModal').open,true);assert.equal(get('cancelRequestId').textContent,'REQ-0001');
  await run("executeAction('open-reschedule',{dataset:{id:'REQ-0002'}})");assert.equal(get('rescheduleModal').open,true);assert.equal(get('rescheduleRequestId').textContent,'REQ-0002');
  await assert.rejects(run("executeAction('open-cancel',{dataset:{id:'REQ-0003'}})"),/no longer be cancelled/);
  await assert.rejects(run("executeAction('open-reschedule',{dataset:{id:'REQ-0005'}})"),/Cannot request rescheduling/);
});
