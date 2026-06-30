const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function resolveDataFile() {
  const configured = process.env.SIAC_DATA_FILE || './data/database.json';
  return path.isAbsolute(configured) ? configured : path.join(process.cwd(), configured);
}

function now() {
  return new Date().toISOString();
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.pbkdf2Sync(String(password), salt, 120000, 64, 'sha512').toString('hex');
  return { salt, hash };
}

function safeCompare(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function verifyPassword(password, salt, storedHash) {
  const { hash } = hashPassword(password, salt);
  return safeCompare(hash, storedHash);
}

function createSeedDatabase() {
  const admin = hashPassword('Admin@1234!');
  const manager = hashPassword('Manager@1234!');
  const employee = hashPassword('Employee@1234!');
  const createdAt = now();
  return {
    meta: { name: 'SIAC Pro', version: '2.0.0', createdAt },
    departments: [
      { id: 1, name: 'Tecnologia', description: 'Equipe de sistemas, dados e automação', createdAt },
      { id: 2, name: 'Operações', description: 'Processos internos, suporte e rotina operacional', createdAt },
      { id: 3, name: 'RH', description: 'Pessoas, treinamento e comunicação interna', createdAt }
    ],
    users: [
      { id: 1, name: 'Administrador SIAC', email: 'admin@siac.local', username: 'admin', passwordHash: admin.hash, salt: admin.salt, role: 'admin', departmentId: 1, title: 'Administrador da Plataforma', status: 'active', skills: ['gestão', 'segurança', 'sistemas'], createdAt, updatedAt: createdAt },
      { id: 2, name: 'Marina Costa', email: 'manager@siac.local', username: 'manager', passwordHash: manager.hash, salt: manager.salt, role: 'manager', departmentId: 2, title: 'Gerente de Operações', status: 'active', skills: ['processos', 'liderança', 'atendimento'], createdAt, updatedAt: createdAt },
      { id: 3, name: 'Lucas Pereira', email: 'employee@siac.local', username: 'employee', passwordHash: employee.hash, salt: employee.salt, role: 'employee', departmentId: 2, title: 'Analista Operacional', status: 'active', skills: ['relatórios', 'suporte', 'excel'], createdAt, updatedAt: createdAt }
    ],
    sessions: [],
    tickets: [
      { id: 1, title: 'Padronizar relatório semanal', description: 'Criar um modelo fixo para relatório de resultados e automatizar o resumo executivo.', category: 'Automação', priority: 'high', status: 'open', departmentId: 2, createdBy: 3, assignedTo: 2, aiSummary: 'Demanda com potencial de automação para reduzir tempo de preparação de relatórios.', createdAt, updatedAt: createdAt },
      { id: 2, title: 'Dúvidas sobre onboarding', description: 'Funcionários novos estão perguntando repetidamente sobre políticas internas.', category: 'Treinamento', priority: 'medium', status: 'in_progress', departmentId: 3, createdBy: 2, assignedTo: 1, aiSummary: 'Recomenda-se converter perguntas frequentes em base de conhecimento.', createdAt, updatedAt: createdAt }
    ],
    tasks: [
      { id: 1, title: 'Mapear perguntas frequentes do RH', description: 'Levantar os 20 temas mais repetidos no suporte interno.', ownerId: 2, status: 'todo', dueDate: '2026-07-15', automationCandidate: true, createdAt, updatedAt: createdAt },
      { id: 2, title: 'Criar base inicial de políticas internas', description: 'Transformar documentos repetitivos em respostas pesquisáveis pelo assistente.', ownerId: 1, status: 'doing', dueDate: '2026-07-20', automationCandidate: true, createdAt, updatedAt: createdAt }
    ],
    knowledge: [
      { id: 1, title: 'Política de férias', content: 'Solicitações de férias devem ser abertas com pelo menos 30 dias de antecedência e aprovadas pelo gestor direto.', tags: ['rh', 'férias', 'políticas'], visibility: 'company', createdBy: 1, createdAt, updatedAt: createdAt },
      { id: 2, title: 'Abertura de chamados internos', content: 'Chamados devem conter título claro, descrição objetiva, departamento, prioridade e impacto esperado.', tags: ['suporte', 'processos'], visibility: 'company', createdBy: 2, createdAt, updatedAt: createdAt }
    ],
    trainings: [
      { id: 1, title: 'Onboarding SIAC', description: 'Treinamento de uso do portal, abertura de chamados e assistente de IA.', targetRole: 'all', completedBy: [1], createdAt, updatedAt: createdAt },
      { id: 2, title: 'Boas práticas de dados', description: 'Como registrar dados limpos, evitar duplicidade e manter auditoria.', targetRole: 'manager', completedBy: [], createdAt, updatedAt: createdAt }
    ],
    auditLogs: [
      { id: 1, actorId: 1, action: 'seed.created', entity: 'system', entityId: 'database', details: 'Banco de dados inicial criado.', createdAt }
    ],
    aiLogs: [],
    aiGovernanceEvents: [],
    approvals: [
      { id: 1, type: 'automation', title: 'Automatizar relatório semanal', description: 'Aprovação para transformar o processo manual de relatório em fluxo automatizado.', requesterId: 3, approverId: 2, departmentId: 2, status: 'pending', decisionNote: '', createdAt, updatedAt: createdAt }
    ],
    automationOpportunities: [
      { id: 1, title: 'Resumo executivo de relatórios semanais', description: 'Automatizar leitura de planilhas e geração de resumo executivo.', sourceType: 'ticket', sourceId: 1, ownerId: 2, departmentId: 2, hoursSavedPerRun: 2, runsPerMonth: 4, hourlyCost: 80, monthlySavings: 640, riskLevel: 'medium', status: 'discovery', createdAt, updatedAt: createdAt }
    ],
    notifications: [
      { id: 1, userId: 2, title: 'Aprovação pendente', message: 'Existe uma solicitação de automação aguardando decisão.', read: false, createdAt }
    ],
    aiPolicies: [
      { id: 1, name: 'Não enviar dados sensíveis', description: 'Evite incluir CPF, cartão, senha, dados médicos ou informações confidenciais em prompts.', severity: 'high', createdAt },
      { id: 2, name: 'Usar base de conhecimento autorizada', description: 'Respostas corporativas devem priorizar documentos internos aprovados e registrar fontes.', severity: 'medium', createdAt },
      { id: 3, name: 'Humano aprova decisões críticas', description: 'A IA não deve aprovar demissões, promoções, crédito, sanções ou decisões de alto impacto sem revisão humana.', severity: 'high', createdAt }
    ]
  };
}

class Database {
  constructor(file = resolveDataFile()) {
    this.file = file;
    this.ensure();
  }

  ensure() {
    const dir = path.dirname(this.file);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(this.file)) this.write(createSeedDatabase());
  }

  normalize(data) {
    const seed = createSeedDatabase();
    const requiredArrays = ['departments', 'users', 'sessions', 'tickets', 'tasks', 'knowledge', 'trainings', 'auditLogs', 'aiLogs', 'aiGovernanceEvents', 'approvals', 'automationOpportunities', 'notifications', 'aiPolicies'];
    data.meta = data.meta || seed.meta;
    for (const key of requiredArrays) {
      if (!Array.isArray(data[key])) data[key] = [];
    }
    // Preserve user data but backfill new governance/policy collections for older project versions.
    if (!data.aiPolicies.length) data.aiPolicies = seed.aiPolicies;
    if (!data.automationOpportunities.length) data.automationOpportunities = seed.automationOpportunities;
    if (!data.approvals.length) data.approvals = seed.approvals;
    if (!data.notifications.length) data.notifications = seed.notifications;
    return data;
  }

  read() {
    this.ensure();
    try {
      const data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      const normalized = this.normalize(data);
      return normalized;
    } catch (error) {
      const seed = createSeedDatabase();
      this.write(seed);
      return seed;
    }
  }

  write(data) {
    fs.writeFileSync(this.file, JSON.stringify(data, null, 2));
  }

  nextId(collection) {
    const data = this.read();
    const items = data[collection] || [];
    return items.length ? Math.max(...items.map(item => Number(item.id) || 0)) + 1 : 1;
  }

  audit(actorId, action, entity, entityId, details = '') {
    const data = this.read();
    const log = { id: this.nextId('auditLogs'), actorId, action, entity, entityId, details, createdAt: now() };
    data.auditLogs.push(log);
    this.write(data);
    return log;
  }
}

module.exports = { Database, createSeedDatabase, hashPassword, verifyPassword, now };
