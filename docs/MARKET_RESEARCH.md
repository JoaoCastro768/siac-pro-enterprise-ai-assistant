# Market Research Notes

## Why these modules were added

Enterprise AI systems are shifting from isolated chat assistants to governed workflow platforms. The most valuable systems combine employee self-service, knowledge management, automation, auditability and AI governance.

Key implementation priorities used in this project:

1. **Governed AI usage**
   - Sensitive prompts are scanned and redacted before processing.
   - AI interactions are logged.
   - Admins can review AI governance metrics.

2. **Knowledge base first**
   - Internal articles are used as assistant context.
   - This avoids generic answers and reduces scattered knowledge across chats, emails and documents.

3. **Workflow automation**
   - Repetitive work is converted into automation opportunities.
   - Each opportunity estimates time saved, monthly savings and yearly savings.
   - A blueprint suggests controls and implementation steps.

4. **Approval flows**
   - Internal requests are routed to managers.
   - Decisions are audited and notifications are created.
   - This makes the system useful for HR, operations, finance and IT.

5. **SLA and operational metrics**
   - Tickets receive automatic SLA deadlines based on priority.
   - Dashboards show open tickets, overdue tickets, training progress, approvals and automation candidates.

## Product positioning

SIAC Pro can be positioned as an internal operations platform for companies that want to reduce repetitive administrative tasks while keeping human oversight and audit trails.

Possible commercial angle:

> An AI-powered employee operations platform that centralizes requests, knowledge, approvals, automation opportunities and internal support while enforcing governance and role-based access.

## Ideal next steps for a production version

- Replace JSON file storage with PostgreSQL.
- Add real OpenAI integration with enterprise prompts and retrieval-augmented generation.
- Add document upload and vector search.
- Add SSO, MFA and full password reset flow.
- Add Slack/Teams/email notifications.
- Add analytics charts and exportable reports.
- Add deployment configuration for Docker and cloud hosting.
