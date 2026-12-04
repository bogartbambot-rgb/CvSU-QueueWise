const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../app/static/js/app.js'),'utf8').replace(/^start\(\);$/m,'');
test('single header logout for Registrar, Student and Alumni; guest sign-in restored',()=>{
  const nodes=new Map();
  const get=id=>{if(!nodes.has(id)){const classes=new Set();nodes.set(id,{dataset:{},classList:{toggle(k,v){v?classes.add(k):classes.delete(k)},contains:k=>classes.has(k),remove:k=>classes.delete(k)},setAttribute(){},addEventListener(){}});}return nodes.get(id);};
  const context=vm.createContext({document:{querySelector:s=>get(s.slice(1)),querySelectorAll:()=>[],getElementById:get,addEventListener(){},body:{dataset:{}},documentElement:{dataset:{}}},window:{addEventListener(){},navigator:{}}});
  vm.runInContext(source,context);
  vm.runInContext('applyThemeDom=()=>{};updateTopAvatar=()=>{};updateInstallUI=()=>{};',context);
  for(const role of ['Registrar','Student','Alumni']){
    vm.runInContext(`state.user={id:1,role:'${role}',display_name:'Test'};state.view='profile';updateChrome()`,context);
    assert.equal(get('sidebarAuthButton').classList.contains('hidden'),true);
    assert.equal(get('sidebarAuthButton').dataset.action,'login');
    assert.equal(get('headerAuthButton').dataset.action,'logout');
    assert.equal(get('headerAuthText').textContent,'Log out');
    assert.doesNotMatch(vm.runInContext('profilePage()',context),/data-action="logout"/);
  }
  vm.runInContext('state.user=null;updateChrome()',context);
  assert.equal(get('sidebarAuthButton').classList.contains('hidden'),false);
  assert.equal(get('headerAuthButton').dataset.action,'login');
});
