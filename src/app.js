const http = require('http');
const path = require('path');
const { Database, now } = require('./db');
const { login, logout, currentUser, requireRole, canAccess, createPasswordRecord } = require('./auth');
const { answerAssistant, heuristicTicketAnalysis, detectSensitiveData, estimateAutomation, buildAutomationBlueprint } = require('./ai');
const { parseBody, sendJson, sendError, notFound, serveStatic, sanitizeUser, uniqueTextList, requireFields } = require('./utils');

function makeRateLimiter({ windowMs = 60_000, max = 120 } = {}) {
  const buckets = new Map();
  return function rateLimit(req, res) {
    const ip = req.socket.remoteAddress || 'local';
    const key = `${ip}:${req.url.split('?')[0]}`;
    const nowMs = Date.now();
    const bucket = buckets.get(key) || { count: 0, resetAt: nowMs + windowMs };
    if (nowMs > bucket.resetAt) {
      bucket.count = 0;
      bucket.resetAt = nowMs + windowMs;
    }
    bucket.count += 1;
    buckets.set(key, bucket);
    if (bucket.count > max) {
      sendError(res, 429, 'Muitas requisições. Tente novamente em alguns instantes.', 'rate_limited');
      return false;
    }
    return true;
  };
}

function roleScopedUsers(data, user) {
  if (user.role === 'admin') return data.users;
  if (user.role === 'manager') return data.users.filter(u => u.departmentId === user.departmentId);
  return data.users.filter(u => u.id === user.id);
}

function roleScopedTickets(data, user) {
  if (user.role === 'admin') return data.tickets;
  if (user.role === 'manager') return data.tickets.filter(t => t.departmentId === user.departmentId || t.assignedTo === user.id || t.createdBy === user.id);
  return data.tickets.filter(t => t.createdBy === user.id || t.assignedTo === user.id);
}

function hoursFromPriority(priority) {
  return priority === 'high' ? 4 : priority === 'medium' ? 24 : 72;
}

function slaDueAt(priority, createdAt = now()) {
  const date = new Date(createdAt);
  date.setHours(date.getHours() + hoursFromPriority(priority));
  return date.toISOString();
}

function enrichTicketSla(ticket) {
  const dueAt = ticket.slaDueAt || slaDueAt(ticket.priority, ticket.createdAt);
  const overdue = ticket.status !== 'closed' && new Date(dueAt).getTime() < Date.now();
  return { ...ticket, slaDueAt: dueAt, slaStatus: ticket.status === 'closed' ? 'met' : overdue ? 'overdue' : 'on_track' };
}

function roleScopedApprovals(data, user) {
  if (user.role === 'admin') return data.approvals || [];
  if (user.role === 'manager') return (data.approvals || []).filter(a => a.departmentId === user.departmentId || a.approverId === user.id || a.requesterId === user.id);
  return (data.approvals || []).filter(a => a.requesterId === user.id);
}

function roleScopedOpportunities(data, user) {
  if (user.role === 'admin') return data.automationOpportunities || [];
  if (user.role === 'manager') return (data.automationOpportunities || []).filter(o => o.departmentId === user.departmentId || o.ownerId === user.id);
  return (data.automationOpportunities || []).filter(o => o.ownerId === user.id);
}

function createNotification(data, userId, title, message) {
  const nextId = (data.notifications || []).length ? Math.max(...data.notifications.map(n => Number(n.id) || 0)) + 1 : 1;
  data.notifications.push({ id: nextId, userId, title, message, read: false, createdAt: now() });
}

function createServer(options = {}) {
  const db = options.db || new Database(options.dataFile);
  const publicRoot = path.join(__dirname, '..', 'public');
  const rateLimit = makeRateLimiter(options.rateLimit || {});

  const server = http.createServer(async (req, res) => {
    try {
      if (!rateLimit(req, res)) return;
      const url = new URL(req.url, 'http://localhost');
      const method = req.method.toUpperCase();
      const pathname = url.pathname;

      if (method === 'OPTIONS') {
        res.writeHead(204, {
          'Access-Control-Allow-Origin': '*',
          'Access-Control-Allow-Headers': 'Content-Type, Authorization',
          'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS'
        });
        return res.end();
      }

      if (!pathname.startsWith('/api')) {
        return serveStatic(req, res, publicRoot);
      }

      if (pathname === '/api/health' && method === 'GET') {
        return sendJson(res, 200, { status: 'ok', service: 'SIAC Pro', time: now() });
      }

      if (pathname === '/api/auth/login' && method === 'POST') {
        const body = await parseBody(req);
        const missing = requireFields(body, ['username', 'password']);
        if (missing.length) return sendError(res, 400, `Campos obrigatórios: ${missing.join(', ')}`, 'validation_error');
        const result = login(db, body.username, body.password);
        if (!result) return sendError(res, 401, 'Credenciais inválidas.', 'invalid_credentials');
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/auth/logout' && method === 'POST') {
        logout(db, req);
        return sendJson(res, 200, { ok: true });
      }

      const user = currentUser(db, req);
      if (!user) return sendError(res, 401, 'Autenticação necessária.', 'unauthorized');

      if (pathname === '/api/me' && method === 'GET') {
        return sendJson(res, 200, sanitizeUser(user));
      }

      if (pathname === '/api/dashboard' && method === 'GET') {
        const data = db.read();
        const scopedTickets = roleScopedTickets(data, user);
        const scopedUsers = roleScopedUsers(data, user);
        const openTickets = scopedTickets.filter(t => t.status !== 'closed').length;
        const automationCandidates = data.tasks.filter(t => t.automationCandidate && ['todo', 'doing'].includes(t.status)).length;
        const trainings = data.trainings.filter(t => t.targetRole === 'all' || t.targetRole === user.role);
        const completedTrainings = trainings.filter(t => t.completedBy.includes(user.id)).length;
        const dashboard = {
          user: sanitizeUser(user),
          kpis: {
            visibleUsers: scopedUsers.length,
            openTickets,
            tasksPending: data.tasks.filter(t => ['todo', 'doing'].includes(t.status) && (user.role === 'admin' || t.ownerId === user.id || scopedUsers.some(u => u.id === t.ownerId))).length,
            knowledgeArticles: data.knowledge.length,
            trainingProgress: trainings.length ? Math.round((completedTrainings / trainings.length) * 100) : 100,
            automationCandidates,
            pendingApprovals: roleScopedApprovals(data, user).filter(a => a.status === 'pending').length,
            overdueTickets: scopedTickets.map(enrichTicketSla).filter(t => t.slaStatus === 'overdue').length,
            aiGovernanceEvents: (data.aiGovernanceEvents || []).length
          },
          aiStatus: process.env.OPENAI_API_KEY ? 'openai-configured' : 'local-fallback'
        };
        return sendJson(res, 200, dashboard);
      }

      if (pathname === '/api/departments' && method === 'GET') {
        return sendJson(res, 200, db.read().departments);
      }

      if (pathname === '/api/departments' && method === 'POST') {
        const admin = requireRole(db, req, 'admin');
        if (!admin) return sendError(res, 403, 'Apenas administradores podem criar departamentos.', 'forbidden');
        const body = await parseBody(req);
        const missing = requireFields(body, ['name']);
        if (missing.length) return sendError(res, 400, 'Nome do departamento é obrigatório.', 'validation_error');
        const data = db.read();
        const department = { id: db.nextId('departments'), name: body.name.trim(), description: body.description || '', createdAt: now() };
        data.departments.push(department);
        db.write(data);
        db.audit(admin.id, 'department.create', 'department', department.id, department.name);
        return sendJson(res, 201, department);
      }

      if (pathname === '/api/users' && method === 'GET') {
        const data = db.read();
        const users = roleScopedUsers(data, user).map(sanitizeUser);
        return sendJson(res, 200, users);
      }

      if (pathname === '/api/users' && method === 'POST') {
        const admin = requireRole(db, req, 'admin');
        if (!admin) return sendError(res, 403, 'Apenas administradores podem cadastrar usuários.', 'forbidden');
        const body = await parseBody(req);
        const missing = requireFields(body, ['name', 'email', 'username', 'password', 'role', 'departmentId']);
        if (missing.length) return sendError(res, 400, `Campos obrigatórios: ${missing.join(', ')}`, 'validation_error');
        if (!['admin', 'manager', 'employee'].includes(body.role)) return sendError(res, 400, 'Papel inválido.', 'validation_error');
        if (String(body.password).length < 8) return sendError(res, 400, 'A senha precisa ter pelo menos 8 caracteres.', 'weak_password');
        const data = db.read();
        if (data.users.some(u => u.username === body.username || u.email === body.email)) return sendError(res, 409, 'Usuário ou e-mail já existe.', 'duplicate_user');
        const pass = createPasswordRecord(body.password);
        const createdAt = now();
        const newUser = {
          id: db.nextId('users'),
          name: String(body.name).trim(),
          email: String(body.email).toLowerCase().trim(),
          username: String(body.username).trim(),
          passwordHash: pass.hash,
          salt: pass.salt,
          role: body.role,
          departmentId: Number(body.departmentId),
          title: body.title || '',
          status: body.status || 'active',
          skills: uniqueTextList(body.skills),
          createdAt,
          updatedAt: createdAt
        };
        data.users.push(newUser);
        db.write(data);
        db.audit(admin.id, 'user.create', 'user', newUser.id, `Usuário ${newUser.email} criado.`);
        return sendJson(res, 201, sanitizeUser(newUser));
      }

      const userIdMatch = pathname.match(/^\/api\/users\/(\d+)$/);
      if (userIdMatch && method === 'GET') {
        const id = Number(userIdMatch[1]);
        const data = db.read();
        const target = data.users.find(u => u.id === id);
        if (!target) return sendError(res, 404, 'Usuário não encontrado.', 'not_found');
        if (user.role !== 'admin' && user.role !== 'manager' && user.id !== id) return sendError(res, 403, 'Acesso negado.', 'forbidden');
        if (user.role === 'manager' && target.departmentId !== user.departmentId && target.id !== user.id) return sendError(res, 403, 'Acesso negado.', 'forbidden');
        return sendJson(res, 200, sanitizeUser(target));
      }

      if (userIdMatch && method === 'PUT') {
        const id = Number(userIdMatch[1]);
        const body = await parseBody(req);
        const data = db.read();
        const target = data.users.find(u => u.id === id);
        if (!target) return sendError(res, 404, 'Usuário não encontrado.', 'not_found');
        const isAdmin = user.role === 'admin';
        const isSelf = user.id === id;
        if (!isAdmin && !isSelf) return sendError(res, 403, 'Acesso negado.', 'forbidden');
        if (body.name) target.name = String(body.name).trim();
        if (body.title) target.title = String(body.title).trim();
        if (body.skills !== undefined) target.skills = uniqueTextList(body.skills);
        if (isAdmin) {
          if (body.role && ['admin', 'manager', 'employee'].includes(body.role)) target.role = body.role;
          if (body.departmentId) target.departmentId = Number(body.departmentId);
          if (body.status && ['active', 'inactive'].includes(body.status)) target.status = body.status;
        }
        target.updatedAt = now();
        db.write(data);
        db.audit(user.id, 'user.update', 'user', target.id, 'Perfil atualizado.');
        return sendJson(res, 200, sanitizeUser(target));
      }

      if (pathname === '/api/tickets' && method === 'GET') {
        const data = db.read();
        return sendJson(res, 200, roleScopedTickets(data, user).map(enrichTicketSla));
      }

      if (pathname === '/api/tickets' && method === 'POST') {
        const body = await parseBody(req);
        const missing = requireFields(body, ['title', 'description']);
        if (missing.length) return sendError(res, 400, `Campos obrigatórios: ${missing.join(', ')}`, 'validation_error');
        const data = db.read();
        const analysis = heuristicTicketAnalysis(`${body.title} ${body.description}`);
        const ticket = {
          id: db.nextId('tickets'),
          title: String(body.title).trim(),
          description: String(body.description).trim(),
          category: body.category || analysis.category,
          priority: body.priority || analysis.priority,
          status: 'open',
          departmentId: Number(body.departmentId || user.departmentId),
          createdBy: user.id,
          assignedTo: body.assignedTo ? Number(body.assignedTo) : null,
          aiSummary: analysis.summary,
          createdAt: now(),
          updatedAt: now(),
          slaDueAt: slaDueAt(analysis.priority)
        };
        data.tickets.push(ticket);
        db.write(data);
        db.audit(user.id, 'ticket.create', 'ticket', ticket.id, ticket.title);
        return sendJson(res, 201, ticket);
      }

      const ticketMatch = pathname.match(/^\/api\/tickets\/(\d+)$/);
      if (ticketMatch && method === 'PUT') {
        const id = Number(ticketMatch[1]);
        const body = await parseBody(req);
        const data = db.read();
        const ticket = data.tickets.find(t => t.id === id);
        if (!ticket) return sendError(res, 404, 'Chamado não encontrado.', 'not_found');
        const canEdit = user.role === 'admin' || (user.role === 'manager' && ticket.departmentId === user.departmentId) || ticket.createdBy === user.id;
        if (!canEdit) return sendError(res, 403, 'Acesso negado.', 'forbidden');
        if (body.status && ['open', 'in_progress', 'blocked', 'closed'].includes(body.status)) { ticket.status = body.status; if (body.status === 'closed') ticket.closedAt = now(); }
        if (body.assignedTo && canAccess(user.role, 'manager')) ticket.assignedTo = Number(body.assignedTo);
        if (body.priority && ['low', 'medium', 'high'].includes(body.priority)) ticket.priority = body.priority;
        ticket.updatedAt = now();
        db.write(data);
        db.audit(user.id, 'ticket.update', 'ticket', ticket.id, `Status: ${ticket.status}`);
        return sendJson(res, 200, ticket);
      }

      if (pathname === '/api/tasks' && method === 'GET') {
        const data = db.read();
        const allowedOwnerIds = roleScopedUsers(data, user).map(u => u.id);
        const tasks = user.role === 'admin' ? data.tasks : data.tasks.filter(t => allowedOwnerIds.includes(t.ownerId));
        return sendJson(res, 200, tasks);
      }

      if (pathname === '/api/tasks' && method === 'POST') {
        const manager = requireRole(db, req, 'manager');
        if (!manager) return sendError(res, 403, 'Apenas gestores podem criar tarefas.', 'forbidden');
        const body = await parseBody(req);
        const missing = requireFields(body, ['title', 'ownerId']);
        if (missing.length) return sendError(res, 400, `Campos obrigatórios: ${missing.join(', ')}`, 'validation_error');
        const data = db.read();
        const owner = data.users.find(u => u.id === Number(body.ownerId));
        if (!owner) return sendError(res, 404, 'Responsável não encontrado.', 'not_found');
        if (manager.role !== 'admin' && owner.departmentId !== manager.departmentId) return sendError(res, 403, 'Gestores só podem atribuir tarefas ao próprio departamento.', 'forbidden');
        const analysis = heuristicTicketAnalysis(`${body.title} ${body.description || ''}`);
        const task = { id: db.nextId('tasks'), title: body.title, description: body.description || '', ownerId: owner.id, status: 'todo', dueDate: body.dueDate || null, automationCandidate: Boolean(body.automationCandidate ?? analysis.automationCandidate), createdAt: now(), updatedAt: now() };
        data.tasks.push(task);
        db.write(data);
        db.audit(manager.id, 'task.create', 'task', task.id, task.title);
        return sendJson(res, 201, task);
      }

      const taskMatch = pathname.match(/^\/api\/tasks\/(\d+)$/);
      if (taskMatch && method === 'PUT') {
        const id = Number(taskMatch[1]);
        const body = await parseBody(req);
        const data = db.read();
        const task = data.tasks.find(t => t.id === id);
        if (!task) return sendError(res, 404, 'Tarefa não encontrada.', 'not_found');
        const allowed = user.role === 'admin' || task.ownerId === user.id || (user.role === 'manager' && roleScopedUsers(data, user).some(u => u.id === task.ownerId));
        if (!allowed) return sendError(res, 403, 'Acesso negado.', 'forbidden');
        if (body.status && ['todo', 'doing', 'done', 'blocked'].includes(body.status)) task.status = body.status;
        if (body.description !== undefined) task.description = body.description;
        if (body.dueDate !== undefined) task.dueDate = body.dueDate;
        task.updatedAt = now();
        db.write(data);
        db.audit(user.id, 'task.update', 'task', task.id, `Status: ${task.status}`);
        return sendJson(res, 200, task);
      }

      if (pathname === '/api/knowledge' && method === 'GET') {
        const data = db.read();
        return sendJson(res, 200, data.knowledge);
      }

      if (pathname === '/api/knowledge' && method === 'POST') {
        const manager = requireRole(db, req, 'manager');
        if (!manager) return sendError(res, 403, 'Apenas gestores podem criar artigos.', 'forbidden');
        const body = await parseBody(req);
        const missing = requireFields(body, ['title', 'content']);
        if (missing.length) return sendError(res, 400, `Campos obrigatórios: ${missing.join(', ')}`, 'validation_error');
        const data = db.read();
        const article = { id: db.nextId('knowledge'), title: body.title, content: body.content, tags: uniqueTextList(body.tags), visibility: body.visibility || 'company', createdBy: user.id, createdAt: now(), updatedAt: now() };
        data.knowledge.push(article);
        db.write(data);
        db.audit(user.id, 'knowledge.create', 'knowledge', article.id, article.title);
        return sendJson(res, 201, article);
      }

      if (pathname === '/api/trainings' && method === 'GET') {
        const data = db.read();
        const trainings = data.trainings.filter(t => t.targetRole === 'all' || t.targetRole === user.role || user.role === 'admin');
        return sendJson(res, 200, trainings.map(t => ({ ...t, completed: t.completedBy.includes(user.id) })));
      }

      const trainingComplete = pathname.match(/^\/api\/trainings\/(\d+)\/complete$/);
      if (trainingComplete && method === 'POST') {
        const id = Number(trainingComplete[1]);
        const data = db.read();
        const training = data.trainings.find(t => t.id === id);
        if (!training) return sendError(res, 404, 'Treinamento não encontrado.', 'not_found');
        if (!training.completedBy.includes(user.id)) training.completedBy.push(user.id);
        training.updatedAt = now();
        db.write(data);
        db.audit(user.id, 'training.complete', 'training', id, training.title);
        return sendJson(res, 200, { ok: true, training });
      }

      if (pathname === '/api/ai/chat' && method === 'POST') {
        const body = await parseBody(req);
        const missing = requireFields(body, ['message']);
        if (missing.length) return sendError(res, 400, 'A mensagem é obrigatória.', 'validation_error');
        const result = await answerAssistant(db, user, body.message);
        return sendJson(res, 200, result);
      }

      if (pathname === '/api/ai/analyze-ticket' && method === 'POST') {
        const body = await parseBody(req);
        const result = heuristicTicketAnalysis(`${body.title || ''} ${body.description || ''}`);
        return sendJson(res, 200, result);
      }


      if (pathname === '/api/notifications' && method === 'GET') {
        const data = db.read();
        return sendJson(res, 200, (data.notifications || []).filter(n => n.userId === user.id).slice(-50).reverse());
      }

      const notificationRead = pathname.match(/^\/api\/notifications\/(\d+)\/read$/);
      if (notificationRead && method === 'POST') {
        const id = Number(notificationRead[1]);
        const data = db.read();
        const notification = (data.notifications || []).find(n => n.id === id && n.userId === user.id);
        if (!notification) return sendError(res, 404, 'Notificação não encontrada.', 'not_found');
        notification.read = true;
        notification.readAt = now();
        db.write(data);
        return sendJson(res, 200, notification);
      }

      if (pathname === '/api/approvals' && method === 'GET') {
        const data = db.read();
        return sendJson(res, 200, roleScopedApprovals(data, user).slice().reverse());
      }

      if (pathname === '/api/approvals' && method === 'POST') {
        const body = await parseBody(req);
        const missing = requireFields(body, ['type', 'title', 'description']);
        if (missing.length) return sendError(res, 400, `Campos obrigatórios: ${missing.join(', ')}`, 'validation_error');
        const data = db.read();
        const departmentId = Number(body.departmentId || user.departmentId);
        const approver = data.users.find(u => u.status === 'active' && u.role === 'manager' && u.departmentId === departmentId) || data.users.find(u => u.status === 'active' && u.role === 'admin');
        if (!approver) return sendError(res, 400, 'Nenhum aprovador disponível.', 'no_approver');
        const approval = { id: db.nextId('approvals'), type: body.type, title: String(body.title).trim(), description: String(body.description).trim(), requesterId: user.id, approverId: approver.id, departmentId, status: 'pending', decisionNote: '', createdAt: now(), updatedAt: now() };
        data.approvals.push(approval);
        createNotification(data, approver.id, 'Nova aprovação pendente', approval.title);
        db.write(data);
        db.audit(user.id, 'approval.create', 'approval', approval.id, approval.title);
        return sendJson(res, 201, approval);
      }

      const approvalDecision = pathname.match(/^\/api\/approvals\/(\d+)\/decision$/);
      if (approvalDecision && method === 'POST') {
        const manager = requireRole(db, req, 'manager');
        if (!manager) return sendError(res, 403, 'Apenas gestores podem decidir aprovações.', 'forbidden');
        const id = Number(approvalDecision[1]);
        const body = await parseBody(req);
        if (!['approved', 'rejected'].includes(body.status)) return sendError(res, 400, 'Status de decisão inválido.', 'validation_error');
        const data = db.read();
        const approval = (data.approvals || []).find(a => a.id === id);
        if (!approval) return sendError(res, 404, 'Aprovação não encontrada.', 'not_found');
        if (manager.role !== 'admin' && approval.approverId !== manager.id && approval.departmentId !== manager.departmentId) return sendError(res, 403, 'Acesso negado.', 'forbidden');
        approval.status = body.status;
        approval.decisionNote = body.decisionNote || '';
        approval.decidedBy = manager.id;
        approval.decidedAt = now();
        approval.updatedAt = now();
        createNotification(data, approval.requesterId, `Solicitação ${body.status === 'approved' ? 'aprovada' : 'rejeitada'}`, approval.title);
        db.write(data);
        db.audit(manager.id, `approval.${body.status}`, 'approval', approval.id, approval.title);
        return sendJson(res, 200, approval);
      }

      if (pathname === '/api/automation/opportunities' && method === 'GET') {
        const data = db.read();
        const opportunities = roleScopedOpportunities(data, user).map(o => ({ ...o, impact: estimateAutomation(o), blueprint: buildAutomationBlueprint(o) }));
        return sendJson(res, 200, opportunities);
      }

      if (pathname === '/api/automation/opportunities' && method === 'POST') {
        const manager = requireRole(db, req, 'manager');
        if (!manager) return sendError(res, 403, 'Apenas gestores podem registrar oportunidades de automação.', 'forbidden');
        const body = await parseBody(req);
        const missing = requireFields(body, ['title', 'description']);
        if (missing.length) return sendError(res, 400, `Campos obrigatórios: ${missing.join(', ')}`, 'validation_error');
        const data = db.read();
        const departmentId = Number(body.departmentId || manager.departmentId);
        if (manager.role !== 'admin' && departmentId !== manager.departmentId) return sendError(res, 403, 'Gestor só pode cadastrar oportunidades do próprio departamento.', 'forbidden');
        const impact = estimateAutomation(body);
        const opportunity = { id: db.nextId('automationOpportunities'), title: String(body.title).trim(), description: String(body.description).trim(), sourceType: body.sourceType || 'manual', sourceId: body.sourceId || null, ownerId: body.ownerId ? Number(body.ownerId) : manager.id, departmentId, hoursSavedPerRun: Number(body.hoursSavedPerRun) || 0, runsPerMonth: Number(body.runsPerMonth) || 0, hourlyCost: Number(body.hourlyCost) || 0, monthlySavings: impact.monthlySavings, riskLevel: body.riskLevel || 'medium', status: body.status || 'discovery', createdAt: now(), updatedAt: now() };
        data.automationOpportunities.push(opportunity);
        db.write(data);
        db.audit(manager.id, 'automation.create', 'automation', opportunity.id, opportunity.title);
        return sendJson(res, 201, { ...opportunity, impact, blueprint: buildAutomationBlueprint(opportunity) });
      }

      const automationMatch = pathname.match(/^\/api\/automation\/opportunities\/(\d+)$/);
      if (automationMatch && method === 'PUT') {
        const manager = requireRole(db, req, 'manager');
        if (!manager) return sendError(res, 403, 'Apenas gestores podem atualizar automações.', 'forbidden');
        const id = Number(automationMatch[1]);
        const body = await parseBody(req);
        const data = db.read();
        const opportunity = (data.automationOpportunities || []).find(o => o.id === id);
        if (!opportunity) return sendError(res, 404, 'Oportunidade não encontrada.', 'not_found');
        if (manager.role !== 'admin' && opportunity.departmentId !== manager.departmentId) return sendError(res, 403, 'Acesso negado.', 'forbidden');
        if (body.status && ['discovery', 'approved', 'building', 'deployed', 'rejected'].includes(body.status)) opportunity.status = body.status;
        ['hoursSavedPerRun','runsPerMonth','hourlyCost'].forEach(field => { if (body[field] !== undefined) opportunity[field] = Number(body[field]) || 0; });
        const impact = estimateAutomation(opportunity);
        opportunity.monthlySavings = impact.monthlySavings;
        opportunity.updatedAt = now();
        db.write(data);
        db.audit(manager.id, 'automation.update', 'automation', opportunity.id, `Status: ${opportunity.status}`);
        return sendJson(res, 200, { ...opportunity, impact, blueprint: buildAutomationBlueprint(opportunity) });
      }

      if (pathname === '/api/governance/policies' && method === 'GET') {
        const data = db.read();
        return sendJson(res, 200, data.aiPolicies || []);
      }

      if (pathname === '/api/ai/governance-scan' && method === 'POST') {
        const body = await parseBody(req);
        const scan = detectSensitiveData(body.text || body.message || '');
        return sendJson(res, 200, scan);
      }

      if (pathname === '/api/governance/ai' && method === 'GET') {
        const admin = requireRole(db, req, 'admin');
        if (!admin) return sendError(res, 403, 'Apenas administradores podem ver governança de IA.', 'forbidden');
        const data = db.read();
        const events = data.aiGovernanceEvents || [];
        const aiLogs = data.aiLogs || [];
        const metrics = {
          totalAiCalls: aiLogs.length,
          governanceEvents: events.length,
          highRiskEvents: events.filter(e => e.riskLevel === 'high').length,
          localFallbackCalls: aiLogs.filter(l => String(l.provider || '').startsWith('local')).length
        };
        return sendJson(res, 200, { metrics, events: events.slice(-100).reverse(), aiLogs: aiLogs.slice(-100).reverse() });
      }

      if (pathname === '/api/audit' && method === 'GET') {
        const admin = requireRole(db, req, 'admin');
        if (!admin) return sendError(res, 403, 'Apenas administradores podem ver auditoria.', 'forbidden');
        const data = db.read();
        return sendJson(res, 200, data.auditLogs.slice(-100).reverse());
      }

      return notFound(res);
    } catch (error) {
      console.error(error);
      return sendError(res, 500, 'Erro interno do servidor.', 'server_error');
    }
  });

  return { server, db };
}

module.exports = { createServer };
