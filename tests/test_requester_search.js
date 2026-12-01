const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/static/js/app.js'),'utf8').replace(/^start\(\);$/m,'');
function setup(){
  const nodes=new Map(),events={};const get=id=>{if(!nodes.has(id))nodes.set(id,{value:'',innerHTML:'',addEventListener(){}});return nodes.get(id);};
  const document={querySelector:s=>s.startsWith('#')&&!s.includes(',')?get(s.slice(1)):null,querySelectorAll:()=>[],getElementById:get,addEventListener(t,f){(events[t]??=[]).push(f);},activeElement:null};
  const c=vm.createContext({document,window:{addEventListener(){}}});vm.runInContext(source,c);const run=s=>vm.runInContext(s,c);
  run(`state.user={id:1,role:'Student',display_name:'Test Student',student_number:'2026-12345'};state.documents=['TOR','Certificate of Grades','Good Moral'];state.myRequests=[{public_id:'REQ-0003',documents:['TOR','Good Moral'],purpose:'Scholarship application',status:'Pending',deadline:'2026-12-10',submission_date:'2026-11-30'},{public_id:'REQ-0002',documents:['Certificate of Grades'],purpose:'Employment',status:'Claimed',deadline:'2026-12-01',submission_date:'2026-11-29'},{public_id:'REQ-0001',documents:['TOR'],purpose:'Enrollment',status:'Processing',deadline:'2026-12-03',submission_date:'2026-11-28'}];state.adminData={requests:[{public_id:'REQ-9999'}]};`);
  return {run,get,events,document};
}
const ids=(run,scope='main')=>JSON.parse(run(`JSON.stringify(filteredOwnRequests('${scope}').map(r=>r.public_id))`));
test('Student and Alumni search multiple documents, reference, purpose, and combine filters',()=>{const {run}=setup();for(const role of ['Student','Alumni']){run(`state.user.role='${role}'`);assert.deepEqual(ids(run),['REQ-0003','REQ-0002','REQ-0001']);run("ownRequestFilters().query='  good MORAL scholarship  '");assert.deepEqual(ids(run),['REQ-0003']);run("Object.assign(ownRequestFilters(),{query:'REQ-000',status:'Processing',document:'TOR'})");assert.deepEqual(ids(run),['REQ-0001']);run("ownRequestFilters().document='Good Moral'");assert.deepEqual(ids(run),[]);assert.match(run('ownRequestResults()'),/No matching requests/);}});
test('sorting never mutates request collection and dashboard drill-down stays scoped',()=>{const {run}=setup();run("ownRequestFilters().sort='oldest'");assert.deepEqual(ids(run),['REQ-0001','REQ-0002','REQ-0003']);run("ownRequestFilters().sort='deadline'");assert.deepEqual(ids(run),['REQ-0002','REQ-0001','REQ-0003']);assert.equal(run('state.myRequests[0].public_id'),'REQ-0003');assert.deepEqual(ids(run,'completed'),['REQ-0002']);assert.deepEqual(ids(run,'active'),['REQ-0003','REQ-0001']);assert.deepEqual(ids(run,'ready'),[]);});
test('all private request pages contain filter controls; new request form does not',()=>{const {run}=setup();for(const role of ['Student','Alumni']){run(`state.user.role='${role}';state.requestMode='mine'`);for(const expr of ['requesterDashboard()','publicRequests()',"dashboardDetailPage('tracked')","dashboardDetailPage('active')","dashboardDetailPage('completed')","dashboardDetailPage('ready')"]){const html=run(expr);for(const id of ['ownRequestSearch','ownRequestStatus','ownRequestDocument','ownRequestSort','ownRequestResults'])assert.ok(html.includes(`id="${id}"`),id);}run("state.requestMode='new'");assert.doesNotMatch(run('publicRequests()'),/id="ownRequestSearch"/);}});
test('search and dropdown events update results only; clear restores defaults',async()=>{const {run,get,events,document}=setup();const search=get('ownRequestSearch');search.id='ownRequestSearch';search.value='REQ-0002';document.activeElement=search;for(const f of events.input)f({target:search});assert.deepEqual(ids(run),['REQ-0002']);assert.match(get('ownRequestResults').innerHTML,/REQ-0002/);assert.doesNotMatch(get('ownRequestResults').innerHTML,/REQ-0001/);assert.equal(run('workspaceEditing()'),false);const status=get('ownRequestStatus');status.id='ownRequestStatus';status.value='Pending';for(const f of events.change)await f({target:status});assert.deepEqual(ids(run),[]);await run("executeAction('clear-own-filters',{})");assert.equal(search.value,'');assert.equal(status.value,'');assert.equal(get('ownRequestSort').value,'newest');assert.equal(ids(run).length,3);});
test('filter state isolated by account; admin and guests cannot search private rows',()=>{const {run}=setup();run("ownRequestFilters().query='REQ-0001';state.user.id=2;state.myRequests=[]");assert.equal(run('ownRequestFilters().query'),'');assert.deepEqual(ids(run),[]);run("state.user={role:'Registrar',id:1}");assert.deepEqual(ids(run),[]);run('state.user=null');assert.deepEqual(ids(run),[]);});
test('all roles omit internal status options without hiding request records',()=>{
  const {run}=setup();
  run("state.myRequests.push({public_id:'REQ-0004',status:'Ready for Release',documents:['TOR']},{public_id:'REQ-0005',status:'Processed',documents:['TOR']})");
  for(const role of ['Student','Alumni']){
    run(`state.user.role='${role}'`);
    const html=run('ownRequestList()');
    const options=html.match(/<select[^>]*id="ownRequestStatus"[^>]*>(.*?)<\/select>/s)[1];
    assert.doesNotMatch(options,/Ready for Release|Processed/);
    assert.doesNotMatch(options,/Awaiting Approval/);assert.match(options,/Pickup Scheduled/);
    assert.ok(ids(run).includes('REQ-0004'));assert.ok(ids(run).includes('REQ-0005'));
  }
  run("state.user={role:'Registrar',id:1};state.adminData={stats:{pending:0,total:0,heap_valid:true,hash_buckets:0}};state.today='2026-11-30'");
  const options=run('adminRequests()').match(/<select[^>]*id="staffFilter"[^>]*>(.*?)<\/select>/s)[1];
  assert.doesNotMatch(options,/Ready for Release|Processed/);
  assert.doesNotMatch(options,/Awaiting Approval/);assert.match(options,/Pickup Scheduled/);
});

test('both requester roles accept pasted IDs with clipboard formatting and preserve combined filters',()=>{
  const {run,get,events}=setup();
  for(const role of ['Student','Alumni']){
    run(`state.user.role='${role}'`);
    const field=get('ownRequestSearch');field.id='ownRequestSearch';
    for(const pasted of [' REQ-0003 ','\u200bREQ\u20110003\ufeff','REQ – 0003','Request ID: REQ-0003','Reference number: REQ-0003','ＲＥＱ－０００３','\nREQ-0003\t']){
      field.value=pasted;for(const listener of events.input)listener({target:field});
      assert.deepEqual(ids(run),['REQ-0003'],pasted);
      assert.doesNotMatch(get('ownRequestResults').innerHTML,/REQ-0002/);
    }
    run("Object.assign(ownRequestFilters(),{status:'Claimed'})");assert.deepEqual(ids(run),[]);
    run("Object.assign(ownRequestFilters(),{query:' good\u00a0moral scholarship ',status:'Pending',document:'TOR'})");assert.deepEqual(ids(run),['REQ-0003']);
  }
});

test('preparation approval, scheduled pickup, and terminal statuses agree across requester views',()=>{
  const {run}=setup();
  for(const role of ['Student','Alumni']){
    run(`state.user.role='${role}';state.myRequests=[
      {public_id:'REQ-0001',status:'Awaiting Approval',documents:['TOR'],decision_at:'2026-11-30T08:00:00+08:00'},
      {public_id:'REQ-0002',status:'Processed',documents:['TOR']},
      {public_id:'REQ-0003',status:'Ready for Release',documents:['TOR'],approved_at:'2026-11-30T08:00:00+08:00',pickup_at:'2026-12-01T08:00:00+08:00'},
      {public_id:'REQ-0004',status:'Pickup Scheduled',documents:['TOR'],approved_at:'2026-11-30T08:00:00+08:00',pickup_at:'2099-12-01T08:00:00+08:00'},
      {public_id:'REQ-0005',status:'Missed Pickup',documents:['TOR'],approved_at:'2026-11-30T08:00:00+08:00',pickup_at:'2026-12-01T08:00:00+08:00'},
      {public_id:'REQ-0006',status:'Processed',documents:['TOR'],claimed_at:'2026-11-30T09:00:00+08:00'}];`);
    run("ownRequestFilters().status='Processing'");assert.deepEqual(ids(run),['REQ-0001']);
    assert.match(run('ownRequestResults()'),/status-Processing/);
    assert.match(run('myRequestDetails(state.myRequests[0])'),/status-Processing/);
    run("ownRequestFilters().status='Pending'");assert.deepEqual(ids(run),['REQ-0002']);
    run("ownRequestFilters().status='Pickup Scheduled'");assert.deepEqual(ids(run),['REQ-0003','REQ-0004']);
    assert.deepEqual(ids(run,'ready'),['REQ-0003']);
    assert.deepEqual(ids(run,'active'),['REQ-0001','REQ-0002','REQ-0003','REQ-0004','REQ-0005']);
    assert.deepEqual(ids(run,'completed'),['REQ-0006']);
    assert.match(run("dashboardDetailPage('ready')"),/1 request ready for collection/);
    assert.match(run('myRequestDetails(state.myRequests[4])'),/status-Missed-Pickup/);
  }
});

test('late polling responses cannot restore an older requester status or another session',async()=>{
  const {run}=setup();
  for(const role of ['Student','Alumni']){
    run(`state.user.role='${role}';globalThis.pendingOwnLoads=[];api=path=>path==='/api/my/requests'?new Promise(resolve=>pendingOwnLoads.push(resolve)):Promise.resolve({notifications:[]})`);
    const old=run('loadRequester()');const fresh=run('loadRequester()');
    run("pendingOwnLoads[1]({requests:[{public_id:'REQ-0001',status:'Processing'}]})");await fresh;
    run("pendingOwnLoads[0]({requests:[{public_id:'REQ-0001',status:'Awaiting Approval'}]})");await old;
    assert.equal(run('state.myRequests[0].status'),'Processing');
    const previousSession=run('loadRequester()');run('resetActivity();state.myRequests=[]');
    run("pendingOwnLoads[2]({requests:[{public_id:'REQ-0001',status:'Awaiting Approval'}]})");await previousSession;
    assert.equal(run('state.myRequests.length'),0);
  }
});
