# SIAC Pro — Enterprise AI Assistant

O **SIAC Pro** é um protótipo profissional de plataforma corporativa com IA para empresas que querem reduzir tarefas repetitivas, organizar processos internos e dar autonomia aos funcionários com segurança.

A proposta é unir **gestão de funcionários**, **RBAC**, **chamados**, **tarefas**, **base de conhecimento**, **treinamentos**, **aprovações**, **pipeline de automação**, **notificações**, **auditoria** e **governança de IA** em uma única aplicação.

> Projeto funcional para portfólio: backend Node.js puro, frontend responsivo, persistência em JSON, testes automatizados e estrutura pronta para integração com OpenAI.

## Problema que o projeto resolve

Empresas perdem tempo com dúvidas internas repetidas, tarefas administrativas manuais, solicitações sem padrão, relatórios operacionais, treinamentos mal documentados e informações espalhadas em chats, e-mails e planilhas. O SIAC Pro centraliza esses fluxos e cria uma camada de automação com governança.

## Login de demonstração

| Perfil | Usuário | Senha |
|---|---|---|
| Admin | `admin` | `Admin@1234!` |
| Gestor | `manager` | `Manager@1234!` |
| Funcionário | `employee` | `Employee@1234!` |

## Funcionalidades implementadas

### Segurança e acesso

- Login com usuário/e-mail e senha.
- Senhas com PBKDF2 + salt.
- Sessões com token Bearer.
- Expiração de sessão configurável.
- Rate limit básico por IP e rota.
- Headers de segurança.
- Controle de acesso por papel: `admin`, `manager`, `employee`.
- Auditoria de ações críticas.

### Gestão de funcionários

- Cadastro e edição de funcionários.
- Departamentos.
- Perfis e cargos.
- Skills por colaborador.
- Dashboard adaptado ao papel do usuário.

### Operação interna

- Chamados internos com categoria, prioridade e status.
- Classificação automática de chamados.
- SLA automático por prioridade.
- Indicação de chamados vencidos.
- Tarefas com responsável, prazo, status e indicação de automação.
- Base de conhecimento com tags.
- Treinamentos internos e progresso por usuário.

### Aprovações e notificações

- Solicitações internas: acesso, despesas, férias, política interna e automação.
- Encaminhamento automático para gestor do departamento.
- Aprovação ou rejeição por gestor/admin.
- Notificações internas para aprovador e solicitante.

### Automação empresarial

- Pipeline de oportunidades de automação.
- Cálculo de economia mensal e anual estimada.
- Priorização por impacto.
- Blueprint automático do fluxo sugerido.
- Controles recomendados: auditoria, RBAC, human-in-the-loop e política de dados.

### IA e governança

- Assistente corporativo em `/api/ai/chat`.
- Fallback local quando `OPENAI_API_KEY` não está configurada.
- Integração pronta com OpenAI Chat Completions.
- Busca simples na base de conhecimento para dar contexto ao assistente.
- Scanner de dados sensíveis em prompts.
- Redação automática de CPF, e-mail, telefone, cartão e segredos.
- Logs de uso de IA.
- Eventos de governança quando o prompt contém dados sensíveis.
- Políticas internas de uso seguro de IA.

## Como rodar

```bash
npm install
npm start
```

Depois acesse:

```bash
http://localhost:3030
```

## Testes

```bash
npm test
```

Os testes cobrem:

- Health check.
- Login.
- Cadastro de funcionário.
- Bloqueio de acesso indevido.
- Chamados e classificação automática.
- Base de conhecimento.
- Assistente de IA com fallback.
- Dashboard.
- Auditoria.
- Aprovações.
- Notificações.
- Oportunidades de automação.
- Scanner de governança de IA.
- Redação de dados sensíveis.

## Integração com OpenAI

O sistema roda sem chave externa usando o fallback local. Para usar API real:

```bash
OPENAI_API_KEY=sua_chave_aqui
OPENAI_MODEL=gpt-4o-mini
OPENAI_API_BASE=https://api.openai.com/v1/chat/completions
```

Nunca commite sua chave no GitHub. Use `.env`, secrets da plataforma de deploy ou variáveis de ambiente.

## Rotas principais

### Autenticação

| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/auth/login` | Login |
| POST | `/api/auth/logout` | Logout |
| GET | `/api/me` | Usuário autenticado |

### Funcionários

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/users` | Lista funcionários visíveis |
| POST | `/api/users` | Cria funcionário |
| GET | `/api/users/:id` | Detalhe do funcionário |
| PUT | `/api/users/:id` | Atualiza perfil |

### Operação

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/tickets` | Lista chamados com SLA |
| POST | `/api/tickets` | Cria chamado |
| PUT | `/api/tickets/:id` | Atualiza chamado |
| GET | `/api/tasks` | Lista tarefas |
| POST | `/api/tasks` | Cria tarefa |
| PUT | `/api/tasks/:id` | Atualiza tarefa |

### Aprovações e automação

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/approvals` | Lista solicitações |
| POST | `/api/approvals` | Cria solicitação |
| POST | `/api/approvals/:id/decision` | Aprova/rejeita |
| GET | `/api/notifications` | Lista notificações do usuário |
| POST | `/api/notifications/:id/read` | Marca notificação lida |
| GET | `/api/automation/opportunities` | Lista automações |
| POST | `/api/automation/opportunities` | Cria oportunidade |
| PUT | `/api/automation/opportunities/:id` | Atualiza oportunidade |

### IA, conhecimento e governança

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/knowledge` | Lista artigos |
| POST | `/api/knowledge` | Cria artigo |
| POST | `/api/ai/chat` | Assistente corporativo |
| POST | `/api/ai/analyze-ticket` | Classifica chamado |
| POST | `/api/ai/governance-scan` | Detecta dados sensíveis |
| GET | `/api/governance/policies` | Lista políticas de IA |
| GET | `/api/governance/ai` | Métricas e logs de IA |
| GET | `/api/audit` | Logs de auditoria |

## Estrutura

```text
enterprise-ai-assistant-pro/
├── data/
│   └── database.json
├── public/
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── src/
│   ├── ai.js
│   ├── app.js
│   ├── auth.js
│   ├── db.js
│   └── utils.js
├── test/
│   └── test.js
├── .env.example
├── .gitignore
├── package.json
├── README.md
└── server.js
```

## Sugestões futuras

- Banco PostgreSQL ou MongoDB.
- Upload de documentos e RAG real.
- Gráficos com analytics.
- Integração com Slack, Teams ou e-mail.
- Assinatura eletrônica de aprovações.
- Permissões por módulo e por documento.
- Deploy em Render, Railway, AWS ou Azure.
- Testes end-to-end com Playwright.

## Aviso

Este projeto é um protótipo educacional e de portfólio. Para produção, é necessário reforçar criptografia, backup, observabilidade, LGPD, monitoramento, tratamento de incidentes e autenticação com provedores corporativos.
