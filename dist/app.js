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
    <div class="job-bottom"><span>${escapeHtml(job.salary)}</span><button class="outline" type="button" data-apply="${escapeHtml(job.id)}" aria-label="Apply for ${escapeHtml(job.title)}">Apply</button></div>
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
    const session = staff;
    session.stopResumeNotifications = firebase.watchResumeApplications(times => {
      if (staff !== session) return;
      resumeTimes = times;
      renderResumeNotification();
    }, () => {
      if (staff === session) $('#resume-notification').textContent = 'Résumé alerts unavailable.';
    });
    records.jobs = records.jobs.map(job => job.status === 'Open' ? { ...job, status: 'Draft' } : job);
    db = records;
    $('#landing').hidden = true;
    $('#crm').hidden = false;
    void setupStaffPush(session);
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
  $('#crm-push-toggle').hidden = true;
  $('#crm-push-test').hidden = true;
  $('#crm-push-status').textContent = '';
  session.stopResumeNotifications();
  resumeTimes = [];
  renderResumeNotification();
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

async function setupStaffPush(session) {
  const button = $('#crm-push-toggle');
  const status = $('#crm-push-status');
  const test = $('#crm-push-test');
  try {
    const push = await import('./resume-push.js');
    const device = await push.setupResumePush();
    if (staff !== session || !device) return;
    function updateLabel() {
      const enabled = push.resumePushEnabled(device);
      button.textContent = enabled ? 'Disable browser push' : 'Enable browser push';
      test.hidden = !enabled;
    }
    updateLabel();
    button.hidden = false;
    button.disabled = false;
    const receipt = await push.lastResumePush();
    if (staff !== session) return;
    if (receipt?.receivedAt) {
      status.textContent = `Last push received on this device at ${new Date(receipt.receivedAt).toLocaleString()}.`;
    }
    test.onclick = async () => {
      test.disabled = true;
      try {
        const result = await push.testResumePush();
        if (staff === session) status.textContent = result.displayed ? 'This browser shows the notification.'
          : `Push service accepted ${result.accepted} deliveries; ${result.failed} failed${result.statuses.length ? ` (${result.statuses.join(', ')})` : ''}.`;
      } catch (error) {
        if (staff === session) status.textContent = error.message;
      } finally {
        test.disabled = false;
      }
    };
    button.onclick = async () => {
      button.disabled = true;
      status.textContent = '';
      try {
        const enabled = push.resumePushEnabled(device);
        await (enabled ? push.disableResumePush(device) : push.enableResumePush(device));
        if (staff === session) status.textContent = enabled ? 'Browser push disabled.' : 'Browser push enabled on this device.';
      } catch (error) {
        if (staff === session) status.textContent = error.code ? 'Could not change browser push. Try again.' : error.message;
      } finally {
        if (staff === session) {
          updateLabel();
          button.disabled = false;
        }
      }
    };
  } catch {
    if (staff === session) status.textContent = 'Browser push could not be initialized.';
  }
}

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

const applicationDialog = $('#application-dialog');
const applicationForm = $('#application-form');
const applicationStatus = $('#application-status');
const applicationSubmit = applicationForm.querySelector('[type="submit"]');
const applicationFields = applicationForm.querySelector('.application-fields');
let applicationJob = null;
let submittingApplication = false;

$('#job-list').onclick = event => {
  const button = event.target.closest('[data-apply]');
  if (!button) return;
  applicationJob = publicJobs.find(job => job.id === button.dataset.apply);
  if (!applicationJob) return;
  applicationForm.reset();
  applicationFields.hidden = false;
  applicationSubmit.hidden = false;
  applicationStatus.textContent = '';
  $('#application-opening').textContent = `${applicationJob.title} · ${applicationJob.company}`;
  applicationDialog.showModal();
};
$('#application-close').onclick = () => applicationDialog.close();
applicationDialog.oncancel = event => {
  if (submittingApplication) event.preventDefault();
};
applicationForm.onsubmit = async event => {
  event.preventDefault();
  if (submittingApplication || !applicationJob || applicationSubmit.hidden) return;
  const fields = new FormData(applicationForm);
  const details = Object.fromEntries(['name', 'email', 'phone'].map(key => [key, fields.get(key).trim()]));
  const resume = fields.get('resume');
  if (!details.name || !/^[^ @]+@[^ @]+[.][^ @]+$/.test(details.email)
    || !/^[+]?[0-9][0-9 ()-]{6,23}$/.test(details.phone)) {
    applicationStatus.textContent = 'Enter your full name, a valid email address, and a phone number.';
    return;
  }
  if (resume.name && (!resume.name.toLowerCase().endsWith('.pdf') || resume.size < 5 || resume.size > 512000)) {
    applicationStatus.textContent = 'Choose a PDF résumé up to 500 KB.';
    return;
  }
  submittingApplication = true;
  applicationSubmit.disabled = true;
  $('#application-close').disabled = true;
  applicationStatus.textContent = 'Sending your application…';
  try {
    const content = resume.name ? new Uint8Array(await resume.arrayBuffer()) : null;
    if (content && new TextDecoder().decode(content.subarray(0, 5)) !== '%PDF-') {
      applicationStatus.textContent = 'Choose a valid PDF résumé.';
      return;
    }
    const firebase = await import('./crm-firebase.js');
    await firebase.submitApplication(applicationJob, details, content);
    applicationForm.reset();
    applicationFields.hidden = true;
    applicationSubmit.hidden = true;
    applicationStatus.textContent = 'Application received.';
  } catch (error) {
    applicationStatus.textContent = error.code === 'permission-denied'
      ? 'This opening may have changed. Close this form and refresh the openings before trying again.'
      : 'Could not send your application. Check your connection and try again.';
  } finally {
    submittingApplication = false;
    applicationSubmit.disabled = false;
    $('#application-close').disabled = false;
    if (applicationSubmit.hidden) $('#application-close').focus();
  }
};

const inbox = $('#applications-inbox');
const inboxStatus = $('#applications-status');
const inboxList = $('#applications-list');
let inboxRequest = 0;
let resumeTimes = [];
const resumeSeenKey = 'resourcify-resumes-seen';
let seenResumeTime = 0;
try { seenResumeTime = Number(localStorage.getItem(resumeSeenKey)) || 0; } catch {}

function renderResumeNotification() {
  const count = resumeTimes.filter(time => time > seenResumeTime).length;
  $('#resume-notification').textContent = count ? `${count} new résumé${count === 1 ? '' : 's'} in Applications.` : '';
}

async function downloadResume(applicationId, button) {
  button.disabled = true;
  try {
    const content = await staff.firebase.loadResume(applicationId);
    const url = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'candidate-resume.pdf';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch {
    inboxStatus.textContent = 'Could not download the résumé. Try again.';
  } finally {
    button.disabled = false;
  }
}
inbox.onclose = () => {
  inboxRequest++;
  inboxList.replaceChildren();
  inboxStatus.textContent = '';
};
$('#crm-applications').onclick = async () => {
  if (!staff) return;
  const request = ++inboxRequest;
  inboxStatus.textContent = 'Loading applications…';
  inbox.showModal();
  try {
    const applications = await staff.firebase.loadApplications();
    if (!inbox.open || request !== inboxRequest) return;
    for (const application of applications) {
      const row = inboxList.insertRow();
      const received = application.createdAt?.toDate().toLocaleString() ?? '';
      const opening = `${application.jobTitle} · ${application.company}`;
      for (const value of [received, opening, application.name, application.email, application.phone]) {
        row.insertCell().textContent = value;
      }
      const resumeCell = row.insertCell();
      if (application.hasResume) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Download PDF';
        button.onclick = () => downloadResume(application.id, button);
        resumeCell.append(button);
        seenResumeTime = Math.max(seenResumeTime, application.createdAt.toMillis());
      } else {
        resumeCell.textContent = '—';
      }
    }
    try { localStorage.setItem(resumeSeenKey, String(seenResumeTime)); } catch {}
    renderResumeNotification();
    inboxStatus.textContent = applications.length ? '' : 'No applications received yet.';
  } catch {
    if (inbox.open && request === inboxRequest) {
      inboxStatus.textContent = 'Could not load applications. Close this window and try again.';
    }
  }
};
renderJobs();
void refreshPublicJobs();
