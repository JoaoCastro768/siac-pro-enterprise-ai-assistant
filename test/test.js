const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createServer } = require('../src/app');
const { createSeedDatabase } = require('../src/db');

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'siac-pro-'));
const dataFile = path.join(tempDir, 'database.json');
process.env.SIAC_DATA_FILE = dataFile;
process.env.SIAC_SESSION_HOURS = '8';
fs.writeFileSync(dataFile, JSON.stringify(createSeedDatabase(), null, 2));
const { server } = createServer({ dataFile, rateLimit: { max: 1000 } });

function listen(port = 3041) {
  return new Promise(resolve => server.listen(port, resolve));
}
function close() {
  return new Promise(resolve => server.close(resolve));
}
function request({ path, method = 'GET', token, body, port = 3041 }) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = {};
    if (payload) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = `Bearer ${token}`;
    const req = http.request({ hostname: 'localhost', port, path, method, headers }, res => {
      let raw = '';
      res.on('data', chunk => { raw += chunk; });
      res.on('end', () => {
        let parsed = {};
        try { parsed = JSON.parse(raw); } catch {}
        resolve({ status: res.statusCode, body: parsed });
      });
    });
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

test('start server', async () => {
  await listen();
});

test('health check works', async () => {
  const res = await request({ path: '/api/health' });
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
});

test('admin can login and create employee', async () => {
  let res = await request({ path: '/api/auth/login', method: 'POST', body: { username: 'admin', password: 'Admin@1234!' } });
  assert.equal(res.status, 200);
  assert.ok(res.body.token);
  const adminToken = res.body.token;

  res = await request({ path: '/api/users', method: 'POST', token: adminToken, body: { name: 'João Castro', email: 'joao@siac.local', username: 'joao', password: 'Password@123', role: 'employee', departmentId: 1, title: 'Desenvolvedor Júnior', skills: 'JavaScript, IA, SQL' } });
  assert.equal(res.status, 201);
  assert.equal(res.body.username, 'joao');
  assert.equal(res.body.passwordHash, undefined);

  res = await request({ path: '/api/users', token: adminToken });
  assert.equal(res.status, 200);
  assert.ok(res.body.some(u => u.username === 'joao'));
});

test('employee cannot create users', async () => {
  let res = await request({ path: '/api/auth/login', method: 'POST', body: { username: 'employee', password: 'Employee@1234!' } });
  assert.equal(res.status, 200);
  const token = res.body.token;

  res = await request({ path: '/api/users', method: 'POST', token, body: { name: 'Blocked', email: 'blocked@siac.local', username: 'blocked', password: 'Password@123', role: 'employee', departmentId: 1 } });
  assert.equal(res.status, 403);
});

test('ticket flow and AI classifier work', async () => {
  let res = await request({ path: '/api/auth/login', method: 'POST', body: { username: 'employee', password: 'Employee@1234!' } });
  const token = res.body.token;

  res = await request({ path: '/api/tickets', method: 'POST', token, body: { title: 'Automatizar relatório semanal', description: 'Todo dia copio e colo dados da planilha para um relatório manual e repetitivo.' } });
  assert.equal(res.status, 201);
  assert.equal(res.body.category, 'Automação');
  assert.ok(res.body.aiSummary.includes('automação'));

  res = await request({ path: '/api/ai/analyze-ticket', method: 'POST', token, body: { title: 'Erro crítico no login', description: 'Sistema fora do ar para clientes.' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.category, 'Tecnologia');
  assert.equal(res.body.priority, 'high');
});

test('knowledge and assistant fallback work', async () => {
  let res = await request({ path: '/api/auth/login', method: 'POST', body: { username: 'manager', password: 'Manager@1234!' } });
  const token = res.body.token;

  res = await request({ path: '/api/knowledge', method: 'POST', token, body: { title: 'Checklist de atendimento', content: 'Antes de encerrar chamados, valide impacto, responsável e próximos passos.', tags: 'suporte, checklist' } });
  assert.equal(res.status, 201);

  res = await request({ path: '/api/ai/chat', method: 'POST', token, body: { message: 'Como encerrar chamados de suporte?' } });
  assert.equal(res.status, 200);
  assert.ok(res.body.reply.length > 20);
  assert.ok(['local-fallback', 'openai', 'local-fallback-error'].includes(res.body.provider));
});

test('dashboard and audit work', async () => {
  let res = await request({ path: '/api/auth/login', method: 'POST', body: { username: 'admin', password: 'Admin@1234!' } });
  const token = res.body.token;

  res = await request({ path: '/api/dashboard', token });
  assert.equal(res.status, 200);
  assert.ok(res.body.kpis.visibleUsers >= 3);

  res = await request({ path: '/api/audit', token });
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body));
});



test('approvals, automation and governance modules work', async () => {
  let res = await request({ path: '/api/auth/login', method: 'POST', body: { username: 'admin', password: 'Admin@1234!' } });
  const adminToken = res.body.token;

  res = await request({ path: '/api/auth/login', method: 'POST', body: { username: 'manager', password: 'Manager@1234!' } });
  const managerToken = res.body.token;

  res = await request({ path: '/api/auth/login', method: 'POST', body: { username: 'employee', password: 'Employee@1234!' } });
  const employeeToken = res.body.token;

  res = await request({ path: '/api/approvals', method: 'POST', token: employeeToken, body: { type: 'vacation', title: 'Férias em agosto', description: 'Solicitação de férias com 30 dias de antecedência.', departmentId: 2 } });
  assert.equal(res.status, 201);
  assert.equal(res.body.status, 'pending');
  const approvalId = res.body.id;

  res = await request({ path: `/api/approvals/${approvalId}/decision`, method: 'POST', token: managerToken, body: { status: 'approved', decisionNote: 'Aprovado pelo gestor.' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'approved');

  res = await request({ path: '/api/notifications', token: employeeToken });
  assert.equal(res.status, 200);
  assert.ok(res.body.some(n => n.title.includes('aprovada')));

  res = await request({ path: '/api/automation/opportunities', method: 'POST', token: managerToken, body: { title: 'Triagem automática de chamados', description: 'Classificar chamados repetitivos e sugerir respostas internas.', departmentId: 2, hoursSavedPerRun: 1.5, runsPerMonth: 80, hourlyCost: 65 } });
  assert.equal(res.status, 201);
  assert.equal(res.body.monthlySavings, 7800);
  assert.ok(res.body.blueprint.suggestedWorkflow.length >= 3);

  res = await request({ path: '/api/automation/opportunities', token: managerToken });
  assert.equal(res.status, 200);
  assert.ok(res.body.some(o => o.title.includes('Triagem')));

  res = await request({ path: '/api/ai/governance-scan', method: 'POST', token: employeeToken, body: { text: 'Meu CPF é 123.456.789-00 e meu email é teste@empresa.com' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.hasSensitiveData, true);
  assert.equal(res.body.riskLevel, 'high');
  assert.ok(res.body.redacted.includes('[CPF]'));

  res = await request({ path: '/api/ai/chat', method: 'POST', token: employeeToken, body: { message: 'Use o CPF 123.456.789-00 para abrir chamado?' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.governance.redacted, true);

  res = await request({ path: '/api/governance/ai', token: adminToken });
  assert.equal(res.status, 200);
  assert.ok(res.body.metrics.governanceEvents >= 1);
});



test('core CRUD modules and state transitions work', async () => {
  let res = await request({ path: '/api/auth/login', method: 'POST', body: { username: 'admin', password: 'Admin@1234!' } });
  const adminToken = res.body.token;
  res = await request({ path: '/api/auth/login', method: 'POST', body: { username: 'manager', password: 'Manager@1234!' } });
  const managerToken = res.body.token;
  res = await request({ path: '/api/auth/login', method: 'POST', body: { username: 'employee', password: 'Employee@1234!' } });
  const employeeToken = res.body.token;

  // departments
  res = await request({ path: '/api/departments', method: 'POST', token: adminToken, body: { name: 'Financeiro', description: 'Controles financeiros internos' } });
  assert.equal(res.status, 201);
  assert.equal(res.body.name, 'Financeiro');

  // user update and self access
  res = await request({ path: '/api/users/3', method: 'PUT', token: employeeToken, body: { title: 'Analista Operacional Sênior', skills: 'Excel, Relatórios, Atendimento' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.title, 'Analista Operacional Sênior');

  // ticket update, SLA enrichment and close
  res = await request({ path: '/api/tickets', method: 'POST', token: employeeToken, body: { title: 'Erro urgente no relatório', description: 'Sistema crítico parado e cliente aguardando.' } });
  assert.equal(res.status, 201);
  const ticketId = res.body.id;
  assert.ok(res.body.slaDueAt);
  res = await request({ path: `/api/tickets/${ticketId}`, method: 'PUT', token: managerToken, body: { status: 'closed', priority: 'high' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'closed');
  assert.ok(res.body.closedAt);

  // task create and update
  res = await request({ path: '/api/tasks', method: 'POST', token: managerToken, body: { title: 'Revisar playbook de suporte', description: 'Garantir padrão de atendimento.', ownerId: 3, dueDate: '2026-08-01' } });
  assert.equal(res.status, 201);
  const taskId = res.body.id;
  res = await request({ path: `/api/tasks/${taskId}`, method: 'PUT', token: employeeToken, body: { status: 'doing' } });
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'doing');

  // trainings
  res = await request({ path: '/api/trainings', token: employeeToken });
  assert.equal(res.status, 200);
  assert.ok(res.body.length >= 1);
  const trainingId = res.body[0].id;
  res = await request({ path: `/api/trainings/${trainingId}/complete`, method: 'POST', token: employeeToken });
  assert.equal(res.status, 200);
  assert.equal(res.body.ok, true);

  // governance policies and notification read
  res = await request({ path: '/api/governance/policies', token: employeeToken });
  assert.equal(res.status, 200);
  assert.ok(res.body.length >= 3);

  res = await request({ path: '/api/notifications', token: employeeToken });
  assert.equal(res.status, 200);
  if (res.body.length) {
    const notificationId = res.body[0].id;
    res = await request({ path: `/api/notifications/${notificationId}/read`, method: 'POST', token: employeeToken });
    assert.equal(res.status, 200);
    assert.equal(res.body.read, true);
  }
});

test('close server', async () => {
  await close();
});
