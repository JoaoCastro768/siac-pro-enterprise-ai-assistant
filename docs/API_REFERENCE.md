# API Reference

Base URL: `http://localhost:3030`

All private endpoints require:

```http
Authorization: Bearer <token>
```

## Authentication

- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/me`

## Dashboard

- `GET /api/dashboard`

## Users

- `GET /api/users`
- `POST /api/users`
- `GET /api/users/:id`
- `PUT /api/users/:id`

## Departments

- `GET /api/departments`
- `POST /api/departments`

## Tickets

- `GET /api/tickets`
- `POST /api/tickets`
- `PUT /api/tickets/:id`

## Tasks

- `GET /api/tasks`
- `POST /api/tasks`
- `PUT /api/tasks/:id`

## Knowledge

- `GET /api/knowledge`
- `POST /api/knowledge`

## Trainings

- `GET /api/trainings`
- `POST /api/trainings/:id/complete`

## Approvals

- `GET /api/approvals`
- `POST /api/approvals`
- `POST /api/approvals/:id/decision`

## Notifications

- `GET /api/notifications`
- `POST /api/notifications/:id/read`

## Automation

- `GET /api/automation/opportunities`
- `POST /api/automation/opportunities`
- `PUT /api/automation/opportunities/:id`

## AI and Governance

- `POST /api/ai/chat`
- `POST /api/ai/analyze-ticket`
- `POST /api/ai/governance-scan`
- `GET /api/governance/policies`
- `GET /api/governance/ai`

## Audit

- `GET /api/audit`
