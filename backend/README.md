# Job Platform Backend (MVP)

NestJS backend for the client-facing job finding platform.

This implementation focuses on:

- job discovery and normalized job storage contracts
- user job states (`saved`, `applied`, `deleted`)
- resume analysis and improvement flow with target context (`job`, `role`, `search`)
- assisted application draft generation (manual apply flow)
- notification history APIs
- company-first ingestion registry and group orchestration

AI generation is intentionally skipped for now; deterministic placeholders are returned where required.

## Stack

- Node.js + TypeScript + NestJS
- PostgreSQL + Prisma
- Redis + BullMQ (queue dependencies installed)
- OpenAPI/Swagger docs

## Local Setup

1. Install dependencies:

```bash
npm install
```

2. Start Postgres and Redis:

```bash
npm run db:start
```

3. Run Prisma migration:

```bash
npm run prisma:migrate -- --name init
```

4. Start API:

```bash
npm run start:dev
```

5. Open Swagger docs:

```text
http://localhost:3000/docs
```

## Auth Assumption (Temporary)

Current API uses `x-user-id` header as user identity.
Proper auth/JWT integration can replace this without changing core models.

## API Groups (v1)

- `PUT /v1/requirements`
- `GET /v1/jobs/recommended`
- `GET /v1/jobs/{jobId}`
- `PUT /v1/jobs/{jobId}/state`
- `GET /v1/jobs/states`
- `POST /v1/resumes`
- `GET /v1/resumes`
- `POST /v1/resumes/analyze`
- `POST /v1/resumes/improve`
- `GET /v1/resumes/improvements`
- `GET /v1/resumes/improvements/{runId}`
- `POST /v1/applications/{jobId}/assist`
- `GET /v1/applications/{jobId}/assist/{draftId}`
- `GET /v1/notifications/history`
- `POST /v1/ingestion/sources/{sourceId}/crawl`
- `POST /v1/ingestion/sources/{sourceId}/ingest-manual`
- `POST /v1/ingestion/companies`
- `GET /v1/ingestion/companies`
- `POST /v1/ingestion/groups`
- `GET /v1/ingestion/groups`
- `PUT /v1/ingestion/companies/{companyId}/groups`
- `POST /v1/ingestion/companies/{companyId}/sources`
- `GET /v1/ingestion/companies/{companyId}/sources`
- `POST /v1/ingestion/groups/{groupId}/crawl`
- `GET /v1/ingestion/runs`
- `GET /v1/ingestion/runs/{runId}`

## Quality Commands

```bash
npm run lint
npm run build
npm test
npm run test:e2e
```
