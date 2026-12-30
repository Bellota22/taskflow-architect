# TaskFlow worker

FastAPI analytics/notification service. It consumes task events from Redis Streams,
maintains the `taskflow:projection` hash, exposes JSON/CSV reports, persists reports
requested with `POST /reports`, and notifies completed tasks through a log or webhook.

## Run locally

Requires Python 3.12+ and Redis. From this directory:

```bash
uv venv --python 3.12
uv pip install -r requirements-dev.txt
REDIS_URL=redis://localhost:6379 REPORTS_DIR=./reports \
  .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000
```

Run deterministic tests (no Redis or network required) with `.venv/bin/pytest -q`.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `REDIS_URL` | `redis://redis:6379` | Redis connection |
| `EVENTS_STREAM` | `taskflow:events` | Stream consumed by the worker |
| `EVENTS_CONSUMER_GROUP` | `worker` | Consumer group |
| `WORKER_PORT` | `8000` | Port used by `python -m app.main` |
| `CONSUMER_ENABLED` | `true` | Start/stop the background consumer |
| `REPORT_SOURCE` | `auto` | `auto`, `events`, or `api`; auto seeds an empty projection |
| `API_URL` | `http://api:3000` | API base URL for snapshot seeding |
| `INTERNAL_TOKEN` | empty | Internal snapshot credential; never hardcoded |
| `REPORTS_DIR` | `/app/reports` | Generated report directory |
| `NOTIFY_CHANNEL` | `log` | `log` or `webhook` |
| `NOTIFY_WEBHOOK_URL` | empty | Required for webhook notifications |

## Event and report flow

The consumer creates its group with `XGROUP CREATE ... 0 MKSTREAM`, reads batches
with `XREADGROUP ... BLOCK 5000 COUNT 10`, and acknowledges only successfully handled
entries. Created/updated/status events upsert snapshots, deleted events remove them,
and completed events also send a notification. Malformed events remain unacknowledged
and do not stop the loop. `GET /health` reports consumer state;
`GET /reports/summary?format=json|csv` builds an ephemeral report; and
`POST /reports {"format":"json|csv"}` also writes `<reportId>.<format>` to
`REPORTS_DIR`. With `REPORT_SOURCE=auto`, an empty projection is seeded once per report
from `GET /api/v1/internal/tasks/snapshot` when both API URL and token are configured;
seed failures produce a warning and an events-only report.
