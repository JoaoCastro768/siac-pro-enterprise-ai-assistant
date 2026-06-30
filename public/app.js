let token = localStorage.getItem('siac_token') || '';
let currentUser = null;
const state = { departments: [], users: [] };

function qs(id) { return document.getElementById(id); }
function showAlert(message) {
  qs('alerts').innerHTML = `<div class="alert">${message}</div>`;
  setTimeout(() => qs('alerts').innerHTML = '', 4500);
}
async function api(path, options = {}) {
  options.headers = options.headers || {};
  if (token) options.headers.Authorization = `Bearer ${token}`;
  if (options.body && !options.headers['Content-Type']) options.headers['Content-Type'] = 'application/json';
  const res = await fetch(path, options);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || 'Erro na requisição');
  return data;
}
function item(title, body, tags = []) {
  return `<div class="item"><h4>${title}</h4>${body}<div class="tags">${tags.map(t => `<span class="tag">${t}</span>`).join('')}</div></div>`;
}

async function login(event) {
  event.preventDefault();
  try {
    const result = await api('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: qs('login-username').value, password: qs('login-password').value })
    });
    token = result.token;
    localStorage.setItem('siac_token', token);
    currentUser = result.user;
    await startWorkspace();
  } catch (error) {
    qs('login-error').textContent = error.message;
  }
}

async function startWorkspace() {
  qs('login-card').classList.add('hidden');
  document.querySelector('.hero').classList.add('hidden');
  qs('workspace').classList.remove('hidden');
  currentUser = currentUser || await api('/api/me');
  qs('me').textContent = `${currentUser.name} • ${currentUser.role}`;
  qs('session-role').textContent = `perfil: ${currentUser.role}`;
  await loadBaseData();
  await loadDashboard();
  renderOptions();
}
async function loadBaseData() {
  state.departments = await api('/api/departments');
  state.users = await api('/api/users').catch(() => []);
}
function renderOptions() {
  const depOptions = state.departments.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
  ['u-department','t-department','ap-department','auto-department'].forEach(id => { if (qs(id)) qs(id).innerHTML = depOptions; });
  const userOptions = state.users.map(u => `<option value="${u.id}">${u.name} (${u.role})</option>`).join('');
  if (qs('task-owner')) qs('task-owner').innerHTML = userOptions;
}
function switchView(name) {
  document.querySelectorAll('.view').forEach(v => v.classList.add('hidden'));
  qs(`view-${name}`).classList.remove('hidden');
  document.querySelectorAll('.nav').forEach(n => n.classList.toggle('active', n.dataset.view === name));
  qs('view-title').textContent = document.querySelector(`.nav[data-view="${name}"]`).textContent;
  const loaders = { dashboard: loadDashboard, users: loadUsers, tickets: loadTickets, tasks: loadTasks, knowledge: loadKnowledge, trainings: loadTrainings, approvals: loadApprovals, automation: loadAutomation, ai: loadAiView, governance: loadGovernance, audit: loadAudit };
  if (loaders[name]) loaders[name]().catch(e => showAlert(e.message));
}

async function loadDashboard() {
  const data = await api('/api/dashboard');
  const k = data.kpis;
  qs('view-dashboard').innerHTML = `
    <div class="kpis">
      <div class="kpi"><strong>${k.visibleUsers}</strong><span>funcionários visíveis</span></div>
      <div class="kpi"><strong>${k.openTickets}</strong><span>chamados abertos</span></div>
      <div class="kpi"><strong>${k.tasksPending}</strong><span>tarefas pendentes</span></div>
      <div class="kpi"><strong>${k.knowledgeArticles}</strong><span>artigos internos</span></div>
      <div class="kpi"><strong>${k.trainingProgress}%</strong><span>treinamento</span></div>
      <div class="kpi"><strong>${k.automationCandidates}</strong><span>automação</span></div>
      <div class="kpi"><strong>${k.pendingApprovals || 0}</strong><span>aprovações</span></div>
      <div class="kpi"><strong>${k.overdueTickets || 0}</strong><span>SLA vencido</span></div>
      <div class="kpi"><strong>${k.aiGovernanceEvents || 0}</strong><span>eventos IA</span></div>
    </div>
    <div class="panel" style="margin-top:18px"><h3>Status da IA</h3><p class="muted">${data.aiStatus === 'openai-configured' ? 'API externa configurada.' : 'Rodando em modo local com fallback seguro.'}</p></div>`;
}
async function loadUsers() {
  await loadBaseData();
  renderOptions();
  qs('users-list').innerHTML = state.users.map(u => item(u.name, `<p>${u.title || 'Sem cargo'} • ${u.email}</p><p>Departamento: ${state.departments.find(d => d.id === u.departmentId)?.name || '-'}</p>`, [u.role, u.status, ...(u.skills || [])])).join('');
}
async function createUser(e) {
  e.preventDefault();
  try {
    await api('/api/users', { method: 'POST', body: JSON.stringify({ name: qs('u-name').value, email: qs('u-email').value, username: qs('u-username').value, password: qs('u-password').value, role: qs('u-role').value, departmentId: Number(qs('u-department').value), title: qs('u-title').value, skills: qs('u-skills').value }) });
    e.target.reset(); showAlert('Funcionário criado com sucesso.'); await loadUsers();
  } catch (error) { showAlert(error.message); }
}
async function loadTickets() {
  const tickets = await api('/api/tickets');
  qs('tickets-list').innerHTML = tickets.map(t => item(`#${t.id} • ${t.title}`, `<p>${t.description}</p><p><b>${t.status}</b> • ${t.category} • ${t.priority}</p><p>${t.aiSummary || ''}</p>`, [t.status, t.priority])).join('') || '<p class="muted">Nenhum chamado.</p>';
}
async function createTicket(e) {
  e.preventDefault();
  try {
    await api('/api/tickets', { method: 'POST', body: JSON.stringify({ title: qs('t-title').value, description: qs('t-description').value, departmentId: Number(qs('t-department').value) }) });
    e.target.reset(); showAlert('Chamado aberto e classificado.'); await loadTickets(); await loadDashboard();
  } catch (error) { showAlert(error.message); }
}
async function loadTasks() {
  const tasks = await api('/api/tasks');
  qs('tasks-list').innerHTML = tasks.map(t => item(`#${t.id} • ${t.title}`, `<p>${t.description || ''}</p><p>Status: ${t.status} • Prazo: ${t.dueDate || '-'}</p><p>Responsável: ${state.users.find(u => u.id === t.ownerId)?.name || t.ownerId}</p>`, [t.status, t.automationCandidate ? 'automação' : 'manual'])).join('') || '<p class="muted">Nenhuma tarefa.</p>';
}
async function createTask(e) {
  e.preventDefault();
  try {
    await api('/api/tasks', { method: 'POST', body: JSON.stringify({ title: qs('task-title').value, description: qs('task-description').value, ownerId: Number(qs('task-owner').value), dueDate: qs('task-due').value, automationCandidate: qs('task-auto').checked }) });
    e.target.reset(); showAlert('Tarefa criada.'); await loadTasks(); await loadDashboard();
  } catch (error) { showAlert(error.message); }
}
async function loadKnowledge() {
  const articles = await api('/api/knowledge');
  qs('knowledge-list').innerHTML = articles.map(k => item(k.title, `<p>${k.content}</p>`, k.tags || [])).join('');
}
async function createKnowledge(e) {
  e.preventDefault();
  try {
    await api('/api/knowledge', { method: 'POST', body: JSON.stringify({ title: qs('k-title').value, content: qs('k-content').value, tags: qs('k-tags').value }) });
    e.target.reset(); showAlert('Artigo salvo.'); await loadKnowledge(); await loadDashboard();
  } catch (error) { showAlert(error.message); }
}
async function loadTrainings() {
  const trainings = await api('/api/trainings');
  qs('trainings-list').innerHTML = trainings.map(t => `<div class="item"><h4>${t.title}</h4><p>${t.description}</p><div class="tags"><span class="tag">${t.targetRole}</span><span class="tag">${t.completed ? 'concluído' : 'pendente'}</span></div>${!t.completed ? `<button onclick="completeTraining(${t.id})">Concluir</button>` : ''}</div>`).join('');
}
async function completeTraining(id) { await api(`/api/trainings/${id}/complete`, { method: 'POST' }); await loadTrainings(); await loadDashboard(); }
async function sendAI(e) {
  e.preventDefault();
  const message = qs('ai-message').value;
  qs('chat-log').innerHTML += `<div class="bubble user">${message}</div>`;
  qs('ai-message').value = '';
  try {
    const result = await api('/api/ai/chat', { method: 'POST', body: JSON.stringify({ message }) });
    qs('chat-log').innerHTML += `<div class="bubble ai">${result.reply}</div>`;
    qs('chat-log').scrollTop = qs('chat-log').scrollHeight;
  } catch (error) { showAlert(error.message); }
}
async function analyzeTicket(e) {
  e.preventDefault();
  try {
    const result = await api('/api/ai/analyze-ticket', { method: 'POST', body: JSON.stringify({ title: qs('a-title').value, description: qs('a-description').value }) });
    qs('analysis-result').textContent = JSON.stringify(result, null, 2);
  } catch (error) { showAlert(error.message); }
}

async function loadApprovals() {
  const approvals = await api('/api/approvals');
  qs('approvals-list').innerHTML = approvals.map(a => {
    const canDecide = ['admin','manager'].includes(currentUser.role) && a.status === 'pending';
    const actions = canDecide ? `<div class="actions"><button onclick="decideApproval(${a.id}, 'approved')">Aprovar</button><button class="danger" onclick="decideApproval(${a.id}, 'rejected')">Rejeitar</button></div>` : '';
    return item(`#${a.id} • ${a.title}`, `<p>${a.description}</p><p>Tipo: ${a.type} • Status: ${a.status}</p>${a.decisionNote ? `<p>Decisão: ${a.decisionNote}</p>` : ''}${actions}`, [a.type, a.status]);
  }).join('') || '<p class="muted">Nenhuma solicitação.</p>';
}
async function createApproval(e) {
  e.preventDefault();
  try {
    await api('/api/approvals', { method: 'POST', body: JSON.stringify({ type: qs('ap-type').value, title: qs('ap-title').value, description: qs('ap-description').value, departmentId: Number(qs('ap-department').value) }) });
    e.target.reset(); showAlert('Solicitação criada e enviada para aprovação.'); await loadApprovals(); await loadDashboard();
  } catch (error) { showAlert(error.message); }
}
async function decideApproval(id, status) {
  const decisionNote = prompt(status === 'approved' ? 'Observação da aprovação' : 'Motivo da rejeição') || '';
  await api(`/api/approvals/${id}/decision`, { method: 'POST', body: JSON.stringify({ status, decisionNote }) });
  showAlert('Decisão registrada.'); await loadApprovals(); await loadDashboard();
}
async function loadAutomation() {
  const opportunities = await api('/api/automation/opportunities');
  qs('automation-list').innerHTML = opportunities.map(o => {
    const bp = o.blueprint || {};
    const impact = o.impact || { monthlySavings: o.monthlySavings, yearlySavings: o.monthlySavings * 12 };
    return item(`#${o.id} • ${o.title}`, `<p>${o.description}</p><p>Status: ${o.status} • Risco: ${o.riskLevel}</p><p>Economia estimada: R$ ${Number(impact.monthlySavings || 0).toFixed(2)}/mês • R$ ${Number(impact.yearlySavings || 0).toFixed(2)}/ano</p><p><b>Blueprint:</b> ${(bp.suggestedWorkflow || []).slice(0,2).join(' → ')}</p>`, [o.status, o.riskLevel, (impact.priority || 'low')]);
  }).join('') || '<p class="muted">Nenhuma oportunidade.</p>';
}
async function createAutomation(e) {
  e.preventDefault();
  try {
    await api('/api/automation/opportunities', { method: 'POST', body: JSON.stringify({ title: qs('auto-title').value, description: qs('auto-description').value, departmentId: Number(qs('auto-department').value), hoursSavedPerRun: Number(qs('auto-hours').value || 0), runsPerMonth: Number(qs('auto-runs').value || 0), hourlyCost: Number(qs('auto-cost').value || 0) }) });
    e.target.reset(); showAlert('Oportunidade de automação registrada.'); await loadAutomation(); await loadDashboard();
  } catch (error) { showAlert(error.message); }
}
function loadAiView() { return Promise.resolve(); }
async function loadGovernance() {
  const policies = await api('/api/governance/policies');
  let html = policies.map(p => item(p.name, `<p>${p.description}</p>`, [p.severity])).join('');
  try {
    const data = await api('/api/governance/ai');
    html = `<div class="item"><h4>Métricas</h4><p>Chamadas IA: ${data.metrics.totalAiCalls}</p><p>Eventos: ${data.metrics.governanceEvents}</p><p>Alto risco: ${data.metrics.highRiskEvents}</p></div>` + html;
  } catch (error) {
    html = `<p class="muted">${error.message}</p>` + html;
  }
  qs('governance-list').innerHTML = html;
}
async function scanGovernance(e) {
  e.preventDefault();
  try {
    const result = await api('/api/ai/governance-scan', { method: 'POST', body: JSON.stringify({ text: qs('gov-text').value }) });
    qs('gov-scan-result').textContent = JSON.stringify(result, null, 2);
  } catch (error) { showAlert(error.message); }
}

async function loadAudit() {
  try {
    const logs = await api('/api/audit');
    qs('audit-list').innerHTML = logs.map(l => item(`${l.action} • ${l.entity}`, `<p>ID: ${l.entityId}</p><p>${l.details}</p><p>${new Date(l.createdAt).toLocaleString()}</p>`, [`actor:${l.actorId}`])).join('');
  } catch (error) { qs('audit-list').innerHTML = `<p class="muted">${error.message}</p>`; }
}
async function logout() { await api('/api/auth/logout', { method: 'POST' }).catch(() => {}); localStorage.removeItem('siac_token'); location.reload(); }

document.addEventListener('DOMContentLoaded', async () => {
  qs('login-form').addEventListener('submit', login);
  qs('user-form').addEventListener('submit', createUser);
  qs('ticket-form').addEventListener('submit', createTicket);
  qs('task-form').addEventListener('submit', createTask);
  qs('knowledge-form').addEventListener('submit', createKnowledge);
  qs('approval-form').addEventListener('submit', createApproval);
  qs('automation-form').addEventListener('submit', createAutomation);
  qs('governance-scan-form').addEventListener('submit', scanGovernance);
  qs('ai-form').addEventListener('submit', sendAI);
  qs('analyze-form').addEventListener('submit', analyzeTicket);
  qs('logout').addEventListener('click', logout);
  document.querySelectorAll('.nav').forEach(btn => btn.addEventListener('click', () => switchView(btn.dataset.view)));
  if (token) {
    try { await startWorkspace(); } catch { localStorage.removeItem('siac_token'); token = ''; }
  }
});
