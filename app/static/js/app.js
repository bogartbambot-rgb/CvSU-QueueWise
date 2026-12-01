'use strict';
/* QueueWise front end: all DOM output from API responses is HTML-escaped. */
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const icon = name => `<svg aria-hidden="true"><use href="#i-${name}"></use></svg>`;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const getStored = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const setStored = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} };
const state = {
  csrf: '', user: null, today: '', documents: [], categories: [],
  view: 'dashboard', adminData: null, notifications: [], publicTracked: [], myRequests: [], registerRole: 'Student', verificationEmail: '',
  staffTab: 'all', search: '', filter: 'All', requesterFilter: 'All', claimSearch: '', reviewId: null, cancelId: null, rescheduleId: null, lastSuccessId: null, trackedResult: null,
  pickupCalendarAnchor: null, calendarAnchor: null, selectedCalendarDay: null, pickerOpen: false, requestMode: 'mine', requestDate: '', requestDraft: null,
  helpTab: 'student', installPrompt: null, isInstalled: false, busy: false, renderToken: 0,
  pendingNotificationTarget: null
};
const REGISTRAR_HOURS_NOTE = "Registrar office hours: Monday–Thursday, 8:00 AM–5:00 PM (Philippine time). Closed Friday, Saturday, and Sunday.";
const PICKUP_CUTOFF_NOTE = "Please claim your document(s) from 8:00 AM and before 5:00 PM on the scheduled Monday–Thursday date. The Registrar is closed Friday–Sunday.";
const todayLabel = () => new Intl.DateTimeFormat('en-PH',{month:'long',day:'numeric',year:'numeric'}).format(new Date(`${state.today || new Date().toISOString().slice(0,10)}T00:00:00`));
const datetime = text => { try { return new Intl.DateTimeFormat('en-PH',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit',timeZone:'Asia/Manila'}).format(new Date(text)); } catch { return '—'; } };
const dayLabel = text => { try { return new Intl.DateTimeFormat('en-PH',{month:'short',day:'numeric',year:'numeric'}).format(new Date(`${text}T00:00:00`)); } catch { return '—'; } };
const formatTimeLabel = value => { try { return new Intl.DateTimeFormat('en-PH',{hour:'2-digit',minute:'2-digit',hour12:true,timeZone:'Asia/Manila'}).format(new Date(`2000-01-01T${String(value||'08:00').slice(11,16) || String(value||'08:00')}`)).replace(/\s/g,' '); } catch { return String(value || '08:00 AM'); } };
const statusBadge = text => `<span class="badge status-${escapeHtml(String(text).replaceAll(' ','-'))}">${escapeHtml(text)}</span>`;
const empty = (title, body, action = '') => `<div class="empty-state"><div class="empty-icon">${icon('document')}</div><strong>${title}</strong><p>${body}</p>${action}</div>`;

const staffNotificationKey = item => `staff:${item?.id ?? ''}`;
const requesterNotificationKey = item => `req:${item?.public_id ?? ''}:${item?.created_at ?? ''}:${item?.status ?? ''}`;
const notificationKey = item => isStaff() ? staffNotificationKey(item) : requesterNotificationKey(item);
const notificationStoreKey = suffix => `queuewise_${suffix}_${activityIdentity() || 'guest'}`;
const getNotificationSet = suffix => new Set(getStored(notificationStoreKey(suffix), []));
const saveNotificationSet = (suffix, values) => setStored(notificationStoreKey(suffix), [...values].slice(-300));
function notificationCollections() {
  return { read: getNotificationSet('notification_read'), deleted: getNotificationSet('notification_deleted') };
}
function visibleNotifications() {
  const { deleted } = notificationCollections();
  return (state.notifications || []).filter(item => !deleted.has(notificationKey(item)));
}
function isNotificationRead(item) {
  const { read } = notificationCollections();
  return !!item?.is_read || read.has(notificationKey(item));
}
function syncNotificationState() {
  const { read, deleted } = notificationCollections();
  const existing = new Set((state.notifications || []).map(notificationKey));
  const nextRead = new Set([...read].filter(key => existing.has(key)));
  const nextDeleted = new Set([...deleted].filter(key => existing.has(key)));
  if (nextRead.size !== read.size) saveNotificationSet('notification_read', nextRead);
  if (nextDeleted.size !== deleted.size) saveNotificationSet('notification_deleted', nextDeleted);
  state.unread = visibleNotifications().filter(item => !isNotificationRead(item)).length;
}
function markNotificationReadLocal(item) {
  const { read } = notificationCollections();
  read.add(notificationKey(item));
  saveNotificationSet('notification_read', read);
  syncNotificationState();
  updateChrome();
}
function markAllNotificationsReadLocal() {
  const { read } = notificationCollections();
  for (const item of visibleNotifications()) read.add(notificationKey(item));
  saveNotificationSet('notification_read', read);
  syncNotificationState();
  updateChrome();
}
function deleteNotificationLocalByKey(key) {
  const sets = notificationCollections();
  sets.deleted.add(key);
  saveNotificationSet('notification_deleted', sets.deleted);
  if (!sets.read.has(key)) { sets.read.add(key); saveNotificationSet('notification_read', sets.read); }
  syncNotificationState();
  updateChrome();
}
function extractNotificationRequestId(item) {
  // Prefer the server-linked reference. Never derive a destination from a reason
  // or other arbitrary text (which can mention a different request).
  const direct = item?.request_public_id || item?.public_id || '';
  return /^REQ-\d{4,}$/i.test(direct) ? direct.toUpperCase() : '';
}
function notificationTarget(item) {
  return {view:'requests',requestId:extractNotificationRequestId(item),owner:activityIdentity()};
}
async function handleNotificationOpenByKey(key) {
  if(!isStaff()&&!isRequester())return false;
  const item=visibleNotifications().find(entry=>notificationKey(entry)===key);
  if(!item)return false;
  markNotificationReadLocal(item);
  const target=notificationTarget(item);
  // General notices (e.g. sample data loaded) have no request to open.
  if(!target.requestId){
    if(state.view==='notifications')patchWorkspaceMarkup(notificationsPage());
    else await navigateDirect('notifications');
    return true;
  }
  // The full request list includes every status, even Claimed. Do not infer
  // the page from words like "release" in a notification's message.
  if(isStaff()){
    state.staffTab='all';state.filter='All';state.requesterFilter='All';state.search=target.requestId;
  }else{
    state.requestMode='mine';state.pickerOpen=false;
    Object.assign(ownRequestFilters('main'),{query:target.requestId,status:'',document:'',sort:'newest'});
  }
  state.pendingNotificationTarget=target;
  await navigateDirect(target.view);
  return true;
}
function completeNotificationJump() {
  const target=state.pendingNotificationTarget;
  if(!target||state.view!==target.view)return;
  state.pendingNotificationTarget=null;
  if(!target.owner||target.owner!==activityIdentity())return;
  const requestId=target.requestId;
  if(isStaff()){
    const record=state.adminData?.requests?.find(r=>r.public_id===requestId)||state.adminData?.claimed?.find(r=>r.public_id===requestId);
    if(record){$('#staffDetailsContent').innerHTML=staffRequestDetails(record);openModal('staffDetailsModal');return;}
  }else if(isRequester()){
    const record=state.myRequests?.find(r=>r.public_id===requestId);
    if(record){$('#myRequestDetailsContent').innerHTML=myRequestDetails(record);openModal('myRequestDetailsModal');return;}
  }
  notify('This request is no longer available to your account.',true,'Request unavailable');
}
function renderLoginModalContent(focus = false) {
  const target = $('#loginModalContent');
  if (!target) return;
  target.innerHTML = loginModalMarkup();
  if (focus) (target.querySelector('[name="identifier"]') || target.querySelector('button, input'))?.focus();
}

async function api(path, options = {}) {
  const init = {credentials:'same-origin',method:options.method || 'GET',headers:{Accept:'application/json'}};
  if (options.body !== undefined) { init.body = JSON.stringify(options.body); init.headers['Content-Type'] = 'application/json'; }
  if (init.method !== 'GET') init.headers['X-CSRF-Token'] = state.csrf;
  let response;
  try { response = await fetch(path, init); }
  catch { throw Error('Cannot reach the QueueWise server. Check your connection.'); }
  let data;
  try { data = await response.json(); }
  catch { throw Error('The server returned an unreadable response. Please retry.'); }
  if (!response.ok) throw Error(data.error || 'Something went wrong. Please retry.');
  if (data.csrf_token) state.csrf = data.csrf_token;
  return data;
}
// Shared foreground feedback and confirmations; native dialogs handle focus and Escape.
const noticeQueue = [];
let activeNotice = null;
const pendingValidationForms = new WeakSet();
function pumpNotices() {
  const modal = $('#notificationModal');
  if (activeNotice || modal.open || !noticeQueue.length) return;
  // Background activity never interrupts a form or another workflow dialog.
  const index = noticeQueue.findIndex(item => !item.background);
  if (index < 0 && (document.querySelector('dialog[open]') || document.hidden)) return;
  activeNotice = noticeQueue.splice(index < 0 ? 0 : index, 1)[0];
  const item = activeNotice;
  modal.dataset.kind = item.kind;
  $('#notificationIcon').innerHTML = icon({success:'check',error:'info',warning:'info',info:'bell'}[item.kind]);
  $('#notificationTitle').textContent = item.title;
  $('#notificationMessage').textContent = item.message;
  $('#notificationDismiss').textContent = item.confirm ? 'Cancel' : item.inbox ? 'Dismiss' : 'OK';
  $('#notificationAccept').hidden = !item.confirm && !item.inbox;
  $('#notificationAccept').textContent = item.inbox ? (item.requestNotificationKey?'View request':'View notifications') : 'Confirm';
  modal.returnValue = '';
  modal.showModal();
  $('#notificationDismiss').focus();
}
function notify(message, error=false, title='', kind='') {
  const entry = {message:String(message), title:title || (error ? 'Unable to continue' : 'Success'), kind:kind || (error?'error':'success')};
  if ((activeNotice && activeNotice.message === entry.message && activeNotice.title === entry.title && activeNotice.kind === entry.kind)
      || noticeQueue.some(item => item.message === entry.message && item.title === entry.title && item.kind === entry.kind)) return;
  noticeQueue.push(entry);
  pumpNotices();
}
function confirmAction(message, title='Confirm action') {
  return new Promise(resolve => {
    noticeQueue.push({message, title, kind:'warning', confirm:true, resolve});
    pumpNotices();
  });
}
function dismissNotice(accepted=false) {
  if ($('#notificationModal').open) $('#notificationModal').close(accepted?'accept':'dismiss');
}
$('#notificationModal').addEventListener('close', () => {
  const item = activeNotice;
  activeNotice = null;
  const accepted = $('#notificationModal').returnValue === 'accept';
  item?.resolve?.(accepted);
  if(accepted&&item?.inbox&&item.owner===activityIdentity()){
    if(item.requestNotificationKey)handleNotificationOpenByKey(item.requestNotificationKey).then(opened=>{if(!opened&&item.owner===activityIdentity())navigate('notifications');}).catch(error=>notify(error.message,true));
    else navigate('notifications');
  }
  item?.onClose?.();
  pumpNotices();
});
$('#notificationDismiss').addEventListener('click', () => dismissNotice());
$('#notificationAccept').addEventListener('click', () => dismissNotice(true));
document.addEventListener('close', () => queueMicrotask(pumpNotices), true);
// Native validation emits one invalid event per failing control. Batch the
// whole form in a task (not a microtask, which may run between invalid events).
// Reading validity does not fire further invalid events or bypass validation.
function validationLabel(field) {
  return field.labels?.[0]?.textContent?.trim().replace(/\s+/g,' ') || field.name || 'Required field';
}
function queueFormValidation(form) {
  if (pendingValidationForms.has(form) || activeNotice?.validationForm === form ||
      noticeQueue.some(item => item.validationForm === form)) return;
  pendingValidationForms.add(form);
  setTimeout(() => {
    pendingValidationForms.delete(form);
    if (!form.isConnected) return;
    const fields = Array.from(form.elements).filter(field => field.willValidate && !field.validity.valid);
    if (!fields.length) return;
    const messages = [...new Set(fields.map(field => `${validationLabel(field)}: ${field.validationMessage}`))];
    if (activeNotice?.validationForm === form || noticeQueue.some(item => item.validationForm === form)) return;
    noticeQueue.push({kind:'error', title:'Check your form',
      message:messages.join('\n\n'), validationForm:form,
      onClose:()=>{const first=fields.find(field=>field.isConnected && !field.validity.valid); if(first)first.focus();}});
    pumpNotices();
  }, 0);
}
document.addEventListener('invalid', event => {
  const field=event.target;
  if (!field.form || !field.validationMessage) return;
  event.preventDefault();
  queueFormValidation(field.form);
}, true);
function openModal(id) { const modal = document.getElementById(id); if (modal && !modal.open) modal.showModal(); }
function closeModal(id) { const modal = document.getElementById(id); if (modal?.open) modal.close(); }
function applyThemeDom(actual) {
  document.documentElement.dataset.theme = actual;
  try { localStorage.setItem('queuewise_theme', actual); } catch {}
  const nextIcon = actual === 'dark' ? 'sun' : 'moon';
  const nextLabel = `Switch to ${actual === 'dark' ? 'light' : 'dark'} mode`;
  const themeIcon = $('#themeIcon');
  const themeBtn = $('#themeButton');
  if (themeIcon) themeIcon.innerHTML = `<use href="#i-${nextIcon}"></use>`;
  if (themeBtn) {
    themeBtn.title = nextLabel;
    themeBtn.setAttribute('aria-label', nextLabel);
    themeBtn.setAttribute('aria-pressed', String(actual === 'dark'));
  }
  $$('[data-action="theme"]').forEach(btn => {
    const useEl = btn.querySelector('use');
    if (useEl) useEl.setAttribute('href', `#i-${nextIcon}`);
    btn.setAttribute('aria-label', nextLabel);
    btn.setAttribute('aria-pressed', String(actual === 'dark'));
  });
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = actual === 'dark' ? '#0c1411' : '#155c38';
}
function setTheme(theme, triggerEl = null) {
  const actual = theme === 'dark' ? 'dark' : 'light';
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const isSwitch = document.documentElement.dataset.theme && document.documentElement.dataset.theme !== actual;
  if (!isSwitch || reduced) { applyThemeDom(actual); return; }
  document.documentElement.classList.add('theme-spinning');
  setTimeout(() => document.documentElement.classList.remove('theme-spinning'), 380);
  if (typeof document.startViewTransition === 'function') {
    const rect = triggerEl?.getBoundingClientRect?.();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 60;
    const y = rect ? rect.top + rect.height / 2 : 38;
    const endRadius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    try {
      const transition = document.startViewTransition(() => applyThemeDom(actual));
      transition.ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${endRadius}px at ${x}px ${y}px)`] },
          { duration: 420, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' }
        );
      }).catch(() => {});
      return;
    } catch {}
  }
  document.documentElement.classList.add('theme-transitioning');
  applyThemeDom(actual);
  setTimeout(() => document.documentElement.classList.remove('theme-transitioning'), 380);
}
function updateInstallUI() {
  const installed = state.isInstalled || window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  for (const id of ['installButton', 'sidebarInstallButton']) {
    const item = document.getElementById(id);
    if (item) item.classList.toggle('hidden', !!installed);
  }
}
async function installApp() {
  if (state.isInstalled || window.matchMedia?.('(display-mode: standalone)').matches) {
    notify('QueueWise is already running as an installed app.');
    return;
  }
  if (!state.installPrompt) { openModal('installModal'); return; }
  const prompt = state.installPrompt;
  state.installPrompt = null;
  try {
    await prompt.prompt();
    const result = await prompt.userChoice;
    if (result.outcome === 'accepted') notify('Installation accepted. Follow your browser to finish setup.');
    else notify('You can install QueueWise later from the browser menu.');
  } catch { openModal('installModal'); }
}
function pageHeading(title, subtitle, actions = '') { return `<div class="page-heading"><div><h1>${title}</h1><p>${subtitle}</p></div>${actions?`<div class="heading-actions">${actions}</div>`:''}</div>`; }
function button(label, action, kind='primary', extra='') { return `<button type="button" class="button ${kind}" data-action="${action}" ${extra}>${label}</button>`; }
function autoRefreshBadge(compact=false) { return `<span class="auto-refresh-badge ${compact?'compact':''}" role="status" aria-label="Automatic refresh every 5 seconds">${icon('refresh')} <span>Automatic refresh</span><small>Every 5 seconds</small></span>`; }
const isStaff = () => state.user?.role === 'Registrar';
const isRequester = () => ['Student','Alumni'].includes(state.user?.role);
const isAlumni = () => state.user?.role === 'Alumni';
const detailViews = ['tracked','active','completed','portal','ready'];
const isDetailView = view => detailViews.includes(view);
function effectiveStatus(r) {
  if(r?.cancelled_at||r?.status==='Cancelled')return 'Cancelled';
  if(r?.declined_at||r?.status==='Declined')return 'Declined';
  if(r?.claimed_at||r?.status==='Claimed')return 'Claimed';
  if(r?.reschedule_requested_at||r?.status==='Reschedule Requested')return 'Reschedule Requested';
  if(r?.missed_at||r?.status==='Missed Pickup')return 'Missed Pickup';
  if(r?.pickup_at && r?.approved_at)return 'Pickup Scheduled';
  if(!r?.approved_at){
    if(r?.decision_at && ['Pending','Processing','Processed','Ready for Release','Awaiting Approval'].includes(r.status))return 'Processing';
    if(['Processed','Ready for Release','Awaiting Approval'].includes(r?.status))return 'Pending';
  }
  return r?.status;
}
// Clipboard text may contain non-breaking spaces, invisible formatting or Unicode dashes.
function normalizeAdminSearch(value) {
  return String(value??'').normalize('NFKC').replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/gu,'').replace(/[\u2010-\u2015\u2212]/gu,'-').replace(/\s+/gu,' ').trim().toLowerCase();
}
function copiedRequestId(term) {
  return term.match(/^(?:(?:request\s*(?:id|reference)?|reference\s*(?:id|number)?)\s*[:#]?\s*)?req\s*-?\s*(\d+)$/u);
}
function adminSearchMatches(record, query, fields) {
  const term=normalizeAdminSearch(query);
  if(!term)return true;
  const id=copiedRequestId(term);
  if(id)return normalizeAdminSearch(record.public_id).startsWith(`req-${id[1]}`);
  return fields.some(value=>normalizeAdminSearch(value).includes(term));
}
const requesterLabel = r => r.requester_type || 'Not specified';
const documentList = r => Array.isArray(r.documents)&&r.documents.length ? r.documents : [r.document_type].filter(Boolean);
const documentsMarkup = r => documentList(r).map((doc,i)=>`<span class="doc-chip">${escapeHtml(doc)}</span>`).join('');
const canCancel = r => !r.cancelled_at && !r.declined_at && !r.claimed_at && !r.approved_at && !r.pickup_at;
const canRequestReschedule = r => isRequester() && r?.approved_at && r?.pickup_at && !r?.reschedule_requested_at && !r?.claimed_at && !r?.cancelled_at && !r?.declined_at;

function trackedIds() { return getStored('queuewise_tracked_ids',[]).filter(id=>/^REQ-\d{4,}$/.test(id)).slice(0,12); }
function saveTracked(id) { setStored('queuewise_tracked_ids', [id, ...trackedIds().filter(x=>x!==id)].slice(0,12)); }
async function loadPublicTracked() {
  const ids = trackedIds();
  const results = await Promise.all(ids.map(async id => { try { return await api(`/api/track/${encodeURIComponent(id)}`); } catch { return null; } }));
  state.publicTracked = results.filter(Boolean);
}
let activityOwner = '', activitySeen = new Set(), activityPollBusy = false;
const activityIdentity = () => state.user ? `${state.user.role}:${state.user.id}` : '';
function observeActivity(feed, owner=activityIdentity()) {
  if (!owner || owner !== activityIdentity()) return;
  const staff = isStaff();
  const key = n => staff ? String(n.id) : JSON.stringify([n.public_id,n.created_at]);
  const records = feed.notifications || [];
  if (activityOwner !== owner) {
    activityOwner = owner;
    activitySeen = new Set(records.map(key));
    return;
  }
  const fresh = records.filter(n=>!activitySeen.has(key(n)));
  records.forEach(n=>activitySeen.add(key(n)));
  // Retain a bounded recent window, avoiding a growing session cache.
  if (activitySeen.size > 1000) activitySeen = new Set(records.map(key));
  const external = fresh.filter(n=>staff ? ['New document request','Request cancelled','Reschedule requested','Missed pickup'].includes(n.title) : !['Pending','Cancelled','Reschedule Requested'].includes(n.status));
  if (!external.length) return;
  const message = external.slice().reverse().map(n=>`${staff?n.title:`${n.public_id} · ${n.status}`}\n${n.message}`).join('\n\n');
  noticeQueue.push({kind:'info',title:external.length===1?'New request update':`${external.length} new request updates`,message,background:true,inbox:true,owner,requestNotificationKey:external.length===1&&extractNotificationRequestId(external[0])?notificationKey(external[0]):null});
  pumpNotices();
}
function resetActivity() {
  state.pendingNotificationTarget=null;
  requesterLoadSequence++;
  ownFilterOwner='';ownFilterScopes.clear();
  activityOwner='';activitySeen.clear();
  for(let i=noticeQueue.length-1;i>=0;i--)if(noticeQueue[i].background)noticeQueue.splice(i,1);
}
async function pollActivity() {
  const owner=activityIdentity();
  if(!owner || document.hidden || activityPollBusy) return;
  activityPollBusy=true;
  try {
    const feed=await api(isStaff()?'/api/admin/notifications':'/api/my/notifications');
    if(owner!==activityIdentity())return;
    state.notifications=feed.notifications;
    syncNotificationState();
    const badge=$('#navBadge');badge.textContent=String(state.unread>99?'99+':state.unread);badge.classList.toggle('hidden',!state.unread);
    if(state.view==='notifications' && !document.querySelector('dialog[open], [data-in-flight]') && !state.busy){const html=notificationsPage();if(html!==state.lastWorkspaceMarkup)patchWorkspaceMarkup(html);}
    observeActivity(feed,owner);
  } catch { /* Foreground requests already report errors; silent retry on next poll. */ }
  finally {activityPollBusy=false;}
}
let requesterLoadSequence=0;
async function loadRequester() {
  const sequence=++requesterLoadSequence, owner=activityIdentity();
  const [own, feed] = await Promise.all([api('/api/my/requests'), api('/api/my/notifications')]);
  if(owner!==activityIdentity()||sequence!==requesterLoadSequence)return;
  state.myRequests=own.requests; state.notifications=feed.notifications; syncNotificationState();
  observeActivity(feed);
}
let adminLoadSequence=0;
async function loadAdmin() {
  const sequence=++adminLoadSequence, owner=activityIdentity();
  const [data, feed] = await Promise.all([api('/api/admin/requests'),api('/api/admin/notifications')]);
  if(owner!==activityIdentity()||sequence!==adminLoadSequence)return;
  state.adminData = data; state.notifications = feed.notifications; syncNotificationState();
  observeActivity(feed);
}
function updateChrome() {
  const names = {tracked:'My Tracked Requests',active:'Active Requests',completed:'Completed Requests',portal:'Online Portal',ready:'Ready to Collect',dashboard:'Dashboard',requests:'Document Request',claimed:'Claimed / Released',notifications:'Notifications',profile:'Profile',login:'Sign in',register:'Create account','verify-email':'Verify email','forgot-password':'Forgot password','reset-password':'Reset password'};
  $('#currentSection').textContent = names[state.view] || 'Dashboard';
  $$('.nav-item').forEach(el=>{el.classList.toggle('active',el.dataset.nav===state.view); el.setAttribute('aria-current',el.dataset.nav===state.view?'page':'false');});
  $('#claimedNavItem').classList.toggle('hidden', !isStaff());
  if (isStaff() && state.adminData) {
    const claimCount = state.adminData.stats.claimed || 0;
    $('#claimedBadge').textContent = String(claimCount > 99 ? '99+' : claimCount);
    $('#claimedBadge').classList.toggle('hidden', claimCount === 0);
  }
  $('#topName').textContent = state.user?.display_name || 'Guest portal';
  $('#topRole').textContent = isStaff()?'Registrar administrator':isRequester()?`${state.user.role} Portal · Verified`:'Student / Alumni';
  $('#appShell').dataset.portal = isStaff()?'registrar':isRequester()?state.user.role.toLowerCase():'guest';
  document.body.dataset.portal = $('#appShell').dataset.portal;
  applyThemeDom(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  updateTopAvatar();
  const authAction = state.user ? 'logout' : 'login';
  $('#sidebarAuthButton').dataset.action = authAction;
  $('#sidebarAuthText').textContent = state.user ? 'Log out' : 'Sign in';
  $('#headerAuthButton').dataset.action = authAction;
  $('#headerAuthText').textContent = state.user ? 'Log out' : 'Sign in';
  $('#headerAuthButton').classList.toggle('signed-in',!!state.user);
  $('#appShell').classList.toggle('auth-screen', ['login','register','verify-email','forgot-password','reset-password'].includes(state.view));
  $('#appShell').classList.toggle('marketing-screen', !state.user && ['dashboard','login','register','verify-email','forgot-password','reset-password'].includes(state.view));
  updateInstallUI();
  const count = state.user ? (state.unread || 0) : 0;
  $('#navBadge').textContent = String(count>99?'99+':count);
  $('#navBadge').classList.toggle('hidden',count===0);
  $('#appShell').classList.remove('menu-open');
}
function navigate(view) {
  const accepted = ['dashboard','requests','claimed','notifications','profile','login','register','verify-email','forgot-password','reset-password',...detailViews];
  const v = accepted.includes(view)?view:'dashboard';
  if (location.hash !== `#${v}`) location.hash=v;
  else render();
}
async function navigateDirect(view) {
  if(location.hash!==`#${view}`)history.pushState(null,'',`#${view}`);
  await render();
}
async function navigateWithNotice(view,message,title='Success') {
  await navigateDirect(view);
  notify(message,false,title);
}
async function render() {
  closeModal('myRequestDetailsModal');
  const requested = location.hash.replace(/^#/,'').split('?')[0];
  const view = ['dashboard','requests','claimed','notifications','profile','login','register','verify-email','forgot-password','reset-password',...detailViews].includes(requested)?requested:'dashboard';
  if (['login','register','verify-email'].includes(view) && state.user) {navigate('dashboard'); return;}
  if (view === 'claimed' && !isStaff()) {navigate('login'); return;}
  if (isStaff() && isDetailView(view)) {navigate('dashboard'); return;}
  if (view === 'ready' && !isRequester()) {navigate('dashboard'); return;}
  state.view = view;
  const ticket = ++state.renderToken;
  updateChrome();
  const target = $('#page');
  target.innerHTML = '<div class="initial-loader"><span class="spinner"></span><p>Loading your workspace…</p></div>';
  try {
    if (isStaff() && (!state.adminData || ['dashboard','requests','claimed'].includes(view))) await loadAdmin();
    if (isRequester() && ['dashboard','requests','notifications','profile',...detailViews].includes(view)) await loadRequester();
    if (!state.user && ['dashboard','requests','notifications',...detailViews].includes(view)) await loadPublicTracked();
    if (isStaff() && view==='notifications') {
      const owner=activityIdentity();
      const feed = await api('/api/admin/notifications');
      if(owner!==activityIdentity() || ticket!==state.renderToken)return;
      state.notifications = feed.notifications; syncNotificationState();
      observeActivity(feed);
    }
    if (ticket!==state.renderToken) return;
    const html = view==='login' ? loginPage() : view==='register' ? registerPage() : view==='verify-email' ? verifyEmailPage() : view==='forgot-password' ? forgotPasswordPage() : view==='reset-password' ? resetPasswordPage() : view==='dashboard' ? (isStaff()?adminDashboard():isRequester()?requesterDashboard():marketingLandingPage())
      : view==='requests' ? (isStaff()?adminRequests():publicRequests())
      : view==='claimed' ? claimedPage()
      : view==='notifications' ? notificationsPage() : isDetailView(view) ? dashboardDetailPage(view) : profilePage();
    target.innerHTML = html;
    state.lastWorkspaceMarkup=html;
    updateChrome();
    if (view==='login' && !state.user) {
      renderLoginModalContent();
      openModal('loginModal');
    } else {
      closeModal('loginModal');
      $('#loginModalContent').innerHTML='';
    }
    if (view==='requests' && isStaff()) renderStaffRows();
    if (view==='claimed' && isStaff()) renderClaimedRows();
    if (!state.user && state.trackedResult && $('#inlineTrackResult')) $('#inlineTrackResult').innerHTML=renderTrackCard(state.trackedResult);
    completeNotificationJump();
  } catch (error) {
    if (ticket!==state.renderToken) return;
    target.innerHTML = empty('Unable to load this page',escapeHtml(error.message),button('Try again','refresh','primary'));
    notify(error.message,true);
  }
}
function authFrame(formHtml, register=false) {
  return `<div class="auth-landing"><div class="auth-frame">
    <header class="auth-header"><div class="auth-brand"><img src="/static/icons/queuewise-logo.png" class="qw-legacy-auth-logo" alt="QueueWise document request portal"></div>
    <div class="auth-header-actions"><button class="auth-header-link" data-action="help">${icon('help')}<span>How it works</span></button><button class="auth-header-link" data-action="theme">${icon('moon')}<span>Appearance</span></button><button class="auth-header-link auth-home-link" data-action="go-dashboard">${icon('home')}<span>Public portal</span></button></div></header>
    <div class="auth-columns"><section class="auth-story" aria-label="QueueWise introduction">
      <p class="auth-kicker"><span></span> A SMARTER WAY TO REQUEST DOCUMENTS</p><h1>Your documents, <span>one simple portal.</span></h1>
      <p class="auth-description">A dedicated space for students, alumni, and registrar staff. Register, submit academic document requests, and check every update in one place.</p>
      <div class="auth-feature-grid">
        <div class="auth-feature"><span>${icon('user')}</span><div><strong>One account, one workspace</strong><p>Student and Alumni share the same registration design and get their own secure login.</p></div></div>
        <div class="auth-feature"><span>${icon('document')}</span><div><strong>Document request tracking</strong><p>Request TOR, certificates and more; see status changes in My Requests.</p></div></div>
        <div class="auth-feature"><span>${icon('check')}</span><div><strong>Collection confirmation</strong><p>Registrar staff confirm when a document has been physically claimed.</p></div></div>
      </div><div class="auth-story-actions"><button class="button primary" data-action="${register?'login':'register'}">${register?'Already have an account? Sign in':'Create a student / alumni account'} ${icon('arrow')}</button></div>
      <div class="auth-trust">${icon('shield')} Academic prototype · Simulated records · Not an official registrar service</div>
    </section><section class="auth-signin" aria-label="${register?'Student or Alumni registration':'Account sign in'}">
      <div class="auth-signin-card">${formHtml}</div>
      <div class="auth-install"><span>${icon('download')}</span><div><strong>Install as a Progressive Web App</strong><p>Use QueueWise in its own app window.</p></div><button class="button outline sm" data-action="install">Install app</button></div>
    </section></div><footer class="auth-footer"><span>© ${new Date().getFullYear()} QueueWise · Academic demonstration only</span><span>Built with Python + SQLite · PWA ready</span></footer>
  </div></div>`;
}
function marketingBrand(extraClass='') {
  return `<a href="#dashboard" class="qw-brand ${extraClass}" aria-label="QueueWise home"><img src="/static/icons/queuewise-logo.png" alt="QueueWise" loading="eager"></a>`;
}
function marketingHeader(active='home') {
  return `<header class="qw-marketing-header">${marketingBrand('qw-marketing-brand')}
    <nav class="qw-marketing-nav" aria-label="Public navigation"><button type="button" class="${active==='home'?'current':''}" data-action="go-dashboard">Home</button><button type="button" data-action="focus-features">Features</button></nav>
    <div class="qw-marketing-tools"><button type="button" class="qw-mini-button qw-install" data-action="install" aria-label="Install QueueWise app" title="Install QueueWise">${icon('download')}<span>Install app</span></button><button type="button" class="qw-round-button" data-action="help" aria-label="How the system works">${icon('help')}</button><button type="button" class="qw-mini-button" data-action="theme" aria-label="Toggle light or dark mode">${icon('moon')}<span>Theme</span></button><button type="button" class="qw-mini-button qw-top-signin" data-action="login">Sign in</button></div>
  </header>`;
}
function marketingLandingPage() {
  const features=[
    {iconName:'document',name:'Document requests',desc:'Request several documents using one reference number.'},
    {iconName:'bell',name:'Status notifications',desc:'Get updates when the registrar reviews your request.'},
    {iconName:'check',name:'Pickup scheduling',desc:'See the date and time assigned by registrar staff.'},
    {iconName:'shield',name:'Private accounts',desc:'Only your own requests appear in your Student or Alumni portal.'}
  ];
  return `<div class="qw-marketing-page">${marketingHeader()}
   <main class="qw-marketing-main"><div class="qw-paper-wind" aria-hidden="true">${Array.from({length:10},()=>'<span class="qw-paper-flight"><span class="qw-paper-sheet"><span class="qw-paper-lines"></span></span></span>').join('')}</div><section class="qw-marketing-intro" aria-labelledby="qwHeroTitle"><span class="qw-kicker">DOCUMENT REQUEST PORTAL</span>
     <h1 id="qwHeroTitle">Request documents.<br>Follow every step.<br><em>Stay informed.</em></h1>
     <p>One convenient space for students and alumni to submit academic document requests, review approvals, and view pickup schedules.</p>
     <div class="qw-hero-buttons"><button type="button" class="qw-cta" data-action="login">Sign in ${icon('arrow')}</button><button type="button" class="qw-cta qw-cta-outline" data-action="register">Create an account ${icon('arrow')}</button></div>
     <button type="button" class="qw-mobile-install" data-action="install">${icon('download')} Install QueueWise App</button>
     <div class="qw-social-proof"><span class="qw-proof-icon">${icon('shield')}</span><span>Secure account access and email verification<br><small>School prototype · Not an official registrar service</small></span></div>
   </section>
   <section class="qw-feature-panel" id="qwFeatures" aria-labelledby="qwFeaturesTitle"><div class="qw-feature-heading"><div><span class="qw-kicker">BUILT AROUND YOUR REQUESTS</span><h2 id="qwFeaturesTitle">Everything in one place.</h2><p>A simpler way to organize your documents.</p></div><span class="qw-feature-symbol">${icon('document')}</span></div>
   <div class="qw-feature-list">${features.map(f=>`<div class="qw-feature-line"><span class="qw-feature-icon">${icon(f.iconName)}</span><div><strong>${f.name}</strong><p>${f.desc}</p></div><span class="qw-feature-tick">${icon('check')}</span></div>`).join('')}</div></section></main>
   <footer class="qw-marketing-footer"><span>© ${new Date().getFullYear()} QueueWise · Academic prototype</span><span>Python · SQLite · PWA</span></footer>
  </div>`;
}
// Keep the deep-link #login while presenting the form as an accessible modal over the public page.
function loginPage() { return marketingLandingPage(); }
function loginModalMarkup() {
  return `<div class="qw-login-popup-body qw-unified-login"><button type="button" class="qw-popup-close" data-action="close-login" aria-label="Close sign in dialog">${icon('close')}</button>
      ${marketingBrand('qw-popup-brand')}<span class="qw-unified-kicker">ONE ACCOUNT · YOUR WORKSPACE</span><h2 id="loginModalTitle">Welcome back!</h2><p class="qw-popup-subtitle">Sign in to continue to your QueueWise dashboard.</p>
      <form id="loginForm" class="qw-login-form"><label class="form-label">Email address or username<input id="loginIdentifier" name="identifier" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="254" placeholder="Enter your email or username" required></label>
        <label class="form-label">Password<span class="qw-input-wrap"><input id="loginPass" type="password" name="password" autocomplete="current-password" maxlength="256" placeholder="Enter your password" required><button type="button" data-action="toggle-auth-password" data-target="loginPass" aria-label="Show password">${icon('eye')}</button></span></label>
        <p class="auth-error hidden" id="authError" role="alert"></p><button type="submit" class="qw-cta qw-login-submit" id="loginSubmit">Sign in ${icon('arrow')}</button></form>
      <p class="qw-unified-hint">${icon('shield')} Students and alumni use their registered email. Registrar staff use their username.</p>
      <div class="qw-login-extra"><button type="button" data-action="verify-email">Resend verification link</button><button type="button" data-action="forgot-password">Forgot password?</button></div>
      <div class="qw-login-register">Don't have an account? <button type="button" data-action="register">Register</button></div>
      <p class="qw-login-notice">${icon('lock')} Secure access · Automatically opens your authorized dashboard.</p>
    </div>`;
}
function registerPage() {
  const alumni=state.registerRole==='Alumni';const role=alumni?'Alumni':'Student';
  return `<div class="qw-register-page">${marketingHeader('register')}<div class="qw-register-wrap"><section class="qw-register-card" aria-labelledby="registerHeadline">
    <div class="qw-register-heading"><span class="qw-heading-icon">${icon('user')}</span><div><span class="qw-kicker" id="registerEyebrow">${role.toUpperCase()} REGISTRATION</span><h1 id="registerHeadline">Create your account</h1><p id="registerIntro">${alumni?'Create your alumni account to request academic records and monitor release schedules.':'Create your student account to request academic documents and track their progress.'}</p></div></div>
    <div class="qw-register-role" role="group" aria-label="Select account type">
      <button type="button" class="register-role-option ${alumni?'':'selected'}" data-register-role="Student" aria-pressed="${!alumni}">${icon('user')}<span><strong>Student</strong><small>Currently enrolled</small></span>${icon('check')}</button>
      <button type="button" class="register-role-option ${alumni?'selected':''}" data-register-role="Alumni" aria-pressed="${alumni}">${icon('document')}<span><strong>Alumni</strong><small>Former student / graduate</small></span>${icon('check')}</button>
    </div>
    <form id="registerForm" class="qw-register-form">
      <input type="hidden" id="registerType" name="account_type" value="${role}">
      <div class="qw-form-section"><div class="qw-section-heading"><span>${icon('user')}</span><div><h2>Account details</h2><p>Enter your personal and academic information.</p></div></div>
        <div class="qw-name-grid">
          <label class="form-label">First name <span class="required">*</span><input name="first_name" autocomplete="given-name" minlength="2" maxlength="60" placeholder="e.g. John Gabriel" required></label>
          <label class="form-label">Middle name <span class="qw-optional">(Optional)</span><input name="middle_name" autocomplete="additional-name" maxlength="60" placeholder="e.g. M. or Maria"></label>
          <label class="form-label">Last name <span class="required">*</span><input name="last_name" autocomplete="family-name" minlength="2" maxlength="60" placeholder="e.g. Dela Cruz" required></label>
        </div>
        <p class="qw-name-help">Enter your name as written on your records. Middle name or initial is optional.</p>
        <div class="qw-form-two"><label class="form-label"><span><span id="registrationNumberCaption">${alumni?'Former student number':'Student number'}</span> <span class="required">*</span></span><input name="student_number" minlength="5" maxlength="24" pattern="[A-Za-z0-9][A-Za-z0-9-]{4,23}" placeholder="${alumni?'e.g. 2018-12345':'e.g. 2026-12345'}" required></label>
        <label class="form-label">Email address <span class="required">*</span><input type="email" name="email" maxlength="254" autocomplete="email" placeholder="you@example.com" required></label></div>
      </div>
      <div class="qw-form-section"><div class="qw-section-heading"><span>${icon('shield')}</span><div><h2>Set your password</h2><p>Protect your account with a strong password.</p></div></div>
        <div class="qw-form-two"><label class="form-label">Create password <span class="required">*</span><span class="qw-input-wrap"><input id="registerPass" type="password" name="password" minlength="10" maxlength="128" autocomplete="new-password" placeholder="Create password" required><button type="button" data-action="toggle-auth-password" data-target="registerPass" aria-label="Show password">${icon('eye')}</button></span></label>
        <label class="form-label">Confirm password <span class="required">*</span><span class="qw-input-wrap"><input id="registerConfirm" type="password" name="confirm_password" minlength="10" maxlength="128" autocomplete="new-password" placeholder="Confirm password" required><button type="button" data-action="toggle-auth-password" data-target="registerConfirm" aria-label="Show password">${icon('eye')}</button></span></label></div>
        <small class="qw-form-hint">At least 10 characters, with uppercase, lowercase, a number, and a symbol.</small>
      </div>
      <div class="qw-verify-note">${icon('bell')}<div><strong>Email verification required</strong><p>We'll email you a verification link. Your account can't be used until you've verified your email address. Links expire after 24 hours.</p></div></div>
      <label class="qw-privacy-consent"><input type="checkbox" name="consent" value="yes" required><span>I agree to the <button type="button" data-action="privacy">Privacy Notice</button> and understand this is a simulated academic project.</span></label>
      <p id="registerError" class="auth-error hidden" role="alert"></p><button type="submit" id="registerSubmit" class="qw-cta qw-register-submit">Create ${role.toLowerCase()} account ${icon('arrow')}</button>
    </form>
    <div class="qw-register-footer">Already registered? <button type="button" data-action="login">Sign in</button></div>
  </section></div><footer class="qw-marketing-footer"><span>© ${new Date().getFullYear()} QueueWise · Academic prototype</span><span>Requests are not official university submissions.</span></footer></div>`;
}
function switchRegistrationRole(role) {
  if (!['Student','Alumni'].includes(role)) return;
  state.registerRole=role;
  const alumni=role==='Alumni';
  $('#registerType').value=role;
  $('#registerEyebrow').textContent=`${role.toUpperCase()} REGISTRATION`;
  $('#registerHeadline').textContent=`Create your ${role.toLowerCase()} account.`;
  $('#registerIntro').textContent=alumni?'An alumni account gives you a private workspace for graduate credential requests and collection updates.':'A student account gives you a private workspace for academic requirements and request status updates.';
  $('#registrationNumberCaption').textContent=alumni?'Former student number':'Student number';
  $('#registerSubmit').textContent=`Create ${role.toLowerCase()} account →`;
  const number=$('#registerForm [name="student_number"]');
  number.placeholder=alumni?'e.g. 2018-12345':'e.g. 2026-12345';
  $$('[data-register-role]').forEach(button=>{
    const selected=button.dataset.registerRole===role;
    button.classList.toggle('selected',selected);
    button.setAttribute('aria-pressed',selected?'true':'false');
  });
}
function forgotPasswordPage() {
  return authFrame(`<div class="auth-signin-icon">${icon('lock')}</div><p class="eyebrow">ACCOUNT RECOVERY</p>
    <h2>Forgot your password?</h2><p class="auth-card-intro">Enter your account identifier. We'll send a secure password reset link to the registered recovery address if the account is eligible.</p>
    <form id="forgotPasswordForm" class="form-stack">
    <label class="form-label">Registered email address or registrar username<input name="identifier" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="254" required value="${escapeHtml(state.recoveryEmail||'')}" placeholder="Enter your email or username"></label>
    <p class="form-hint">Students and alumni: use your verified email. Registrar: use your username to send a link to the authorized recovery email, or enter that email if it is not shared with a student or alumni account.</p>
    <p id="recoveryError" class="auth-error hidden" role="alert"></p><p id="recoveryResult" class="auth-private-note hidden" role="status"></p>
    <button type="submit" id="recoverySubmit" class="button primary full">${icon('bell')} Send reset link</button></form>
    <p class="form-hint" style="margin-top:16px">The link expires in 30 minutes. Never share it. Your Google account password is not required.</p><button class="button outline full" data-action="recovery-login">Back to sign in</button>`);
}
function resetPasswordPage() {
  const token=new URLSearchParams(location.hash.split('?')[1]||'').get('token')||'';
  const valid=/^[A-Za-z0-9_-]{32,128}$/.test(token);
  return authFrame(`<div class="auth-signin-icon">${icon('lock')}</div><p class="eyebrow">ACCOUNT RECOVERY</p><h2>Set a new password.</h2>
    <p class="auth-card-intro">Choose a new QueueWise password. Your account and document requests will stay intact.</p>
    ${valid?`<form id="resetPasswordForm" class="form-stack">
    <label class="form-label">New password<span class="qw-input-wrap"><input id="resetNewPassword" name="new_password" type="password" autocomplete="new-password" minlength="10" maxlength="128" required><button type="button" data-action="toggle-auth-password" data-target="resetNewPassword" aria-label="Show password">${icon('eye')}</button></span></label>
    <label class="form-label">Confirm new password<span class="qw-input-wrap"><input id="resetConfirmPassword" name="confirm_password" type="password" autocomplete="new-password" minlength="10" maxlength="128" required><button type="button" data-action="toggle-auth-password" data-target="resetConfirmPassword" aria-label="Show password">${icon('eye')}</button></span></label>
    <p class="form-hint">At least 10 characters, uppercase, lowercase, a number and a symbol.</p><p id="resetError" class="auth-error hidden" role="alert"></p><button type="submit" id="resetSubmit" class="button primary full">Reset password ${icon('arrow')}</button></form>`:`<p class="auth-private-note">This link is missing or invalid. Request a new password reset email.</p>`}
    <button class="button outline full" style="margin-top:16px" data-action="forgot-password">Request a new link</button><button class="button outline full" style="margin-top:8px" data-action="recovery-login">Back to sign in</button>`);
}
function verifyEmailPage() {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  const token = params.get('token') || '';
  const linkValid = /^[A-Za-z0-9_-]{32,128}$/.test(token);
  return authFrame(`<div class="auth-signin-icon">${icon('shield')}</div><p class="eyebrow">ACCOUNT SECURITY</p>
    <h2>Verify your email.</h2><p class="auth-card-intro">Open the verification link we emailed to you, then confirm your account. Links expire after 24 hours.</p>
    ${linkValid?`<form id="verifyEmailForm" class="form-stack"><p class="auth-private-note">${icon('check')} Verification link detected. Click below to activate your account.</p><p class="auth-error hidden" id="verificationError" role="alert"></p><button class="button primary full auth-submit" type="submit" id="verifySubmit">Verify my email ${icon('arrow')}</button></form>`:`<p class="auth-private-note">${icon('info')} No active verification link found. Check your inbox, or send a new verification email.</p>`}
    <form id="resendVerificationForm" class="form-stack" style="margin-top:24px">
      <label class="form-label">Registered email address<input name="email" type="email" required autocomplete="email" maxlength="254" placeholder="you@example.com" value="${escapeHtml(state.verificationEmail)}"></label>
      <p id="resendError" class="auth-error hidden" role="alert"></p><button class="button outline full" id="resendSubmit" type="submit">Resend verification email ${icon('arrow')}</button>
    </form><div class="auth-form-bottom"><span>Verified already?</span><button class="inline-link" data-action="login">Go to sign in ${icon('arrow')}</button></div>`,false);
}
function hero({staff=false}={}) {
  const label = staff?'REGISTRAR CONTROL CENTER':'DOCUMENT REQUEST PORTAL';
  const title = staff?'Your registrar workspace, simplified.':'A smarter way to request documents.';
  const description = staff?'Monitor the queue, review the latest requests, and process academic documents with confidence.':'Submit your request online, keep your reference ID, and follow its progress—all in one convenient place.';
  return `<section class="hero"><div class="hero-copy"><div class="hero-label">${label}</div><h1>${title}</h1><p>${description}</p><div class="hero-actions">${staff?button(`${icon('layers')} Open request queue`,'go-requests','white'):button(`${icon('plus')} New document request`,'go-requests','white')}${staff?autoRefreshBadge(true):button('Track my request','focus-track','transparent')}</div></div><div class="hero-art" aria-hidden="true"><div class="art-page"><div class="art-line" style="margin-top:47px"></div><div class="art-line short"></div><div class="art-line"></div><div class="art-check">${icon('check')}</div></div><div class="art-small">${icon('document')}</div></div></section>`;
}
function stat(label,number,caption,symbol) { return `<article class="stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon">${icon(symbol)}</span></div><strong>${number}</strong><p class="stat-caption">${caption}</p></article>`; }
// Native buttons support mouse, keyboard (Enter/Space), and assistive technologies.
function dashboardStat(label,number,caption,symbol,detail) {
  return `<button type="button" class="stat-card stat-card-link" data-action="open-dashboard-card" data-detail="${detail}" aria-label="Open ${escapeHtml(label)} details"><span class="stat-top"><span>${escapeHtml(label)}</span><span class="stat-icon">${icon(symbol)}</span></span><strong>${escapeHtml(number)}</strong><span class="stat-caption">${escapeHtml(caption)}</span><span class="stat-card-cta">View details ${icon('arrow')}</span></button>`;
}

// A compact, decorative avatar for registrar-only request identities.
function requesterAvatar(r) {
  const name=String(r.requester_name||'').trim();
  const initial=Array.from(name)[0]?.toUpperCase()||'?';
  const key=String(r.portal_user_id||name).toLowerCase();
  let hash=0;for(const char of key)hash=(Math.imul(hash,31)+char.codePointAt(0))>>>0;
  const version=r.requester_photo_version, id=r.portal_user_id;
  const showPhoto=isStaff()&&Number.isSafeInteger(id)&&id>0&&typeof version==='string'&&/^[a-f0-9]{32}$/.test(version);
  return `<span class="requester-avatar avatar-tone-${hash%8}" aria-hidden="true"><span>${escapeHtml(initial)}</span>${showPhoto?`<img class="requester-photo" src="/api/admin/requester-photo/${id}?v=${version}" alt="" loading="lazy" decoding="async">`:''}</span>`;
}
// If an upload is removed or an image request fails, reveal the initial underneath.
document.addEventListener('error',event=>{if(event.target?.classList?.contains('requester-photo'))event.target.remove();},true);
function adminDashboard() {
  const data=state.adminData, stats=data.stats;
  const recent=data.requests.slice(0,8);
  return hero({staff:true})+`<section class="admin-priority-grid"><section class="panel pad admin-queue-panel"><div class="panel-header" style="padding:0 0 16px"><div><span class="eyebrow">PENDING QUEUE</span><h2>Process next request</h2><p>Open the highest-priority pending request in a popup review panel without leaving the dashboard.</p></div>${icon('layers')}</div><div class="quick-next compact"><small>NEXT DOCUMENT REQUEST</small><strong>${escapeHtml(data.next_id||'Queue is clear')}</strong><div class="next-details"><span>${stats.pending} pending</span><span>Auto-ranked by score</span></div>${button(`${icon('check')} Process next request`,'process-next','primary',stats.pending?'':'disabled')}</div></section>${adminHolidayBanner()}</section><section class="admin-welcome"><div><span class="eyebrow">REGISTRAR REQUEST MONITORING</span><h2>Student and alumni transactions</h2><p>Review incoming document requests, prepare releases, and confirm collection. Open the next pending request in a modal for faster review with less scrolling.</p></div><div class="admin-welcome-actions">${button(`${icon('document')} View requests`,'go-requests','outline')}${button(`${icon('check')} Claimed / Released`,'go-claimed','primary')}</div></section>
    <section class="stat-grid admin-stat-grid">${stat('Student Requests',stats.students,'Submitted by students','user')}${stat('Alumni Requests',stats.alumni,'Submitted by alumni','user')}${stat('Pending Queue',stats.pending,'Waiting for processing','clock')}${stat('Approved for Pickup',stats.ready_to_claim,'Awaiting physical collection','document')}${stat('Claimed / Released',stats.claimed,'Confirmed handovers','check')}${stat('All Requests',stats.total,'Including legacy records','layers')}</section>
    ${(stats.missed_pickup||stats.reschedule_requested)?`<div class="pickup-warning" role="status"><span>${icon('calendar')} <strong>Pickup follow-ups:</strong> ${stats.missed_pickup||0} missed appointment(s) · ${stats.reschedule_requested||0} reschedule request(s)</span>${button('Review missed pickups','view-missed','outline sm')}${button('Review reschedule requests','view-reschedules','outline sm')}</div>`:''}
    <div class="section-grid registrar-dashboard-grid"><section class="panel registrar-list-panel"><div class="panel-header"><div><h2 id="recentRequestsHeading">Recent student &amp; alumni requests</h2><p>Latest submissions and current status. Open details for full information.</p></div><button class="text-button" data-action="go-requests">View all ${icon('arrow')}</button></div>${registrarCompactTable(recent,{heading:'recentRequestsHeading',mode:'recent'})||empty('No requests yet','Student and alumni submissions will appear here once received.')}</section><section class="panel pad ready-collection-panel"><div class="panel-header" style="padding:0 0 16px"><div><h2>Ready for collection</h2><p>Document requests already approved for pickup and waiting for physical handover.</p></div>${icon('document')}</div><div class="quick-next ready-summary"><small>READY DOCUMENTS</small><strong>${stats.ready_to_claim}</strong><div class="next-details"><span>Awaiting physical collection</span><span>Registrar only</span></div>${button('Manage requests','go-requests','outline')}</div></section></div>
    <div class="panel pad"><div class="panel-header" style="padding:0 0 18px"><div><h2>Data structure monitoring</h2><p>FIFO arrival log, priority min-heap and separate-chaining hash lookup</p></div><span class="badge status-info">Live demonstration</span></div><div class="adt-row"><div class="adt-card"><span>${icon('list')}</span><div><strong>FIFO Arrival Queue</strong><p>${stats.total} request IDs retained in arrival order</p></div></div><div class="adt-card"><span>${icon('layers')}</span><div><strong>Binary Min-Heap</strong><p>${stats.heap_entries} pending • ${stats.heap_valid?'Valid heap':'Needs attention'}</p></div></div><div class="adt-card"><span>${icon('search')}</span><div><strong>Chained Hash Table</strong><p>${stats.hash_entries} records • ${stats.hash_buckets} buckets</p></div></div></div></div>`;
}
function requesterDashboard() {
 const items=state.myRequests||[];
 const active=items.filter(isOwnActive).length;
 const ready=items.filter(isOwnReady).length;
 const claimed=items.filter(r=>effectiveStatus(r)==='Claimed').length;
 const missed=items.filter(r=>effectiveStatus(r)==='Missed Pickup').length;
 const reschedulePending=items.filter(r=>effectiveStatus(r)==='Reschedule Requested').length;
 const alumni=isAlumni();
 const heading=alumni?'Alumni dashboard':'Student dashboard';
 const subtitle=alumni?'Your graduate document requests, status history and collection updates.':'Your academic document requests, required dates and progress updates.';
 const title=alumni?'Your next chapter, supported.':'Stay on track with your academic documents.';
 const intro=alumni?'Request transcripts and certificates for employment, graduate studies or credential verification. Follow each request from submission to pickup.':'Request academic documents for scholarships, enrollment, graduation or transfer. Know when your records are ready for collection.';
 return pageHeading(heading,subtitle,button(`${icon('plus')} New request`,'new-request'))+
  `<section class="requester-banner ${alumni?'alumni-portal':'student-portal'}"><div><p class="eyebrow">${alumni?'ALUMNI PORTAL':'STUDENT PORTAL'} · ${escapeHtml(state.user.display_name.split(' ')[0])}</p><h2>${title}</h2><p>${intro}</p></div><div class="requester-banner-symbol">${icon(alumni?'shield':'document')}</div></section>
  <section class="stat-grid">${dashboardStat('My Requests',items.length,'Requests on your account','document','tracked')}${dashboardStat('Active Requests',active,'Pending, processing or awaiting pickup','clock','active')}${dashboardStat('Ready to Collect',ready,'Available after registrar approval','bell','ready')}${dashboardStat('Claimed',claimed,'Confirmed handovers','check','completed')}</section>
  ${(missed||reschedulePending)?`<div class="pickup-warning" role="status"><span>${icon('info')} ${missed?`<strong>${missed} missed pickup(s).</strong> Request a new appointment in My Requests.`:''} ${reschedulePending?`${reschedulePending} request(s) awaiting registrar rescheduling.`:''}</span>${button('Open My Requests','my-requests','outline sm')}</div>`:''}
  <section class="role-info-row"><div class="role-info-icon">${icon(alumni?'shield':'calendar')}</div><div><strong>${alumni?'Alumni Document Services':'Student Academic Records'}</strong><p>${alumni?'Request employment, graduate-school or credential documents with your former student number.':'Use your student number to submit academic records requests and monitor deadlines.'}</p></div>${button('New document request','new-request','outline')}</section>
  <section class="panel"><div class="panel-header"><div><h2>${alumni?'My alumni requests':'My student requests'}</h2><p>Visible only to your verified ${alumni?'alumni':'student'} account</p></div><div class="heading-actions">${autoRefreshBadge()}${button('Submit another','go-requests','outline')}</div></div>${ownRequestList()}</section>`;
}
// Inline needed-by picker. Lives ONLY in New Document Request, never a separate page.
// Use local calendar dates and never convert a user's chosen day into UTC.
const dateKey = dt => `${dt.getFullYear()}-${String(dt.getMonth()+1).padStart(2,'0')}-${String(dt.getDate()).padStart(2,'0')}`;
const parseCalendarDate = key => /^\d{4}-\d{2}-\d{2}$/.test(key||'') ? new Date(Number(key.slice(0,4)), Number(key.slice(5,7))-1, Number(key.slice(8,10))) : new Date();
// National holidays only. Proclamations 1006 (2025), 1189, 1264 and 1427 (2026).
// Update this table when new proclamations are issued. No estimated dates or local holidays.
const PH_HOLIDAYS = Object.freeze({
  "2026-01-01": {
    "name": "New Year's Day",
    "type": "regular"
  },
  "2026-02-17": {
    "name": "Chinese New Year",
    "type": "nonworking"
  },
  "2026-02-25": {
    "name": "EDSA People Power Anniversary",
    "type": "working"
  },
  "2026-03-20": {
    "name": "Eid'l Fitr",
    "type": "regular"
  },
  "2026-04-02": {
    "name": "Maundy Thursday",
    "type": "regular"
  },
  "2026-04-03": {
    "name": "Good Friday",
    "type": "regular"
  },
  "2026-04-04": {
    "name": "Black Saturday",
    "type": "nonworking"
  },
  "2026-04-09": {
    "name": "Araw ng Kagitingan",
    "type": "regular"
  },
  "2026-05-01": {
    "name": "Labor Day",
    "type": "regular"
  },
  "2026-05-27": {
    "name": "Eid'l Adha",
    "type": "regular"
  },
  "2026-06-12": {
    "name": "Independence Day",
    "type": "regular"
  },
  "2026-08-21": {
    "name": "Ninoy Aquino Day",
    "type": "nonworking"
  },
  "2026-08-31": {
    "name": "National Heroes Day",
    "type": "regular"
  },
  "2026-11-01": {
    "name": "All Saints' Day",
    "type": "nonworking"
  },
  "2026-11-02": {
    "name": "All Souls' Day",
    "type": "nonworking"
  },
  "2026-11-30": {
    "name": "Bonifacio Day",
    "type": "regular"
  },
  "2026-12-08": {
    "name": "Feast of the Immaculate Conception",
    "type": "nonworking"
  },
  "2026-12-24": {
    "name": "Christmas Eve",
    "type": "nonworking"
  },
  "2026-12-25": {
    "name": "Christmas Day",
    "type": "regular"
  },
  "2026-12-30": {
    "name": "Rizal Day",
    "type": "regular"
  },
  "2026-12-31": {
    "name": "Last Day of the Year",
    "type": "nonworking"
  },
  "2027-01-01": {
    "name": "New Year's Day",
    "type": "regular"
  },
  "2027-02-06": {
    "name": "Chinese New Year",
    "type": "nonworking"
  },
  "2027-02-25": {
    "name": "EDSA People Power Anniversary",
    "type": "working"
  },
  "2027-03-25": {
    "name": "Maundy Thursday",
    "type": "regular"
  },
  "2027-03-26": {
    "name": "Good Friday",
    "type": "regular"
  },
  "2027-03-27": {
    "name": "Black Saturday",
    "type": "nonworking"
  },
  "2027-04-09": {
    "name": "Araw ng Kagitingan",
    "type": "regular"
  },
  "2027-05-01": {
    "name": "Labor Day",
    "type": "regular"
  },
  "2027-06-12": {
    "name": "Independence Day",
    "type": "regular"
  },
  "2027-08-21": {
    "name": "Ninoy Aquino Day",
    "type": "nonworking"
  },
  "2027-08-30": {
    "name": "National Heroes Day",
    "type": "regular"
  },
  "2027-11-01": {
    "name": "All Saints' Day",
    "type": "nonworking"
  },
  "2027-11-02": {
    "name": "All Souls' Day",
    "type": "nonworking"
  },
  "2027-11-30": {
    "name": "Bonifacio Day",
    "type": "regular"
  },
  "2027-12-08": {
    "name": "Feast of the Immaculate Conception",
    "type": "nonworking"
  },
  "2027-12-24": {
    "name": "Christmas Eve",
    "type": "nonworking"
  },
  "2027-12-25": {
    "name": "Christmas Day",
    "type": "regular"
  },
  "2027-12-30": {
    "name": "Rizal Day",
    "type": "regular"
  },
  "2027-12-31": {
    "name": "Last Day of the Year",
    "type": "nonworking"
  }
});
const HOLIDAY_TYPES = Object.freeze({regular:'Regular holiday',nonworking:'Special non-working day',working:'Special working day'});
const holidayFor = key => Object.hasOwn(PH_HOLIDAYS,key) ? PH_HOLIDAYS[key] : null;
const holidayText = holiday => `${holiday.name} · ${HOLIDAY_TYPES[holiday.type]}`;
const holidayWarning = holiday => holiday.type === 'working' ? 'Special working day; normal weekday rules apply.' : 'National holiday; actual collection availability may differ. Confirm with the registrar.';
function holidayMonthMarkup(focus) {
  const prefix=dateKey(focus).slice(0,7);
  const entries=Object.entries(PH_HOLIDAYS).filter(([key])=>key.startsWith(prefix));
  const year=focus.getFullYear();
  const coverage=year===2026||year===2027;
  return `<div class="needed-holidays"><div class="needed-holiday-heading">${icon('calendar')} <strong>Philippine holidays</strong></div>${entries.length?`<ul class="needed-holiday-list">${entries.map(([key,h])=>`<li><span class="holiday-marker holiday-${h.type}" aria-hidden="true"></span><strong>${Number(key.slice(8))}</strong><span>${escapeHtml(h.name)}<small>${HOLIDAY_TYPES[h.type]}</small></span></li>`).join('')}</ul>`:coverage?'<p>No holidays listed for this month.</p>':''}<p>${coverage?'National dates as proclaimed. Local closures and later announcements are not included.':'Official holiday list is not included for this year yet.'}${year===2027?' Eid dates are pending separate proclamations.':''}</p></div>`;
}
const registrarDayOpen = key => /^\d{4}-\d{2}-\d{2}$/.test(key||'') && [1,2,3,4].includes(parseCalendarDate(key).getDay());
const nextOpenDay = key => { const d=parseCalendarDate(key); for(let i=0;i<7 && ![1,2,3,4].includes(d.getDay());i++)d.setDate(d.getDate()+1); return dateKey(d); };
const registrarPickupValid = value => {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value||'')) return false;
  const day=value.slice(0,10), hour=Number(value.slice(11,13));
  return pickupDayOpen(day) && hour>=8 && hour<17;
};
// Holiday closures apply to actual pickup appointments, not requested deadlines.
const pickupHolidayClosed = key => ['regular','nonworking'].includes(holidayFor(key)?.type);
const pickupDayOpen = key => registrarDayOpen(key) && !pickupHolidayClosed(key);
const manilaToday = () => state.today || new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Manila',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function pickupDateLimit(){const d=parseCalendarDate(manilaToday());d.setDate(d.getDate()+365);return dateKey(d);}
function suggestedPickup(){const d=parseCalendarDate(manilaToday());d.setDate(d.getDate()+1);while(!pickupDayOpen(dateKey(d)))d.setDate(d.getDate()+1);return dateKey(d)+'T08:00';}
function holidayInline(key){const h=holidayFor(key);return h?`<small class="admin-holiday-inline"><span class="holiday-marker holiday-${h.type}" aria-hidden="true"></span> ${escapeHtml(holidayText(h))}${pickupHolidayClosed(key)?' · No new pickup appointments':''}</small>`:'';}
function pickupTimeValue(value){return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value||'')?value.slice(11,16):'08:00';}
function pickupSummaryLabel(value){if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value||''))return 'Select date and time';const stamp=`${value}:00+08:00`;return new Intl.DateTimeFormat('en-PH',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:true,timeZone:'Asia/Manila'}).format(new Date(stamp)).replace(',', '');}
function syncPickupSummary(){const field=$('#reviewPickupAt'),label=$('#pickupSummaryValue');if(field&&label)label.textContent=pickupSummaryLabel(field.value);}
function setPickupDateTime(day,time){const field=$('#reviewPickupAt');if(!field||!day)return;const safeTime=/^\d{2}:\d{2}$/.test(time||'')?time:pickupTimeValue(field.value);field.value=`${day}T${safeTime}`;state.pickupCalendarAnchor=day;syncPickupSummary();updatePickupWarning();redrawPickupCalendar();}
function adminHolidayBanner(){
  const today=manilaToday(), entry=Object.entries(PH_HOLIDAYS).find(([key])=>key>=today);
  return `<section class="role-info-row admin-holiday-banner admin-holiday-side"><div class="role-info-icon">${icon('calendar')}</div><div><strong>${entry?(entry[0]===today?'Holiday today':'Next national holiday'):'Philippine holidays'}</strong><p>${entry?`${dayLabel(entry[0])} · ${escapeHtml(holidayText(entry[1]))}`:'No further dates in the included official holiday list.'}</p>${entry&&pickupHolidayClosed(entry[0])?'<small>New pickup appointments are unavailable on this date.</small>':''}</div></section>`;
}
function pickupCalendarMarkup(value){
  const today=manilaToday(), chosen=(value||'').slice(0,10), focus=parseCalendarDate(state.pickupCalendarAnchor||chosen||today), timeValue=pickupTimeValue(value);
  const first=new Date(focus.getFullYear(),focus.getMonth(),1), offset=(first.getDay()+6)%7;
  const count=Math.ceil((offset+new Date(focus.getFullYear(),focus.getMonth()+1,0).getDate())/7)*7;
  const cells=Array.from({length:count},(_,i)=>{
    const d=new Date(first);d.setDate(1-offset+i);const key=dateKey(d),h=holidayFor(key),disabled=key<today||key>pickupDateLimit()||!pickupDayOpen(key);
    const desc=[dayLabel(key),h?holidayText(h):'',pickupHolidayClosed(key)?'No pickup appointments':!registrarDayOpen(key)?'Registrar closed Friday–Sunday':disabled?'Unavailable':''].filter(Boolean).join(' · ');
    return `<button type="button" class="needed-day ${d.getMonth()!==focus.getMonth()?'outside':''} ${key===today?'is-today':''} ${key===chosen?'is-selected':''} ${h?'has-holiday holiday-'+h.type:''}" data-pickup-day="${key}" aria-label="${escapeHtml(desc)}" title="${escapeHtml(desc)}" aria-pressed="${key===chosen}" ${disabled?'disabled':''}><span>${d.getDate()}</span>${h?`<span class="holiday-marker holiday-${h.type}" aria-hidden="true"></span>`:''}</button>`;
  }).join('');
  return `<div class="needed-calendar-head"><div><p class="eyebrow">PICKUP DATE</p><h3>${new Intl.DateTimeFormat('en-PH',{month:'long',year:'numeric'}).format(focus)}</h3></div><div class="needed-calendar-controls"><button type="button" data-pickup-nav="today" class="needed-calendar-today">Today</button><button type="button" data-pickup-nav="prev" aria-label="Previous pickup month">‹</button><button type="button" data-pickup-nav="next" aria-label="Next pickup month">›</button></div></div><div class="pickup-calendar-layout"><div class="pickup-calendar-main"><div class="needed-weekdays">${['M','T','W','T','F','S','S'].map((x,i)=>`<span aria-label="${['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][i]}">${x}</span>`).join('')}</div><div class="needed-day-grid">${cells}</div></div><aside class="pickup-calendar-side"><div class="pickup-time-grid"><label class="form-label pickup-time-control">Pickup time<input id="reviewPickupTime" type="time" required step="60" min="08:00" max="16:59" value="${timeValue}"></label><div class="pickup-selection-copy"><span>SELECTED SCHEDULE</span><small class="pickup-selection-time">${formatTimeLabel(timeValue)}</small><strong>${value ? dayLabel(value.split('T')[0]) : 'Choose a pickup date'}</strong><small>Choose a date above, then adjust the pickup time.</small></div></div>${holidayMonthMarkup(focus)}</aside></div><p class="registrar-hours-note pickup-calendar-reminder">Regular and special non-working holidays, Friday–Sunday, and dates outside the booking window are unavailable for pickup. Choose a date and time here before confirming.</p>`;
}

function updatePickupWarning(){
  const field=$('#reviewPickupAt'), warning=$('#pickupScheduleWarning');if(!field||!warning)return;
  const value=field.value,day=value.slice(0,10),h=holidayFor(day);
  const invalid=!registrarPickupValid(value)||day<manilaToday()||day>pickupDateLimit();
  warning.textContent=!value?'Choose a pickup date and time.':pickupHolidayClosed(day)?holidayText(h)+'. No new pickup appointments on this date.':!registrarDayOpen(day)?'Registrar closed Friday–Sunday. Choose Monday–Thursday.':day<manilaToday()||day>pickupDateLimit()?'Choose a future pickup within 365 days.':!registrarPickupValid(value)?'Outside office hours. Choose 8:00 AM to before 5:00 PM.':(h?holidayText(h)+'. ':'')+'Valid weekday and office hours; final availability is checked on submission.';
  warning.classList.toggle('is-invalid',invalid);
}
function redrawPickupCalendar(){const cal=$('#pickupCalendarContent');if(cal)cal.innerHTML=pickupCalendarMarkup($('#reviewPickupAt')?.value);syncPickupSummary();}
function movePickupMonth(direction){
  const today=manilaToday();if(direction==='today')state.pickupCalendarAnchor=today;
  else {const d=parseCalendarDate(state.pickupCalendarAnchor||$('#reviewPickupAt')?.value?.slice(0,10)||today);d.setDate(1);d.setMonth(d.getMonth()+(direction==='prev'?-1:1));if(dateKey(d).slice(0,7)<today.slice(0,7)||dateKey(d).slice(0,7)>pickupDateLimit().slice(0,7))return;state.pickupCalendarAnchor=dateKey(d);}
  redrawPickupCalendar();
}
function choosePickupDay(day){
  const field=$('#reviewPickupAt');if(!field||!pickupDayOpen(day)||day<manilaToday()||day>pickupDateLimit())return;
  setPickupDateTime(day, field.value.slice(11,16)||pickupTimeValue(field.value));
  $('#reviewPickupTime')?.focus();
}
function pickerMonthMarkup() {
  const today = state.today || dateKey(new Date());
  const chosen = state.selectedCalendarDay || state.requestDate || nextOpenDay(today);
  const focus = parseCalendarDate(state.calendarAnchor || chosen);
  const title = new Intl.DateTimeFormat('en-PH', {month:'long',year:'numeric'}).format(focus);
  const first = new Date(focus.getFullYear(), focus.getMonth(),1);
  const start = new Date(first);
  start.setDate(first.getDate() - ((first.getDay()+6)%7));
  const limit = dateKey(new Date(parseCalendarDate(today).getFullYear()+3,parseCalendarDate(today).getMonth(),parseCalendarDate(today).getDate()));
  // Render only the week rows needed by this month (4, 5 or 6), not six blank rows every time.
  const monthOffset = (first.getDay()+6)%7;
  const daysInMonth = new Date(focus.getFullYear(), focus.getMonth()+1, 0).getDate();
  const calendarCellCount = Math.ceil((monthOffset+daysInMonth)/7)*7;
  const cells=Array.from({length:calendarCellCount},(_,i)=>{
    const date=new Date(start);date.setDate(start.getDate()+i);
    const key=dateKey(date), closed=!registrarDayOpen(key), disabled=key<today||key>limit||closed;
    const outside=date.getMonth()!==focus.getMonth(), holiday=holidayFor(key);
    const description=[dayLabel(key),holiday?holidayText(holiday):'',closed?'Registrar closed Friday–Sunday':disabled?'Unavailable':''].filter(Boolean).join(' · ');
    return `<button type="button" class="needed-day ${outside?'outside':''} ${key===today?'is-today':''} ${key===chosen?'is-selected':''} ${holiday?'has-holiday holiday-'+holiday.type:''}" data-needed-day="${key}" aria-label="${escapeHtml(description)}" title="${escapeHtml(description)}" aria-pressed="${key===chosen}" ${disabled?'disabled':''}><span>${date.getDate()}</span>${holiday?`<span class="holiday-marker holiday-${holiday.type}" aria-hidden="true"></span>`:''}</button>`;
  }).join('');
  return `<div class="needed-calendar-head"><div><p class="eyebrow">SELECT DATE NEEDED</p><h3>${title}</h3></div><div class="needed-calendar-controls"><button type="button" class="needed-calendar-today" data-needed-nav="today">Today</button><button type="button" data-needed-nav="prev" aria-label="Previous month">‹</button><button type="button" data-needed-nav="next" aria-label="Next month">›</button></div></div>
   <div class="needed-calendar-layout">
     <div class="needed-calendar-main">
       <div class="needed-weekdays">${['M','T','W','T','F','S','S'].map((x,i)=>`<span aria-label="${['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'][i]}">${x}</span>`).join('')}</div>
       <div class="needed-day-grid">${cells}</div>
     </div>
     <aside class="needed-calendar-side">
       ${holidayMonthMarkup(focus)}
     </aside>
   </div>
   <p class="registrar-hours-note needed-calendar-reminder" role="note">${REGISTRAR_HOURS_NOTE} Friday–Sunday dates are unavailable.</p>
   <div class="needed-calendar-footer"><div><span>YOUR CHOICE</span><strong>${dayLabel(chosen)}</strong><small>This is your requested date, not a promised release date.</small>${holidayFor(chosen)?`<small class="needed-holiday-selection">${escapeHtml(holidayText(holidayFor(chosen)))}. ${escapeHtml(holidayWarning(holidayFor(chosen)))}</small>`:''}</div><button class="button primary" type="button" data-action="apply-needed-date" ${chosen<today||chosen>limit||!registrarDayOpen(chosen)?'disabled':''}>${icon('check')} Use this date</button></div>`;
}
function dateNeededWidget() {
  const selected=state.requestDate;
  return `<div class="form-label full-span needed-date-field"><span>Date Needed <span class="required">*</span></span>
    <input type="hidden" id="dateNeededValue" name="deadline" value="${escapeHtml(selected)}">
    <div class="needed-date-box"><span class="needed-calendar-symbol">${icon('calendar')}</span><div class="needed-date-copy"><small>WHEN DO YOU NEED YOUR DOCUMENT?</small><strong id="dateNeededLabel">${selected?dayLabel(selected):'Select your preferred date'}</strong><span>Registrar staff will see this date when reviewing your request.</span><span id="selectedHolidayNote" class="needed-holiday-selection" ${holidayFor(selected)?'':'hidden'}>${holidayFor(selected)?escapeHtml(holidayText(holidayFor(selected))+'. '+holidayWarning(holidayFor(selected))):''}</span></div><button type="button" class="button outline" id="openDatePicker" data-action="toggle-needed-picker" aria-expanded="${state.pickerOpen}" aria-controls="neededCalendarContent">${icon('calendar')} ${selected?'Change date':'Choose date'}</button></div>
    <p id="neededDateError" class="registrar-validation-note is-invalid" role="status" hidden></p>
    <div class="needed-calendar ${state.pickerOpen?'':'hidden'}" id="neededCalendarContent">${pickerMonthMarkup()}</div>
    <small class="needed-date-helper">Select a Monday–Thursday Date Needed (up to 3 years ahead). Friday, Saturday and Sunday are closed. This date affects the priority score, but release still needs registrar approval.</small><p class="registrar-hours-note needed-date-helper" role="note">${REGISTRAR_HOURS_NOTE} Requests with Friday–Sunday needed dates cannot be submitted.</p>
  </div>`;
}
function redrawNeededPicker(){
  const picker=$('#neededCalendarContent'); if(!picker)return;
  picker.classList.toggle('hidden',!state.pickerOpen);
  if(state.pickerOpen)picker.innerHTML=pickerMonthMarkup();
  const button=$('#openDatePicker');if(button){button.setAttribute('aria-expanded',String(state.pickerOpen));button.innerHTML=`${icon('calendar')} ${state.requestDate?'Change date':'Choose date'}`;}
}
function moveNeededMonth(direction){
  if(direction==='today'){state.selectedCalendarDay=nextOpenDay(state.today);state.calendarAnchor=state.today;}
  else {
    const focus=parseCalendarDate(state.calendarAnchor || state.today);
    focus.setDate(1); focus.setMonth(focus.getMonth()+(direction==='prev'?-1:1));
    const minimum=parseCalendarDate(state.today);
    if(focus.getFullYear()<minimum.getFullYear()-1 || focus.getFullYear()>minimum.getFullYear()+4)return;
    state.calendarAnchor=dateKey(focus);
  }
  redrawNeededPicker();
}
function setNeededDateError(message){const note=$('#neededDateError');if(note){note.textContent=message;note.hidden=!message;}}
function chooseNeededDate(day){
  const today=state.today || dateKey(new Date());
  const max=new Date(parseCalendarDate(today)); max.setFullYear(max.getFullYear()+3);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day||'') || day<today || day>dateKey(max)) {
    setNeededDateError('Choose today or a future date within three years.');return;
  }
  if(!registrarDayOpen(day)){setNeededDateError('The Registrar is closed Friday–Sunday. Please choose Monday–Thursday.');return;}
  setNeededDateError('');
  state.selectedCalendarDay=day;
  state.calendarAnchor=day;
  redrawNeededPicker();
}
function applyNeededDate(){
  const day=state.selectedCalendarDay;
  const today=state.today || dateKey(new Date());
  const max=new Date(parseCalendarDate(today));max.setFullYear(max.getFullYear()+3);
  if(!day || day<today || day>dateKey(max)){setNeededDateError('Choose a valid date first.');return;}
  if(!registrarDayOpen(day)){setNeededDateError('The Registrar is closed Friday–Sunday. Choose Monday–Thursday.');return;}
  state.requestDate=day;state.pickerOpen=false;
  setNeededDateError('');
  const input=$('#dateNeededValue'), label=$('#dateNeededLabel');
  if(input)input.value=day;
  if(label)label.textContent=dayLabel(day);
  const holiday=holidayFor(day), holidayNote=$('#selectedHolidayNote');
  if(holidayNote){holidayNote.hidden=!holiday;holidayNote.textContent=holiday?holidayText(holiday)+'. '+holidayWarning(holiday):'';}
  redrawNeededPicker();
}
// Shared read-only request details for the authenticated Student and Alumni portals.
function requesterRowActions(r) {
  const details=staffRowAction(r,'my-request-details','info','View details for');
  const action=canCancel(r)?staffRowAction(r,'open-cancel','close','Cancel request'):canRequestReschedule(r)?staffRowAction(r,'open-reschedule','calendar','Request new pickup date for'):'';
  return `<div class="staff-row-actions requester-row-actions">${details}${action}</div>`;
}
// Filters operate exclusively on the private, account-owned request collection.
const requesterStatusOptions=['Pending','Processing','Pickup Scheduled','Claimed','Missed Pickup','Reschedule Requested','Declined','Cancelled'];
const requesterFilterIds=['ownRequestSearch','ownRequestStatus','ownRequestDocument','ownRequestSort'];
let ownFilterOwner='', ownFilterScopes=new Map();
function ownRequestFilters(scope='main') {
  const owner=activityIdentity();
  if(owner!==ownFilterOwner){ownFilterOwner=owner;ownFilterScopes.clear();}
  if(!ownFilterScopes.has(scope))ownFilterScopes.set(scope,{query:'',status:'',document:'',sort:'newest'});
  return ownFilterScopes.get(scope);
}
function ownRequestScope(){return isDetailView(state.view)?state.view:'main';}
// The API's Ready for Release value marks the actual collection window;
// keep the public badge Pickup Scheduled, without relying on the device clock.
function isOwnReady(r){return r.status==='Ready for Release'&&!!r.approved_at&&!!r.pickup_at&&effectiveStatus(r)==='Pickup Scheduled';}
function isOwnActive(r){return !['Processed','Claimed','Cancelled','Declined'].includes(effectiveStatus(r));}
function ownRequestRows(scope='main') {
  if(!isRequester())return [];
  const rows=state.myRequests||[];
  if(scope==='active')return rows.filter(isOwnActive);
  if(scope==='completed')return rows.filter(r=>effectiveStatus(r)==='Claimed');
  if(scope==='ready')return rows.filter(isOwnReady);
  return rows;
}
function filteredOwnRequests(scope='main') {
  const f=ownRequestFilters(scope), term=normalizeAdminSearch(f.query), query=term.split(' ').filter(Boolean), id=copiedRequestId(term);
  const rows=ownRequestRows(scope).filter(r=>{
    const docs=documentList(r);
    const status=effectiveStatus(r);
    const searchable=normalizeAdminSearch([r.public_id,...docs,status,r.purpose,r.deadline,r.submission_date,dayLabel(r.deadline),dayLabel(r.submission_date)].filter(Boolean).join(' '));
    const matches=id?adminSearchMatches(r,term,[r.public_id]):query.every(word=>searchable.includes(word));
    return (!f.status||status===f.status)&&(!f.document||docs.includes(f.document))&&matches;
  });
  if(f.sort==='oldest')rows.reverse();
  if(f.sort==='deadline')rows.sort((a,b)=>String(a.deadline||'9999').localeCompare(String(b.deadline||'9999')));
  return rows;
}
function ownRequestResults(scope='main') {
  const rows=filteredOwnRequests(scope), total=ownRequestRows(scope).length;
  return `<p class="own-filter-count" role="status">Showing <strong>${rows.length}</strong> of ${total} requests</p>${rows.length||!total?myRequestsTable(rows):empty('No matching requests','Try another search term or clear the filters.',button('Clear filters','clear-own-filters','outline'))}`;
}
function ownRequestList(scope='main') {
  const f=ownRequestFilters(scope);
  const docs=[...new Set([...(state.documents||[]),...ownRequestRows().flatMap(documentList)])].sort((a,b)=>a.localeCompare(b));
  const options=(values,selected)=>values.map(([v,label])=>`<option value="${escapeHtml(v)}" ${v===selected?'selected':''}>${escapeHtml(label)}</option>`).join('');
  return `<div class="own-request-filter-panel"><div class="own-request-filters" role="group" aria-label="Search and filter my requests"><label class="own-search-field"><span>Search requests</span><span class="own-search-wrap">${icon('search')}<input class="filter-input" type="search" id="ownRequestSearch" maxlength="160" placeholder="Reference ID, document, purpose…" value="${escapeHtml(f.query)}" autocomplete="off"></span></label><label><span>Status</span><select class="filter-select" id="ownRequestStatus">${options([['','All statuses'],...requesterStatusOptions.map(x=>[x,x])],f.status)}</select></label><label><span>Document</span><select class="filter-select" id="ownRequestDocument">${options([['','All documents'],...docs.map(x=>[x,x])],f.document)}</select></label><label><span>Sort by</span><select class="filter-select" id="ownRequestSort">${options([['newest','Newest first'],['oldest','Oldest first'],['deadline','Date needed']],f.sort)}</select></label><button type="button" class="button outline own-filter-clear" data-action="clear-own-filters">${icon('close')} Clear</button></div><div id="ownRequestResults">${ownRequestResults(scope)}</div></div>`;
}
function updateOwnRequestResults(){
  if(!isRequester())return;
  const target=$('#ownRequestResults');if(!target)return;
  target.innerHTML=ownRequestResults(ownRequestScope());
  // Keep the snapshot in sync without replacing focused filter controls.
  // A later poll still reconciles other sections with the current server data.
  state.lastWorkspaceMarkup=null;
}
function clearOwnRequestFilters(){
  if(!isRequester())return;
  Object.assign(ownRequestFilters(ownRequestScope()),{query:'',status:'',document:'',sort:'newest'});
  for(const [id,value] of requesterFilterIds.map((id,i)=>[id,['','','','newest'][i]])){const field=$('#'+id);if(field)field.value=value;}
  updateOwnRequestResults();
}
function myRequestsTable(items) {
  if(!items?.length) return empty('No requests yet','Create a request for one or more documents to see them here.',button('New request','new-request','primary'));
  const guide=`<div class="requester-table-guide"><span>${icon('info')} Details</span>${items.some(canCancel)?`<span>${icon('close')} Cancel request</span>`:''}${items.some(r=>!canCancel(r)&&canRequestReschedule(r))?`<span>${icon('calendar')} Request new pickup date</span>`:''}</div>`;
  return `${guide}<div class="table-wrap requester-compact-wrap"><table class="data-table requester-compact-table" role="table" aria-label="My document requests"><colgroup><col class="requester-col-id"><col class="requester-col-doc"><col class="requester-col-date"><col class="requester-col-status"><col class="requester-col-actions"></colgroup><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">Reference</th><th scope="col" role="columnheader">Documents</th><th scope="col" role="columnheader">Date needed</th><th scope="col" role="columnheader">Status / pickup</th><th scope="col" role="columnheader">Actions</th></tr></thead><tbody role="rowgroup">${items.map(r=>{
    const docs=documentList(r);
    return `<tr role="row">
    <td role="cell" class="main-cell requester-id-cell" data-label="Reference">${escapeHtml(r.public_id)}</td>
    <td role="cell" class="requester-doc-cell" data-label="Documents"><span class="requester-doc-preview">${escapeHtml(docs[0]||'—')}</span>${docs.length>1?`<span class="staff-doc-count">+${docs.length-1} more</span>`:''}</td>
    <td role="cell" class="requester-date-cell" data-label="Date needed">${dayLabel(r.deadline)}</td>
    <td role="cell" class="requester-status-cell" data-label="Status / pickup">${statusBadge(effectiveStatus(r))}${r.pickup_at?`<span class="requester-pickup-preview">${icon('calendar')} ${datetime(r.pickup_at)}</span>`:''}</td>
    <td role="cell" class="requester-actions-cell" data-label="Actions">${requesterRowActions(r)}</td>
  </tr>`;}).join('')}</tbody></table></div>`;
}
function myRequestDetails(r) {
  const field=(label,value,wide=false)=>`<div class="staff-detail-field${wide?' staff-detail-wide':''}"><dt>${label}</dt><dd>${value}</dd></div>`;
  return `<div class="staff-detail-identity"><div><span class="eyebrow">REFERENCE NUMBER</span><h3>${escapeHtml(r.public_id)}</h3></div>${statusBadge(effectiveStatus(r))}</div>
    <dl class="staff-detail-grid">
      ${field('Requested documents',`<div class="doc-chip-list">${documentsMarkup(r)||'—'}</div>`,true)}
      ${field('Purpose',escapeHtml(r.purpose||'—'),true)}
      ${field('Submitted on',dayLabel(r.submission_date))}
      ${field('Date needed',dayLabel(r.deadline))}
      ${field('Why this date?',escapeHtml(r.date_reason||'No date explanation (legacy record)'),true)}
      ${r.declined_reason?field('Decline reason',escapeHtml(r.declined_reason),true):''}
      ${r.cancelled_reason?field('Cancellation reason',escapeHtml(r.cancelled_reason),true):''}
      ${r.reschedule_requested_at?field('New pickup date requested',escapeHtml(r.reschedule_reason||'—'),true):''}
      ${effectiveStatus(r)==='Missed Pickup'?field('Pickup missed','The Registrar closed at 5:00 PM without confirmed collection. Please request another appointment.',true):''}
      ${field('Collection schedule',r.pickup_at?`<strong>${datetime(r.pickup_at)}</strong><p>${escapeHtml(r.pickup_note||'Collection at the registrar')}</p><p class="pickup-cutoff-note">${PICKUP_CUTOFF_NOTE}</p>`:'To be scheduled by registrar',true)}
    </dl><div class="staff-detail-footer"><button type="button" class="button outline" data-close="myRequestDetailsModal">Close</button></div>`;
}
function publicDashboard() {
  const current=state.publicTracked;
  const active=current.filter(x=>!['Processed','Claimed','Cancelled','Declined'].includes(x.request.status)).length;
  const completed=current.filter(x=>['Processed','Claimed'].includes(x.request.status)).length;
  return hero()+`<section class="stat-grid">${dashboardStat('My Tracked Requests',current.length,'Stored on this browser','document','tracked')}${dashboardStat('Active Requests',active,'Pending or in progress','clock','active')}${dashboardStat('Completed Requests',completed,'Marked as processed','check','completed')}${dashboardStat('Online Portal','PWA','Available while server is running','shield','portal')}</section>
    <div class="section-grid"><section class="panel pad"><div class="panel-header" style="padding:0 0 13px"><div><h2>Track a document request</h2><p>Enter your assigned reference number for an instant status check.</p></div>${icon('search')}</div><form class="tracker-form" data-form="track"><input class="filter-input" aria-label="Request ID" id="homeTrackInput" name="request_id" placeholder="Example: REQ-0001" required pattern="REQ-[0-9]{4,}" maxlength="24"><button class="button primary" type="submit">${icon('search')} Check status</button></form><div id="inlineTrackResult" class="tracker-result"></div><div class="divider"></div><div class="panel-header" style="padding:0 0 17px"><div><h2>Recently tracked</h2><p>Your requests remembered on this device</p></div></div>${recentTracked()}</section>
    <section class="panel pad"><div class="panel-header" style="padding:0 0 5px"><div><h2>Getting started is easy</h2><p>Three simple steps from request to processing</p></div></div><div class="step-list"><div class="step-item"><div class="step-no">01</div><div><strong>Fill in the request form</strong><p>Select your document type, category, and Date Needed, then submit your complete name.</p></div></div><div class="step-item"><div class="step-no">02</div><div><strong>Keep your reference ID</strong><p>QueueWise automatically generates a unique ID for every successful submission.</p></div></div><div class="step-item"><div class="step-no">03</div><div><strong>Check your request status</strong><p>Use your reference ID anytime to view pending, processing, and completed stages.</p></div></div></div><div class="tip-box">${icon('info')}<span>QueueWise is an academic prototype. It does not submit official document requests to the university.</span></div></section></div>`;
}
// The four dashboard cards open actual bookmarkable pages. For signed-in users
// every row comes from /api/my/requests; anonymous pages use minimal public
// tracking data for request IDs previously entered on this browser.
function dashboardDetailPage(view) {
  const own=isRequester();
  const isGuest=!state.user;
  const titles={tracked:own?'My Requests':'My Tracked Requests',active:'Active Requests',completed:own?'Claimed Documents':'Completed Requests',ready:'Ready to Collect',portal:'Online Portal & PWA'};
  const summaries={tracked:own?'Document requests submitted through your verified account.':'Request IDs you previously tracked on this browser.',active:'Requests that still need processing, approval or pickup.',completed:own?'Documents whose physical pickup was confirmed by the registrar.':'Processing-completed or physically claimed requests.',ready:'Documents approved by the registrar and waiting for collection.',portal:'Install QueueWise, access your account, and learn how to track your documents.'};
  const top=pageHeading(titles[view],summaries[view],button(`${icon('arrow')} Back to Dashboard`,'go-dashboard','outline'));
  if(view==='portal') return top+`<section class="detail-hero panel pad"><span class="detail-hero-icon">${icon('shield')}</span><div><span class="eyebrow">PROGRESSIVE WEB APP</span><h2>QueueWise on your device</h2><p>Install the portal from your browser when installation is supported. You can open the app from your home screen, but submitting requests and checking live status still require internet/server access.</p><div class="detail-actions">${button(`${icon('document')} Install QueueWise`,'install','primary')}${button('How the system works','help','outline')}</div></div></section><section class="detail-grid"><div class="panel pad"><h2>Access your portal</h2><p class="panel-subtitle">Sign in to see only your own Student or Alumni document requests.</p><div class="detail-actions">${state.user?button('My profile','profile','outline'):button('Sign in','login','primary')}${!state.user?button('Create an account','register','outline'):button('My requests','my-requests','outline')}</div></div><div class="panel pad"><h2>Installation information</h2><p class="panel-subtitle">Chrome or Edge may offer an Install button. If the native prompt is unavailable, use the browser menu and choose Install app or Add to home screen when offered.</p><div class="tip-box">${icon('info')}<span>Offline mode shows a basic information page; it does not submit or retrieve document requests without the server.</span></div></div></section>`;
  const rows=own?(state.myRequests||[]):(state.publicTracked||[]);
  const statusOf=x=>own?x.status:x.request.status;
  const includesRow=x=>view==='tracked'||(view==='active'?!['Processed','Claimed','Cancelled','Declined'].includes(statusOf(x)):view==='completed'?(own?statusOf(x)==='Claimed':['Processed','Claimed'].includes(statusOf(x))):view==='ready'&&own&&statusOf(x)==='Ready for Release');
  const selected=own?ownRequestRows(view):rows.filter(includesRow);
  const title=own?'My document requests':'Tracked request history';
  const statusNote=view==='completed'&&!own?`<div class="tip-box">${icon('info')}<span>“Processed” means preparation completed; it does not guarantee the document was approved for release or collected. “Claimed” confirms physical handover.</span></div>`:'';
  const privacy=isGuest?`<div class="tip-box">${icon('shield')}<span>These are request IDs saved in this browser only, not a verified list of account-owned documents. Sign in for private Student/Alumni requests.</span></div>`:`<div class="tip-box">${icon('shield')}<span>Only records belonging to your verified ${escapeHtml(state.user.role)} account appear here.</span></div>`;
  const table=own?ownRequestList(view):selected.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Request ID</th><th>Status</th><th>Submitted</th><th>View</th></tr></thead><tbody>${selected.map(x=>`<tr><td class="main-cell">${escapeHtml(x.request.id)}</td><td>${statusBadge(x.request.status)}</td><td>${dayLabel(x.request.submitted_at)}</td><td><button class="row-action" data-action="show-tracked-detail" data-id="${escapeHtml(x.request.id)}">View status</button></td></tr>`).join('')}</tbody></table></div>`:empty('No matching requests yet','This section will update when a tracked request reaches the matching status.',own?button('New document request','new-request','primary'):button('Sign in or register','login','primary'));
  return top+`<section class="detail-intro panel pad"><div><span class="eyebrow">LIVE REQUEST STATUS</span><h2>${selected.length} ${selected.length===1?'request':'requests'} ${view==='tracked'?'tracked':view==='active'?'active':view==='completed'?'completed':view==='ready'?'ready for collection':''}</h2><p>${escapeHtml(summaries[view])}</p></div><span class="detail-count">${selected.length}</span></section><section class="panel"><div class="panel-header"><div><h2>${title}</h2><p>${escapeHtml(summaries[view])}</p></div>${autoRefreshBadge()}</div>${table}</section>${statusNote}${privacy}${!own?`<section class="panel pad" style="margin-top:18px"><h2>Track a different reference ID</h2><form class="tracker-form" data-form="track"><input class="filter-input" name="request_id" placeholder="REQ-0001" aria-label="Request ID" required pattern="REQ-[0-9]{4,}" maxlength="24"><button type="submit" class="button primary">Check status</button></form><div id="inlineTrackResult" class="tracker-result"></div></section>`:''}`;
}
function recentTracked() {
  return state.publicTracked.length?`<div class="table-wrap"><table class="data-table"><thead><tr><th>Request ID</th><th>Status</th><th>Submitted</th><th></th></tr></thead><tbody>${state.publicTracked.slice(0,5).map(x=>`<tr><td class="main-cell">${escapeHtml(x.request.id)}</td><td>${statusBadge(x.request.status)}</td><td>${dayLabel(x.request.submitted_at)}</td><td><button class="row-action" data-action="quick-track" data-id="${escapeHtml(x.request.id)}">View</button></td></tr>`).join('')}</tbody></table></div>`:empty('No tracked requests yet','After submitting a request, your reference number will appear here.',button('Submit a request','go-requests','light'));
}
function publicRequests() {
 if (!isRequester()) return pageHeading('Document request','Sign in or create an account to submit documents, or track an existing reference ID.')+
   `<section class="panel pad guest-request-prompt"><div class="auth-signin-icon">${icon('user')}</div><h2>Start with your Student / Alumni account</h2><p>Both students and alumni use the same registration page. Your requests and statuses will stay linked to your account.</p><div class="guest-actions">${button('Create account','register','primary')}${button('Sign in','login','outline')}</div></section>`+
   `<section class="panel pad" style="margin-top:18px"><h2>Track by reference ID</h2><p class="panel-subtitle">For previously submitted requests, you can still check a minimal status using the request ID.</p><form class="tracker-form" data-form="track"><input class="filter-input" name="request_id" placeholder="REQ-0001" required pattern="REQ-[0-9]{4,}" maxlength="24" aria-label="Request ID"><button class="button light" type="submit">Track</button></form><div id="inlineTrackResult"></div></section>`;
 const alumni=isAlumni();
 const mine=state.myRequests||[];
 const pending=mine.filter(r=>effectiveStatus(r)==='Pending').length;
 const processing=mine.filter(r=>effectiveStatus(r)==='Processing').length;
 const ready=mine.filter(isOwnReady).length;
 const claimed=mine.filter(r=>effectiveStatus(r)==='Claimed').length;
 const heading=alumni?'My Alumni Document Requests':'My Student Document Requests';
 const desc=alumni?'Only requests submitted with your verified Alumni account appear here.':'Only requests submitted with your verified Student account appear here.';
 const mineMarkup=`<section class="requester-mine-banner panel"><div><span class="eyebrow">${alumni?'ALUMNI':'STUDENT'} · MY REQUESTS</span><h2>Your documents, your account.</h2><p>Only documents you requested are listed here. Other students and alumni cannot view your records. Registrar approval is required before collection.</p></div><div class="requester-mine-icon">${icon('document')}</div></section>
 <div class="mine-request-stats">${stat('My Requests',mine.length,'Submitted by your account','document')}${stat('Pending',pending,'Awaiting processing','clock')}${stat('Processing',processing,'Approved for preparation','shield')}${stat('Ready to Collect',ready,'Approved by registrar','check')}</div>
 <section class="panel"><div class="panel-header"><div><h2>${alumni?'My alumni requests':'My student requests'}</h2><p>${mine.length} document request(s) belonging to your account</p></div><span class="badge status-info">Private to you</span></div>${ownRequestList()}<div class="mine-privacy-note">${icon('shield')}<span>Requests are linked to your verified account, not just your name or student number. Claimed: ${claimed}.</span></div></section>`;
 const modeTabs=`<div class="my-request-switch" role="group" aria-label="Document request sections"><button type="button" class="${state.requestMode==='mine'?'selected':''}" data-action="my-requests" aria-pressed="${state.requestMode==='mine'}">${icon('document')} My Requests (${mine.length})</button><button type="button" class="${state.requestMode==='new'?'selected':''}" data-action="new-request" aria-pressed="${state.requestMode==='new'}">${icon('plus')} New Request</button></div>`;
 const requestFormMarkup = `<div class="form-layout"><section class="panel form-section"><p class="eyebrow">NEW DOCUMENT REQUEST</p><h2>Request details</h2><p class="section-subtext">Your name and student number are linked to your ${escapeHtml(state.user.role)} account.</p>
 <form id="requestForm" class="form-grid">
 <input type="hidden" name="requester_name" value="${escapeHtml(state.user.display_name)}">
 <label class="form-label full-span">Full name<input value="${escapeHtml(state.user.display_name)}" readonly></label>
 <label class="form-label">Account type<select id="requesterType" disabled><option>${escapeHtml(state.user.role)}</option></select></label>
 <label class="form-label">${alumni?'Former student number':'Student number'}<input value="${escapeHtml(state.user.student_number)}" readonly></label>
 <fieldset class="form-label full-span doc-picker"><legend>Documents to request <span class="required">*</span> <small>(select up to 5)</small></legend><div class="doc-option-grid">${state.documents.map(x=>`<label class="doc-option"><input type="checkbox" name="document_types" value="${escapeHtml(x)}" ${state.requestDraft?.document_types?.includes(x)?'checked':''}><span>${icon('document')} ${escapeHtml(x)}</span></label>`).join('')}</div><small>All selected documents share one reference ID and one Date Needed.</small></fieldset>
 <label class="form-label"><span>Requester category <span class="required">*</span></span><select name="category" required><option value="">Select request category</option>${state.categories.map(x=>`<option value="${escapeHtml(x)}" ${state.requestDraft?.category===x?'selected':''}>${escapeHtml(x)}</option>`).join('')}</select></label>
 <label class="form-label full-span"><span>Purpose <span class="required">*</span></span><textarea name="purpose" minlength="6" maxlength="180" required rows="3" placeholder="${alumni?'e.g. Employment, graduate studies, credential verification':'e.g. Scholarship, graduation, enrollment, transfer'}">${escapeHtml(state.requestDraft?.purpose || '')}</textarea></label>
 ${dateNeededWidget()}
 <label class="form-label full-span"><span>Why do you need the documents on this date? <span class="required">*</span></span><textarea name="date_reason" minlength="10" maxlength="500" required rows="3" placeholder="e.g. Scholarship application closes on this date; I need the records before the deadline.">${escapeHtml(state.requestDraft?.date_reason||'')}</textarea><small>The registrar will read this explanation before deciding and scheduling collection.</small></label>
 <div class="submit-wrap full-span"><small>This is an academic simulation, not an official university request.</small><button type="submit" class="button primary" id="submitRequestButton">Submit document request ${icon('arrow')}</button></div>
 </form></section><div><section class="panel pad"><p class="eyebrow">YOUR ACCOUNT</p><h2 style="font-size:17px;margin-bottom:12px">${escapeHtml(state.user.role)} · ${escapeHtml(state.user.student_number)}</h2><p class="panel-subtitle">Your request will be queued automatically, and your status will update when the registrar takes action.</p><div class="step-list"><div class="step-item"><span class="step-no">1</span><div><strong>Submit your details</strong><p>Select one or more documents, explain your preferred date, and submit.</p></div></div><div class="step-item"><span class="step-no">2</span><div><strong>Receive a request ID</strong><p>The system records arrival and calculates the priority score.</p></div></div><div class="step-item"><span class="step-no">3</span><div><strong>Track until claimed</strong><p>Wait for a registrar decision and scheduled pickup date before collection. Staff will confirm once your document is received.</p></div></div></div></section><section class="panel pad" style="margin-top:18px"><h2 style="font-size:17px">My recent requests</h2>${myRequestsTable(state.myRequests.slice(0,4))}</section></div></div>`;
 return pageHeading(heading,desc,autoRefreshBadge()+button(`${icon('plus')} New request`,'new-request','primary'))+modeTabs+(state.requestMode==='new'?requestFormMarkup:mineMarkup);
}
function renderTrackCard(data) {
  const r=data.request;
  return `<div class="track-detail"><div class="id-line"><strong>${escapeHtml(r.id)}</strong>${statusBadge(r.status)}</div><p><strong>Submitted:</strong> ${dayLabel(r.submitted_at)}</p><p><strong>Last updated:</strong> ${datetime(r.updated_at)}</p>${r.processed_at?`<p><strong>Processed:</strong> ${datetime(r.processed_at)}</p>`:''}${r.claimed_at?`<p><strong>Claimed / Received:</strong> ${datetime(r.claimed_at)}</p>`:''}<div class="timeline">${data.events.map(event=>`<div class="timeline-item"><span class="timeline-bullet"></span><div><strong>${escapeHtml(event.status)}</strong><p>${escapeHtml(event.message)}</p><small>${datetime(event.created_at)}</small></div></div>`).join('')}</div></div>`;
}
function adminRequests() {
  const stats=state.adminData.stats;
  return pageHeading('Document requests','View students and alumni, process documents, and confirm that documents have been received.',`${autoRefreshBadge()}${button(`${icon('plus')} Load sample data`,'seed','light')}${button(`${icon('check')} Process next`,'process-next','primary',stats.pending?'':'disabled')}`)+`<div class="top-tools"><div class="tab-bar" role="tablist"><button type="button" data-staff-tab="all" class="${state.staffTab==='all'?'active':''}">All requests</button><button type="button" data-staff-tab="priority" class="${state.staffTab==='priority'?'active':''}">Priority ranking</button><button type="button" data-staff-tab="arrival" class="${state.staffTab==='arrival'?'active':''}">FIFO arrivals</button></div></div><div class="filters"><input class="filter-input" id="staffSearch" placeholder="Search ID, name, document…" value="${escapeHtml(state.search)}" aria-label="Filter requests"><select class="filter-select" id="requesterFilter" aria-label="Filter requester type">${['All','Student','Alumni','Not specified'].map(t=>`<option value="${t}" ${state.requesterFilter===t?'selected':''}>${t==='All'?'All requester types':t}</option>`).join('')}</select><select class="filter-select" id="staffFilter" aria-label="Filter status">${['All',...requesterStatusOptions].map(s=>`<option value="${s}" ${state.filter===s?'selected':''}>${s==='All'?'All statuses':s}</option>`).join('')}</select></div><section class="panel staff-requests-panel"><div class="panel-header"><div><h2 id="tableHeading">${state.staffTab==='priority'?'Priority ranking':state.staffTab==='arrival'?'FIFO arrival history':'All document requests'}</h2><p id="tableDescription">${state.staffTab==='priority'?'Highest score first, with deadline and arrival tie-breakers.':state.staffTab==='arrival'?'Original arrival order, including claimed requests.':'Staff can update progress and confirm pickup when documents are ready.'}</p></div><span class="badge status-info" id="recordCount">${stats.total} records</span></div><div class="staff-table-guide"><span>${icon('info')} Details</span><span>${icon('eye')} Review / update</span></div><div id="staffTable"></div></section><div class="queue-summary"><span class="online-pip"></span><span>Scores refreshed on <strong>${todayLabel()}</strong></span><span>•</span><span>Min-heap verified: <strong>${stats.heap_valid?'Yes':'No'}</strong></span><span>•</span><span>Hash buckets: <strong>${stats.hash_buckets}</strong></span></div>`;
}
function staffRowAction(r, action, symbol, label) {
  const name=`${label} ${r.public_id}`;
  return `<button class="staff-row-icon" type="button" data-action="${action}" data-id="${escapeHtml(r.public_id)}" aria-label="${escapeHtml(name)}" title="${escapeHtml(name)}" aria-haspopup="dialog">${icon(symbol)}</button>`;
}
function nextStatusOptions(r) {
  return `<div class="staff-row-actions">${staffRowAction(r,'request-details','info','View details for')}${staffRowAction(r,'review-request','eye','Review')}</div>`;
}
// One four-column layout for all registrar request lists. Secondary fields live in the details dialog.
function registrarCompactTable(rows,{heading,mode='all'}={}) {
  if(!rows.length)return '';
  const rank=mode==='priority',arrival=mode==='arrival',claimed=mode==='claimed';
  const header=rank?'Rank / ID':arrival?'Arrival / ID':'Request ID';
  const person=claimed?'Received by / documents':'Requester / documents';
  return `<div class="table-wrap staff-compact-wrap registrar-list-wrap"><table class="data-table staff-compact-table registrar-compact-table" role="table" aria-labelledby="${heading}"><colgroup><col class="registrar-col-id"><col class="registrar-col-person"><col class="registrar-col-status"><col class="registrar-col-actions"></colgroup><thead role="rowgroup"><tr role="row"><th scope="col" role="columnheader">${header}</th><th scope="col" role="columnheader" class="registrar-person-heading"><span>${person}</span></th><th scope="col" role="columnheader">Status</th><th scope="col" role="columnheader">Actions</th></tr></thead><tbody role="rowgroup">${rows.map((r,i)=>{
    const docs=documentList(r),status=claimed?'Claimed':effectiveStatus(r);
    return `<tr role="row"><td role="cell" class="main-cell staff-id-cell" data-label="${header}"><div class="staff-id-line">${rank||arrival?`<span class="rank-number" title="${arrival?'Arrival':'Rank'}">${escapeHtml(arrival?r.arrival_number??'—':i+1)}</span>`:''}<span>${escapeHtml(r.public_id)}</span></div>${rank&&status==='Pending'?`<small class="registrar-score-preview">Score: ${Number(r.priority_score).toFixed(2)}</small>`:''}</td>
      <td role="cell" class="staff-person-cell" data-label="${person}"><div class="requester-identity"><span class="registrar-avatar-slot">${requesterAvatar(r)}</span><div class="requester-identity-copy"><div class="staff-person-line"><strong>${escapeHtml(r.requester_name)}</strong><span class="requester-pill">${escapeHtml(requesterLabel(r))}</span></div><div class="staff-document-line"><span class="staff-doc-preview">${escapeHtml(docs[0]||'—')}</span>${docs.length>1?`<span class="staff-doc-count">+${docs.length-1} more</span>`:''}</div></div></div></td>
      <td role="cell" class="staff-status-cell" data-label="Status">${statusBadge(status)}</td><td role="cell" class="staff-actions-cell" data-label="Actions">${mode==='recent'||claimed?`<div class="staff-row-actions">${staffRowAction(r,'request-details','info','View details for')}</div>`:nextStatusOptions(r)}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function staffRequestDetails(r) {
  const field=(label,value,wide=false)=>`<div class="staff-detail-field${wide?' staff-detail-wide':''}"><dt>${label}</dt><dd>${value}</dd></div>`;
  return `<div class="staff-detail-identity"><div class="requester-identity requester-identity-large">${requesterAvatar(r)}<div class="requester-identity-copy"><span class="eyebrow">${escapeHtml(r.public_id)}</span><h3>${escapeHtml(r.requester_name)}</h3></div></div>${statusBadge(effectiveStatus(r))}</div>
    <dl class="staff-detail-grid">
      ${field('Arrival number',escapeHtml(r.arrival_number??'—'))}
      ${field('Requester type',escapeHtml(requesterLabel(r)))}
      ${field('Requested documents',`<div class="doc-chip-list">${documentsMarkup(r)||'—'}</div>`,true)}
      ${field('Purpose',escapeHtml(r.purpose||'Not stated'),true)}
      ${field('Date Needed / Reason',`<strong>${dayLabel(r.deadline)}</strong>${holidayInline(r.deadline)}<p>${escapeHtml(r.date_reason||'Legacy: no reason')}</p>`,true)}
      ${field('Pickup schedule',r.pickup_at?datetime(r.pickup_at)+holidayInline(r.pickup_at.slice(0,10)):'Not scheduled')}
      ${field('Score',effectiveStatus(r)==='Pending'?Number(r.priority_score).toFixed(2):'—')}
      ${r.pickup_note?field('Pickup instructions',escapeHtml(r.pickup_note),true):''}
      ${r.claimed_at?field('Claimed / Released at',datetime(r.claimed_at)):''}
      ${r.claimed_at||effectiveStatus(r)==='Claimed'?field('Confirmed by',escapeHtml(r.claimed_by||'Registrar staff')):''}
      ${r.declined_reason?field('Decline reason',escapeHtml(r.declined_reason),true):''}
      ${r.cancelled_reason?field('Cancellation reason',escapeHtml(r.cancelled_reason),true):''}
      ${r.reschedule_reason?field('Reschedule reason',escapeHtml(r.reschedule_reason),true):''}
    </dl><div class="staff-detail-footer"><button type="button" class="button outline" data-close="staffDetailsModal">Close</button></div>`;
}
function reviewRequestHtml(r) {
  const status=effectiveStatus(r);
  const closed=['Claimed','Declined','Cancelled'].includes(status);
  const canDecide=!closed&&!r.decision_at&&!r.approved_at;
  const canReschedule=!closed&&r.approved_at&&(status==='Missed Pickup'||status==='Reschedule Requested');
  const canSchedule=!closed&&r.decision_at&&(!r.approved_at||canReschedule);
  const canClaim=!closed&&r.approved_at&&!canReschedule;
  const deadlineReason=escapeHtml(r.date_reason||'Legacy record — no explanation provided');
  const localValue=suggestedPickup();
  return `<div class="review-card${canSchedule?' review-card-scheduling':canDecide?' review-card-decision':''}">
    <div class="review-overview"><span class="eyebrow">REQUEST DETAILS · ${escapeHtml(r.public_id)}</span><div class="requester-identity requester-identity-large">${requesterAvatar(r)}<h3 class="requester-identity-copy">${escapeHtml(r.requester_name)} <span class="requester-pill">${escapeHtml(requesterLabel(r))}</span></h3></div>
      <div class="review-meta"><div><small>Requested documents</small><div class="doc-chip-list">${documentsMarkup(r)}</div></div><div><small>Purpose</small><strong>${escapeHtml(r.purpose||'Not stated')}</strong></div><div><small>Date needed by requester</small><strong>${dayLabel(r.deadline)}</strong>${holidayInline(r.deadline)}</div><div><small>Why this date?</small><p>${deadlineReason}</p></div><div><small>Current status</small>${statusBadge(status)}</div><div><small>Priority score</small><strong>${Number(r.priority_score).toFixed(2)} / 100</strong></div></div>
      ${r.declined_reason?`<p class="decision-alert"><strong>Declined:</strong> ${escapeHtml(r.declined_reason)}</p>`:''}
      ${r.cancelled_reason?`<p class="decision-alert"><strong>Cancelled:</strong> ${escapeHtml(r.cancelled_reason)}</p>`:''}
      ${r.pickup_at?`<div class="pickup-summary"><strong>${icon('calendar')} ${canReschedule?'Previous pickup':'Pickup'}: ${datetime(r.pickup_at)}</strong>${holidayInline(r.pickup_at.slice(0,10))}<p>${escapeHtml(r.pickup_note||'No additional instructions')}</p><p class="pickup-cutoff-note">${PICKUP_CUTOFF_NOTE}</p></div>`:''}${r.reschedule_reason?`<p class="decision-alert"><strong>Reschedule request:</strong> ${escapeHtml(r.reschedule_reason)}</p>`:''}${status==='Missed Pickup'?`<p class="decision-alert">The scheduled pickup date reached the 5:00 PM closing time without confirmed collection. Assign a new schedule.</p>`:''}
    </div><div class="review-actions">
      ${canDecide?`<h3>Approve or decline</h3><p class="panel-subtitle">Approve to begin preparing the documents. When declining, a clear reason is required and will be visible to the requester.</p><label class="form-label">Decline reason<textarea id="reviewDeclineReason" rows="3" minlength="10" maxlength="500" placeholder="Explain why the request cannot be accepted."></textarea></label><div class="review-button-pair">${button('Approve request','approve-request','primary',`data-id="${escapeHtml(r.public_id)}"`)}${button('Decline request','decline-request','outline',`data-id="${escapeHtml(r.public_id)}"`)}</div>`:''}
      ${canSchedule?`<div class="schedule-collection-shell"><div class="schedule-copy-column"><h3>${canReschedule?'Reschedule document collection':'Schedule document collection'}</h3><p class="panel-subtitle">The registrar chooses when documents can be picked up. The requested Date Needed is a preference, not a guaranteed pickup date.</p><p class="pickup-cutoff-note" role="note">Pickup hours: Monday–Thursday, 8:00 AM to before 5:00 PM (Philippine time). Friday–Sunday and non-working holidays are closed.</p><small id="pickupScheduleWarning" class="registrar-validation-note" role="status">Friday–Sunday, non-working holidays and times outside 8:00 AM–before 5:00 PM are unavailable.</small><label class="form-label">Pickup instructions (optional)<textarea id="reviewPickupNote" rows="3" maxlength="500" placeholder="e.g. Bring a valid ID. Claim at Registrar Window 2."></textarea></label></div><div class="schedule-calendar-column"><input id="reviewPickupAt" type="hidden" required value="${localValue}"><details id="pickupCalendarPanel" class="pickup-calendar-panel" open><summary><span class="pickup-panel-title">${icon('calendar')} Scheduled pickup date &amp; time</span><span id="pickupSummaryValue" class="pickup-panel-value">${pickupSummaryLabel(localValue)}</span></summary><div id="pickupCalendarContent" class="needed-calendar">${pickupCalendarMarkup(localValue)}</div></details><div class="schedule-confirm">${button(canReschedule?'Confirm new pickup schedule':'Confirm pickup schedule','schedule-pickup','primary',`data-id="${escapeHtml(r.public_id)}"`)}</div></div></div>`:''}
      ${canClaim?`<h3>Confirm actual collection</h3><p class="panel-subtitle">Pickup is scheduled for <strong>${r.pickup_at?datetime(r.pickup_at):'not recorded (legacy)'}</strong>. Only confirm after the requester has actually received every document.</p>${button('Mark as Claimed','mark-claimed','primary',`data-id="${escapeHtml(r.public_id)}"`)}`:''}
      ${closed?`<div class="tip-box">${icon('shield')}<span>This request is finalized. Its history is preserved in SQLite.</span></div>`:''}
    </div></div>`;
}
function renderStaffRows() {
  const container=$('#staffTable'); if(!container) return;
  const data=state.adminData;
  let rows=state.staffTab==='priority'?data.priority:state.staffTab==='arrival'
    ? data.arrivals.map(id=>data.requests.find(x=>x.public_id===id)).filter(Boolean) : data.requests;
  const term=state.search;
  rows=rows.filter(r=>(state.filter==='All'||effectiveStatus(r)===state.filter) &&
    (state.requesterFilter==='All'||requesterLabel(r)===state.requesterFilter) &&
    adminSearchMatches(r,term,[r.public_id,r.requester_name,...documentList(r),r.category,requesterLabel(r)]));
  $('#recordCount').textContent=`${rows.length} record${rows.length===1?'':'s'}`;
  const html=registrarCompactTable(rows,{heading:'tableHeading',mode:state.staffTab})||empty('No matching requests','Try different filters. New Student and Alumni requests appear here after submission.');
  if(container.innerHTML!==html)container.innerHTML=html;
}
function claimedPage() {
  const stats=state.adminData.stats;
  return pageHeading('Claimed / Released','Confirmed pickups by students and alumni, recorded by authorized registrar staff.',autoRefreshBadge())+`<section class="stat-grid claim-stats">${stat('Claimed / Released',stats.claimed,'Pickup confirmed and recorded','check')}${stat('Approved for Pickup',stats.ready_to_claim,'Waiting for collection','document')}${stat('Student Requests',stats.students,'Total submitted by students','user')}${stat('Alumni Requests',stats.alumni,'Total submitted by alumni','user')}</section><div class="claim-info">${icon('info')}<span>A processed document is <strong>not</strong> automatically claimed. Open <strong>Document Request</strong>, click <strong>Approve for Release</strong> first, then confirm the handover with <strong>Mark as Claimed</strong>.</span></div><section class="panel registrar-list-panel"><div class="panel-header"><div><h2 id="claimedRequestsHeading">Received document log</h2><p>Open the information icon for release date, confirming staff and complete request details.</p></div><span class="badge status-info" id="claimedCount">${stats.claimed} records</span></div><div class="claim-search"><input class="filter-input" id="claimSearch" placeholder="Search reference ID, student/alumni, document…" value="${escapeHtml(state.claimSearch)}" aria-label="Search claimed requests"></div><div id="claimedTable"></div></section>`;
}
function renderClaimedRows() {
  const target=$('#claimedTable'); if(!target) return;
  const term=state.claimSearch;
  const rows=state.adminData.claimed.filter(r=>adminSearchMatches(r,term,[r.public_id,r.requester_name,r.document_type,...documentList(r),r.requester_type,r.claimed_by]));
  $('#claimedCount').textContent=`${rows.length} record${rows.length===1?'':'s'}`;
  const html=registrarCompactTable(rows,{heading:'claimedRequestsHeading',mode:'claimed'})||empty('No claimed requests yet','Once a document is marked Ready for Release and handed to its requester, the registrar can confirm it as Claimed.');
  if(target.innerHTML!==html)target.innerHTML=html;
}
function notificationsPage() {
  const entries = visibleNotifications();
  const unreadCount = entries.filter(item => !isNotificationRead(item)).length;
  const headerAction = button(`${icon('check')} Mark all as read`,'mark-read','outline',unreadCount?'':'disabled');
  const feedEntry = (item, title, body, meta, iconName='bell') => {
    const key = escapeHtml(notificationKey(item));
    const requestId = escapeHtml(extractNotificationRequestId(item));
    const unread = !isNotificationRead(item);
    return `<article class="feed-entry ${unread?'unread':''}" data-action="open-notification" data-key="${key}" data-request-id="${requestId}" tabindex="0" role="button" aria-label="Open notification: ${escapeHtml(title)}"><div class="feed-icon">${icon(iconName)}</div><div class="feed-body"><strong>${escapeHtml(title)}</strong><p>${escapeHtml(body)}</p><small>${meta}</small></div><div class="feed-entry-actions"><button type="button" class="icon-button feed-delete" data-action="delete-notification" data-key="${key}" aria-label="Delete notification">${icon('close')}</button>${unread?'<span class="unread-dot" aria-label="Unread"></span>':''}</div></article>`;
  };
  if (isStaff()) {
    return pageHeading('Notifications','All in-app request activity and registrar updates.',headerAction)+`<section class="panel pad"><div class="panel-header" style="padding:0 0 5px"><div><h2>Activity inbox</h2><p>${unreadCount} unread updates • ${entries.length} recent entries</p></div></div>${entries.length?`<div class="activity-feed">${entries.map(n=>feedEntry(n,n.title,n.message,datetime(n.created_at),'bell')).join('')}</div>`:empty('Your inbox is clear','New submissions and processing updates will appear here.')}</section>`;
  }
  if (isRequester()) {
    return pageHeading('Notifications', isAlumni()?'Status updates for your alumni requests.':'Status updates for your student requests.', headerAction)+`<section class="panel pad"><div class="panel-header"><div><h2>My updates</h2><p>${unreadCount} unread updates • ${entries.length} recent entries</p></div></div>${entries.length?`<div class="activity-feed">${entries.map(n=>feedEntry(n,`${n.public_id} · ${n.status}`,n.message,datetime(n.created_at),'bell')).join('')}</div>`:empty('No updates yet','Updates will appear when your requests change status.')}</section>`;
  }
  const updates=state.publicTracked.flatMap(track=>track.events.map(event=>({id:track.request.id,event}))).sort((a,b)=>b.event.created_at.localeCompare(a.event.created_at));
  return pageHeading('Notifications','Status activity for reference numbers saved on this browser.')+`<section class="panel pad"><div class="panel-header" style="padding:0 0 8px"><div><h2>My request updates</h2><p>These are in-app status records—not email, SMS, or push notifications.</p></div></div>${updates.length?`<div class="activity-feed">${updates.map(item=>`<div class="feed-entry"><div class="feed-icon">${icon('document')}</div><div class="feed-body"><strong>${escapeHtml(item.id)} · ${escapeHtml(item.event.status)}</strong><p>${escapeHtml(item.event.message)}</p><small>${datetime(item.event.created_at)}</small></div></div>`).join('')}</div>`:empty('No request activity yet','Once you submit or track a request on this device, its updates will appear here.',button('Create a request','go-requests','light'))}</section>`;
}
function avatarMarkup(user=state.user) {
  const initial=escapeHtml(user?.display_name?.trim()?.[0] || 'G');
  const version=user?.photo_version;
  return `<span class="avatar-initial">${initial}</span>${typeof version==='string'&&/^[a-f0-9]{32}$/.test(version)?`<img src="/api/profile/photo?v=${version}" alt="" decoding="async" class="account-photo">`:''}`;
}
function updateTopAvatar() {
  const top=$('#topAvatar');if(!top)return;
  const key=JSON.stringify([activityIdentity(),state.user?.display_name,state.user?.photo_version]);
  if(top.dataset.avatarKey!==key){top.innerHTML=avatarMarkup();top.dataset.avatarKey=key;}
}
function updateProfilePhoto(version) {
  state.user.photo_version=version;
  updateTopAvatar();
  const photo=$('#profilePhoto');if(photo)photo.innerHTML=avatarMarkup();
  const remove=$('#removeProfilePhoto');if(remove)remove.hidden=!version;
  const label=$('#profileUploadLabel');if(label)label.textContent=version?'Change photo':'Upload photo';
}
let photoBusy=false;
async function mutateProfilePhoto(file=null) {
  if(!state.user || photoBusy)return;
  const owner=activityIdentity(), upload=!!file;
  if(upload && (!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>5*1024*1024||file.size===0))throw Error('Choose a JPG, PNG or WebP image up to 5 MB.');
  photoBusy=true;
  const controls=$$('[data-photo-control]');controls.forEach(el=>el.disabled=true);
  try {
    const response=await fetch('/api/profile/photo',{method:upload?'PUT':'DELETE',credentials:'same-origin',headers:{'X-CSRF-Token':state.csrf,...(upload?{'Content-Type':file.type}:{})},...(upload?{body:file}:{})});
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'Unable to update profile photo.');
    if(owner!==activityIdentity())return;
    updateProfilePhoto(data.photo_version);
    notify(data.message,false,upload?'Photo updated':'Photo removed');
  } finally {photoBusy=false;controls.forEach(el=>el.disabled=false);}
}
function profilePasswordField(id,name,label,autocomplete,minlength='') {
  return `<label class="form-label" for="${id}">${label}</label><div class="profile-password-field"><input id="${id}" type="password" name="${name}" autocomplete="${autocomplete}" required ${minlength?'minlength="'+minlength+'"':''} maxlength="${autocomplete==='current-password'?256:128}" placeholder="${label}"><button type="button" class="profile-eye" data-action="toggle-auth-password" data-target="${id}" aria-label="Show password">${icon('eye')}</button></div>`;
}
function profilePage() {
  if(state.user && (isStaff()||isRequester())) {
    const staff=isStaff(), role=staff?'Registrar administrator':`${state.user.role} account`;
    const fields=staff?[
      ['Username',state.user.username],['Account role','Registrar Staff'],['Access','Request processing · Claimed / Released log'],['Environment','Academic demonstration']
    ]:[[isAlumni()?'Former student number':'Student number',state.user.student_number],['Email (verified)',state.user.email],['Account role',state.user.role],['Submitted requests',state.myRequests.length]];
    const detailRows=fields.map(([label,value])=>`<div class="profile-fact"><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('');
    return `<div class="account-profile"><header class="account-profile-heading"><p class="eyebrow">PERSONAL WORKSPACE</p><h1>My profile</h1><p>Manage your personal information, profile photo and account security.</p></header>
      <section class="panel account-identity"><div class="account-cover" aria-hidden="true"><span></span></div><div class="account-identity-content"><div class="profile-photo-wrap"><div id="profilePhoto" class="profile-avatar account-avatar-large" role="img" aria-label="Your profile photo">${avatarMarkup()}</div><button class="profile-camera" data-photo-control data-action="choose-profile-photo" type="button" aria-label="Upload profile photo" title="Upload profile photo">${icon('camera')}</button></div><h2>${escapeHtml(state.user.display_name)}</h2><span class="account-role-pill">${icon('shield')} ${escapeHtml(role)}</span><div class="profile-photo-actions"><input id="profilePhotoInput" type="file" accept="image/jpeg,image/png,image/webp" hidden><button type="button" class="button outline" data-photo-control data-action="choose-profile-photo">${icon('camera')} <span id="profileUploadLabel">${state.user.photo_version?'Change photo':'Upload photo'}</span></button><button id="removeProfilePhoto" type="button" class="button profile-remove" data-photo-control data-action="remove-profile-photo" ${state.user.photo_version?'':'hidden'}>Remove photo</button></div><p class="profile-photo-hint">JPG, PNG or WebP · Up to 5 MB · ${isStaff()?'Private to your account':'Visible to you and authorized registrar staff after submission'}</p></div></section>
      <section class="panel account-section"><div class="account-section-title"><span class="account-section-icon">${icon('user')}</span><div><h2>Account information</h2><p>Your registered details and access permissions.</p></div></div><dl class="profile-facts">${detailRows}</dl></section>
      <section class="panel account-section account-security"><div class="account-section-title"><span class="account-section-icon">${icon('shield')}</span><div><h2>Security settings</h2><p>Keep your account protected and manage your password.</p></div></div><div class="profile-security-note">${icon('shield')}<div><strong>${staff?'Registrar access':'Verified email account'}</strong><p>${staff?'Only authorized registrar staff can view requester names, priority rankings, and processing controls. Guests can track minimal status using a request ID.':'Your requests are private to your verified account. Never share your password.'}</p></div></div><details class="profile-security-details"><summary><span>${icon('lock')} <span><strong>Change password</strong><small>Update your sign-in credentials</small></span></span>${icon('chevron-down')}</summary><form id="passwordForm" class="form-stack profile-password-form"><div class="profile-password-row"><div>${profilePasswordField('profileCurrentPassword','current_password','Current password','current-password')}</div><div>${profilePasswordField('profileNewPassword','new_password','New password','new-password','10')}</div></div><div>${profilePasswordField('profileConfirmPassword','confirm_password','Confirm new password','new-password','10')}</div><p class="form-hint">At least 10 characters, uppercase, lowercase, a number and a symbol. You will need to sign in again after updating your password.</p><button type="submit" class="button primary">${icon('lock')} Update password</button></form></details></section>
      ${staff?'':`<section class="panel account-section"><div class="account-section-title"><span class="account-section-icon">${icon('document')}</span><div><h2>Your document history</h2><p>Follow requests from Pending to Ready for Release and Claimed. Only the registrar can update processing or confirm pickup.</p></div></div>${button(`${icon('document')} Submit a request`,'go-requests','outline')}</section>`}
      <div class="profile-footer">${button(`${icon('log')} Sign out`,'logout','outline')}</div></div>`;
  }
  return pageHeading('Profile & access','Student / alumni portal and registrar staff access.')+`<div class="profile-grid"><section class="panel profile-card"><div class="profile-banner"><div class="profile-avatar">G</div><div><h2>Guest access</h2><p>Student and alumni portal</p></div></div><p class="panel-subtitle">Register for a Student or Alumni account to submit new documents and view your private requests. Reference-ID tracking stays available for older transactions.</p><div class="detail-row"><span>Access type</span><strong>Public (limited)</strong></div><div class="detail-row"><span>My tracked requests</span><strong>${state.publicTracked.length}</strong></div><div class="detail-row"><span>Current environment</span><strong>Simulation only</strong></div>${button(`${icon('plus')} Create account`,'register','primary')}</section><section class="panel profile-card"><p class="eyebrow">STAFF AREA</p><h2 style="font-size:19px;margin-bottom:9px">Registrar access</h2><p class="panel-subtitle">Authorized staff can manage the priority queue, process the next request, and change request statuses after signing in.</p><div class="tip-box">${icon('shield')}<span>Protected dashboard, secure password hashing, authenticated sessions, and server-side permission checks.</span></div>${button(`${icon('log')} Sign in`,'login','primary')}<div class="divider"></div><h3 class="subheading">Need help?</h3><p class="panel-subtitle">Use the question-mark icon in the upper-right corner to open “How the system works”.</p>${button('Open system guide','help','outline')}</section></div>`;
}
const helpGuides={
  student:[['Create your account','Click Register on the login page, choose Student or Alumni, and enter your name, student or former student number, email and password.'],['Verify your email','Open the email verification link within 24 hours. If it expires, use Resend verification email from the login page.'],['Sign in and request','Sign in to your own Student or Alumni portal. Open Document Request → New Request; select the document and purpose, then choose Date Needed directly in the form using the interactive calendar.'],['Save your reference ID','The system automatically gives each submission a unique request ID.'],['Follow status','Dashboard and Notifications show your own requests and updates. Registrar staff confirm physical pickup as Claimed.']],
  staff:[['Handle missed pickups','From 5:00 PM on the scheduled pickup date, check Missed Pickup in Document Requests and schedule a new date. Do not mark it Claimed without physical handover.'],['Sign in as registrar staff','Click Sign in in the top-right corner or the registrar login shortcut in the sidebar.'],['Open the queue dashboard','Review live counts, highest-priority pending requests, and registrar activity.'],['Manage student & alumni requests','Open Document Request to see all students and alumni, filter by requester type, and update request status.'],['Approve then release','Review each request and its Date Needed explanation. Approve or decline with a reason; for approved requests, schedule the pickup date/time. Confirm Claimed only after handover.'],['Review claimed records','Select Claimed / Released in the staff sidebar to see confirmed document handovers.'],['Understand priority selection','The demonstration score is PS = 0.50U + 0.30W + 0.20C. U is deadline urgency, W waiting time, and C requester category (each 0–100). Scores are recalculated before ranking or processing.'],['Review updates','Use Notifications for in-app activity. Profile includes change password and sign out.']]
};
function renderHelp() {
  $$('#helpModal [data-help-tab]').forEach(b=>b.classList.toggle('selected',b.dataset.helpTab===state.helpTab));
  $('#helpContent').innerHTML=helpGuides[state.helpTab].map(([title,description],i)=>`<div class="help-step"><span class="help-step-number">${String(i+1).padStart(2,'0')}</span><div><strong>${title}</strong><p>${description}</p></div></div>`).join('');
}
async function track(id) {
  const value=id.trim().toUpperCase();
  if (!/^REQ-\d{4,}$/.test(value)) { notify('Enter a valid request ID, such as REQ-0001.',true); return; }
  const data=await api(`/api/track/${encodeURIComponent(value)}`);
  saveTracked(value);
  state.trackedResult=data;
  const node=$('#inlineTrackResult');
  if(node) node.innerHTML=renderTrackCard(data);
  if (isDetailView(state.view) && !isRequester()) state.publicTracked=[data,...state.publicTracked.filter(item=>item.request.id!==value)];
  notify(`${value} is currently ${data.request.status}.`,false,'Request status','info');
}
async function submitRequest(form) {
  if(state.busy)return;
  const formData=new FormData(form);
  const data=Object.fromEntries(formData);
  const documentTypes=formData.getAll('document_types').map(String);
  if (!documentTypes.length || documentTypes.length>5) {notify('Select one to five documents.',true);return;}
  data.document_types=documentTypes;
  data.document_type=documentTypes[0];
  if (isRequester() && (!/^\d{4}-\d{2}-\d{2}$/.test(data.deadline||'') || data.deadline < state.today)) {
    notify('Choose a valid Date Needed in your document request form before submitting.',true);
    return;
  }
  if (!registrarDayOpen(data.deadline)) {
    notify('Cannot submit: The Registrar is closed Friday–Sunday. Choose a Monday–Thursday Date Needed.',true);
    return;
  }
  state.busy=true;
  const submit=$('#submitRequestButton'); if(submit)submit.disabled=true;
  try {
    const response=await api('/api/requests',{method:'POST',body:data});
    const id=response.request.id;
    state.lastSuccessId=id;
    saveTracked(id);
    state.requestDate=''; state.requestDraft=null; state.pickerOpen=false;
    if (isRequester()) state.requestMode='mine';
    $('#successId').textContent=id;
    form.reset();
    openModal('successModal');
    if (isRequester()) {try {await loadRequester();} catch {notify('Your request was submitted. Refresh My Requests to see the latest status.',false,'Request saved','info');}}
  } catch(error) { notify(error.message,true); }
  finally { state.busy=false; if(submit)submit.disabled=false; }
}
let workspacePollBusy=false;
function workspaceEditing(){
  return state.busy||photoBusy||!!document.querySelector('dialog[open], [data-in-flight], #page .initial-loader')||state.view==='profile'||(isRequester()&&state.view==='requests'&&state.requestMode==='new')||(!requesterFilterIds.includes(document.activeElement?.id)&&!!document.activeElement?.matches?.('input,textarea,select'));
}
function workspaceMarkup(){
  const view=state.view;
  if(view==='dashboard')return isStaff()?adminDashboard():requesterDashboard();
  if(view==='requests')return isStaff()?adminRequests():publicRequests();
  if(view==='claimed'&&isStaff())return claimedPage();
  if(view==='notifications')return notificationsPage();
  if(isDetailView(view)&&isRequester())return dashboardDetailPage(view);
  return null;
}
// Patch only changed DOM nodes during polling; preserve the shell and input focus.
function patchWorkspaceNode(current,next){
  if(current.isEqualNode(next))return;
  if(current.nodeType!==next.nodeType||current.nodeName!==next.nodeName){current.replaceWith(next.cloneNode(true));return;}
  if(current.nodeType===3||current.nodeType===8){current.nodeValue=next.nodeValue;return;}
  if(current.nodeType!==1)return;
  if(['staffTable','claimedTable'].includes(current.id))return;
  if(requesterFilterIds.includes(current.id)&&current===document.activeElement)return;
  for(const attr of [...current.attributes])if(!next.hasAttribute(attr.name))current.removeAttribute(attr.name);
  for(const attr of [...next.attributes])if(current.getAttribute(attr.name)!==attr.value)current.setAttribute(attr.name,attr.value);
  const oldChildren=[...current.childNodes],newChildren=[...next.childNodes];
  for(let i=0;i<newChildren.length;i++){
    if(oldChildren[i])patchWorkspaceNode(oldChildren[i],newChildren[i]);
    else current.append(newChildren[i].cloneNode(true));
  }
  for(let i=newChildren.length;i<oldChildren.length;i++)oldChildren[i].remove();
  if(current.tagName==='SELECT'&&current.value!==next.value)current.value=next.value;
}
function patchWorkspaceMarkup(html){
  const page=$('#page');if(!page||html===state.lastWorkspaceMarkup)return;
  const template=document.createElement('template');template.innerHTML=html;
  const desired=document.createElement(page.tagName);desired.append(template.content.cloneNode(true));
  // The outer page's attributes belong to the persistent shell, not the template.
  for(const attr of [...page.attributes])desired.setAttribute(attr.name,attr.value);
  const key=node=>node.id||`${node.tagName}:${node.className}:${node.querySelector?.('#ownRequestResults')?'own-list':''}`;
  const available=[...page.children];
  const plan=[...desired.children].map(next=>{
    const index=available.findIndex(current=>key(current)===key(next));
    return {next,current:index<0?null:available.splice(index,1)[0]};
  });
  for(const stale of available)stale.remove();
  let cursor=page.firstElementChild;
  for(const {next,current} of plan){
    const node=current||next.cloneNode(true);
    if(node!==cursor){if(!current)node.style.animation='none';page.insertBefore(node,cursor);}
    if(current)patchWorkspaceNode(current,next);
    cursor=node.nextElementSibling;
  }
  state.lastWorkspaceMarkup=html;
}
async function autoRefreshWorkspace(){
  if(!state.user||document.hidden||workspacePollBusy)return;
  workspacePollBusy=true;
  try {
    if(workspaceEditing()){await pollActivity();return;}
    const owner=activityIdentity(),ticket=state.renderToken,view=state.view;
    if(workspaceMarkup()===null)return;
    if(isStaff())await loadAdmin();else if(isRequester())await loadRequester();
    if(owner!==activityIdentity()||ticket!==state.renderToken||view!==state.view||workspaceEditing())return;
    const newMarkup=workspaceMarkup();
    if(newMarkup!==null)patchWorkspaceMarkup(newMarkup);
    if(view==='requests'&&isStaff())renderStaffRows();
    if(view==='claimed'&&isStaff())renderClaimedRows();
    updateChrome();
  }catch{/* Keep the current view intact on a transient connection failure. */}
  finally{workspacePollBusy=false;}
}
async function refreshCurrent(showNotice=true) {
  state.adminData=null;
  await render();
  if (showNotice) notify('Workspace is up to date.',false,'Workspace refreshed','info');
}
async function executeAction(action, element) {
  if(action==='clear-own-filters')return clearOwnRequestFilters();
  if (action==='view-missed' || action==='view-reschedules') {if(!isStaff())throw Error('Registrar login required.');state.staffTab='all';state.filter=action==='view-missed'?'Missed Pickup':'Reschedule Requested';return navigate('requests');}
  if (action==='go-requests' || action==='my-requests') {state.requestMode='mine';return navigate('requests');}
  if (action==='new-request') {state.requestMode='new';state.pickerOpen=false;return navigate('requests');}
  if(action==='toggle-needed-picker') {
    if(!isRequester())throw Error('Student or Alumni account required.');
    state.pickerOpen=!state.pickerOpen;
    if(state.pickerOpen){state.selectedCalendarDay=state.requestDate||nextOpenDay(state.today);state.calendarAnchor=state.selectedCalendarDay;}
    redrawNeededPicker(); return;
  }
  if(action==='apply-needed-date') return applyNeededDate();
  if (action==='register-student') {state.registerRole='Student';return navigate('register');}
  if (action==='register-alumni') {state.registerRole='Alumni';return navigate('register');}
  if (action==='go-claimed') return navigate('claimed');
  if (action==='go-dashboard') return navigate('dashboard');
  if (action==='focus-features') {$('#qwFeatures')?.scrollIntoView({behavior:'smooth',block:'center'});return;}
  if (action==='close-login') {closeModal('loginModal');return navigate('dashboard');}
  if (action==='forgot-password') {state.recoveryEmail=$('#loginIdentifier')?.value||'';return navigate('forgot-password');}
  if (action==='recovery-login') return navigate('login');
  if (action==='privacy') {return openModal('privacyModal');}
  if (action==='toggle-auth-password') {const field=document.getElementById(element.dataset.target);if(field){field.type=field.type==='password'?'text':'password';element.setAttribute('aria-label',field.type==='password'?'Show password':'Hide password');}return;}
  if (action==='open-dashboard-card') {const detail=element.dataset.detail;if(!detailViews.includes(detail)) throw Error('Unknown dashboard section.');return navigate(detail);}
  if (action==='show-tracked-detail') {const id=element.dataset.id;const found=(state.publicTracked||[]).find(item=>item.request.id===id);if(!found)throw Error('The request is not currently available. Refresh and try again.');const node=$('#inlineTrackResult');if(node){node.innerHTML=renderTrackCard(found);node.scrollIntoView({behavior:'smooth',block:'nearest'});}return;}
  if (action==='profile') return navigate('profile');
  if(action==='choose-profile-photo'){if(state.user&&!photoBusy)$('#profilePhotoInput')?.click();return;}
  if(action==='remove-profile-photo'){if(state.user&&state.user.photo_version&&await confirmAction('Remove your profile photo?','Remove photo'))return mutateProfilePhoto();return;}
  if (action==='login') return navigate('login');
  if (action==='register') return navigate('register');
  if (action==='verify-email') return navigate('verify-email');
  if (action==='theme') return setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark', element);
  if (action==='install') return installApp();
  if (action==='toggle-password') {const field=$('#password');if(field){field.type=field.type==='password'?'text':'password';element.setAttribute('aria-label',field.type==='password'?'Show password':'Hide password');}return;}
  if (action==='help') {state.helpTab='student';renderHelp();return openModal('helpModal');}
  if (action==='refresh') return refreshCurrent();
  if (action==='focus-track') { navigate('dashboard'); setTimeout(()=>$('#homeTrackInput')?.focus(),150);return; }
  if (action==='quick-track') { const id=element.dataset.id;await track(id);navigate('requests');return; }
  if (action==='copy-success') { try { await navigator.clipboard.writeText(state.lastSuccessId||'');notify('Reference ID copied.',false,'Copied to clipboard'); } catch {notify('Please copy the reference ID manually.',true);} return; }
  if (action==='track-success' && isRequester()) {closeModal('successModal');state.requestMode='mine';navigate('requests');return;}
  if (action==='track-success') {closeModal('successModal');navigate('dashboard');setTimeout(()=>{const field=$('#homeTrackInput');if(field){field.value=state.lastSuccessId;field.closest('form').requestSubmit();}},200);return;}
  if (action==='logout') {await api('/api/auth/logout',{method:'POST'});state.user=null;resetActivity();state.adminData=null;state.requestMode='mine';state.requestDate='';state.requestDraft=null;state.pickerOpen=false;state.myRequests=[];state.notifications=[];state.unread=0;return navigateDirect('login');}
  if(action==='my-request-details') {
    if(!isRequester())throw Error('Student/Alumni login required.');
    const record=state.myRequests?.find(r=>r.public_id===element.dataset.id);
    if(!record)throw Error('Request not found. Refresh and try again.');
    $('#myRequestDetailsContent').innerHTML=myRequestDetails(record);
    return openModal('myRequestDetailsModal');
  }
  if(action==='request-details') {
    if(!isStaff())throw Error('Registrar access required.');
    const record=state.adminData?.requests?.find(r=>r.public_id===element.dataset.id)||state.adminData?.claimed?.find(r=>r.public_id===element.dataset.id);
    if(!record)throw Error('Request not found. Refresh and try again.');
    $('#staffDetailsContent').innerHTML=staffRequestDetails(record);
    return openModal('staffDetailsModal');
  }
  if(action==='review-request') {
    if(!isStaff())throw Error('Registrar access required.');
    const id=element.dataset.id;
    const record=state.adminData?.requests?.find(r=>r.public_id===id);
    if(!record)throw Error('Request not found. Refresh and try again.');
    state.reviewId=id;state.pickupCalendarAnchor=null;
    $('#reviewContent').innerHTML=reviewRequestHtml(record);
    return openModal('reviewModal');
  }
  if(action==='open-reschedule') {
    if(!isRequester())throw Error('Student/Alumni login required.');
    const record=state.myRequests?.find(r=>r.public_id===element.dataset.id);
    if(!record||!canRequestReschedule(record))throw Error('Cannot request rescheduling for this request.');
    state.rescheduleId=record.public_id;
    $('#rescheduleRequestId').textContent=record.public_id;
    $('#rescheduleReason').value='';
    return openModal('rescheduleModal');
  }
  if(action==='open-cancel') {
    if(!isRequester())throw Error('Sign in with your Student/Alumni account.');
    const record=state.myRequests?.find(r=>r.public_id===element.dataset.id);
    if(!record||!canCancel(record))throw Error('This request can no longer be cancelled.');
    state.cancelId=record.public_id;
    $('#cancelRequestId').textContent=record.public_id;
    $('#cancelRequestReason').value='';
    return openModal('cancelModal');
  }
  if(action==='approve-request'||action==='decline-request') {
    if(!isStaff())throw Error('Registrar access required.');
    const id=element.dataset.id;
    const decision=action==='approve-request'?'approve':'decline';
    const reason=$('#reviewDeclineReason')?.value?.trim()||'';
    if(decision==='decline'&&reason.length<10)throw Error('Provide a decline reason of at least ten characters.');
    if(!await confirmAction(decision==='approve'?`Approve ${id} for preparation?`:`Decline ${id} and notify the requester of the reason?`))return;
    const response=await api(`/api/admin/requests/${encodeURIComponent(id)}/decision`,{method:'POST',body:{decision,reason:decision==='decline'?reason:null}});
    closeModal('reviewModal');notify(response.message);return refreshCurrent(false);
  }
  if(action==='schedule-pickup') {
    if(!isStaff())throw Error('Registrar access required.');
    const id=element.dataset.id;
    const pickup_at=$('#reviewPickupAt')?.value;
    const note=$('#reviewPickupNote')?.value||'';
    if(!pickup_at)throw Error('Choose a pickup date and time.');
    if(!registrarDayOpen(pickup_at.slice(0,10)))throw Error('The Registrar is closed Friday–Sunday. Please choose a Monday–Thursday pickup date.');
    if(pickupHolidayClosed(pickup_at.slice(0,10)))throw Error(holidayText(holidayFor(pickup_at.slice(0,10)))+'. No pickup appointments on this date.');
    if(!registrarPickupValid(pickup_at))throw Error('Pickup must be between 8:00 AM and before 5:00 PM (Philippine time), Monday–Thursday.');
    if(!await confirmAction(`Confirm ${id} pickup schedule for ${pickup_at}?`))return;
    const response=await api(`/api/admin/requests/${encodeURIComponent(id)}/schedule`,{method:'POST',body:{pickup_at,note}});
    closeModal('reviewModal');notify(response.message);return refreshCurrent(false);
  }
  if (action==='process-next') {
    if(!isStaff())throw Error('Registrar access required.');
    const owner=activityIdentity(), view=state.view;
    const response=await api('/api/admin/process-next',{method:'POST'});
    if(owner!==activityIdentity()||view!==state.view)return;
    const id=response.request_id;
    if(!/^REQ-\d{4,}$/.test(id||''))throw Error('No pending request to review.');
    if(!state.adminData) await loadAdmin();
    let record=state.adminData?.requests?.find(r=>r.public_id===id);
    if(!record || effectiveStatus(record)!=='Pending') {
      await loadAdmin();
      record=state.adminData?.requests?.find(r=>r.public_id===id);
    }
    if(owner!==activityIdentity()||view!==state.view)return;
    if(!record||effectiveStatus(record)!=='Pending')throw Error('This request has changed. Return to the queue and review the next pending request.');
    state.reviewId=id; state.pickupCalendarAnchor=null;
    $('#reviewContent').innerHTML=reviewRequestHtml(record);
    return openModal('reviewModal');
  }
  if (action==='seed') {
    if(!await confirmAction('Add 12 clearly marked simulated sample requests to the SQLite database?'))return;
    const response=await api('/api/admin/seed',{method:'POST',body:{count:12}});
    notify(response.message);return refreshCurrent(false);
  }
  if (action==='approve-release') {
    if(!isStaff()) throw Error('Registrar access required.');
    const id=element.dataset.id;
    if(!await confirmAction(`Approve ${id} for release? The requester will see that the document is ready for pickup.`))return;
    const response=await api(`/api/admin/requests/${encodeURIComponent(id)}/approve`,{method:'POST'});
    notify(response.message);return refreshCurrent(false);
  }
  if (action==='mark-claimed') {
    if(!isStaff()) throw Error('Registrar access required.');
    const id=element.dataset.id;
    if(!await confirmAction(`Confirm that the student or alumni actually received the document for ${id}? This pickup record cannot be undone.`)) return;
    const response=await api(`/api/admin/requests/${encodeURIComponent(id)}/claim`,{method:'POST'});
    closeModal('reviewModal');notify(response.message);return refreshCurrent(false);
  }
  if (action==='save-status') {
    const id=element.dataset.id;
    const select=$$('[data-status-select]').find(x=>x.dataset.statusSelect===id);
    if(!select)return;
    const response=await api(`/api/admin/requests/${encodeURIComponent(id)}/status`,{method:'PATCH',body:{status:select.value}});
    notify(response.message);return refreshCurrent(false);
  }
  if(action==='mark-read') { if(isStaff()) { try { await api('/api/admin/notifications/read-all',{method:'POST'}); } catch {} } markAllNotificationsReadLocal(); if(state.view==='notifications'){ const target=$('#page'); const html=notificationsPage(); if(target && html!==state.lastWorkspaceMarkup){ target.innerHTML=html; state.lastWorkspaceMarkup=html; } } notify('Notifications marked as read.'); return; }
  if(action==='delete-notification') {
    deleteNotificationLocalByKey(element.dataset.key || '');
    if(state.view==='notifications'){ const target=$('#page'); const html=notificationsPage(); if(target){ target.innerHTML=html; state.lastWorkspaceMarkup=html; } }
    return;
  }
  if(action==='open-notification') {
    return handleNotificationOpenByKey(element.dataset.key || '');
  }

}

document.addEventListener('keydown',event=>{
  if(!['Enter',' '].includes(event.key)||!event.target?.matches?.('[data-action="open-notification"]'))return;
  event.preventDefault();event.target.click();
});
document.addEventListener('click',async event=>{
  const nav=event.target.closest('[data-nav]');
  if(nav){navigate(nav.dataset.nav);return;}
  const close=event.target.closest('[data-close]');
  if(close){closeModal(close.dataset.close);return;}
  const tab=event.target.closest('[data-help-tab]');
  if(tab){state.helpTab=tab.dataset.helpTab;renderHelp();return;}
  const registrationRole=event.target.closest('[data-register-role]');
  if(registrationRole){switchRegistrationRole(registrationRole.dataset.registerRole);return;}
  const pickupNav=event.target.closest('[data-pickup-nav]');
  if(pickupNav){if(isStaff())movePickupMonth(pickupNav.dataset.pickupNav);return;}
  const pickupDay=event.target.closest('[data-pickup-day]');
  if(pickupDay){if(isStaff())choosePickupDay(pickupDay.dataset.pickupDay);return;}
  const neededNav=event.target.closest('[data-needed-nav]');
  if(neededNav){moveNeededMonth(neededNav.dataset.neededNav);return;}
  const neededDay=event.target.closest('[data-needed-day]');
  if(neededDay){chooseNeededDate(neededDay.dataset.neededDay);return;}
  const staffTab=event.target.closest('[data-staff-tab]');
  if(staffTab){state.staffTab=staffTab.dataset.staffTab;$$('[data-staff-tab]').forEach(b=>b.classList.toggle('active',b===staffTab));$('#tableHeading').textContent={all:'All document requests',priority:'Priority ranking',arrival:'FIFO arrival history'}[state.staffTab];$('#tableDescription').textContent={all:'Review the details and change the status of eligible requests.',priority:'Highest score first, with deadline and arrival tie-breakers.',arrival:'Original arrival order, including completed requests.'}[state.staffTab];renderStaffRows();return;}
  const action=event.target.closest('[data-action]');
  if(action){if(action.dataset.inFlight)return;action.dataset.inFlight='1';try{await executeAction(action.dataset.action,action);}catch(error){notify(error.message,true);}finally{delete action.dataset.inFlight;}return;}
});
document.addEventListener('submit',async event=>{
  const form=event.target;
  if(form.id==='rescheduleRequestForm'){
    event.preventDefault();
    if(!isRequester()||!state.rescheduleId)return;
    const reason=$('#rescheduleReason')?.value?.trim()||'';
    if(reason.length<10){notify('Provide a reason with at least 10 characters.',true);return;}
    const submit=$('#confirmRescheduleButton');if(submit)submit.disabled=true;
    try {const reply=await api(`/api/my/requests/${encodeURIComponent(state.rescheduleId)}/request-reschedule`,{method:'POST',body:{reason}});
      closeModal('rescheduleModal');state.rescheduleId=null;notify(reply.message);return refreshCurrent(false);}
    catch(error){notify(error.message,true);}finally{if(submit)submit.disabled=false;}return;
  }
  if(form.id==='cancelRequestForm'){
    event.preventDefault();
    if(!isRequester()||!state.cancelId)return;
    const submit=$('#confirmCancelButton');if(submit)submit.disabled=true;
    try {const response=await api(`/api/my/requests/${encodeURIComponent(state.cancelId)}/cancel`,{method:'POST',body:{reason:$('#cancelRequestReason')?.value||''}});
      closeModal('cancelModal');state.cancelId=null;notify(response.message);return refreshCurrent(false);}
    catch(error){notify(error.message,true);}finally{if(submit)submit.disabled=false;}return;
  }
  if(form.id==='requestForm'){event.preventDefault();await submitRequest(form);return;}
  if(form.dataset.form==='track'){event.preventDefault();try{await track(new FormData(form).get('request_id')||'');}catch(error){notify(error.message,true);}return;}
  if(form.id==='registerForm'){
    event.preventDefault();
    const nameData=new FormData(form);
    const first=String(nameData.get('first_name')||'').trim();
    const last=String(nameData.get('last_name')||'').trim();
    const nameError=$('#registerError');
    if(!first||!last){
      if(nameError){nameError.textContent='First name and last name are required. Middle name is optional.';nameError.classList.remove('hidden');}
      notify('Please enter your first and last name.',true);return;
    }
    const submit=$('#registerSubmit');submit.disabled=true;
    try {const response=await api('/api/auth/register',{method:'POST',body:Object.fromEntries(nameData)});state.verificationEmail=response.user.email;state.registerRole=response.user.role;await navigateWithNotice('verify-email','Check your inbox for the verification link.','Account created');}
    catch(error){const note=$('#registerError');if(note){note.textContent=error.message;note.classList.remove('hidden');}notify(error.message,true);}finally{submit.disabled=false;}return;
  }
  if(form.id==='forgotPasswordForm'){
    event.preventDefault();const submit=$('#recoverySubmit');if(submit.disabled)return;submit.disabled=true;
    const errorNote=$('#recoveryError'), result=$('#recoveryResult');errorNote.classList.add('hidden');result.classList.add('hidden');
    try{const fields=Object.fromEntries(new FormData(form));const reply=await api('/api/auth/forgot-password',{method:'POST',body:fields});result.textContent=reply.message;result.classList.remove('hidden');}
    catch(error){errorNote.textContent=error.message;errorNote.classList.remove('hidden');}finally{submit.disabled=false;}return;
  }
  if(form.id==='resetPasswordForm'){
    event.preventDefault();const submit=$('#resetSubmit');if(submit.disabled)return;submit.disabled=true;const note=$('#resetError');note.classList.add('hidden');
    try{const fields=Object.fromEntries(new FormData(form));if(fields.new_password!==fields.confirm_password)throw Error('The new passwords do not match.');
      const token=new URLSearchParams(location.hash.split('?')[1]||'').get('token')||'';
      const reply=await api('/api/auth/reset-password',{method:'POST',body:{...fields,token}});
      state.user=null;resetActivity();state.adminData=null;state.myRequests=[];state.notifications=[];state.unread=0;state.requestDraft=null;state.requestDate='';state.pickerOpen=false;state.requestMode='mine';
      history.replaceState(null,'',location.pathname+location.search+'#login');await render();notify(reply.message,false,'Password updated');
    }catch(error){note.textContent=error.message;note.classList.remove('hidden');}finally{submit.disabled=false;}return;
  }
  if(form.id==='verifyEmailForm'){
    event.preventDefault();const submit=$('#verifySubmit');submit.disabled=true;
    const token=new URLSearchParams(location.hash.split('?')[1]||'').get('token')||'';
    try {const response=await api('/api/auth/verify-email',{method:'POST',body:{token}});
      history.replaceState(null,'',location.pathname+location.search+'#login');await render();notify(response.message,false,'Email verified');}
    catch(error){const note=$('#verificationError');if(note){note.textContent=error.message;note.classList.remove('hidden');}notify(error.message,true);}
    finally {if(submit.isConnected)submit.disabled=false;}return;
  }
  if(form.id==='resendVerificationForm'){
    event.preventDefault();const submit=$('#resendSubmit');submit.disabled=true;
    try {const response=await api('/api/auth/resend-verification',{method:'POST',body:Object.fromEntries(new FormData(form))});notify(response.message);}
    catch(error){const note=$('#resendError');if(note){note.textContent=error.message;note.classList.remove('hidden');}notify(error.message,true);}
    finally {submit.disabled=false;}return;
  }
  if(form.id==='loginForm'){
    event.preventDefault();const button=$('#loginSubmit');if(button.disabled)return;button.disabled=true;
    try{
      const response=await api('/api/auth/unified-login',{method:'POST',body:Object.fromEntries(new FormData(form))});
      resetActivity();state.user=response.user;state.adminData=null;state.myRequests=[];state.notifications=[];state.unread=0;
      state.requestMode='mine';state.requestDate='';state.requestDraft=null;state.pickerOpen=false;state.recoveryEmail='';form.reset();await navigateDirect('dashboard');
    }catch(error){const notice=$('#authError');if(notice){notice.textContent=error.message;notice.classList.remove('hidden');}notify(error.message,true);}finally{button.disabled=false;}return;
  }
  if(form.id==='passwordForm'){
    event.preventDefault();const button=$('button[type="submit"]',form);button.disabled=true;state.busy=true;
    try{
      const fields=Object.fromEntries(new FormData(form));
      if(fields.new_password!==fields.confirm_password)throw Error('The new passwords do not match.');
      const endpoint=isStaff()?'/api/admin/change-password':'/api/my/change-password';
      const response=await api(endpoint,{method:'POST',body:{current_password:fields.current_password,new_password:fields.new_password}});
      state.user=null;resetActivity();state.adminData=null;state.myRequests=[];state.notifications=[];state.unread=0;state.requestDraft=null;state.requestDate='';state.pickerOpen=false;state.requestMode='mine';await navigateWithNotice('login',response.message,'Password updated');
    }catch(error){notify(error.message,true);}finally{button.disabled=false;state.busy=false;}
  }
});
document.addEventListener('error',event=>{if(event.target.classList?.contains('account-photo'))event.target.remove();},true);
document.addEventListener('input', event=>{
  if(event.target.id==='ownRequestSearch'&&isRequester()){ownRequestFilters(ownRequestScope()).query=event.target.value;updateOwnRequestResults();return;}
  if(event.target.id==='staffSearch'&&isStaff()){state.search=event.target.value;renderStaffRows();}
  if(event.target.id==='claimSearch'&&isStaff()){state.claimSearch=event.target.value;renderClaimedRows();}
});
document.addEventListener('change',async event=>{
  if(event.target.id==='staffSearch'&&isStaff()){state.search=event.target.value;renderStaffRows();return;}
  if(event.target.id==='claimSearch'&&isStaff()){state.claimSearch=event.target.value;renderClaimedRows();return;}
  const ownField={ownRequestStatus:'status',ownRequestDocument:'document',ownRequestSort:'sort'}[event.target.id];
  if(ownField&&isRequester()){ownRequestFilters(ownRequestScope())[ownField]=event.target.value;updateOwnRequestResults();return;}
  if(event.target.id==='profilePhotoInput'){const file=event.target.files?.[0];event.target.value='';if(file){try{await mutateProfilePhoto(file);}catch(error){notify(error.message,true);}}return;}
  if(event.target.id==='reviewPickupAt'){state.pickupCalendarAnchor=event.target.value.slice(0,10)||null;syncPickupSummary();updatePickupWarning();redrawPickupCalendar();}
  if(event.target.id==='reviewPickupTime'){const field=$('#reviewPickupAt');const day=field?.value?.slice(0,10)||state.pickupCalendarAnchor||suggestedPickup().slice(0,10);if(field&&day){setPickupDateTime(day,event.target.value||pickupTimeValue(field.value));}}
  if(event.target.id==='staffFilter'){state.filter=event.target.value;renderStaffRows();}
  if(event.target.id==='requesterFilter'){state.requesterFilter=event.target.value;renderStaffRows();}
});
$('#loginModal').addEventListener('cancel',event=>{event.preventDefault();navigate('dashboard');});
$('#loginModal').addEventListener('click',event=>{if(event.target.id==='loginModal')navigate('dashboard');});
$('#helpButton').addEventListener('click',()=>{state.helpTab='student';renderHelp();openModal('helpModal');});
$('#themeButton').addEventListener('click',event=>setTheme(document.documentElement.dataset.theme==='dark'?'light':'dark', event.currentTarget));
$('#menuToggle').addEventListener('click',()=>$('#appShell').classList.toggle('menu-open'));
$('#mobileOverlay').addEventListener('click',()=>$('#appShell').classList.remove('menu-open'));
window.addEventListener('hashchange',render);
window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();state.installPrompt=event;updateInstallUI();});
window.addEventListener('appinstalled',()=>{state.isInstalled=true;state.installPrompt=null;updateInstallUI();notify('QueueWise installed successfully.');});
async function start() {
  let storedTheme = document.documentElement.dataset.theme || 'light';
  try { storedTheme = localStorage.getItem('queuewise_theme') || storedTheme; } catch {}
  applyThemeDom(storedTheme === 'dark' ? 'dark' : 'light');
  initLiveBackground();
  $('#year').textContent=new Date().getFullYear();
  renderHelp();
  updateInstallUI();
  try{
    const boot=await api('/api/bootstrap');
    state.user=boot.user;state.csrf=boot.csrf_token;state.today=boot.today;
    state.documents=boot.documents;state.categories=boot.categories;
    await render();
  }catch(error){$('#page').innerHTML=empty('Unable to connect',escapeHtml(error.message),button('Retry','refresh','primary'));notify(error.message,true);}
  setInterval(autoRefreshWorkspace,5000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden){pumpNotices();autoRefreshWorkspace();}});
  if('serviceWorker' in navigator){navigator.serviceWorker.register('/sw.js').then(reg=>reg.update()).catch(()=>{notify('Offline PWA support is unavailable in this browser.',true);});}
}

function initLiveBackground() {
  if (initLiveBackground._ready) return;
  initLiveBackground._ready = true;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
  document.addEventListener('visibilitychange', () => {
    document.documentElement.classList.toggle('qw-bg-paused', document.hidden);
  });
  if (reduced || !finePointer) return;
  let raf = 0, px = 0, py = 0;
  window.addEventListener('pointermove', event => {
    px = event.clientX;
    py = event.clientY;
    if (!raf) {
      raf = requestAnimationFrame(() => {
        document.body.classList.add('qw-pointer-active');
        document.documentElement.style.setProperty('--pointer-x', `${px}px`);
        document.documentElement.style.setProperty('--pointer-y', `${py}px`);
        raf = 0;
      });
    }
  }, { passive: true });
}

start();

// Discard the read-only request details when the dialog closes.
$('#staffDetailsModal')?.addEventListener('close',()=>{if(!$('#staffDetailsModal').open)$('#staffDetailsContent').replaceChildren();});

$('#myRequestDetailsModal')?.addEventListener('close',()=>{if(!$('#myRequestDetailsModal').open)$('#myRequestDetailsContent').replaceChildren();});
