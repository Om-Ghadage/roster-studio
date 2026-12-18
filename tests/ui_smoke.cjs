// Exercise rendering functions without a browser or a running server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {execFileSync} = require('node:child_process');
const fixture = JSON.parse(execFileSync('python', ['-c',
  'import json,roster; m=roster.seed(); a=roster.generate(m,"2027-01"); print(json.dumps({"master":m,"masterRevision":1,"roster":{"month":"2027-01","revision":1,"status":"Draft","assignments":a,"events":[]},"issues":roster.inspect(m,"2027-01",a),"warnings":roster.preference_warnings(m,a)}))'
], {encoding:'utf8', maxBuffer: 8 * 1024 * 1024}));
const elements = new Map();
function element(id){
  if(!elements.has(id))elements.set(id,{innerHTML:'',value:'',textContent:'',open:false,
    showModal(){this.open=true;},close(){this.open=false;},querySelector(){return {};}});
  return elements.get(id);
}
const context = vm.createContext({
  document:{getElementById:element,addEventListener(){}},
  fetch:()=>new Promise(()=>{}), structuredClone, console, Date, Map, Set, Math, fixture
});
vm.runInContext(fs.readFileSync('web/app.js','utf8'),context);
vm.runInContext('state=fixture; month="2027-01"; render();',context);
assert.match(element('content').innerHTML,/Monthly roster/);
assert.match(element('content').innerHTML,/Daily coverage/);
for(const view of ['Company','Pod','Brand','Process','Employee']){
  vm.runInContext('view='+JSON.stringify(view)+'; renderPlanner();',context);
  assert.match(element('content').innerHTML,/Roster explorer/);
  assert.match(element('content').innerHTML,/class="matrix"/);
}
for(const [page,sections] of [['directory',['employees','brands','processes','pods','allocations']],
                              ['rules',['rules','holidays','absences']]]){
  for(const section of sections){
    vm.runInContext('page='+JSON.stringify(page)+'; section='+JSON.stringify(section)+'; renderAdmin(); recordForm();',context);
    assert.match(element('content').innerHTML,/data-record=/);
    assert.match(element('modal-body').innerHTML,/record-form/);
  }
}
vm.runInContext('dayDetails("2027-01-04",{kind:"Brand",id:"b1",label:"Luma Skin"}); editDay("2027-01-04","e1","b1");',context);
assert.match(element('modal-body').innerHTML,/schedule-form/);
console.log('UI rendering smoke checks passed for five roster views and eight directory sections.');
