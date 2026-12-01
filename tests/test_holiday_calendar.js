// node --test tests/test_holiday_calendar.js
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/static/js/app.js'),'utf8').replace(/^start\(\);$/m,'');
function setup(){
  const nodes=new Map();
  const get=id=>{if(!nodes.has(id))nodes.set(id,{addEventListener(){},classList:{toggle(){}},setAttribute(){},innerHTML:'',textContent:'',hidden:true});return nodes.get(id);};
  const c=vm.createContext({document:{querySelector:s=>get(s.slice(1)),querySelectorAll:()=>[],getElementById:get,addEventListener(){}},window:{addEventListener(){}}});
  vm.runInContext(source,c);
  const run=s=>vm.runInContext(s,c);
  run(`state.today='2026-11-30';state.calendarAnchor=state.today;state.selectedCalendarDay=state.today;state.pickerOpen=true;const feedback=[];notify=(...args)=>feedback.push(args);`);
  return {get,run};
}
const dayButton=(html,day)=>html.match(new RegExp(`<button[^>]*data-needed-day="${day}"[^>]*>`))?.[0];
test('Bonifacio Day is named, classified and marked in both roles without changing weekday selection',()=>{
  const {run}=setup();
  for(const role of ['Student','Alumni']){
    run(`state.user={role:'${role}'}`);
    const html=run('dateNeededWidget()');
    assert.match(html,/Bonifacio Day/);assert.match(html,/Regular holiday/);
    const tag=dayButton(html,'2026-11-30');assert.match(tag,/has-holiday holiday-regular/);assert.match(tag,/Bonifacio Day/);assert.doesNotMatch(tag,/ disabled/);
    assert.equal(run("registrarDayOpen('2026-11-30')"),true);
  }
});
test('December holidays remain visible even on closed weekdays; ordinary days retain normal availability',()=>{
  const {run}=setup();run("state.calendarAnchor='2026-12-01'");const html=run('pickerMonthMarkup()');
  assert.match(html,/Feast of the Immaculate Conception/);assert.match(html,/Christmas Eve/);assert.match(html,/Rizal Day/);
  assert.match(dayButton(html,'2026-12-25'),/has-holiday holiday-regular/);assert.match(dayButton(html,'2026-12-25'),/ disabled/);
  assert.match(dayButton(html,'2026-12-08'),/holiday-nonworking/);assert.doesNotMatch(dayButton(html,'2026-12-08'),/ disabled/);
  assert.doesNotMatch(dayButton(html,'2026-12-01'),/has-holiday| disabled/);
});
test('future proclamations are not guessed; special working holidays remain distinct',()=>{
  const {run}=setup();run("state.calendarAnchor='2027-02-01'");const html=run('pickerMonthMarkup()');
  assert.match(html,/Chinese New Year/);assert.match(html,/EDSA People Power Anniversary/);assert.match(dayButton(html,'2027-02-25'),/holiday-working/);assert.match(html,/Eid dates are pending/);
  run("state.calendarAnchor='2028-11-01'");assert.match(run('pickerMonthMarkup()'),/Official holiday list is not included for this year yet/);
  assert.equal(run("holidayFor('2028-11-30')"),null);
  assert.equal(run("holidayFor('2026-03-20').name"),"Eid'l Fitr");assert.equal(run("holidayFor('2026-05-27').name"),"Eid'l Adha");
});
test('selected holiday reminder is persistent and clears when an ordinary date is chosen',()=>{
  const {run,get}=setup();run('applyNeededDate()');assert.equal(get('dateNeededValue').value,'2026-11-30');assert.equal(get('selectedHolidayNote').hidden,false);assert.match(get('selectedHolidayNote').textContent,/Bonifacio Day/);assert.match(get('selectedHolidayNote').textContent,/actual collection availability may differ/);assert.equal(run('feedback.length'),0);
  run("state.pickerOpen=true;chooseNeededDate('2026-12-01');applyNeededDate()");assert.equal(get('dateNeededValue').value,'2026-12-01');assert.equal(get('selectedHolidayNote').hidden,true);assert.equal(get('selectedHolidayNote').textContent,'');
  run("chooseNeededDate('2026-12-25')");assert.equal(run('state.selectedCalendarDay'),'2026-12-01');assert.match(get('neededDateError').textContent,/closed Friday/);assert.equal(run('feedback.length'),0);
});

test('both requester roles render adjacent calendar and holiday panels with a centered reminder',()=>{
 const {run}=setup();run("state.calendarAnchor='2026-12-01'");
 for(const role of ['Student','Alumni']){
  run(`state.user={role:'${role}'}`);const html=run('dateNeededWidget()');
  assert.match(html,/class="needed-calendar-layout"[\s\S]*class="needed-calendar-main"[\s\S]*class="needed-calendar-side"[\s\S]*Philippine holidays/);
  assert.match(html,/class="registrar-hours-note needed-calendar-reminder"/);
  assert.match(html,/data-action="apply-needed-date"/);
 }
});
