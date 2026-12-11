const $=s=>document.querySelector(s);const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const firmName=id=>db.firms.find(f=>f.id===id)?.name||'Unassigned firm';
let db = null;
let tab = 'employees';
let editId = null;
let publicJobs = [];
let publicJobsStatus = 'Loading openings…';

function renderJobs() {
  const search = $('#job-search').value.trim().toLowerCase();
  const sector = $('#sector-filter').value;
  const jobs = publicJobs.filter(job => (!sector || job.sector === sector)
    && [job.title, job.company, job.location].join(' ').toLowerCase().includes(search));
  $('#job-status').textContent = publicJobsStatus
    || (jobs.length ? '' : publicJobs.length ? 'No openings match your search.' : 'No openings are currently published.');
  $('#job-list').innerHTML = jobs.map(job => `<article class="job">
    <span class="tag">${escapeHtml(job.sector)}</span>
    <h3>${escapeHtml(job.title)}</h3>
    <p>${escapeHtml(job.company)}<br>${escapeHtml(job.location)} · ${Number(job.vacancies)} positions</p>
    <div class="job-bottom"><span>${escapeHtml(job.salary)}</span></div>
  </article>`).join('');
}

async function refreshPublicJobs() {
  try {
    const firebase = await import('./crm-firebase.js');
    publicJobs = await firebase.loadPublicJobs();
    publicJobsStatus = '';
  } catch {
    publicJobsStatus = 'Could not load openings. Refresh the page to try again.';
  }
  renderJobs();
}

const config={employees:{singular:'employee',fields:[['name','Full name'],['skill','Role / skill'],['location','Location'],['status','Status',['Available','Interviewing','Placed']]]},firms:{singular:'firm',fields:[['name','Firm name'],['sector','Industry',['Manufacturing','Hospitality','Industrial','Healthcare','Business Services']],['location','Location'],['contact','Contact person'],['status','Status',['Active','Inactive']]]},jobs:{singular:'opening',fields:[['title','Job title'],['firm','Firm','firms'],['sector','Industry',['Manufacturing','Hospitality','Industrial','Healthcare','Business Services']],['location','Location'],['salary','Salary range'],['vacancies','Number of positions','number'],['status','Status',['Draft','Published','Closed']]]},enquiries:{singular:'enquiry',fields:[['name','Name'],['company','Company / opportunity'],['email','Email','email'],['requirement','Requirement'],['status','Status',['New','Contacted','Resolved']]]}};
function renderCRM(){const opened=db.jobs.filter(j=>j.status==='Published');$('#metrics').innerHTML=[[db.employees.length,'Employee records'],[db.firms.filter(f=>f.status==='Active').length,'Active firms'],[opened.length,'Open roles'],[opened.reduce((a,j)=>a+Number(j.vacancies),0),'Available positions']].map(([n,t])=>`<div class="metric"><strong>${n}</strong><span>${t}</span></div>`).join('');document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===tab);b.setAttribute('aria-selected',b.dataset.tab===tab)});$('#add').textContent='+ Add '+config[tab].singular;const fields=config[tab].fields;$('#table-head').innerHTML='<tr>'+fields.map(f=>`<th scope="col">${escapeHtml(f[1])}</th>`).join('')+'<th scope="col">Actions</th></tr>';const q=$('#crm-search').value.toLowerCase();const rows=db[tab].filter(r=>fields.map(f=>f[0]==='firm'?firmName(r.firm):r[f[0]]).join(' ').toLowerCase().includes(q));$('#table-body').innerHTML=rows.length?rows.map(r=>'<tr>'+fields.map(([k])=>`<td>${k==='status'?`<span class="tag">${escapeHtml(r[k])}</span>`:escapeHtml(k==='firm'?firmName(r[k]):r[k])}</td>`).join('')+`<td><button data-edit="${escapeHtml(r.id)}">Edit</button><button data-delete="${escapeHtml(r.id)}">Delete</button></td></tr>`).join(''):`<tr><td colspan="${fields.length+1}" class="empty">No records found.</td></tr>`}
function refresh(){if (staff) renderCRM(); else renderJobs()}
function fieldHTML([k,label,type],record){let control;if(Array.isArray(type)||type==='firms'){const options=type==='firms'?db.firms.map(f=>[f.id,f.name]):type.map(t=>[t,t]);control=`<select name="${k}" required><option value="">Select ${escapeHtml(label.toLowerCase())}</option>${options.map(([value,text])=>`<option value="${escapeHtml(value)}" ${record[k]===value?'selected':''}>${escapeHtml(text)}</option>`).join('')}</select>`}else control=`<input name="${k}" type="${type==='number'?'number':type==='email'?'email':'text'}" ${type==='number'?'min="1" max="10000" step="1"':'maxlength="250"'} value="${escapeHtml(record[k]??'')}" required>`;return `<label>${escapeHtml(label)}${control}</label>`}
function openRecord(id=null){editId=id;const r={...db[tab].find(r=>r.id===id)};if(tab==='jobs'&&(!r.status||r.status==='Open'))r.status='Draft';$('#dialog-title').textContent=(id?'Edit ':'Add ')+config[tab].singular;$('#record-fields').innerHTML=config[tab].fields.map(f=>fieldHTML(f,r)).join('');$('#form-status').textContent='';$('#record-dialog').showModal()}
let staff = null;
let saving = false;
const loginStatus = $('#crm-login-status');
const openCRM = $('#crm-open');

openCRM.onclick = async () => {
  if (staff) return;
  openCRM.disabled = true;
  loginStatus.textContent = 'Signing in to the staff CRM…';
  try {
    const firebase = await import('./crm-firebase.js');
    await firebase.signIn();
    const { records, revision } = await firebase.loadWorkspace();
    staff = { firebase, revision };
    records.jobs = records.jobs.map(job => job.status === 'Open' ? { ...job, status: 'Draft' } : job);
    db = records;
    $('#landing').hidden = true;
    $('#crm').hidden = false;
    $('#crm-status').textContent = '';
    loginStatus.textContent = '';
    refresh();
    window.scrollTo(0, 0);
  } catch (error) {
    loginStatus.textContent = error.code === 'permission-denied'
      ? 'This Google account does not have access to the CRM.'
      : 'Could not open the CRM. Try again and allow the Google sign-in popup.';
  } finally {
    openCRM.disabled = false;
  }
};

async function closeCRM(signOut) {
  if (!staff || saving) return;
  const session = staff;
  db = null;
  staff = null;
  $('#record-dialog').close();
  $('#record-fields').replaceChildren();
  $('#table-body').replaceChildren();
  $('#metrics').replaceChildren();
  $('#crm-search').value = '';
  $('#crm').hidden = true;
  $('#landing').hidden = false;
  refresh();
  window.scrollTo(0, 0);
  if (signOut) {
    openCRM.disabled = true;
    try { await session.firebase.signOutStaff(); }
    catch { loginStatus.textContent = 'Could not sign out of Firebase. Close this browser session.'; }
    finally { openCRM.disabled = false; }
  }
}

$('#crm-close').onclick = () => closeCRM(false);
$('#crm-signout').onclick = () => closeCRM(true);

async function commitRecords(records, status, message) {
  if (!staff || saving) return false;
  saving = true;
  $('#crm').inert = true;
  $('#record-dialog').inert = true;
  status.textContent = 'Saving to Firebase…';
  try {
    staff.revision = await staff.firebase.saveWorkspace(records, staff.revision);
    db = records;
    refresh();
    $('#crm-status').textContent = message;
    void refreshPublicJobs();
    return true;
  } catch (error) {
    status.textContent = error.code
      ? 'Firebase could not save this change. Check your connection and access, then try again.'
      : error.message;
    return false;
  } finally {
    saving = false;
    $('#crm').inert = false;
    $('#record-dialog').inert = false;
  }
}
$('#job-search').oninput=renderJobs;$('#sector-filter').onchange=renderJobs;$('#crm-search').oninput=renderCRM;
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{tab=b.dataset.tab;$('#crm-search').value='';renderCRM()});$('#add').onclick=()=>openRecord();$('#dialog-close').onclick=$('#cancel').onclick=()=>$('#record-dialog').close();
$('#table-body').onclick = async event => {
  const button = event.target.closest('button');
  if (!staff || saving || !button) return;
  if (button.dataset.edit) openRecord(button.dataset.edit);
  const id = button.dataset.delete;
  if (!id) return;
  if (tab === 'firms' && db.jobs.some(job => job.firm === id)) {
    $('#crm-status').textContent = 'This firm has linked openings. Reassign or delete those openings first.';
    return;
  }
  if (confirm('Delete this CRM record?')) {
    await commitRecords({ ...db, [tab]: db[tab].filter(record => record.id !== id) }, $('#crm-status'), 'Record deleted.');
  }
};
$('#record-form').onsubmit=async e=>{e.preventDefault();const values=Object.fromEntries(new FormData(e.target));for(const k in values)values[k]=values[k].trim();if(Object.values(values).some(v=>!v)){ $('#form-status').textContent='Please complete all fields with a valid value.';return}if(tab==='jobs'){values.vacancies=Number(values.vacancies);if(!Number.isInteger(values.vacancies)||values.vacancies<1||values.vacancies>10000||!db.firms.some(f=>f.id===values.firm)){ $('#form-status').textContent='Choose a valid firm and between 1 and 10,000 positions.';return}}if (!staff || saving) return;
  const rows = editId
    ? db[tab].map(record => record.id === editId ? { ...record, ...values } : record)
    : [...db[tab], { id: crypto.randomUUID(), ...values }];
  if (await commitRecords({ ...db, [tab]: rows }, $('#form-status'), tab === 'jobs' && values.status === 'Published' ? 'Job published to the website.' : 'Record saved.')) {
    $('#record-dialog').close();
  }
};
renderJobs();
void refreshPublicJobs();
