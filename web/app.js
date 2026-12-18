const icons = {
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M7 14h3m4 0h3m-10 4h3"/>',
  people:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1"/>',
  layers:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 5 9 5 9-5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  alert:'<path d="m12 3 10 18H2L12 3Zm0 6v5m0 3v1"/>',
  building:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 7h2m4 0h2m-8 4h2m4 0h2m-5 10v-5h2v5"/>',
  sliders:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="currentColor"/><circle cx="15" cy="17" r="3" fill="currentColor"/>',
  list:'<path d="M8 6h13M8 12h13M8 18h13M3 6h1m-1 6h1m-1 6h1"/>',
  refresh:'<path d="M20 8a8 8 0 0 0-14-2L3 9m0-5v5h5m-4 7a8 8 0 0 0 14 2l3-3m0 5v-5h-5"/>',
  plus:'<path d="M12 4v16M4 12h16"/>',
  download:'<path d="M12 3v12m-5-5 5 5 5-5M4 17v4h16v-4"/>'
};
const ico = n => '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(icons[n]||'')+'</svg>';
const esc = v => String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $ = id => document.getElementById(id);
const week = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const today = new Date();
const next = new Date(today.getFullYear(),today.getMonth()+1,1);
const monthString = d => d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
let month = monthString(next), state = null, page = 'planner', view = 'Brand', section = 'employees', filter = '', search = '', busy = false;
const nav = [['planner','Roster planner','calendar'],['directory','Directory','people'],['rules','Calendar & rules','sliders'],['activity','Activity log','list']];
const directory = ['employees','brands','processes','pods','allocations'];
let lookup = {}, dayCache = new Map(), demandCache = new Map(), countCache = new Map(), allocationCache = new Map();
const calendar = ['rules','holidays','absences'];
const titles = {employees:'Employees',brands:'Brands',processes:'Processes',pods:'Pods',allocations:'Allocations',rules:'Coverage rules',holidays:'Public holidays',absences:'Leave & comp-offs'};
const m = () => state.master;
const roster = () => state.roster;
const find = (type,id) => lookup[type]?.get(id);
const name = (type,id) => find(type,id)?.name || '—';
const initials = s => s.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase();
const dateObj = d => new Date(d+'T12:00:00');
const weekday = d => (dateObj(d).getDay()+6)%7;
const dates = () => Array.from({length:new Date(Number(month.slice(0,4)),Number(month.slice(5,7)),0).getDate()},(_,i)=>month+'-'+String(i+1).padStart(2,'0'));
const shortDate = d => dateObj(d).toLocaleDateString('en-GB',{day:'numeric',month:'short'});
const holiday = d => m().holidays.find(x=>x.date===d);
const absence = (e,d) => m().absences.find(x=>x.employee===e&&x.date===d);
const off = (e,d) => absence(e,d)?.type || (find('employees',e)?.weeklyOff.includes(weekday(d))?'Weekly off':'');
const dayLabel = d => holiday(d)?.name || (weekday(d)>4?'Weekend':'Working day');
const rowsDay = d => dayCache.get(d)||[];
const allocation = (e,b) => allocationCache.get(e+'|'+b);
const covers = (a,p) => allocation(a.employee,a.brand)?.processes.includes(p);
const demand = d => {
  if(!demandCache.has(d))demandCache.set(d,m().rules.filter(r=>{
    const b=find('brands',r.brand);
    return b && b.weekdays.includes(weekday(d)) && r.weekdays.includes(weekday(d)) && !(holiday(d)&&(b.holidayClosed||r.holidayClosed));
  }));
  return demandCache.get(d);
};
const countRule = (r,d) => {
  const key=r.id+'|'+d;
  if(!countCache.has(key))countCache.set(key,rowsDay(d).filter(a=>a.brand===r.brand && covers(a,r.process) && !off(a.employee,d)).length);
  return countCache.get(key);
};
function rebuild(){
  lookup=Object.fromEntries(Object.entries(m()).map(([k,rows])=>[k,new Map(rows.map(r=>[r.id,r]))]));
  allocationCache=new Map(m().allocations.map(a=>[a.employee+'|'+a.brand,a]));
  dayCache=new Map();demandCache=new Map();countCache=new Map();
  for(const a of roster().assignments){
    if(!a.brand)continue;
    if(!dayCache.has(a.day))dayCache.set(a.day,[]);
    dayCache.get(a.day).push(a);
  }
}
const gaps = d => state.issues.filter(i=>i.day===d);
const badge = (s,kind='') => '<span class="badge '+kind+'">'+esc(s)+'</span>';
const btn = (label,action,icon='',cls='') => '<button class="btn '+cls+'" data-action="'+action+'">'+(icon?ico(icon):'')+esc(label)+'</button>';
function toast(message){$('toast').textContent=message;$('toast').style.display='block';clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').style.display='none',3500);}
async function load(){
  try {const r=await fetch('/api/state?month='+encodeURIComponent(month)); const data=await r.json(); if(!r.ok)throw Error(data.error);state=data;render();}
  catch(e){$('content').innerHTML='<div class="panel empty">'+esc(e.message)+' '+btn('Retry','reload')+'</div>';}
}
async function post(path,extra={}){
  if(busy)return false;
  busy=true;
  try{
    const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({month,revision:roster().revision,masterRevision:state.masterRevision,...extra})});
    const data=await r.json();if(!r.ok)throw Error(data.error||'Operation failed.');
    state=data;render();return true;
  }catch(e){toast(e.message);if($('form-error'))$('form-error').textContent=e.message;return false;}
  finally{busy=false;}
}
function render(){
  $('navigation').innerHTML=nav.map(([id,label,icon])=>'<button class="nav-item '+(page===id?'active':'')+'" data-nav="'+id+'">'+ico(icon)+esc(label)+'</button>').join('');
  $('breadcrumb').innerHTML='Workspace <span> / </span> '+esc(nav.find(n=>n[0]===page)[1]);
  if(!state)return;
  rebuild();
  if(page==='planner')renderPlanner();
  else if(page==='directory'||page==='rules')renderAdmin();
  else renderActivity();
}
function heading(eyebrow,title,description,actions=''){
  return '<div class="heading"><div><div class="eyebrow">'+esc(eyebrow)+'</div><h1>'+esc(title)+'</h1><p class="sub">'+esc(description)+'</p></div><div class="actions">'+actions+'</div></div>';
}
function metric(label,value,note,icon){
  return '<div class="metric"><div class="metric-top">'+esc(label)+'<span class="metric-icon">'+ico(icon)+'</span></div><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></div>';
}
function renderPlanner(){
  const ds=dates(), issues=state.issues, total=ds.reduce((n,d)=>n+demand(d).reduce((s,r)=>s+r.minimum,0),0);
  const filled=ds.reduce((n,d)=>n+demand(d).reduce((s,r)=>s+Math.min(r.minimum,countRule(r,d)),0),0);
  const pct=total?Math.round(100*filled/total):100;
  const active=new Set(roster().assignments.filter(a=>a.brand).map(a=>a.employee)).size;
  const brands=new Set(roster().assignments.filter(a=>a.brand).map(a=>a.brand)).size;
  const actions='<input class="month-input" aria-label="Roster month" type="month" id="month" value="'+esc(month)+'">'+btn('CSV','export','download')+btn('Repair roster','repair','refresh')+
    btn(roster().status==='Published'?'Published':'Publish','publish','check','primary');
  let html=heading('Planning workspace','Monthly roster','Plan coverage, review staffing and manage the monthly schedule.',actions);
  html+='<div class="metrics">'+metric('Coverage',pct+'%',filled+' of '+total+' required slots','check')+
    metric('Scheduled people',active,m().employees.length+' employees in directory','people')+
    metric('Active brands',brands,m().brands.length+' brands in workspace','building')+
    metric('Open issues',issues.length,issues.length?'Review before publishing':'All mandatory rules satisfied','alert')+'</div>';
  html+='<section class="panel"><div class="panel-head"><div><h2>Daily coverage</h2><p>Required process coverage across the month</p></div><div class="legend"><span><i class="dot"></i>Covered</span><span><i class="dot amber"></i>Needs attention</span></div></div><div class="chart">';
  for(const d of ds){
    const req=demand(d).reduce((s,r)=>s+r.minimum,0), actual=demand(d).reduce((s,r)=>s+Math.min(r.minimum,countRule(r,d)),0);
    const ratio=req?actual/req:1;
    html+='<div class="barcol" title="'+esc(shortDate(d)+' · '+actual+'/'+req+' covered')+'"><div class="bar '+(ratio<1?'gap':weekday(d)>4?'weekend':'')+'" style="height:'+Math.max(7,ratio*52)+'px"></div><small>'+Number(d.slice(-2))+'</small></div>';
  }
  html+='</div></section>';
  html+='<section class="panel"><div class="panel-head"><div><h2>Roster explorer</h2><p>Select a day cell to inspect staffing and make changes.</p></div>'+badge(roster().status,roster().status==='Draft'?'warn':'')+'</div>';
  html+='<div class="tabs">'+['Company','Pod','Brand','Process','Employee'].map(v=>'<button class="tab '+(view===v?'active':'')+'" data-view="'+v+'">'+v+'</button>').join('')+'</div>';
  html+='<div class="toolbar"><input class="field" id="search" placeholder="Filter rows…" value="'+esc(search)+'"><span class="muted">'+esc(view)+' view</span></div>';
  html+=matrix(ds)+'</section>';
  html+='<section class="panel"><div class="panel-head"><div><h2>Validation queue</h2><p>Mandatory constraints are checked after every change.</p></div>'+badge(issues.length?issues.length+' issues':'Clear',issues.length?'warn':'')+'</div>';
  html+=issues.length?'<div class="issue-list">'+issues.slice(0,30).map(i=>'<div class="issue"><b>'+esc(shortDate(i.day))+' · '+esc(i.brand?name('brands',i.brand):name('employees',i.employee))+'</b> — '+esc(i.process?name('processes',i.process)+' · ':'')+esc(i.message)+' <button class="btn" data-day="'+esc(i.day)+'">Inspect day</button></div>').join('')+'</div>':'<div class="empty">No mandatory issues found. This roster is ready to publish.</div>';
  html+='</section>';
  const warnings=state.warnings||[];
  html+='<section class="panel"><div class="panel-head"><div><h2>Preference trade-offs</h2><p>Soft preferences are considered during planning and do not block publishing.</p></div>'+badge(warnings.length+' preferences',warnings.length?'warn':'')+'</div>';
  html+=warnings.length?'<details><summary class="table-foot">Review preference exceptions</summary><div class="issue-list">'+warnings.map(w=>'<div class="issue"><b>'+esc(shortDate(w.day))+' · '+esc(name('employees',w.employee))+'</b> — '+esc(w.message)+'</div>').join('')+'</div></details>':'<div class="empty">No preference exceptions.</div>';
  html+='</section>';$('content').innerHTML=html;
}
function matrix(ds){
  let rows=[];
  if(view==='Company') rows=[{id:'all',label:'Entire company',sub:m().employees.length+' employees',kind:'Company'}];
  if(view==='Pod') rows=m().pods.map(p=>({id:p.id,label:p.name,sub:p.lead?'Lead · '+name('employees',p.lead):'No pod lead assigned',kind:'Pod'}));
  if(view==='Brand') rows=m().brands.map(b=>({id:b.id,label:b.name,sub:name('pods',b.pod),kind:'Brand'}));
  if(view==='Process') rows=m().rules.map(r=>({id:r.id,brand:r.brand,process:r.process,label:name('processes',r.process),sub:name('brands',r.brand),kind:'Process'}));
  if(view==='Employee') rows=m().employees.map(e=>({id:e.id,label:e.name,sub:name('pods',e.pod),kind:'Employee'}));
  rows=rows.filter(r=>(r.label+' '+r.sub).toLowerCase().includes(search.toLowerCase()));
  let html='<div class="table-scroll"><table class="matrix"><thead><tr><th>'+esc(view)+'</th>'+ds.map(d=>'<th class="'+(weekday(d)>4?'weekend':'')+'">'+d.slice(-2)+'<br><span class="muted">'+week[weekday(d)]+'</span></th>').join('')+'</tr></thead><tbody>';
  for(const r of rows){
    html+='<tr><td><span class="row-name">'+esc(r.label)+'</span><span class="row-sub">'+esc(r.sub)+'</span></td>';
    for(const d of ds){
      const all=rowsDay(d), rules=demand(d);
      let assigned=[], required=0, actual=0, label='', cls='off';
      if(view==='Employee'){
        const a=all.find(x=>x.employee===r.id);
        label=a?initials(name('brands',a.brand)):absence(r.id,d)?.type==='Comp-off'?'CO':absence(r.id,d)?'LV':off(r.id,d)?'OFF':holiday(d)?'HOL':weekday(d)>4?'WKND':'RES';
        cls=a?'work':absence(r.id,d)?'gap':'off';
      } else{
        const match = rule => view==='Company'||(view==='Pod'&&find('brands',rule.brand)?.pod===r.id)||(view==='Brand'&&rule.brand===r.id)||(view==='Process'&&rule.brand===r.brand&&rule.process===r.process);
        const rr=rules.filter(match);
        required=rr.reduce((n,x)=>n+x.minimum,0);
        actual=rr.reduce((n,x)=>n+Math.min(x.minimum,countRule(x,d)),0);
        assigned=all.filter(a=>rr.some(x=>x.brand===a.brand&&covers(a,x.process)));
        if(required){cls=actual<required?'gap':'';label=view==='Brand'?(assigned.length===1?initials(name('employees',assigned[0].employee)):assigned.length+' ppl'):actual+'/'+required;}
        else label='—';
      }
      const locked=view==='Employee'&&all.some(a=>a.employee===r.id&&a.locked);
      html+='<td><button class="cell '+cls+(locked?' locked':'')+'" data-cell="'+esc(JSON.stringify({...r,day:d}))+'" title="'+esc(r.label+' · '+shortDate(d))+'">'+esc(label)+'</button></td>';
    }
    html+='</tr>';
  }
  return html+'</tbody></table></div><div class="table-foot"><span>'+rows.length+' rows · Scroll horizontally for the full month</span><span>Green = covered · Amber = gap</span></div>';
}

function modal(title,body){
  $('modal-body').innerHTML='<div class="modal-head"><h2>'+esc(title)+'</h2><button class="close" data-action="close" aria-label="Close">×</button></div><div class="modal-content">'+body+'<div id="form-error" class="error" role="alert"></div></div>';
  if(!$('modal').open)$('modal').showModal();
}
function closeModal(){if($('modal').open)$('modal').close();}
function dayDetails(d,scope={}){
  let rules=demand(d), assignments=rowsDay(d);
  if(scope.kind==='Brand'){rules=rules.filter(r=>r.brand===scope.id);assignments=assignments.filter(a=>a.brand===scope.id);}
  if(scope.kind==='Pod'){rules=rules.filter(r=>find('brands',r.brand)?.pod===scope.id);assignments=assignments.filter(a=>find('brands',a.brand)?.pod===scope.id);}
  if(scope.kind==='Process'){rules=rules.filter(r=>r.brand===scope.brand&&r.process===scope.process);assignments=assignments.filter(a=>a.brand===scope.brand&&covers(a,scope.process));}
  const title=(scope.label?scope.label+' · ':'')+shortDate(d);
  let body='<p class="sub">Coverage and assignments for '+esc(d)+' · '+esc(dayLabel(d))+'</p>';
  if(holiday(d))body+='<p>'+badge(holiday(d).name,'warn')+'</p>';
  body+='<h3>Required coverage</h3>';
  body+=rules.length?rules.map(r=>'<div class="log-row"><span>'+esc(name('brands',r.brand))+' · '+esc(name('processes',r.process))+'</span>'+badge(countRule(r,d)+' / '+r.minimum,countRule(r,d)<r.minimum?'warn':'')+'</div>').join(''):'<p class="muted">No process is required on this day.</p>';
  for(const r of rules.filter(r=>countRule(r,d)<r.minimum)){
    const candidates=m().allocations.filter(a=>a.brand===r.brand&&a.processes.includes(r.process)&&!off(a.employee,d)&&!rowsDay(d).some(x=>x.employee===a.employee));
    body+='<div class="issue"><b>Relief options · '+esc(name('brands',r.brand))+'</b><br>'+(candidates.length?candidates.map(a=>'<button class="btn" data-edit-day="'+esc(d)+'" data-employee="'+esc(a.employee)+'" data-brand="'+esc(r.brand)+'">'+esc(name('employees',a.employee))+'</button>').join(' '):'No available unassigned eligible employee. Review allocations or leave.')+'</div>';
  }
  body+='<h3>Scheduled employees</h3>';
  body+=assignments.length?assignments.map(a=>'<div class="log-row"><span>'+esc(name('employees',a.employee))+' · '+esc(name('brands',a.brand))+'</span><button class="btn" data-edit-day="'+esc(d)+'" data-employee="'+esc(a.employee)+'">Edit</button></div>').join(''):'<p class="muted">No assignments in this view.</p>';
  body+='<div class="modal-actions"><button class="btn primary" data-add-day="'+esc(d)+'" data-brand="'+esc(scope.kind==='Brand'?scope.id:scope.brand||'')+'">Assign employee</button></div>';
  modal(title,body);
}
function editDay(d,e='',b=''){
  const employees=m().employees;
  const current=roster().assignments.find(a=>a.day===d&&a.employee===e);
  const selected=b||current?.brand||'';
  const employeeOptions=employees.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===e?'selected':'')+'>'+esc(x.name)+(off(x.id,d)?' · '+esc(off(x.id,d)):'')+'</option>').join('');
  modal('Edit daily assignment','<form id="schedule-form" class="form-grid"><p class="sub">'+esc(shortDate(d))+' · Changes are validated immediately.</p><label>Employee<select name="employee" id="edit-employee" required><option value="">Select employee</option>'+employeeOptions+'</select></label><label>Brand / day status<select name="brand" id="edit-brand"></select></label><div id="edit-note" class="muted"></div><button type="button" class="btn" id="record-leave">Record leave for this day</button><div class="modal-actions"><button type="button" class="btn" data-action="unlock">Release lock</button><button class="btn primary" type="submit">Save assignment</button></div></form>');
  const update=preferred=>{
    const emp=$('edit-employee').value;
    const options=m().allocations.filter(a=>a.employee===emp);
    $('edit-brand').innerHTML='<option value="">Off / unassigned (lock)</option>'+options.map(a=>'<option value="'+esc(a.brand)+'" '+(a.brand===preferred?'selected':'')+'>'+esc(name('brands',a.brand))+' · '+esc(a.processes.map(p=>name('processes',p)).join(', '))+'</option>').join('');
    const assigned=roster().assignments.find(a=>a.day===d&&a.employee===emp);
    $('edit-note').textContent=off(emp,d)?'Unavailable: '+off(emp,d)+'. Assigning will create a validation issue.':assigned?.brand?'Current assignment · '+name('brands',assigned.brand):'No current assignment.';
  };
  update(selected);
  $('edit-employee').onchange=()=>update(roster().assignments.find(a=>a.day===d&&a.employee===$('edit-employee').value)?.brand||b);
  $('record-leave').onclick=async()=>{
    const emp=$('edit-employee').value;
    if(!emp){$('form-error').textContent='Select an employee first.';return;}
    if(absence(emp,d)){$('form-error').textContent='An absence already exists for this date.';return;}
    const next=structuredClone(m());
    next.absences.push({id:'leave-'+Date.now(),employee:emp,date:d,type:'Leave'});
    if(await post('master',{master:next})){closeModal();toast('Leave recorded. Review validation or repair the roster.');}
  };
  $('schedule-form').onsubmit=async ev=>{
    ev.preventDefault();const f=new FormData(ev.target);
    if(await post('edit',{day:d,employee:f.get('employee'),brand:f.get('brand')||null})){closeModal();toast('Assignment saved and validated.');}
  };
  $('modal-body').querySelector('[data-action="unlock"]').onclick=async()=>{
    const emp=$('edit-employee').value;
    if(!emp){$('form-error').textContent='Select an employee first.';return;}
    if(await post('edit',{day:d,employee:emp,unlock:true})){closeModal();toast('Manual lock released.');}
  };
}
const schemas={
  employees:[['name','Name','text'],['pod','Pod','pods'],['weeklyOff','Weekly offs','week'],['preferredOff','Preferred offs','week']],
  brands:[['name','Brand name','text'],['pod','Owning pod','pods'],['weekdays','Operating days','week'],['holidayClosed','Closed on public holidays','bool']],
  processes:[['name','Process name','text']],
  pods:[['name','Pod name','text'],['lead','Pod lead','lead']],
  allocations:[['employee','Employee','employees'],['brand','Brand','brands'],['processes','Eligible processes','multi-process'],['kind','Allocation type','kind']],
  rules:[['brand','Brand','brands'],['process','Process','processes'],['weekdays','Required days','week'],['holidayClosed','Closed on public holidays','bool'],['minimum','Minimum staff','number']],
  holidays:[['name','Holiday name','text'],['date','Date','date']],
  absences:[['employee','Employee','employees'],['date','Date','date'],['type','Absence type','absence']]
};
function formatField(type,value){
  if(type==='week')return (value||[]).map(i=>week[i]).join(', ')||'None';
  if(type==='bool')return value?'Yes':'No';
  if(type==='lead')return value?name('employees',value):'Unassigned';
  if(type==='multi-process')return (value||[]).map(x=>name('processes',x)).join(', ');
  if(directory.includes(type))return name(type,value);
  return String(value??'—');
}
function renderAdmin(){
  const sections=page==='directory'?directory:calendar;
  if(!sections.includes(section))section=sections[0];
  const schema=schemas[section], q=search.toLowerCase();
  const rows=m()[section].filter(r=>schema.map(([k,,t])=>formatField(t,r[k])).join(' ').toLowerCase().includes(q));
  let html=heading(page==='directory'?'Workspace data':'Scheduling configuration',page==='directory'?'Team directory':'Calendar & rules',
    page==='directory'?'Manage people, brands and resource allocations.':'Configure operating coverage, holidays and employee availability.',btn('Add record','add','plus','primary'));
  html+='<section class="panel"><div class="tabs" style="padding-top:16px">'+sections.map(s=>'<button class="tab '+(section===s?'active':'')+'" data-section="'+s+'">'+esc(titles[s])+'</button>').join('')+'</div>';
  html+='<div class="toolbar"><input class="field" id="search" placeholder="Search records…" value="'+esc(search)+'"><span class="muted">'+rows.length+' records</span></div>';
  html+='<div class="table-scroll"><table class="data-table"><thead><tr>'+schema.map(([,l])=>'<th>'+esc(l)+'</th>').join('')+'<th>Actions</th></tr></thead><tbody>';
  for(const r of rows)html+='<tr>'+schema.map(([k,,t])=>'<td>'+esc(formatField(t,r[k]))+'</td>').join('')+'<td><button class="btn" data-record="'+esc(r.id)+'">Edit</button></td></tr>';
  html+='</tbody></table></div>'+(rows.length?'':'<div class="empty">No records found.</div>')+'</section>';
  html+='<p class="sub">Directory changes revalidate existing rosters. Use Repair roster in the planner to apply updated availability and rules.</p>';
  $('content').innerHTML=html;
}
function recordForm(id=''){
  const type=section, row=find(type,id)||{}, schema=schemas[type];
  function field(k,l,t){
    const v=row[k];
    let input='';
    if(t==='week'||t==='multi-process'){
      const options=t==='week'?week.map((n,i)=>[i,n]):m().processes.map(x=>[x.id,x.name]);
      input='<div class="checkset">'+options.map(([val,n])=>'<label><input type="checkbox" name="'+k+'" value="'+esc(val)+'" '+((v||[]).includes(val)?'checked':'')+'>'+esc(n)+'</label>').join('')+'</div>';
    } else if(t==='bool'){
      input='<select name="'+k+'"><option value="false" '+(!v?'selected':'')+'>No</option><option value="true" '+(v?'selected':'')+'>Yes</option></select>';
    } else if(['kind','absence','lead',...directory].includes(t)){
      const options=t==='kind'?['Primary','Relief'].map(x=>[x,x]):t==='absence'?['Leave','Comp-off','Unavailable'].map(x=>[x,x]):t==='lead'?m().employees.map(x=>[x.id,x.name]):m()[t].map(x=>[x.id,x.name]);
      input='<select name="'+k+'" '+(t==='lead'?'':'required')+'>'+(t==='lead'?'<option value="">Unassigned</option>':'<option value="">Select…</option>')+options.map(([val,n])=>'<option value="'+esc(val)+'" '+(v===val?'selected':'')+'>'+esc(n)+'</option>').join('')+'</select>';
    }else{
      input='<input class="field" name="'+k+'" type="'+(t==='text'?'text':t)+'" value="'+esc(v??(t==='number'?1:''))+'" '+(t==='number'?'min="1" max="100"':'')+' required>';
    }
    return '<label>'+esc(l)+input+'</label>';
  }
  modal((id?'Edit ':'Add ')+titles[type].toLowerCase(),'<form id="record-form" class="form-grid">'+schema.map(x=>field(...x)).join('')+
    '<div class="modal-actions">'+(id?'<button type="button" class="btn danger" data-delete="yes">Delete</button>':'')+'<button class="btn primary" type="submit">Save record</button></div></form>');
  const save=async(remove=false)=>{
    const next=structuredClone(m()), form=new FormData($('record-form'));
    const record={id:id||type+'-'+Date.now()+'-'+Math.random().toString(36).slice(2,7)};
    for(const [k,,t] of schema){
      const v=form.get(k);
      record[k]=t==='week'?form.getAll(k).map(Number):t==='multi-process'?form.getAll(k):t==='bool'?v==='true':t==='number'?Number(v):t==='lead'?(v||null):v;
    }
    if(remove)next[type]=next[type].filter(x=>x.id!==id);
    else if(id)next[type]=next[type].map(x=>x.id===id?record:x);
    else next[type].push(record);
    if(await post('master',{master:next})){closeModal();toast(remove?'Record deleted.':'Record saved.');}
  };
  $('record-form').onsubmit=ev=>{ev.preventDefault();save();};
  const del=$('modal-body').querySelector('[data-delete]');
  if(del)del.onclick=()=>{if(confirm('Delete this record? Referenced records must be removed first.'))save(true);};
}
function renderActivity(){
  $('content').innerHTML=heading('Roster history','Activity log','Recent changes for the selected monthly roster.',
    '<input class="month-input" type="month" id="month" value="'+esc(month)+'">')+
    '<section class="panel"><div class="panel-head"><div><h2>Monthly activity</h2><p>Most recent events first</p></div></div>'+
    [...roster().events].reverse().map(e=>'<div class="log-row"><b>'+esc(e.message)+'</b><span class="muted">'+esc(new Date(e.at).toLocaleString())+'</span></div>').join('')+'</section>';
}
function exportCSV(){
  const rows=[['Date','Employee','Brand','Processes','Manual lock']];
  for(const a of [...roster().assignments].sort((x,y)=>x.day.localeCompare(y.day)||x.employee.localeCompare(y.employee))){
    rows.push([a.day,name('employees',a.employee),a.brand?name('brands',a.brand):'Off',a.brand?(allocation(a.employee,a.brand)?.processes||[]).map(p=>name('processes',p)).join(' / '):'',a.locked?'Yes':'No']);
  }
  const csv=rows.map(r=>r.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='roster-'+month+'.csv';a.click();URL.revokeObjectURL(url);
}
document.addEventListener('click',async ev=>{
  const el=ev.target.closest('button');if(!el)return;
  if(el.dataset.nav){page=el.dataset.nav;section=page==='rules'?'rules':'employees';search='';render();return;}
  if(el.dataset.view){view=el.dataset.view;search='';renderPlanner();return;}
  if(el.dataset.section){section=el.dataset.section;search='';renderAdmin();return;}
  if(el.dataset.record){recordForm(el.dataset.record);return;}
  if(el.dataset.cell){const r=JSON.parse(el.dataset.cell);if(r.kind==='Employee')editDay(r.day,r.id);else dayDetails(r.day,r);return;}
  if(el.dataset.day){dayDetails(el.dataset.day);return;}
  if(el.dataset.editDay){editDay(el.dataset.editDay,el.dataset.employee,el.dataset.brand);return;}
  if(el.dataset.addDay){editDay(el.dataset.addDay,'',el.dataset.brand);return;}
  switch(el.dataset.action){
    case 'close':closeModal();break;
    case 'reload':await load();break;
    case 'add':recordForm();break;
    case 'repair':if(await post('generate'))toast('Roster repaired and validated.');break;
    case 'publish':
      if(roster().status==='Published'){toast('This roster is published.');break;}
      if(state.issues.length){toast('Resolve mandatory issues before publishing.');break;}
      if(confirm('Publish this validated monthly roster?')&&await post('publish'))toast('Roster published.');break;
    case 'export':exportCSV();break;
  }
});
document.addEventListener('change',async ev=>{
  if(ev.target.id==='month'&&ev.target.value){month=ev.target.value;await load();}
});
document.addEventListener('input',ev=>{
  if(ev.target.id==='search'){
    const pos=ev.target.selectionStart;search=ev.target.value;
    if(page==='planner')renderPlanner();else renderAdmin();
    $('search').focus();$('search').setSelectionRange(pos,pos);
  }
});
render();load();
