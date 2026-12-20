'use strict';
const $ = id => document.getElementById(id);
const config = window.GER_CONFIG || {};
const base = (config.supabaseUrl || '').replace(/\/$/, '');
const key = config.publicKey || '';
let authMode = '', mode = '', session = null, role = '', revision = 0;
let pending = null, saving = false, blocked = false, timer = null, current = null;
const frame = $('frame');
const sessionKey = 'lab-update-auth-session-v1';
let renewal = null;
function rememberSession() {
  if (!session?.access_token || !session?.refresh_token) return;
  try { sessionStorage.setItem(sessionKey, JSON.stringify(session)); } catch {}
}
function forgetSession() {
  try { sessionStorage.removeItem(sessionKey); } catch {}
}
async function renewSession() {
  if (renewal) return renewal;
  renewal = renewSessionOnce();
  try { await renewal; } finally { renewal=null; }
}
async function renewSessionOnce() {
  if (!session?.refresh_token) throw Object.assign(Error('Please sign in again.'), {authExpired:true});
  const res = await fetch(base + '/auth/v1/token?grant_type=refresh_token', {
    method:'POST', headers:headers(key), body:JSON.stringify({refresh_token:session.refresh_token})
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(Error(body.msg || body.message || 'Session renewal failed.'), {
    authExpired:res.status===400 || res.status===401 || res.status===403
  });
  session = body;
  rememberSession();
}
document.documentElement.dataset.theme = 'pulse';
frame.addEventListener('load', () => {
  const theme = frame.contentDocument?.documentElement.dataset.theme;
  if (theme) document.documentElement.dataset.theme = theme;
});
const configured = () => base.startsWith('https://') && !base.includes('YOUR_PROJECT') && key && !key.includes('YOUR_');
function status(text) { $('sync').textContent = text; }
function error(text) { $('error').textContent = text; }
function headers(token = session?.access_token) {
  return { apikey: key, ...(token && token !== key ? {Authorization:'Bearer '+token} : {}), 'Content-Type': 'application/json' };
}
async function jsonRequest(url, options = {}, retry = true) {
  let res = await fetch(base + url, { ...options, headers: { ...headers(), ...options.headers } });
  if (res.status === 401 && session?.refresh_token && retry) {
    await renewSession();
    return jsonRequest(url, options, false);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw Error(body?.error || body?.msg || body?.message || 'Request failed (' + res.status + ')');
  return body;
}
function emptyWorkspace() {
  return {kind:'ger-lab-workspace',version:1,workspaceId:crypto.randomUUID(),projects:[],tasks:[],records:[],
    context:[],portfolioNotes:[],priorityProjectId:'',plans:{},dailyStats:{},theme:'pulse',
    draft:{text:'',projectId:'',private:true,type:'note'},savedAt:''};
}
function demoWorkspace() {
  const d = emptyWorkspace();
  const date = new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul'}).format(new Date());
  d.projects = [
    {id:'demo-project-1',revision:1,private:true,title:'Sample film study',status:'active',parentId:'',dueDate:'',notes:'Example project notes.'},
    {id:'demo-project-2',revision:1,private:true,title:'Paper preparation',status:'active',parentId:'',dueDate:'',notes:''}
  ];
  const titles = ['Prepare sample set','Review measurement notes','Outline the paper','Plot example results'];
  d.tasks = titles.map((title,i) => ({id:'demo-task-'+i,revision:1,private:true,title,projectId:i<2?'demo-project-1':'demo-project-2',
    projectIds:[i<2?'demo-project-1':'demo-project-2'],type:i===2?'paper':'task',workplace:i===2?'office':'lab',
    nextAction:'',notes:i===0?'Check the example sample list.':'',status:'open',scheduledDate:date,delayDays:0,dueDate:'',
    deferredUntil:'',dependsOn:[],subtasks:i===0?[{id:'demo-step-1',title:'Label samples',done:true},{id:'demo-step-2',title:'Prepare holders',done:false}]:[]}));
  d.records = [{id:'demo-note-1',revision:1,private:true,type:'note',date,title:'Example lab note',projectId:'demo-project-1',
    taskId:'',notes:'This is fictional data for the public demo.',result:'',nextAction:'',pages:'',depth:'',minutes:0}];
  return d;
}
function openFrame(data) {
  current = data;
  sessionStorage.setItem('ger-bootstrap', JSON.stringify(data));
  $('landing').hidden = true; $('workspace').hidden = false;
  frame.src = 'app.html?open=' + crypto.randomUUID();
}
function showPanel(title, content) {
  const area = $('panel-content'); area.replaceChildren();
  const h = document.createElement('h2'); h.textContent = title; area.append(h,content);
  if (!$('panel').open) $('panel').showModal();
}
function el(tag, text) { const n=document.createElement(tag); if(text!==undefined)n.textContent=text; return n; }
function authForm(kind) {
  authMode=kind; error(''); $('auth').hidden=false;
  $('auth-title').textContent=kind==='admin'?'Admin sign in':'PIN account';
  $('name-label').firstChild.textContent=kind==='admin'?'Email ':'Username ';
  $('name').type=kind==='admin'?'email':'text';
  $('pin-label').hidden=kind==='admin'; $('pin').required=kind!=='admin';
  $('password-label').hidden=kind!=='admin'; $('password').required=kind==='admin';
  $('register').hidden=kind==='admin'; $('name').focus();
}
async function openCloudSession() {
    if (!session?.user?.id) throw Object.assign(Error('Please sign in again.'), {authExpired:true});
    const ger_profiles=await jsonRequest('/rest/v1/ger_profiles?id=eq.'+session.user.id+'&select=role');
    role=ger_profiles[0]?.role || 'member';
    const rows=await jsonRequest('/rest/v1/ger_workspaces?owner=eq.'+session.user.id+'&select=data,revision');
    revision=rows[0]?.revision || 0; mode='cloud'; blocked=false; pending=null;
    $('ai').hidden=role!=='admin' || config.aiEnabled!==true; $('versions').hidden=false; $('recovery').hidden=false; $('reload').hidden=true; $('retry').hidden=true;
    $('connection').textContent=role==='admin'?'Ger · Admin':'Signed in';
    status(revision?'Saved to cloud':'New workspace');
    $('password').value=''; $('pin').value='';
    rememberSession();
    openFrame(rows[0]?.data || emptyWorkspace());
}
async function signIn(register=false) {
  error('');
  if (!configured()) { error('Configure Supabase in config.js to enable accounts. The public demo works now.'); return; }
  try {
    if (authMode==='admin') {
      session=await jsonRequest('/auth/v1/token?grant_type=password',{method:'POST',
        headers:headers(key),body:JSON.stringify({email:$('name').value.trim(),password:$('password').value})},false);
    } else {
      session=await jsonRequest('/functions/v1/ger-pin-auth',{method:'POST',headers:headers(key),
        body:JSON.stringify({action:register?'register':'login',username:$('name').value.trim(),pin:$('pin').value})},false);
    }
    await openCloudSession();
    $('restore-session').hidden=true;
  } catch(e) { session=null; error(e.message); }
}
async function restoreSession() {
  if (!configured()) return;
  let stored;
  try { stored=JSON.parse(sessionStorage.getItem(sessionKey) || 'null'); } catch { return; }
  if (!stored?.access_token || !stored?.refresh_token || !stored?.user?.id) return;
  session=stored;
  $('connection').textContent='Restoring session…';
  $('restore-session').hidden=true;
  for (const id of ['demo','guest','admin']) $(id).disabled=true;
  error('');
  try {
    if (session.expires_at && session.expires_at <= Date.now()/1000 + 30) await renewSession();
    await openCloudSession();
  } catch(e) {
    session=null;
    $('connection').textContent='Ready';
    if (e.authExpired) {
      forgetSession();
      error('Your session expired. Please sign in again.');
    } else {
      error('Could not restore your workspace. Check your connection and retry.');
      $('restore-session').hidden=false;
    }
  } finally {
    for (const id of ['demo','guest','admin']) $(id).disabled=false;
  }
}
$('restore-session').onclick=restoreSession;
async function flush() {
  if(mode!=='cloud' || saving || blocked || !pending) return;
  const data=pending; pending=null; saving=true; status('Saving…');
  try {
    const owner=session.user.id;
    const result=await jsonRequest('/rest/v1/ger_workspaces'+(revision?'?owner=eq.'+owner+'&revision=eq.'+revision:''),{
      method:revision?'PATCH':'POST',headers:{Prefer:'return=representation'},
      body:JSON.stringify(revision?{data,revision:revision+1,updated_at:new Date().toISOString()}:
        {owner,data,revision:1,updated_at:new Date().toISOString()})
    });
    if(!result?.length) { blocked=true; pending=pending||data; $('reload').hidden=false; status('Conflict · download a copy before reloading'); return; }
    revision=result[0].revision; status('Saved to cloud · '+new Date().toLocaleTimeString());
  } catch(e) { pending=pending||data; blocked=true; $('retry').hidden=false; $('reload').hidden=false; status('Save failed · '+e.message); }
  finally { saving=false; if(pending&&!blocked) flush(); }
}
window.addEventListener('message', e => {
  if(e.origin===location.origin && e.source===frame.contentWindow && e.data?.type==='lab-theme') {
    document.documentElement.dataset.theme=e.data.theme;
    return;
  }
  if(e.origin!==location.origin || e.source!==frame.contentWindow || e.data?.type!=='ger-change') return;
  current=e.data.data;
  if(mode==='demo') {status('Demo changes stay in this session');return;}
  if(mode==='cloud') {pending=current;status('Changes waiting to save');clearTimeout(timer);timer=setTimeout(flush,1500);}
});
function openDemo() {
  mode='demo'; revision=0; session=null; blocked=false; pending=null;
  $('ai').hidden=true; $('versions').hidden=true; $('recovery').hidden=true; $('reload').hidden=true; $('retry').hidden=true; $('connection').textContent='Public demo';
  status('Demo changes stay in this session'); openFrame(demoWorkspace());
}
$('demo').onclick=openDemo;
$('guest').onclick=()=>authForm('guest');
$('admin').onclick=()=>authForm('admin');
$('cancel').onclick=()=>{$('auth').hidden=true;error('');};
$('auth').onsubmit=e=>{e.preventDefault();signIn();};
$('register').onclick=()=>{if($('auth').reportValidity())signIn(true);};
function downloadCurrent() {
  if(!current)return;
  const url=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)],{type:'application/json'}));
  const a=el('a');a.href=url;a.download='ger-workspace-recovery.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
$('recovery').onclick=downloadCurrent;
$('retry').onclick=()=>{blocked=false;$('retry').hidden=true;$('reload').hidden=true;flush();};
$('reload').onclick=async()=>{
  if(saving || !confirm('Discard local unsaved changes and open the latest cloud version?'))return;
  try {
    const rows=await jsonRequest('/rest/v1/ger_workspaces?owner=eq.'+session.user.id+'&select=data,revision');
    if(!rows[0])throw Error('No cloud workspace found');
    pending=null;blocked=false;revision=rows[0].revision;$('reload').hidden=true;
    status('Loaded latest cloud version');openFrame(rows[0].data);
  } catch(e){status(e.message);}
};
$('logout').onclick=async()=>{
  clearTimeout(timer);
  if(mode==='cloud' && pending && !blocked) await flush();
  if((pending||saving||blocked)&&mode==='cloud') {
    const body=el('div');body.append(el('p','Changes may not be saved. Download a copy before closing.'));
    const dl=el('button','Download copy');dl.onclick=downloadCurrent;body.append(dl);
    const close=el('button','Close anyway');close.onclick=()=>{$('panel').close();leave();};body.append(close);
    const retry=el('button','Retry save');retry.onclick=()=>{blocked=false;$('panel').close();flush();};body.append(retry);
    showPanel('Unsaved changes',body);return;
  }
  leave();
};
function leave() {
  frame.removeAttribute('src'); sessionStorage.removeItem('ger-bootstrap'); forgetSession();
  mode='';session=null;role='';current=null;pending=null;blocked=false;revision=0;
  $('workspace').hidden=true;$('landing').hidden=false;$('auth').hidden=true;
  $('connection').textContent=configured()?'Ready':'Local demo';error('');
}
window.addEventListener('beforeunload',e=>{if(mode==='cloud'&&(pending||saving||blocked)){e.preventDefault();e.returnValue='';}});
$('versions').onclick=async()=>{
  try {
    const rows=await jsonRequest('/rest/v1/ger_workspace_versions?owner=eq.'+session.user.id+'&select=revision,saved_at&order=revision.desc&limit=50');
    const body=el('div'); if(!rows.length)body.append(el('p','No cloud saves yet.'));
    for(const row of rows) {
      const b=el('button','Version '+row.revision+' · '+new Date(row.saved_at).toLocaleString());
      b.onclick=async()=>{
        if(!confirm('Restore this version as the current workspace?'))return;
        if(pending||saving||blocked){alert('Resolve unsaved changes first.');return;}
        try {
          const result=await jsonRequest('/rest/v1/ger_workspace_versions?owner=eq.'+session.user.id+'&revision=eq.'+row.revision+'&select=data');
          if(!result[0])throw Error('Version unavailable');
          pending=result[0].data;current=pending;await flush();
          if(blocked)throw Error('Restore could not be saved');
          $('panel').close();openFrame(current);
        } catch(e){alert(e.message);}
      };body.append(b);
    }
    showPanel('Saved history',body);
  } catch(e){status(e.message);}
};
$('ai').onclick=()=>{
  const body=el('div'),input=el('textarea'),out=el('pre');input.rows=6;input.placeholder='Paste a note to get suggested tasks';
  const b=el('button','Send to AI');b.onclick=async()=>{
    if(!input.value.trim())return;
    if(!confirm('Send the text shown in this box to OpenAI for task suggestions?'))return;
    b.disabled=true;out.textContent='Requesting suggestions…';
    try {const r=await jsonRequest('/functions/v1/ger-ai-suggest',{method:'POST',body:JSON.stringify({text:input.value,consent:true})});out.textContent=r.suggestion;}
    catch(e){out.textContent=e.message;} finally{b.disabled=false;}
  };
  body.append(el('p','Only the text you enter here is sent to the AI service. Review suggestions before adding tasks.'),input,b,out);
  showPanel('AI suggestions',body);
};
$('connection').textContent=configured()?'Ready':'Demo available';
if(new URLSearchParams(location.search).get('demo')==='1') openDemo();
else restoreSession();
