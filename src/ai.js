const { now } = require('./db');

function detectSensitiveData(text) {
  const value = String(text || '');
  const findings = [];
  const patterns = [
    { type: 'email', regex: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, severity: 'medium', replacement: '[EMAIL]' },
    { type: 'phone', regex: /(?:\+?55\s?)?(?:\(?\d{2}\)?\s?)?9?\d{4}[-\s]?\d{4}/g, severity: 'medium', replacement: '[TELEFONE]' },
    { type: 'cpf', regex: /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, severity: 'high', replacement: '[CPF]' },
    { type: 'credit_card', regex: /\b(?:\d[ -]*?){13,19}\b/g, severity: 'high', replacement: '[CARTAO]' },
    { type: 'secret', regex: /\b(?:senha|password|token|api[_-]?key|secret)\s*[:=]\s*\S+/gi, severity: 'high', replacement: '[SEGREDO]' }
  ];
  let redacted = value;
  for (const pattern of patterns) {
    const matches = [...value.matchAll(pattern.regex)];
    if (matches.length) {
      findings.push({ type: pattern.type, severity: pattern.severity, count: matches.length });
      redacted = redacted.replace(pattern.regex, pattern.replacement);
    }
  }
  const high = findings.some(f => f.severity === 'high');
  const medium = findings.some(f => f.severity === 'medium');
  return { hasSensitiveData: findings.length > 0, riskLevel: high ? 'high' : medium ? 'medium' : 'low', findings, redacted };
}

function estimateAutomation({ hoursSavedPerRun = 0, runsPerMonth = 0, hourlyCost = 0 }) {
  const hours = Number(hoursSavedPerRun) || 0;
  const runs = Number(runsPerMonth) || 0;
  const cost = Number(hourlyCost) || 0;
  const monthlySavings = Number((hours * runs * cost).toFixed(2));
  const yearlySavings = Number((monthlySavings * 12).toFixed(2));
  let priority = 'low';
  if (monthlySavings >= 5000) priority = 'high';
  else if (monthlySavings >= 1000) priority = 'medium';
  return { monthlySavings, yearlySavings, priority };
}

function buildAutomationBlueprint(opportunity) {
  const estimate = estimateAutomation(opportunity);
  return {
    title: opportunity.title,
    problem: opportunity.description,
    suggestedWorkflow: [
      'Capturar entrada do funcionário ou sistema de origem.',
      'Validar dados obrigatórios e remover informações sensíveis.',
      'Executar etapa automatizada com regras de negócio e IA quando necessário.',
      'Enviar resultado para aprovação humana quando houver risco médio ou alto.',
      'Registrar auditoria, métricas de economia e feedback do usuário.'
    ],
    estimatedImpact: estimate,
    controls: ['RBAC', 'auditoria', 'human-in-the-loop', 'política de dados', 'log de IA']
  };
}


function rankKnowledge(message, knowledge) {
  const tokens = String(message || '').toLowerCase().split(/\W+/).filter(Boolean);
  return knowledge
    .map(doc => {
      const text = `${doc.title} ${doc.content} ${(doc.tags || []).join(' ')}`.toLowerCase();
      const score = tokens.reduce((sum, token) => sum + (text.includes(token) ? 1 : 0), 0);
      return { doc, score };
    })
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(item => item.doc);
}

function heuristicTicketAnalysis(text) {
  const t = String(text || '').toLowerCase();
  let category = 'Operação';
  let priority = 'medium';
  if (/(erro|bug|falha|sistema|login|api|indisponível|fora do ar)/.test(t)) category = 'Tecnologia';
  if (/(treinamento|onboarding|manual|política|rh|férias)/.test(t)) category = 'Treinamento';
  if (/(relatório|planilha|repetitivo|manual|automatizar|automação)/.test(t)) category = 'Automação';
  if (/(urgente|parado|cliente|perda|crítico|critico|risco)/.test(t)) priority = 'high';
  if (/(baixa|quando possível|sem urgência)/.test(t)) priority = 'low';
  const automationCandidate = /(repetitivo|manual|relatório|planilha|copiar|colar|todo dia|mensal|semanal|automatizar)/.test(t);
  const summary = `Classificação sugerida: ${category}. Prioridade: ${priority}. ${automationCandidate ? 'Há sinal claro de automação.' : 'Sem evidência forte de automação imediata.'}`;
  return { category, priority, automationCandidate, summary };
}

function fallbackReply(message, contextDocs, user) {
  const docsText = contextDocs.length
    ? `\n\nBase encontrada:\n${contextDocs.map(doc => `- ${doc.title}: ${doc.content}`).join('\n')}`
    : '';
  const analysis = heuristicTicketAnalysis(message);
  return [
    `Olá, ${user.name}. Analisei sua solicitação como ${user.role}.`,
    analysis.summary,
    docsText,
    'Próxima ação recomendada: registre um chamado com impacto, prazo e responsável. Se for tarefa repetitiva, transforme em workflow automatizado.'
  ].filter(Boolean).join('\n\n');
}

async function callOpenAI(message, contextDocs, user) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;
  const endpoint = process.env.OPENAI_API_BASE || 'https://api.openai.com/v1/chat/completions';
  const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  const system = [
    'Você é o assistente corporativo SIAC.',
    'Responda em português do Brasil, de forma objetiva, segura e operacional.',
    'Nunca exponha dados sensíveis nem invente políticas internas.',
    'Quando faltar informação, peça dados específicos.',
    `Perfil do usuário: ${user.name}, papel: ${user.role}.`,
    contextDocs.length ? `Documentos internos relevantes:\n${contextDocs.map(doc => `${doc.title}: ${doc.content}`).join('\n')}` : 'Nenhum documento interno relevante foi encontrado.'
  ].join('\n');

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: String(message || '').slice(0, 4000) }
      ],
      temperature: 0.2
    })
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`OpenAI API error ${response.status}: ${errorText}`);
  }
  const data = await response.json();
  return data.choices?.[0]?.message?.content || null;
}

async function answerAssistant(db, user, message) {
  const data = db.read();
  const scan = detectSensitiveData(message);
  const safeMessage = scan.redacted;
  const contextDocs = rankKnowledge(safeMessage, data.knowledge || []);
  let provider = 'local-fallback';
  let reply;
  try {
    const aiReply = await callOpenAI(safeMessage, contextDocs, user);
    if (aiReply) {
      reply = aiReply;
      provider = 'openai';
    }
  } catch (error) {
    reply = `${fallbackReply(safeMessage, contextDocs, user)}\n\nObservação técnica: a integração externa de IA falhou e o sistema usou o modo local.`;
    provider = 'local-fallback-error';
  }
  if (!reply) reply = fallbackReply(safeMessage, contextDocs, user);

  if (scan.hasSensitiveData) {
    const governanceEvent = {
      id: db.nextId('aiGovernanceEvents'),
      userId: user.id,
      riskLevel: scan.riskLevel,
      findings: scan.findings,
      action: 'prompt_redacted',
      createdAt: now()
    };
    data.aiGovernanceEvents.push(governanceEvent);
    reply += `\n\nAviso de governança: dados sensíveis foram detectados e removidos antes do processamento.`;
  }

  const log = {
    id: db.nextId('aiLogs'),
    userId: user.id,
    message: String(safeMessage || '').slice(0, 500),
    provider,
    contextDocIds: contextDocs.map(d => d.id),
    createdAt: now()
  };
  data.aiLogs.push(log);
  db.write(data);
  return { reply, provider, governance: { riskLevel: scan.riskLevel, findings: scan.findings, redacted: scan.hasSensitiveData }, context: contextDocs.map(d => ({ id: d.id, title: d.title, tags: d.tags })) };
}

module.exports = { answerAssistant, heuristicTicketAnalysis, rankKnowledge, detectSensitiveData, estimateAutomation, buildAutomationBlueprint };
