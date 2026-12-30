# TaskFlow API

NestJS 11 service for authentication, owner-scoped task management, domain events, report proxying and health checks. HTTP routes use the `/api/v1` prefix and the envelope defined in `../../docs/contracts.md`.

## Install, test and run

Requires Node.js 22 and access to PostgreSQL and Redis.

```bash
npm ci
npm test
npm run build
npm start
```

For development, `npm run start:dev` runs through `ts-node`. The process exits during startup when configuration is invalid. Ordered, idempotent SQL migrations run automatically before the HTTP listener starts; applied IDs are recorded in `schema_migrations`. No separate migration command or schema synchronization is needed.

## Environment

Required (no credentials are committed):

- `DATABASE_URL` — PostgreSQL connection string
- `REDIS_URL` — Redis connection string
- `JWT_SECRET` — HMAC signing secret
- `INTERNAL_TOKEN` — shared secret for `x-internal-token`

Contract defaults:

- `API_PORT=3000`
- `JWT_EXPIRES_IN=1h`
- `EVENTS_STREAM=taskflow:events`
- `EVENT_PUBLISHER=redis` (`redis`, `http` or `memory`)
- `WORKER_URL=http://worker:8000`

The HTTP event strategy posts events to `${WORKER_URL}/events` for debugging. Redis uses `XADD MAXLEN ~ 10000` with the single `event` JSON field. Publishing is best-effort and never changes a successful task operation into a failed request.

## Design

- **Repository:** domain ports isolate PostgreSQL; in-memory adapters make unit tests deterministic.
- **Dependency injection:** Nest providers bind ports to infrastructure; use cases depend on abstractions.
- **Strategy:** Redis, HTTP and memory event publishers are selected by `EventPublisherFactory`; bcrypt implements the hashing port.
- **Domain policy/factory:** task creation and invariants live in `TaskFactory`/`TaskEntity`; `TaskStatusTransitionPolicy` owns the transition table.
- **Shared HTTP concerns:** a global JWT guard, timing-safe internal-token guard, validation pipe and exception filter enforce the contract consistently.

The production image is multi-stage, installs only production dependencies in its final stage and runs as the non-root `node` user.
