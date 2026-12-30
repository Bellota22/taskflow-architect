# Shared contracts — TaskFlow Architect

This document is the single source of truth for the boundaries between the three
services. Every service is built against it, so the pieces fit together without
coordination drift.

## 1. Service topology

```
Browser ──▶ web (Nginx :8080, host :8080)
              ├── /            → React SPA (static build)
              └── /api/*       → api (NestJS :3000)
api (NestJS :3000) ──▶ PostgreSQL :5432 (tasks, users)
                   ──▶ Redis :6379  (XADD taskflow:events)
                   ──▶ worker :8000 (HTTP proxy for reports)
worker (Python :8000) ──▶ Redis :6379 (XCONSUMERGROUP + projection hash)
                      ──▶ reports dir / S3 (report files)
                      ──▶ notification channel (log | webhook)
```

Communication between API and worker uses **two channels on purpose**:
async events (Redis Streams) for analytics/notifications, and synchronous HTTP
for report generation triggered by the user. See `docs/adr/`.

## 2. Environment variables (root `.env`, from `env.example`)

| Variable | Used by | Default | Purpose |
| --- | --- | --- | --- |
| `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | db | `taskflow` / local pw / `taskflow` | Postgres bootstrap (compose only) |
| `DATABASE_URL` | api | `postgresql://taskflow:taskflow_local_password@db:5432/taskflow` | Postgres connection string |
| `REDIS_URL` | api, worker | `redis://redis:6379` | Redis connection string |
| `EVENTS_STREAM` | api, worker | `taskflow:events` | Redis Stream key |
| `EVENTS_CONSUMER_GROUP` | worker | `worker` | Consumer group name |
| `API_PORT` | api | `3000` | HTTP listen port |
| `JWT_SECRET` | api | `change-me-in-production` | HMAC secret (override in prod) |
| `JWT_EXPIRES_IN` | api | `1h` | Access-token lifetime |
| `INTERNAL_TOKEN` | api, worker | `dev-internal-token` | Shared secret for `/internal/*` and worker seed |
| `EVENT_PUBLISHER` | api | `redis` | Event publisher strategy: `redis` \| `http` \| `memory` |
| `WORKER_URL` | api | `http://worker:8000` | Worker base URL for report proxy |
| `WORKER_PORT` | worker | `8000` | HTTP listen port |
| `REPORT_SOURCE` | worker | `auto` | Projection source: `auto` \| `events` \| `api` |
| `API_URL` | worker | `http://api:3000` | API base URL for snapshot seed |
| `REPORTS_DIR` | worker | `/app/reports` | Where generated report files are stored |
| `NOTIFY_CHANNEL` | worker | `log` | Notification strategy: `log` \| `webhook` |
| `NOTIFY_WEBHOOK_URL` | worker | (empty) | Webhook target when `NOTIFY_CHANNEL=webhook` |
| `WEB_PORT` | compose | `8080` | Host port for the web container |
| `VITE_API_BASE_URL` | web (build) | `/api/v1` | API base URL consumed by the SPA |

No credential is hardcoded in source. Services validate their env at boot and
fail fast with a readable message when a required variable is missing.

## 3. Domain model

```ts
type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';
type TaskPriority = 'low' | 'medium' | 'high';

interface Task {
  id: string;          // uuid
  title: string;       // 1..120 chars
  description: string; // 0..1000 chars, default ''
  status: TaskStatus;  // default 'pending'
  priority: TaskPriority; // default 'medium'
  userId: string;      // owner
  createdAt: string;   // ISO-8601
  updatedAt: string;   // ISO-8601
  completedAt: string | null; // set when status becomes 'completed'
}
```

Allowed status transitions (anything else is a `409 INVALID_TRANSITION`):

| From | To |
| --- | --- |
| `pending` | `in_progress`, `cancelled` |
| `in_progress` | `completed`, `cancelled` |
| `completed` | — (terminal) |
| `cancelled` | — (terminal) |

## 4. HTTP API — base path `/api/v1`, JSON

Auth: `Authorization: Bearer <accessToken>` except where marked *public*.

| Method | Path | Auth | Body / Query | Success | Errors |
| --- | --- | --- | --- | --- | --- |
| GET | `/health` | public | — | 200 `{status:"ok", db:"up"\|"down", redis:"up"\|"down"}` | — |
| POST | `/auth/register` | public | `{email, password, name}` | 201 `{id, email, name}` | 400, 409 `EMAIL_TAKEN` |
| POST | `/auth/login` | public | `{email, password}` | 200 `{accessToken, tokenType:"Bearer", expiresIn}` | 400, 401 |
| POST | `/tasks` | Bearer | `{title, description?, priority?}` | 201 `Task` | 400, 401 |
| GET | `/tasks` | Bearer | `?status=&priority=&page=1&limit=20` | 200 `{data: Task[], meta:{total,page,limit}}` | 400, 401 |
| GET | `/tasks/:id` | Bearer | — | 200 `Task` | 401, 404 |
| PATCH | `/tasks/:id` | Bearer | `{title?, description?, priority?}` | 200 `Task` | 400, 401, 404 |
| PATCH | `/tasks/:id/status` | Bearer | `{status}` | 200 `Task` | 400, 401, 404, 409 `INVALID_TRANSITION` |
| DELETE | `/tasks/:id` | Bearer | — | 204 | 401, 404 |
| GET | `/internal/tasks/snapshot` | header `x-internal-token` | — | 200 `{tasks: Task[]}` | 401 |
| POST | `/reports` | Bearer | `{format:"json"\|"csv"}` | 200 report envelope (proxied to worker) | 400, 401, 503 `WORKER_UNAVAILABLE` |
| GET | `/reports/latest` | Bearer | `?format=json\|csv` | 200 report envelope (proxied to worker) | 401, 503 `WORKER_UNAVAILABLE` |
| GET | `/activity` | Bearer | — | 200 `{projection:{tasks:number}, events:ActivityEvent[]}` (newest first, up to 15) | 401 |

- Users only see and mutate their own tasks (owner scoping in every query).
- Protected endpoints verify that the token subject still exists: a valid token whose user was removed (for example after recreating the database volume) receives `401 UNAUTHORIZED`, and the web client clears its stored session and returns to login.
- `POST /auth/register`: password min 8 chars, valid email, `name` 1..80 chars.
- `POST /tasks`: `title` required 1..120 chars, `description` ≤ 1000, `priority` in enum.
- `GET /tasks`: `page` ≥ 1, `limit` 1..100, filters by `status` and/or `priority`.
- `GET /internal/tasks/snapshot`: returns all tasks (used by the worker seed).
- `GET /activity`: reads the newest events from `EVENTS_STREAM` (`XREVRANGE`, malformed entries skipped) and the current `taskflow:projection` size so the web UI can show worker activity without shell access. `ActivityEvent` = `{eventId, type, occurredAt, taskId, title, status, priority}`.

### Error envelope (global exception filter)

```json
{ "statusCode": 409, "code": "INVALID_TRANSITION", "message": "Cannot transition from completed to pending",
  "details": null, "path": "/api/v1/tasks/<id>/status", "timestamp": "2026-01-01T00:00:00.000Z" }
```

| HTTP | `code` |
| --- | --- |
| 400 | `VALIDATION_ERROR` |
| 401 | `UNAUTHORIZED` |
| 404 | `NOT_FOUND` |
| 409 | `CONFLICT`, `EMAIL_TAKEN`, `INVALID_TRANSITION` |
| 503 | `WORKER_UNAVAILABLE` |
| 500 | `INTERNAL_ERROR` |

## 5. Event contract — Redis Streams

Stream key: `EVENTS_STREAM` (default `taskflow:events`). Each `XADD` carries one
field, `event`, whose value is the JSON document below; approximate trimming
`MAXLEN ~ 10000` so the stream is bounded.

```json
{
  "eventId": "9f1c...",            // uuid v4, one per emission
  "type": "task.created",          // see table
  "occurredAt": "2026-01-01T00:00:00.000Z",
  "payload": {
    "taskId": "uuid", "title": "…", "status": "pending", "priority": "medium",
    "createdAt": "ISO", "completedAt": null, "userId": "uuid"
  }
}
```

| `type` | When |
| --- | --- |
| `task.created` | task created |
| `task.updated` | title/description/priority changed |
| `task.status_changed` | status changed to a value other than `completed` |
| `task.completed` | status changed to `completed` |
| `task.deleted` | task deleted |

Publishing is best-effort from the request path: if the broker is unavailable
the API logs a warning and still returns the user's operation result (a Redis
outage must not lose a task). The API's `EVENT_PUBLISHER` selects the
publisher strategy (`redis` default, `http` for debugging, `memory` for tests).

## 6. Worker contract — FastAPI on port `8000`

Consumer: `XGROUP CREATE <stream> <group> 0 MKSTREAM` (idempotent on boot),
`XREADGROUP … BLOCK 5000 COUNT 10`, `XACK` after handling. Projection lives in
Redis hash `taskflow:projection` (field `taskId` → JSON snapshot of the task).
Upserts are idempotent so at-least-once delivery converges.

Endpoints:

| Method | Path | Response |
| --- | --- | --- |
| GET | `/health` | 200 `{status:"ok", consumer:"running"\|"starting"\|"stopped"}` |
| GET | `/reports/summary?format=json\|csv` | 200 report envelope |
| POST | `/reports` `{format:"json"\|"csv"}` | 200 report envelope, file written to `REPORTS_DIR` |

Report envelope:

```json
{
  "reportId": "rpt-<uuid>",
  "generatedAt": "ISO-8601",
  "format": "json",
  "metrics": {
    "totalTasks": 10, "pending": 3, "inProgress": 2, "completed": 4, "cancelled": 1,
    "completionRate": 0.4,
    "averageResolutionMinutes": 42.5,
    "averageResolutionHours": 0.71,
    "byPriority": { "low": 2, "medium": 5, "high": 3 }
  },
  "content": "metric,value\n…"
}
```

- `completionRate` = `completed / totalTasks` (0 when no tasks), 2 decimals.
- `averageResolutionMinutes` = mean of `(completedAt − createdAt)` in minutes over
  completed tasks; `null` when there are none; 2 decimals. Hours = minutes / 60.
- `content` is present only for `format: "csv"`: `metric,value` rows with the same
  metrics (flat; `byPriority` as `byPriority.low`, …).
- Seed: when the projection is empty, `REPORT_SOURCE=auto`, and `API_URL` +
  `INTERNAL_TOKEN` are set, call `GET {API_URL}/api/v1/internal/tasks/snapshot`
  with header `x-internal-token` and load the projection.
- Notification: on `task.completed`, dispatch through the notification strategy
  (`log` default, `webhook` when configured). Failures are logged, never crash
  the consumer loop.

## 7. Frontend contract (web)

- Vite + React 19 + TypeScript, `@tanstack/react-query` for server state.
- `VITE_API_BASE_URL` (default `/api/v1`); Vite dev server proxies `/api` →
  `http://localhost:3000`.
- Token in `localStorage`; request helper adds `Authorization: Bearer <token>`;
  a `401` clears the session and returns the user to the login view.
- Views: login/register, task list with status filter + pagination, create task,
  edit task, status change restricted to valid transitions, delete, report panel
  (`Generar reporte` JSON / CSV, shows metrics, downloads CSV).
- Explicit loading, empty and error states; mutation errors shown inline.
- Nginx (`services/web/nginx/default.conf`) serves the SPA with fallback to
  `index.html` and proxies `/api/` to `http://api:3000` unchanged. The image is
  based on `nginxinc/nginx-unprivileged:1.27-alpine` (non-root, **container port
  8080**); compose publishes `${WEB_PORT:-8080}:8080`.

## 8. Container topology (Docker Compose)

| Service | Image / build | Ports | Healthcheck | Depends on |
| --- | --- | --- | --- | --- |
| `db` | `postgres:16-alpine` | internal 5432 | `pg_isready -U $POSTGRES_USER -d $POSTGRES_DB` | — |
| `redis` | `redis:7-alpine` (AOF on) | internal 6379 | `redis-cli ping` | — |
| `api` | build `services/api` | `${API_PORT:-3000}:3000` | HTTP `GET /api/v1/health` | db, redis healthy |
| `worker` | build `services/worker` | internal 8000 | HTTP `GET /health` | redis, api healthy |
| `web` | build `services/web` | `${WEB_PORT:-8080}:8080` | HTTP `GET /` on 8080 | api healthy |

Named volumes: `pg_data`, `redis_data`, `reports_data` (mounted at `/app/reports`
on the worker). One dedicated bridge network `taskflow`. All service containers
run as non-root. `docker compose up --build` must be the only command needed.
