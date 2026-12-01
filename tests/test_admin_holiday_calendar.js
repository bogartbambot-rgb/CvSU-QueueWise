const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/static/js/app.js'),'utf8').replace(/^start\(\);$/m,'');
function setup(){
 const nodes=new Map();const get=id=>{if(!nodes.has(id))nodes.set(id,{addEventListener(){},classList:{toggle(){}},focus(){},innerHTML:'',textContent:'',value:'',open:false});return nodes.get(id);};
 const c=vm.createContext({document:{querySelector:s=>get(s.slice(1)),querySelectorAll:()=>[],getElementById:get,addEventListener(){}},window:{addEventListener(){}}});vm.runInContext(source,c);
 const run=s=>vm.runInContext(s,c);run("state.user={role:'Registrar'};state.today='2026-11-30';state.pickupCalendarAnchor=state.today;const r={public_id:'REQ-0001',requester_name:'Sample User',requester_type:'Student',document_type:'TOR',deadline:'2026-11-30',status:'Processing',decision_at:'2026-11-29',priority_score:50};");return {run,get};
}
const tag=(html,day)=>html.match(new RegExp(`<button[^>]*data-pickup-day="${day}"[^>]*>`))?.[0];
test('admin dashboard and review show holiday, with collapsible calendar',()=>{const {run}=setup();assert.match(run('adminHolidayBanner()'),/Holiday today.*Bonifacio Day/);assert.match(run('reviewRequestHtml(r)'),/Bonifacio Day/);assert.match(run('reviewRequestHtml(r)'),/id="pickupCalendarPanel"/);assert.match(run('staffRequestDetails(r)'),/Bonifacio Day/);assert.equal(run('suggestedPickup()'),'2026-12-01T08:00');});
test('pickup calendar marks non-working closures, leaves working holidays selectable',()=>{const {run}=setup();let html=run("pickupCalendarMarkup('2026-12-01T15:00')");assert.match(tag(html,'2026-11-30'),/holiday-regular.*disabled/);run("state.pickupCalendarAnchor='2026-12-01'");html=run('pickupCalendarMarkup()');assert.match(tag(html,'2026-12-08'),/holiday-nonworking.*disabled/);assert.doesNotMatch(tag(html,'2026-12-01'),/disabled/);run("state.pickupCalendarAnchor='2027-02-01'");html=run('pickupCalendarMarkup()');assert.match(tag(html,'2027-02-25'),/holiday-working/);assert.doesNotMatch(tag(html,'2027-02-25'),/disabled/);});
test('manual holiday entry is rejected before API call, ordinary day and time rules remain',async()=>{const {run,get}=setup();get('reviewPickupAt').value='2026-11-30T10:00';run('updatePickupWarning()');assert.match(get('pickupScheduleWarning').textContent,/Bonifacio Day/);await assert.rejects(run("executeAction('schedule-pickup',{dataset:{id:'REQ-0001'}})"),/Bonifacio Day/);run("choosePickupDay('2026-12-01')");assert.equal(get('reviewPickupAt').value,'2026-12-01T10:00');assert.equal(run("registrarPickupValid('2026-12-01T17:00')"),false);assert.equal(run("registrarPickupValid('2026-12-01T16:59')"),true);assert.equal(run("registrarDayOpen('2026-11-30')"),true);});
test('reschedule uses same calendar and holiday safeguards',()=>{const {run}=setup();run("r.approved_at='2026-11-23';r.missed_at='2026-11-24';r.pickup_at='2026-11-24T10:00:00+08:00'");const html=run('reviewRequestHtml(r)');assert.match(html,/Reschedule document collection/);assert.match(html,/id="pickupCalendarPanel"/);assert.match(html,/Confirm new pickup schedule/);});

test('compact holiday card and next-request panel precede transactions; refresh remains centered and five-second',()=>{
 const {run}=setup();run("state.adminData={stats:{pending:1,total:1},requests:[],next_id:'REQ-0001'}");
 const html=run('adminDashboard()');assert.ok(html.indexOf('admin-queue-panel')<html.indexOf('admin-holiday-side'));assert.ok(html.indexOf('admin-holiday-side')<html.indexOf('Student and alumni transactions'));
 assert.match(run('autoRefreshBadge()'),/aria-label="Automatic refresh every 5 seconds"/);
 const css=fs.readFileSync(path.join(__dirname,'../app/static/css/ui-overhaul.css'),'utf8');assert.match(css,/transform-box:view-box;transform-origin:50% 50%/);assert.match(source,/setInterval\(autoRefreshWorkspace,5000\)/);
});

test('scheduling review keeps calendar, holiday legend and confirmation together in the wide layout',()=>{
 const {run}=setup();const html=run('reviewRequestHtml(r)');
 assert.match(html,/review-card-scheduling/);
 assert.match(html,/class="pickup-calendar-main"[\s\S]*class="pickup-calendar-side"[\s\S]*Philippine holidays/);
 assert.ok(html.indexOf('id="reviewPickupTime"')<html.indexOf('SELECTED SCHEDULE'));
 assert.ok(html.indexOf('id="pickupCalendarContent"')<html.indexOf('class="schedule-confirm"'));
 assert.match(html,/id="reviewPickupTime"[^>]*value="08:00"/);
 const css=fs.readFileSync(path.join(__dirname,'../app/static/css/ui-overhaul.css'),'utf8');
 assert.match(css,/#pickupCalendarContent\{width:100%;max-width:none;/);
 assert.match(css,/\.schedule-calendar-column\{grid-column:2;grid-row:1\/3;/);
});
