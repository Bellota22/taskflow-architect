# TaskFlow Architect

Sistema de gestión de tareas y analítica, distribuido en tres servicios y listo para
levantarse con **un solo comando** (`docker compose up --build`). Reto técnico para
**Desarrollador/a Full Stack — LimaSoft**.

| Servicio | Tecnología | Responsabilidad |
| --- | --- | --- |
| **API** (`services/api`) | TypeScript · NestJS 11 | Autenticación JWT, CRUD de tareas con reglas de dominio, publicación de eventos |
| **Worker** (`services/worker`) | Python 3.12 · FastAPI | Consume eventos de Redis Streams, mantiene proyección, genera reportes JSON/CSV y notificaciones |
| **Web** (`services/web`) | React 19 · Vite · TanStack Query | Cliente minimalista: sesión, tareas, transiciones y reporte |
| **Infra local** | Docker Compose · Nginx | PostgreSQL 16, Redis 7, Nginx unprivileged, proxy inverso `/api/` |
| **Operación Linux** | Bash · systemd · logrotate · Nginx | `setup.sh` y `deploy.sh` para VPS y despliegue ECR/ECS |
| **AWS (teórico)** | Terraform 1.x | ECS Fargate, RDS, ElastiCache, S3, Secrets Manager, CloudWatch, IAM mínimo privilegio |

> **Estado de verificación** (transparencia para la entrevista): este repo se construyó en un
> entorno sin el plugin `docker compose` ni `nginx` instalados. Por eso se validó con
> tests unitarios (API 63, worker 41, web 15), builds de los tres servicios, YAML de
> Compose + asserts semánticos, `bash -n` + `shellcheck` de los scripts, y
> `terraform fmt`/`init -backend=false`/`validate` de los dos ambientes. `docker compose up --build`
> ejecutado en una máquina con Docker Desktop / plugin Compose es el siguiente check pendiente
> y está documentado abajo.

---

## 1. Cómo levantar el proyecto

Requisitos: Docker con el plugin Compose (`docker compose version`).

```bash
git clone <url-del-repo> taskflow-architect
cd taskflow-architect
cp env.example .env        # opcional: sin .env el compose usa defaults locales
docker compose up --build
```

- Frontend: <http://localhost:8080>
- API health: <http://localhost:3000/api/v1/health>
- Worker health (solo red interna): `docker compose exec worker python -c "import urllib.request;print(urllib.request.urlopen('http://127.0.0.1:8000/health').read().decode())"`

Todo arranca ordenado por `healthcheck` + `depends_on: condition: service_healthy`
(Postgres y Redis → API → worker y web). Los servicios corren con usuario no root y los
datos quedan en los volúmenes `pg_data`, `redis_data` y `reports_data`.

### Probar el flujo en 30 segundos

```bash
BASE=http://localhost:3000/api/v1

# 1) Registrar usuaria/o y guardar el token
TOKEN=$(curl -s -X POST $BASE/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@taskflow.dev","password":"password123","name":"Demo"}' >/dev/null; \
  curl -s -X POST $BASE/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"demo@taskflow.dev","password":"password123"}' | sed -E 's/.*"accessToken":"([^"]+)".*/\1/')
echo "token: ${TOKEN:0:20}..."

# 2) Crear una tarea
TASK=$(curl -s -X POST $BASE/tasks -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"title":"Escribir el README","priority":"high"}')
ID=$(echo "$TASK" | sed -E 's/.*"id":"([^"]+)".*/\1/')

# 3) Pasarla a in_progress y luego a completed
curl -s -X PATCH $BASE/tasks/$ID/status -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"status":"in_progress"}' >/dev/null
curl -s -X PATCH $BASE/tasks/$ID/status -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"status":"completed"}' >/dev/null

# 4) Pedir el reporte (JSON o CSV)
curl -s -X POST $BASE/reports -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"format":"json"}'
```

Notificación simulada (canal `log`, default):
`docker compose logs worker | grep notification`.

Apagar y borrar datos: `docker compose down -v`.

### Tests y checks por servicio (sin contenedores)

```bash
# API — 63 unit tests (jest) + build TypeScript
(cd services/api && npm ci && npm test && npm run build)

# Worker — 41 tests (pytest, deterministas, sin Redis real)
(cd services/worker && uv venv --python 3.12 .venv \
  && uv pip install --python .venv/bin/python -r requirements-dev.txt \
  && .venv/bin/pytest -q)

# Web — 15 tests (vitest) + typecheck + build de producción
(cd services/web && npm ci && npm test && npm run typecheck && npm run build)

# Infra local — sintaxis de scripts y YAML
bash -n setup.sh && bash -n deploy.sh
shellcheck setup.sh deploy.sh
python3 -c "import yaml; yaml.safe_load(open('docker-compose.yml'))"

# AWS — formato y validación (no se aplica contra ninguna cuenta)
(cd terraform/envs/dev  && terraform init -backend=false && terraform validate && terraform fmt -check -recursive ../..)
(cd terraform/envs/prod && terraform init -backend=false && terraform validate)
```

---

## 2. Arquitectura

Diagramas detallados (C4, secuencias de crear/completar/reporte, máquina de estados,
ERD y mapa de patrones) en [`docs/architecture.md`](docs/architecture.md). La propuesta
AWS está en [`docs/aws-architecture.md`](docs/aws-architecture.md).

```mermaid
flowchart LR
  user["Persona usuaria<br/>(navegador)"]

  subgraph host["Docker Compose host"]
    web["<b>web</b> · Nginx unprivileged :8080<br/>React SPA + proxy /api"]
    api["<b>api</b> · NestJS :3000<br/>JWT · CRUD · SOLID"]
    worker["<b>worker</b> · FastAPI :8000<br/>consumer + reportes"]
    db[("PostgreSQL 16<br/>users · tasks")]
    redis[("Redis 7<br/>Stream taskflow:events<br/>Hash taskflow:projection")]
    reports[/"reports_data<br/>(S3 en AWS)"/]
  end

  user -->|":8080"| web
  web -->|"/api/v1/*"| api
  api -->|"SQL"| db
  api -->|"XADD eventos (best-effort)"| redis
  api -->|"HTTP: POST /reports · GET /reports/summary"| worker
  worker -->|"XREADGROUP / XACK + proyección"| redis
  worker -->|"snapshot interno (seed)"| api
  worker -->|"JSON / CSV"| reports
  worker -.->|"log | webhook"| notify["Notificación"]
```

**Por qué esta división**

- **API NestJS**: dueña del estado transaccional y de las reglas (propiedad de tareas,
  transiciones válidas, eventos). NestJS aporta inyección de dependencias y módulos que
  hacen visible la arquitectura.
- **Worker Python**: la analítica es otro dominio y otro ritmo. Consume un *Redis Stream*
  con consumer group (at-least-once + `XACK`) y mantiene una proyección de lectura
  (CQRS ligero). Un pico analítico no frena las escrituras.
- **Web React**: solo consume la API. Nginx sirve el bundle y proxea `/api/` al mismo
  origen, así no hay CORS ni URL interna expuesta.
- **Dos canales de comunicación a propósito**: eventos asincrónicos (Redis Streams) para
  analítica/notificaciones y HTTP sincrónico para el reporte que la persona espera en
  pantalla. El detalle de por qué está en [`docs/adr/0002-eventos-redis-streams.md`](docs/adr/0002-eventos-redis-streams.md).

### Servicios en detalle

| Servicio | Estructura | Puntos clave |
| --- | --- | --- |
| **api** | `src/{auth,tasks,reports,health,shared}`; cada feature en `domain/application/infrastructure/presentation` | `pg` + migración SQL idempotente al boot (tabla `schema_migrations`); eventos por `XADD ... MAXLEN ~ 10000`; proxy de reportes con timeout y `503 WORKER_UNAVAILABLE`; guard JWT global con `@Public()` y guard de token interno para `/internal/*` |
| **worker** | `app/{config,domain,metrics,projection,notifications,consumer,reports,main}.py` | Consumer group + handlers por tipo de evento + `XACK` solo tras procesar; métricas puras; CSV `metric,value`; persiste `<reportId>.json/.csv` en `REPORTS_DIR`; seed desde `GET /api/v1/internal/tasks/snapshot` si la proyección está vacía; estrategia `log` \| `webhook`; reconexión con backoff |
| **web** | `src/{lib,hooks,state,views}` | `api-client` normaliza errores del contrato a `ApiError` y emite `auth-expired` en 401; TanStack Query con `queryKey ['tasks', filtros]` e invalidación tras mutaciones; botones de estado limitados por `task-transitions.ts`; reporte bajo demanda + descarga CSV vía Blob |

### Contrato de API (resumen)

Base `/api/v1`; detalle completo en [`docs/contracts.md`](docs/contracts.md).

| Método | Ruta | Auth | Respuesta |
| --- | --- | --- | --- |
| GET | `/health` | pública | `{status, db, redis}` |
| POST | `/auth/register` · `/auth/login` | pública | usuario / `{accessToken, tokenType, expiresIn}` |
| POST · GET | `/tasks` | Bearer | crear tarea / `{data, meta:{total,page,limit}}` con filtros `status`, `priority` |
| GET · PATCH · DELETE | `/tasks/:id` | Bearer | detalle / editar / `204` |
| PATCH | `/tasks/:id/status` | Bearer | transición validada: `pending→in_progress→completed`, `→cancelled`; otra → `409 INVALID_TRANSITION` |
| GET | `/internal/tasks/snapshot` | `x-internal-token` | `{tasks}` para el seed del worker |
| POST · GET | `/reports` · `/reports/latest?format=` | Bearer | envelope `{reportId, generatedAt, format, metrics, content?}` |

Errores siempre con el mismo envelope:
`{statusCode, code, message, details, path, timestamp}` con códigos estables
(`VALIDATION_ERROR`, `UNAUTHORIZED`, `NOT_FOUND`, `EMAIL_TAKEN`, `INVALID_TRANSITION`,
`CONFLICT`, `WORKER_UNAVAILABLE`, `INTERNAL_ERROR`).

Eventos (campo `event` JSON en el stream `taskflow:events`): `task.created`, `task.updated`,
`task.status_changed`, `task.completed`, `task.deleted` con `eventId`, `occurredAt` y payload
`{taskId, title, status, priority, createdAt, completedAt, userId}`.

---

## 3. Patrones de diseño y SOLID (con propósito, no por obligación)

Cada patrón resuelve un problema concreto del sistema y se prueba de forma aislada. El
razonamiento completo, con alternativas descartadas, está en los ADR
[`0001`](docs/adr/0001-api-nestjs-solid.md), [`0002`](docs/adr/0002-eventos-redis-streams.md),
[`0003`](docs/adr/0003-worker-python-reportes.md), [`0004`](docs/adr/0004-frontend-react-tanstack.md),
[`0005`](docs/adr/0005-compose-linux-nginx.md) y [`0006`](docs/adr/0006-aws-terraform.md).

| Patrón | Para qué sirve aquí | Dónde vive | Cómo se prueba |
| --- | --- | --- | --- |
| **Repository** | Aislar el dominio del motor de datos; cambiar Postgres por memoria en tests sin tocar casos de uso | `tasks/domain/task.repository.ts` (puerto), `infrastructure/postgres-task.repository.ts`, `in-memory-task.repository.ts`; igual en `auth/domain/user.repository.ts` | Casos de uso con repositorios en memoria; la política y la entidad no conocen SQL |
| **Dependency Injection** | Invertir dependencias: los casos de uso reciben puertos por constructor; Nest provee adaptadores según entorno | `app.module.ts`, `tasks/tasks.module.ts`, `auth/auth.module.ts`, tokens `TASK_REPOSITORY`, `USER_REPOSITORY`, `EVENT_PUBLISHER`, `PASSWORD_HASHER`, `CLOCK` | `Test.createTestingModule` y dobles; ningún `new` de infraestructura dentro de la capa de aplicación |
| **Strategy** | Canal de eventos intercambiable (`redis` / `http` / `memory`) y notificaciones (`log` / `webhook`) y hashing (`bcrypt`) | `shared/events/{redis-stream,http,in-memory}-event.publisher.ts`, `worker/app/notifications.py`, `auth/infrastructure/bcrypt-password.hasher.ts` | `redis-stream-event.publisher.spec.ts`, `test_notifications.py` (factory + webhook mockeado) |
| **Factory** | Construir eventos y entidades válidas en un único lugar; elegir la estrategia según configuración | `TaskFactory` y `TaskEventFactory` (`tasks/domain/task.factory.ts`, `shared/events/event-publisher.ts`), `EventPublisherFactory` | `task.factory.spec.ts`, `event-publisher.factory.spec.ts`, `test_notifications.py` |
| **Política de dominio** | Encapsular la máquina de transiciones fuera del controller | `tasks/domain/task-status-transition.policy.ts` (`TaskStatusTransitionPolicy`) | `task-status-transition.policy.spec.ts` (cada transición válida e inválida) |
| **Consumer group / proyección (CQRS ligero)** | Leer métricas sin consultar la base transaccional; tolerar reintentos con upsert idempotente | `worker/app/consumer.py`, `projection.py` | `test_consumer.py`, `test_projection.py` |
| **Best-effort publisher (decorador)** | Que una caída de Redis no pierda la operación del usuario | `shared/events/best-effort-event.publisher.ts` | Spec de publicador caído: la operación igual devuelve resultado |

**Principios SOLID aplicados**

- **S** — cada clase tiene una razón para cambiar: el controller valida/transporta, el caso
  de uso orquesta, el repositorio persiste, la política decide transiciones, el filtro
  formatea errores.
- **O** — para sumar un canal de notificación o un publisher se agrega una implementación
  nueva y una rama en la factory; no se editan los casos de uso.
- **L** — las implementaciones de `EventPublisher`, `TaskRepository`, `NotificationChannel`
  cumplen el mismo contrato y las que no pueden hacerlo (p. ej. `HttpEventPublisher` lee
  `WORKER_URL`) fallan de forma explícita y logueada.
- **I** — puertos pequeños y enfocados: `TaskRepository` no conoce usuarios; `UserRepository`
  no conoce tareas; `NotificationChannel` solo envía.
- **D** — la capa de aplicación depende de interfaces declaradas en el dominio; Nest
  inyecta los adaptadores por token. En el worker, `ProjectionStore` y `NotificationChannel`
  son *protocolos* con implementaciones Redis/memoria y log/webhook.

**Buenas prácticas**

- **Configuración validada al boot**: la API falla rápido con un mensaje legible si falta
  `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `INTERNAL_TOKEN` o si `EVENT_PUBLISHER` no es un
  valor permitido (`shared/config/env.validation.ts`); el worker valida su entorno en
  `config.py`. **Cero credenciales en el código**: todo llega por variables de entorno.
- **Validación de datos**: DTOs con `class-validator`, `ValidationPipe` global con
  `whitelist`, `transform` y `forbidNonWhitelisted`. Los `:id` se validan con `ParseUUIDPipe`.
- **Manejo de errores**: jerarquía de errores de dominio → filtro global → envelope
  estable; los 500 no filtran stack; `404` para tareas ajenas/inexistentes (ownership en
  cada query).
- **Docker**: multi-stage, usuario no root (`node`/`app`/nginx-unprivileged), healthchecks
  reales, volúmenes nombrados, red dedicada, sin secretos horneados en la imagen.
- **Git**: unidades de trabajo atómicas con Conventional Commits (ver `git log --oneline`).

---

## 4. Docker, Linux y Nginx

**Docker Compose** (`docker-compose.yml`): `db` (postgres:16-alpine), `redis` (redis:7-alpine
con AOF), `api`, `worker` y `web`. Los defaults (`${VAR:-default}`) permiten arrancar sin
`.env`; `env.example` documenta cada variable. `env_file` no es obligatorio a propósito.
Solo se publican `:3000` (API) y `:8080` (web); base de datos, Redis y worker quedan solo
en la red interna `taskflow`.

**Linux** — [`docs/linux.md`](docs/linux.md) explica cada paso:

- `setup.sh` (idempotente, con `--dry-run` y `--help`): crea grupo y usuario de sistema
  `taskflow` (`nologin`, sin home), directorios `/opt/taskflow`, `/var/lib/taskflow`,
  `/var/log/taskflow` con permisos mínimos (`install -d -o/-g/-m`), instala `.env` en
  `640 root:taskflow` avisando si quedan secretos por defecto, renderiza
  `nginx/taskflow.conf` con `envsubst` (`__DOMAIN__`, `__UPSTREAM__`), valida `nginx -t`,
  instala `logrotate` (14 días, comprimido) y una unidad systemd endurecida
  (`NoNewPrivileges`, `PrivateTmp`, `User=taskflow`).
- `deploy.sh` (`--dry-run` seguro, `--help`): resuelve `IMAGE_TAG` del commit, verifica
  prerrequisitos (`aws`, `docker`, `git`), hace login en ECR, publica las tres imágenes y
  fuerza nuevo despliegue en ECS esperando `services-stable`, con pista de rollback.
- `nginx/taskflow.conf`: redirección HTTP→HTTPS, TLS 1.2/1.3, HSTS, cabeceras de seguridad,
  `proxy_pass` al upstream local, gzip, `client_max_body_size` y rate limiting
  (`limit_req`) sobre `/api/v1/auth/`.

---

## 5. AWS (teórico) — Terraform y manejo de secretos

No se requiere (ni se gastó) cuenta de AWS. La infraestructura está como código en
[`terraform/`](terraform/) y explicada con diagramas Mermaid, matriz IAM, flujo de secretos,
estimación de costos y pasos de despliegue en [`docs/aws-architecture.md`](docs/aws-architecture.md).

```mermaid
flowchart LR
  dns["Route 53 (opcional)"] --> alb["ALB público (80/443)"]
  subgraph vpc["VPC 10.20.0.0/16 — 2 AZ"]
    alb --> api["ECS Fargate: api"]
    alb --> web["ECS Fargate: web"]
    api -->|"Cloud Map"| worker["ECS Fargate: worker"]
    api --> rds[("RDS PostgreSQL 16")]
    api --> redis[("ElastiCache Redis 7")]
    worker --> redis
    worker -->|"HTTPS"| s3[("S3 reportes")]
    ecs["Secrets Manager"] -.->|"valueFrom (IAM mínimo)"| api
    ecs -.-> worker
  end
  api --> cw["CloudWatch Logs · Métricas · Alarmas"]
  worker --> cw
  ecr["ECR"] --> api & worker & web
```

- **Módulos**: `network`, `ecr`, `secret-management`, `rds`, `elasticache`, `s3`, `iam`,
  `ecs`, `observability`; instanciados en `envs/dev` y `envs/prod`.
- **Secretos**: `random_password` + AWS Secrets Manager (`db-credentials`, `jwt-secret`,
  `internal-token`). Las task definitions usan `valueFrom` con claves JSON
  (`arn:…:secret:…:database_url::`), nunca valores en `environment:` ni en el repo. El
  estado remoto se cifra con KMS y se bloquea con DynamoDB (`backend.tf.example`); los
  outputs de secretos solo exponen ARNs. `setup.sh` local hace lo análogo con `.env` `640`.
- **IAM mínimo privilegio**: el rol de ejecución (ECS) lee los tres secretos solo para
  inyectarlos; el rol de la API solo puede leer objetos S3 bajo `reports/*`; el rol del
  worker lee/escribe solo bajo `reports/*`; el servicio web no tiene task role. Sin
  wildcards de recursos.
- **Observabilidad**: log groups con retención, dashboard de ALB/ECS/RDS/Redis y alarmas
  (5XX en target groups, latencia p95, CPU de servicios ECS, CPU/almacenamiento de RDS,
  CPU de Redis y errores `ERROR`/`Traceback` por log metric filter) con SNS opcional.
- Verificación hecha: `terraform fmt -recursive`, `init -backend=false` y `validate` en
  `envs/dev` y `envs/prod`. **No se ejecutó `apply`**.

---

## 6. Testing

| Servicio | Comando | Qué cubre |
| --- | --- | --- |
| API | `cd services/api && npm test` | 63 tests / 11 suites: política de transiciones, invariantes de `Task` y `TaskFactory`, cada caso de uso con repositorio en memoria y ownership, `AuthService` (email duplicado, password incorrecta, payload del JWT), `TaskEventFactory` (incluye `task.completed`), `EventPublisherFactory` por env, publicación Redis (`XADD MAXLEN`), best-effort ante fallo, guard JWT (`@Public`, token ausente/inválido), guard de token interno, filtro global (validación, dominio, desconocido→500 sanitizado), validación de entorno, proxy de reportes (éxito, respuesta no-2xx del worker→503, fallo de red) |
| Worker | `cd services/worker && .venv/bin/pytest -q` | 41 tests: métricas (vacío, mixto, sólo completadas, redondeo, CSV), proyección idempotente, consumer (creados/completados/actualizados/eliminados, evento malformado, ACK sólo tras procesar, notificación sólo en `completed`), factory de notificaciones y webhook mockeado, builder de reportes (arhivo JSON/CSV en tmp, seed desde API mockeada), rutas FastAPI (`/health`, `/reports/summary`, `POST /reports`, 422) y configuración |
| Web | `cd services/web && npm test` | 15 tests: `api-client` (éxito, envelope de error→`ApiError`, 401→`auth-expired`, red, 204), tabla de transiciones, filtros de query y helpers de CSV |

Las pruebas son deterministas: no levantan contenedores ni dependen de red. La prueba de
integración end-to-end con `docker compose up --build` se ejecuta en una máquina con
plugin Compose (pendiente en el entorno de desarrollo, ver nota del inicio).

---

## 7. Qué mejoraría si tuviera una semana más

1. **Entrega exactly-once de eventos**: patrón *outbox* transaccional en PostgreSQL
   (tabla `outbox`, publisher con reintentos y DLQ) en lugar de `XADD` best-effort; el
   worker deduplica por `eventId` además de hacer upsert.
2. **E2E automatizado en CI**: GitHub Actions con `docker compose up --build` y un smoke
   test de API real (registro, login, CRUD, transición inválida, reporte JSON/CSV) más
   `testcontainers` para Postgres/Redis en la suite de la API. Y un lint/format uniforme
   (`eslint`/`prettier`, `ruff`/`black`).
3. **Sesión más segura en el frontend**: refresh token en cookie `httpOnly` + `SameSite`,
   rotación, y eliminar el token de `localStorage`; además un `AbortController` global y
   estados optimistas en las mutaciones.
4. **Escala del worker**: particionar el consumer group o pasar a un stream por tipo con
   `XAUTOCLAIM` para mensajes pendientes huérfanos; exponer métricas Prometheus
   (`/metrics`) y trazas OpenTelemetry en los tres servicios.
5. **Contrato generado**: OpenAPI en la API (`@nestjs/swagger`) y cliente TypeScript
   generado para el frontend, con Zod para validar respuestas en runtime; eliminar la
   duplicación de la tabla de transiciones entre API y web exportándola desde un paquete
   compartido.
6. **Producción en AWS**: VPC endpoints para ECS→S3/Secrets Manager sin salir a Internet,
   WAF, blue/green o canary con CodeDeploy, y un entorno `staging` con datos sintéticos.
   `terraform/` hoy cumple el rol de propuesta arquitectónica validada, no de plataforma
   operada.
7. **Seguridad y resiliencia**: CORS explícito, *rate limiting* propio, headers CSP en
   Nginx, rotación automática de secretos con Lambda/Secrets Manager, y políticas de
   retención/backups probados con restore.

**Deuda conocida y explícita**: el estado de Terraform contiene secretos (mitigado con
backend cifrado + KMS + acceso restringido, no eliminado), la entrega de eventos es
best-effort, el token vive en `localStorage`, y el frontend y la API duplican la política
de transiciones. Nada de esto es un bug; son decisiones de alcance para el reto,
documentadas en los ADR.

---

## 8. Estructura del repositorio

```text
.
├── README.md                 ← este documento (carta de presentación)
├── env.example               ← variables de entorno (copiar a .env)
├── docker-compose.yml        ← 5 servicios, healthchecks, volúmenes, red
├── setup.sh / deploy.sh      ← automatización Linux: aprovisionamiento y despliegue ECR/ECS
├── nginx/taskflow.conf       ← proxy inverso de host (TLS, rate limit, headers)
├── docs/
│   ├── contracts.md          ← fuente de verdad entre servicios
│   ├── architecture.md       ← C4, secuencias, estados, ERD, patrones (Mermaid)
│   ├── aws-architecture.md   ← arquitectura AWS, IAM, secretos, costos, despliegue
│   ├── linux.md              ← decisión y uso de los scripts Linux/Nginx
│   └── adr/0001…0006-*.md    ← decisiones con alternativas descartadas
├── services/
│   ├── api/                  ← NestJS + TS (JWT, CRUD, SOLID)
│   ├── worker/               ← Python + FastAPI (eventos, reportes, notificaciones)
│   └── web/                  ← React + Vite + TanStack Query + Nginx
└── terraform/
    ├── modules/              ← network, ecr, secret-management, rds, elasticache, s3, iam, ecs, observability
    └── envs/{dev,prod}       ← composición por ambiente
```

### Convenciones de commit

El repo usa Conventional Commits; cada commit es una unidad de trabajo revisable (servicio,
infra o documentación) e incluye tests y docs junto al comportamiento:

```text
chore: scaffold taskflow-architect repo and shared contracts
docs: add architecture diagrams and ADRs
feat(api): ...
feat(worker): ...
feat(web): ...
feat(infra): ...
feat(terraform): ...
docs: write README presentation
```
