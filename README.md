<div align="center">

# 🗂️ TaskFlow Architect

### Sistema distribuido de gestión de tareas, analítica en tiempo real y reportes

[![NestJS](https://img.shields.io/badge/API-NestJS%2011-E0234E?logo=nestjs&logoColor=white)](services/api)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)](services/api)
[![Python](https://img.shields.io/badge/Worker-Python%203.12%20·%20FastAPI-3776AB?logo=python&logoColor=white)](services/worker)
[![React](https://img.shields.io/badge/Web-React%2019%20·%20TanStack%20Query-61DAFB?logo=react&logoColor=black)](services/web)
[![Docker](https://img.shields.io/badge/Docker%20Compose-1%20comando-2496ED?logo=docker&logoColor=white)](docker-compose.yml)
[![Terraform](https://img.shields.io/badge/AWS-Terraform%20%2B%20secretos-7B42BC?logo=terraform&logoColor=white)](terraform)
[![Tests](https://img.shields.io/badge/tests-129%20unitarios%20(API%2067%20·%20worker%2044%20·%20web%2018)-2ea44f)](#-testing-y-verificación)
[![Estado](https://img.shields.io/badge/verificado-docker%20compose%20up%20--build%20%E2%9C%93-2ea44f)](#-verificación-paso-a-paso)

**Reto técnico — Desarrollador/a Full Stack · LimaSoft**

</div>

![TaskFlow UI](docs/screenshots/dashboard.png)

<p align="center"><em>Panel <strong>Actividad del worker</strong>: los eventos de Redis Streams y la proyección se ven en vivo en la UI, sin usar la consola.</em></p>

![Actividad del worker](docs/screenshots/activity.png)

> 🧭 **Tres servicios que se hablan entre sí** (API NestJS + worker Python + frontend React),
> base PostgreSQL real en contenedor con volumen persistente, eventos por **Redis Streams**,
> reportes JSON/CSV, scripts Linux con Nginx, infraestructura AWS como código y
> **un solo comando para levantar todo**: `docker compose up --build`.

---

## 📑 Tabla de contenidos

- [🚀 Quick start (60 segundos)](#-quick-start-60-segundos)
- [🎯 Qué evalúa este repo y cómo lo resuelve](#-qué-evalúa-este-repo-y-cómo-lo-resuelve)
- [🏗️ Arquitectura](#️-arquitectura)
- [🧩 Patrones de diseño y SOLID](#-patrones-de-diseño-y-solid)
- [🔌 Contrato de API y eventos](#-contrato-de-api-y-eventos)
- [🗄️ ¿Dónde viven los datos? (PostgreSQL real + volúmenes)](#️-dónde-viven-los-datos-postgresql-real--volúmenes)
- [🐳 Docker, Linux y Nginx](#-docker-linux-y-nginx)
- [☁️ AWS (teórico) — Terraform, secretos e IAM mínimo privilegio](#️-aws-teórico--terraform-secretos-e-iam-mínimo-privilegio)
- [🧪 Testing y verificación](#-testing-y-verificación)
- [✅ Verificación paso a paso](#-verificación-paso-a-paso)
- [🩺 Troubleshooting](#-troubleshooting)
- [💡 Decisiones, trade-offs y qué mejoraría con una semana más](#-decisiones-trade-offs-y-qué-mejoraría-con-una-semana-más)
- [📁 Estructura del repositorio](#-estructura-del-repositorio)

---

## 🚀 Quick start (60 segundos)

**Requisitos:** Docker Engine + plugin Compose v2 (`docker compose version`).
En Ubuntu: `sudo apt install docker.io docker-compose-v2`.

```bash
git clone <url-del-repo> taskflow-architect
cd taskflow-architect

# Opcional: personalizar variables (sin .env usa defaults seguros de desarrollo)
cp env.example .env

docker compose up --build
```

| URL | Qué es |
| --- | --- |
| **<http://localhost:8080>** | Frontend React (Nginx + proxy inverso `/api/`) |
| <http://localhost:3000/api/v1/health> | Healthcheck de la API (`{"status":"ok","db":"up","redis":"up"}`) |
| <http://localhost:3000/api/v1> | Base de la API REST |
| Worker `:8000` | Red interna únicamente (healthcheck `GET /health`) |

Al levantar, la API aplica la migración SQL automáticamente y los 5 contenedores
quedan `healthy` en ~20 s (`db`, `redis`, `api`, `worker`, `web`). No hay que instalar
Node ni Python en la máquina: todo corre en contenedores.

**Flujo de prueba en 30 segundos** (sin `curl`): abrí <http://localhost:8080>,
creá una cuenta, agregá una tarea, cambiala a *En curso → Completada* y pulsá
**Generar reporte**. Abajo vas a ver el panel **Actividad del worker** actualizándose
solo con los eventos que consume de Redis (sin comandos). El detalle con `curl` y qué
mirar está en [`docs/verification.md`](docs/verification.md).

### 🧱 ¿Por qué 5 contenedores si el reto pide 3 servicios?

El reto pide **3 servicios de aplicación**; los otros 2 son **dependencias de
infraestructura** que ellos mismos necesitan (y que el propio enunciado sugiere: cola
de mensajes tipo Redis y base de datos):

| Contenedor | Tipo | Rol |
| --- | --- | --- |
| **`api`** | Servicio de aplicación A (NestJS) | Backend: JWT, CRUD de tareas, eventos, proxy de reportes |
| **`worker`** | Servicio de aplicación B (Python) | Consume eventos de Redis y genera reportes JSON/CSV + notificación simulada |
| **`web`** | Servicio de aplicación C (React + Nginx) | Frontend minimalista con TanStack Query |
| **`db`** | Infraestructura (PostgreSQL 16) | Persistencia real de usuarios/tareas (volumen `pg_data`) |
| **`redis`** | Infraestructura (Redis 7) | Cola de eventos (Streams) + proyección del worker (volumen `redis_data`) |

Son 5 procesos porque cada uno tiene una responsabilidad y ciclo de vida propio; los
tres servicios de aplicación **se comunican entre sí** por HTTP (API → worker, worker →
snapshot interno) y por Redis Streams (API publica → worker consume). En AWS, `db` y
`redis` se reemplazan por RDS y ElastiCache gestionados (`docs/aws-architecture.md`).

---

## 🎯 Qué evalúa este repo y cómo lo resuelve

| Criterio del reto | Dónde y cómo se resuelve |
| --- | --- |
| **3 servicios que se comunican** | API NestJS ↔ PostgreSQL y Redis Streams; worker Python consume eventos y proyecta métricas; frontend React consume solo la API. Dos canales a propósito: **eventos asíncronos** (Redis Streams) y **HTTP sincrónico** (reportes). |
| **CRUD + JWT (Servicio A)** | `POST /auth/register`, `POST /auth/login` con bcrypt + JWT; CRUD de tareas con ownership, filtros, paginación y transiciones de estado validadas por una política de dominio (transición inválida → `409 INVALID_TRANSITION`). |
| **SOLID + ≥2 patrones con propósito** | Repository, Dependency Injection, Strategy (event publisher y notificación), Factory (entidades/eventos), Policy de dominio y Consumer group con proyección (CQRS ligero). Justificación y alternativas descartadas en los [ADR](docs/adr/). |
| **Buenas prácticas** | Errores con envelope estable, DTOs con `class-validator`, cero credenciales hardcodeadas (todo por entorno), healthchecks reales, usuario no-root en las imágenes, 129 tests unitarios, commits atómicos por unidad de trabajo. |
| **Worker Python (Servicio B)** | Consume `taskflow:events` con consumer group + `XACK`, mantiene la proyección `taskflow:projection`, genera reportes JSON/CSV con métricas (pendientes vs. completadas, tasa de finalización, tiempo promedio de resolución) y simula notificación (`log` o `webhook`). |
| **Frontend minimalista (Servicio C)** | React 19 + TanStack Query: login/registro, lista con filtro y paginación, crear/editar/eliminar, solo transiciones válidas, panel de reporte con descarga CSV, estados de carga/error/vacío y manejo de 401. |
| **Un solo comando** | `docker compose up --build` con healthchecks y `depends_on: service_healthy`; nada de dependencias locales. |
| **Linux demostrable** | [`setup.sh`](setup.sh) (usuarios, permisos, Nginx, logrotate, systemd, `--dry-run`) y [`deploy.sh`](deploy.sh) (ECR + ECS con rollback documentado), explicados en [`docs/linux.md`](docs/linux.md). |
| **AWS teórico + IaC + secretos** | [`terraform/`](terraform/) con módulos (`network`, `ecr`, `rds`, `elasticache`, `s3`, `iam`, `ecs`, `observability`, `secret-management`) y `envs/dev` + `envs/prod`; Secrets Manager + `random_password`; IAM mínimo privilegio; diagramas y costos en [`docs/aws-architecture.md`](docs/aws-architecture.md). |
| **Documentación / presentación** | Este README, [`docs/architecture.md`](docs/architecture.md) (C4, secuencias, máquina de estados, ERD), [`docs/contracts.md`](docs/contracts.md), [`docs/verification.md`](docs/verification.md), [`docs/adr/`](docs/adr/) y [`docs/linux.md`](docs/linux.md). |

---

## 🏗️ Arquitectura

Diagramas detallados (C4, secuencias de crear/completar/reporte, estados, ERD y mapa de
patrones) en [`docs/architecture.md`](docs/architecture.md). La propuesta AWS en
[`docs/aws-architecture.md`](docs/aws-architecture.md).

```mermaid
flowchart LR
  user["👤 Persona usuaria<br/>(navegador)"]

  subgraph host["🐳 Docker Compose host"]
    web["<b>web</b> · Nginx unprivileged :8080<br/>React SPA + proxy /api"]
    api["<b>api</b> · NestJS :3000<br/>JWT · CRUD · SOLID"]
    worker["<b>worker</b> · FastAPI :8000<br/>consumer + reportes"]
    db[("PostgreSQL 16<br/>users · tasks<br/>volumen pg_data")]
    redis[("Redis 7 (AOF)<br/>Stream taskflow:events<br/>Hash taskflow:projection<br/>volumen redis_data")]
    reports[/"reports_data<br/>(S3 en AWS)"/]
  end

  user -->|":8080"| web
  web -->|"/api/v1/*"| api
  api -->|"SQL (pg pool)"| db
  api -->|"XADD eventos (best-effort)"| redis
  api -->|"HTTP: POST /reports · GET /reports/summary"| worker
  worker -->|"XREADGROUP + XACK"| redis
  worker -->|"snapshot interno (seed)"| api
  worker -->|"JSON / CSV"| reports
  worker -.->|"Strategy: log | webhook"| notify["🔔 Notificación"]
```

**Por qué esta división**

- **API NestJS**: dueña del estado transaccional y de las reglas (ownership, transiciones
  válidas, publicación de eventos). NestJS aporta un contenedor de inyección de
  dependencias que hace visible la arquitectura.
- **Worker Python**: la analítica es otro dominio y otro ritmo. Consume un Redis Stream
  con consumer group (at-least-once + `XACK`) y mantiene una proyección de lectura
  (CQRS ligero): un pico analítico no frena las escrituras.
- **Web React**: solo consume la API. Nginx sirve el bundle y proxea `/api/` en el mismo
  origen, sin CORS ni URLs internas expuestas. Re-resuelve el upstream con el DNS de
  Docker (127.0.0.11) para sobrevivir a recreaciones del contenedor `api` sin dar 502.
- **Dos canales de comunicación a propósito**: eventos asincrónicos (Redis Streams) para
  analítica/notificaciones y HTTP sincrónico para el reporte que la persona espera en
  pantalla (ver [`ADR-0002`](docs/adr/0002-eventos-redis-streams.md)).

### Servicios en detalle

| Servicio | Estructura | Puntos clave |
| --- | --- | --- |
| **api** | `src/{auth,tasks,reports,health,shared}`; cada feature en `domain/application/infrastructure/presentation` | `pg` con pool y handler de errores (sobrevive a reinicios de Postgres) + migración SQL idempotente al boot (tabla `schema_migrations`); `XADD ... MAXLEN ~ 10000`; proxy de reportes con timeout y `503 WORKER_UNAVAILABLE`; guard JWT global con `@Public()` y guard interno para `/internal/*`; validación de entorno fail-fast |
| **worker** | `app/{config,domain,metrics,projection,notifications,consumer,reports,main}.py` | Consumer group + handlers por tipo de evento + `XACK` solo tras procesar; métricas puras; CSV `metric,value`; persiste `<reportId>.json/.csv` en `REPORTS_DIR`; seed desde `GET /api/v1/internal/tasks/snapshot` si la proyección está vacía; estrategia `log` \| `webhook`; reconexión con backoff y logging de aplicación a INFO |
| **web** | `src/{lib,hooks,state,views}` | `api-client` normaliza errores del contrato a `ApiError` y emite `auth-expired` en 401; TanStack Query con `queryKey ['tasks', filtros]` e invalidación tras mutaciones; botones de estado limitados por `task-transitions.ts`; reporte bajo demanda + descarga CSV vía Blob; panel **Actividad del worker** con polling cada 3 s (`GET /activity`) para ver los eventos de Redis sin usar la consola |

---

## 🧩 Patrones de diseño y SOLID

Cada patrón resuelve un problema concreto y se prueba de forma aislada. Razonamiento
completo con alternativas descartadas en los ADR
[`0001`](docs/adr/0001-api-nestjs-solid.md) · [`0002`](docs/adr/0002-eventos-redis-streams.md) ·
[`0003`](docs/adr/0003-worker-python-reportes.md) · [`0004`](docs/adr/0004-frontend-react-tanstack.md) ·
[`0005`](docs/adr/0005-compose-linux-nginx.md) · [`0006`](docs/adr/0006-aws-terraform.md).

| Patrón | Para qué sirve aquí | Dónde vive | Cómo se prueba |
| --- | --- | --- | --- |
| **Repository** | Aislar el dominio del motor de datos; cambiar Postgres por memoria en tests sin tocar casos de uso | `tasks/domain/task.repository.ts`, `infrastructure/postgres-task.repository.ts`, `in-memory-task.repository.ts`; igual en `auth/domain/user.repository.ts` | Casos de uso con repositorios en memoria; la política y la entidad no conocen SQL |
| **Dependency Injection** | Invertir dependencias: los casos de uso reciben puertos por constructor; Nest provee adaptadores | `app.module.ts`, `tasks.module.ts`, `auth.module.ts`; tokens `TASK_REPOSITORY`, `USER_REPOSITORY`, `EVENT_PUBLISHER`, `PASSWORD_HASHER`, `CLOCK` | `Test.createTestingModule` y dobles; ningún `new` de infraestructura en la capa de aplicación |
| **Strategy** | Canal de eventos intercambiable (`redis` / `http` / `memory`), notificaciones (`log` / `webhook`) y hashing (`bcrypt`) | `shared/events/{redis-stream,http,in-memory}-event.publisher.ts`, `worker/app/notifications.py`, `auth/infrastructure/bcrypt-password.hasher.ts` | `redis-stream-event.publisher.spec.ts`, `test_notifications.py` |
| **Factory** | Construir eventos y entidades válidas en un único lugar; elegir estrategia según configuración | `TaskFactory`, `TaskEventFactory`, `EventPublisherFactory` | `task.factory.spec.ts`, `event-publisher.factory.spec.ts` |
| **Política de dominio** | Encapsular la máquina de transiciones fuera del controller | `tasks/domain/task-status-transition.policy.ts` | `task-status-transition.policy.spec.ts` (cada transición válida e inválida) |
| **Consumer group / proyección (CQRS ligero)** | Leer métricas sin consultar la base transaccional; reintentos con upsert idempotente | `worker/app/consumer.py`, `projection.py` | `test_consumer.py`, `test_projection.py` |
| **Best-effort publisher (decorador)** | Que una caída de Redis no pierda la operación del usuario | `shared/events/best-effort-event.publisher.ts` | Spec de publicador caído |

**Principios SOLID aplicados**

- **S** — cada clase tiene una razón para cambiar: controller valida/transporta, caso de
  uso orquesta, repositorio persiste, política decide transiciones, filtro formatea errores.
- **O** — sumar un canal de notificación o publisher es agregar una implementación y una
  rama en la factory; no se editan los casos de uso.
- **L** — las implementaciones de `EventPublisher`, `TaskRepository` y `NotificationChannel`
  cumplen el mismo contrato.
- **I** — puertos pequeños y enfocados: `TaskRepository` no conoce usuarios,
  `NotificationChannel` solo envía.
- **D** — la capa de aplicación depende de interfaces del dominio; Nest inyecta adaptadores.
  En el worker, `ProjectionStore` y `NotificationChannel` son *protocolos* con
  implementaciones Redis/memoria y log/webhook.

**Buenas prácticas transversales**

- Configuración validada al boot (fail-fast con mensaje legible) y **cero credenciales en
  el código**: todo llega por variables de entorno (`env.example` documenta cada una).
- DTOs con `class-validator` (`whitelist`, `transform`, `forbidNonWhitelisted`), `:id` con
  `ParseUUIDPipe`, jerarquía de errores de dominio → filtro global → envelope estable sin
  filtrar stacks en 500.
- Docker multi-stage, usuario no-root (`node` / `app` / nginx-unprivileged), healthchecks
  reales, volúmenes nombrados, red dedicada y sin secretos horneados en imágenes.

---

## 🔌 Contrato de API y eventos

Base `/api/v1`; detalle completo en [`docs/contracts.md`](docs/contracts.md).

| Método | Ruta | Auth | Respuesta |
| --- | --- | --- | --- |
| GET | `/health` | pública | `{status, db, redis}` |
| POST | `/auth/register` · `/auth/login` | pública | usuario / `{accessToken, tokenType, expiresIn}` |
| POST · GET | `/tasks` | Bearer | crear / `{data, meta:{total,page,limit}}` con filtros `status`, `priority` |
| GET · PATCH · DELETE | `/tasks/:id` | Bearer | detalle / editar / `204` |
| PATCH | `/tasks/:id/status` | Bearer | transición validada: `pending→in_progress→completed`, `→cancelled`; otra → `409 INVALID_TRANSITION` |
| GET | `/internal/tasks/snapshot` | `x-internal-token` | `{tasks}` para el seed del worker |
| POST · GET | `/reports` · `/reports/latest?format=` | Bearer | envelope `{reportId, generatedAt, format, metrics, content?}` |
| GET | `/activity` | Bearer | `{projection:{tasks}, events:[{eventId,type,occurredAt,taskId,title,status,priority}]}` (últimos eventos del stream para el panel visual del worker) |

**Máquina de estados:** `pending → in_progress | cancelled`; `in_progress → completed | cancelled`;
`completed` y `cancelled` son terminales.

**Errores** siempre con el mismo envelope:
`{statusCode, code, message, details?, path, timestamp}` con códigos estables
(`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`,
`INVALID_TRANSITION`, `EMAIL_TAKEN`, `WORKER_UNAVAILABLE`, `INTERNAL_ERROR`).

**Eventos** (campo `event` JSON en el stream `taskflow:events`, `XADD MAXLEN ~ 10000`):
`task.created`, `task.updated`, `task.status_changed`, `task.completed`, `task.deleted`
con `{eventId, occurredAt, payload:{taskId, title, status, priority, createdAt, completedAt, userId}}`.
`task.completed` se emite al pasar a `completed`; cualquier otro cambio de estado emite
`task.status_changed`.

**Métricas del reporte:** `totalTasks`, `pending`, `inProgress`, `completed`, `cancelled`,
`completionRate` (completed/total), `averageResolutionMinutes` y `averageResolutionHours`
(media de `completedAt - createdAt` sobre completadas, `null` si no hay), `byPriority{low,medium,high}`;
redondeo a 2 decimales. En CSV, `content` con formato `metric,value`.

---

## 🗄️ ¿Dónde viven los datos? (PostgreSQL real + volúmenes)

**No se usa una base en memoria.** El stack levanta **PostgreSQL 16 real** y **Redis 7
real** como contenedores, cada uno con su **volumen nombrado de Docker**:

| Dato | Contenedor | Volumen Docker | Persistencia |
| --- | --- | --- | --- |
| Usuarios, tareas y migraciones (`schema_migrations`) | `db` (`postgres:16-alpine`) | `pg_data` → `/var/lib/postgresql/data` | ✅ sobrevive `restart`, `down`, rebuilds |
| Stream `taskflow:events` + proyección `taskflow:projection` | `redis` (`redis:7-alpine`, AOF `--appendonly yes`) | `redis_data` → `/data` | ✅ |
| Reportes JSON/CSV generados | `worker` | `reports_data` → `/app/reports` | ✅ |

- `docker compose down` (sin `-v`) **conserva** los datos; `docker compose down -v` los **borra**.
- La API aplica la migración `001_create_users_and_tasks` de forma idempotente al arrancar.
- No es Docker Swarm ni Kubernetes: es **Docker Compose** (red bridge dedicada `taskflow`,
  servicios con healthcheck y `depends_on: service_healthy`). Swarm quedó fuera de alcance
  por ser un único host; la propuesta multi-nodo/HA está en Terraform (ECS Fargate + RDS
  Multi-AZ + ElastiCache, ver más abajo).

Inspeccionar la base:

```bash
docker compose exec db psql -U taskflow -d taskflow -c '\dt'
docker compose exec db psql -U taskflow -d taskflow -c 'select count(*) from tasks;'
docker compose exec redis redis-cli XLEN taskflow:events
```

---

## 🐳 Docker, Linux y Nginx

**Compose** (`docker-compose.yml`): 5 servicios en la red `taskflow`:

| Servicio | Imagen / build | Puerto host | Healthcheck |
| --- | --- | --- | --- |
| `db` | `postgres:16-alpine` | interno 5432 | `pg_isready` |
| `redis` | `redis:7-alpine` (AOF) | interno 6379 | `redis-cli ping` |
| `api` | `services/api` (multi-stage, `USER node`) | `${API_PORT:-3000}` → 3000 | `GET /api/v1/health` |
| `worker` | `services/worker` (multi-stage, `USER app`) | sin publicar | `GET /health` |
| `web` | `services/web` (nginx-unprivileged, `USER nginx`) | `${WEB_PORT:-8080}` → 8080 | `GET /` |

Los defaults `${VAR:-default}` permiten arrancar sin `.env`; `env.example` documenta cada
variable. La `api` escucha siempre en 3000 (el contenedor) y `API_PORT` solo mueve el
puerto publicado en el host; `WEB_PORT` hace lo mismo para la web (8080 interno). El
`worker` no se publica y escucha en `WORKER_PORT` (default 8000); el `WORKER_URL` de la
API se deriva de `WORKER_PORT` si queda vacío, así cambiar el puerto no rompe el proxy de
reportes. Si cambiás `POSTGRES_*`, Compose deriva `DATABASE_URL` automáticamente (salvo
que la fijes a mano).

**¿Para qué sirve Nginx en este proyecto?** Hay dos configuraciones con roles distintos:

1. **Nginx dentro del contenedor `web`** (`services/web/nginx/default.conf`), el que corre
   en `docker compose`:
   - **Sirve el frontend estático**: publica el build de React/Vite (`dist/`) en el puerto
     8080 y es el único puerto de la UI que ves en el host (`http://localhost:8080`).
   - **Proxy inverso de `/api/`**: reenvía `http://localhost:8080/api/v1/...` al
     contenedor `api:3000`. Así el navegador habla con **un solo origen** (sin CORS ni
     puertos extras), el frontend usa rutas relativas `/api/v1` y la topología interna
     (API, worker, Redis, Postgres) queda oculta.
   - **Re-resolución dinámica del upstream**: `resolver 127.0.0.11` (DNS interno de Docker)
     + `proxy_pass $api_upstream`; si `api` se recrea y cambia de IP, Nginx no queda con una
     IP vieja (evita el clásico `502 Bad Gateway`).
   - **Fallback de SPA**: cualquier ruta del frontend (`/tasks`, `/login`, etc.) devuelve
     `index.html` para que React Router/estado funcionen al recargar o entrar por link directo.
   - **Buenas prácticas HTTP**: gzip, cache inmutable de assets con hash (`/assets/*`),
     cabeceras de seguridad (CSP, `X-Frame-Options`, `X-Content-Type-Options`,
     `Referrer-Policy`) y healthcheck `GET /` para el `depends_on` de Compose.
2. **Nginx del host** (`nginx/taskflow.conf`), para un despliegue en VPS con [`setup.sh`](setup.sh):
   proxy inverso delante de los contenedores con **TLS 1.2/1.3**, redirección 80→443, HSTS,
   cabeceras de seguridad, `limit_req` en `/api/v1/auth/` y upstream configurable.

En AWS (Terraform) el ALB cumple este mismo rol de entrada: sirve la SPA desde `web` y
enruta `/api/*` directo al target group de `api`; el Nginx del contenedor sigue sirviendo
los estáticos.

**Linux** — [`docs/linux.md`](docs/linux.md) explica cada paso:

- [`setup.sh`](setup.sh) (idempotente, `--dry-run`, `--help`): usuario/grupo de sistema
  `taskflow` sin shell, directorios bajo `/opt/taskflow` con permisos mínimos, `.env` en
  `0640 root:taskflow`, render de Nginx con `envsubst`, `nginx -t` + reload, `logrotate` y
  unidad systemd endurecida (`NoNewPrivileges`, `PrivateTmp`, `User=taskflow`).
- [`deploy.sh`](deploy.sh) (`--dry-run`, `--help`): resuelve `IMAGE_TAG` del commit,
  valida prerrequisitos (`aws`, `docker`, `git`), login a ECR, buildx push de las 3
  imágenes y `ecs update-service --wait services-stable` con pista de rollback.

---

## ☁️ AWS (teórico) — Terraform, secretos e IAM mínimo privilegio

No se requiere (ni se gastó) cuenta de AWS. La infraestructura está como código en
[`terraform/`](terraform/) y explicada con diagramas Mermaid, matriz IAM, flujo de
secretos, estimación de costos y pasos de despliegue en
[`docs/aws-architecture.md`](docs/aws-architecture.md).

```mermaid
flowchart LR
  dns["DNS / Route 53 + ACM<br/>(externo, opcional)"] -.->|"ARN del certificado"| alb["ALB público (80 redirige / 443)"]
  subgraph vpc["VPC — subredes públicas / app / datos por AZ"]
    alb -->|"default"| web["ECS Fargate: web"]
    alb -->|"/api/*"| api["ECS Fargate: api"]
    api -->|"Cloud Map"| worker["ECS Fargate: worker"]
    api --> rds[("RDS PostgreSQL 16")]
    api -->|"rediss:// (TLS)"| redis[("ElastiCache Redis 7")]
    worker --> redis
    worker --> s3[("S3 reportes")]
    sm["Secrets Manager"] -.->|"valueFrom (execution role)"| api
    sm -.-> worker
  end
  api --> cw["CloudWatch Logs · Métricas · Alarmas + SNS"]
  worker --> cw
  ecr["ECR"] --> api & worker & web
```

- **Módulos**: `network`, `ecr`, `secret-management`, `rds`, `elasticache`, `s3`, `iam`,
  `ecs`, `observability`; composición por entorno en `envs/dev` y `envs/prod`
  (2 AZ + single-AZ en dev; 3 AZ, Multi-AZ, deletion protection, KMS y 2 tareas por
  servicio en prod).
- **Secretos**: `random_password` + Secrets Manager (`db-credentials`, `jwt-secret`,
  `internal-token`). Las task definitions inyectan con `valueFrom` y claves JSON; no
  aparecen en `environment`, imágenes, tfvars ni outputs. El estado remoto va a S3 con
  KMS + lock DynamoDB (`backend.tf.example`). En local, `setup.sh` hace el equivalente con
  `.env` `0640 root:taskflow`.
- **IAM mínimo privilegio**: sin la política administrada amplia de ECS. El execution role
  solo hace `ecr:GetAuthorizationToken` (único wildcard inevitable de AWS, aislado en su
  policy), pull sobre los 3 repositorios exactos, logs sobre los 3 log groups y
  `GetSecretValue` sobre los 3 secretos; los task roles quedan acotados a `reports/*` de S3
  (worker escribe/borra, API lee); web sin task role.
- **Resiliencia**: listener HTTP solo redirige cuando `enable_https=true` (no hay regla
  `/api/*` en claro), `REDIS_URL` usa `rediss://` acorde al cifrado en tránsito, y no hay
  `ignore_changes` en `task_definition`, por lo que `plan/apply` sí despliega y rollea.
- **Observabilidad**: retención de logs, dashboard de ALB/ECS/RDS/Redis y alarmas
  (5XX, latencia p95, CPU ECS, CPU/almacenamiento RDS, CPU Redis, errores
  `ERROR`/`Traceback` por metric filter) con SNS opcional.
- **Verificación hecha**: `terraform fmt -recursive -check`, `init -backend=false` y
  `validate` en `terraform/`, `envs/dev` y `envs/prod`. **No se ejecutó `plan`/`apply`**.

---

## 🧪 Testing y verificación

| Servicio | Comando | Qué cubre | Resultado |
| --- | --- | --- | --- |
| **API** | `cd services/api && npm test` | **67 tests / 13 suites**: política de transiciones, invariantes de `Task`/`TaskFactory`, cada caso de uso con repositorio en memoria y ownership, `AuthService` (email duplicado, password incorrecta, payload JWT), factory de eventos (`task.completed`), `EventPublisherFactory`, publicación Redis (`XADD MAXLEN`), best-effort ante fallo, guards JWT e interno, filtro global de errores, validación de entorno, proxy de reportes (éxito, error worker→503, fallo de red), pool de Postgres (handler de error sin crash), actividad del worker (`GET /activity`, eventos malformados ignorados) | ✅ |
| **Worker** | `cd services/worker && .venv/bin/pytest -q` | **44 tests**: métricas (vacío, mixto, sólo completadas, redondeo, CSV), proyección idempotente, consumer (creados/completados/actualizados/eliminados, evento malformado, ACK sólo tras procesar, notificación sólo en `completed`), factory de notificaciones y webhook mockeado, builder de reportes (archivo JSON/CSV, seed desde API mockeada), rutas FastAPI y configuración, logging a INFO | ✅ |
| **Web** | `cd services/web && npm test` | **18 tests**: `api-client` (éxito, envelope de error→`ApiError`, 401→`auth-expired`, red, 204), transiciones, filtros de query, helpers de CSV y de actividad (`eventLabel`/`formatActivityTime`) | ✅ |
| **Compose** | `docker compose config -q` | Sintaxis y renderizado de la configuración completa | ✅ |
| **Infra local** | `bash -n setup.sh && bash -n deploy.sh && shellcheck setup.sh deploy.sh` | Sintaxis y buenas prácticas de shell | ✅ |
| **Terraform** | `terraform fmt -check -recursive` + `validate` por env | Módulos, variables, referencias y tipos (sin credenciales AWS) | ✅ |

**Verificación en vivo realizada** (Ubuntu, Docker 29.1.3, Compose v5.8.1):
`docker compose up --build` levantó los 5 contenedores sanos; se ejecutó el flujo E2E
completo por HTTP y por la UI real (registro, login, CRUD, transición inválida 409,
transiciones válidas, reportes JSON/CSV, descarga CSV, seed del worker, notificación de
`task.completed` en logs, persistencia tras reinicio de `db`/`redis`, cabeceras CSP y
proxy Nginx tras recrear `api`). El detalle reproducible está en
[`docs/verification.md`](docs/verification.md).

> **Entorno de desarrollo:** en la máquina donde se escribió el reto no estaba instalado
> el plugin `docker compose`; la verificación en vivo se hizo con el binario oficial de
> Compose v5.8.1 descargado a `/tmp`. En tu Ubuntu podés instalarlo con
> `sudo apt install docker-compose-v2` (versión 2.40.3 disponible en apt) o descargar el
> plugin a `~/.docker/cli-plugins` (instrucciones en `docs/verification.md`).

---

## ✅ Verificación paso a paso

Guía completa y copiable en [`docs/verification.md`](docs/verification.md). Resumen:

1. **Requisitos**: `docker version` y `docker compose version` (si falta el plugin:
   `sudo apt install docker-compose-v2`). Puertos 8080 y 3000 libres.
2. **Levantar**: `docker compose up --build -d` → `docker compose ps` debe mostrar los 5
   servicios `healthy` (orden: `db`/`redis` → `api` → `worker`/`web`).
3. **Salud**: `curl -s localhost:3000/api/v1/health` y
   `curl -s localhost:8080/api/v1/health` → `{"status":"ok","db":"up","redis":"up"}`.
4. **Smoke HTTP**: registro (201), login (200), email duplicado (409), crear tarea (201),
   transición inválida (409 `INVALID_TRANSITION`), transiciones válidas (200), listado con
   filtro, reporte JSON y CSV, snapshot interno (401 sin token / 200 con token). Comandos
   exactos en [`docs/verification.md`](docs/verification.md#2-smoke-test-http-2-minutos).
5. **Worker y eventos**: `docker compose exec redis redis-cli XLEN taskflow:events` crece
   con cada operación; `HLEN taskflow:projection` refleja las tareas; en
   `docker compose logs worker` aparece `task completed notification` con el `task_id`
   cuando una tarea pasa a completada; los reportes quedan en
   `docker compose exec worker ls -la /app/reports`.
6. **Persistencia real**: reiniciá `docker compose restart db redis api worker`; la API
   reconecta sin crashear (`Idle PostgreSQL client error (pool will reconnect)` en logs),
   el worker reconecta al stream y los datos siguen ahí. Sólo `docker compose down -v`
   borra los volúmenes.
7. **UI** (<http://localhost:8080>): registrarse, crear/editar/eliminar tareas, verificar
   que sólo se ofrecen transiciones válidas, filtrar, generar reporte JSON/CSV y descargar
   el CSV; probar el estado de error deteniendo el worker (`docker compose stop worker` →
   `WORKER_UNAVAILABLE` en pantalla → `docker compose start worker`).
8. **Automatizado**: `npm test` + build (API y web), `pytest` (worker), `shellcheck` y
   `terraform validate`.

---

## 🩺 Troubleshooting

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| `docker: unknown command: docker compose` | Falta el plugin Compose v2 | `sudo apt install docker-compose-v2` o instalación manual del plugin en `~/.docker/cli-plugins` |
| `port is already allocated` | 8080 o 3000 ocupados | Cambiá `WEB_PORT`/`API_PORT` en `.env` y levantá de nuevo |
| La UI muestra “La respuesta del servidor no es JSON válido” | Nginx no pudo resolver `api` (502) | Con el `resolver 127.0.0.11` actual ya no ocurre; si pasa, `docker compose logs web` y `docker compose restart web` |
| La API no conecta a Postgres | `POSTGRES_*` editado en `.env` con un `DATABASE_URL` viejo | Borrá `DATABASE_URL` de `.env` (Compose lo deriva de `POSTGRES_*`) o igualalo |
| `/reports` responde 503 | Worker detenido/arrancando | `docker compose ps` y `docker compose logs worker` |
| Querés empezar de cero | Datos en volúmenes | `docker compose down -v && docker compose up --build` |

---

## 💡 Decisiones, trade-offs y qué mejoraría con una semana más

**Decisiones y límites admitidos** (para la entrevista técnica): entrega de eventos sin
outbox transaccional (best-effort documentado en [ADR-0002](docs/adr/0002-eventos-redis-streams.md)),
token JWT en `localStorage`, un solo worker sin particionado de consumer group, estado de
Terraform con secretos generados (mitigado con backend cifrado + KMS + IAM restringido),
y ausencia de WAF/blue-green en la propuesta AWS. Nada de esto es un bug: son decisiones
de alcance documentadas.

**Qué mejoraría con una semana más**

1. **Entrega exactly-once**: patrón *outbox* transaccional en PostgreSQL + deduplicación
   por `eventId` en el worker y DLQ para eventos fallidos.
2. **CI/CD completo**: GitHub Actions con `docker compose up --build` + smoke test E2E,
   `testcontainers` para Postgres/Redis en la suite de la API, lint/format uniforme
   (`eslint`/`prettier`, `ruff`/`black`), y pipeline OIDC a AWS con `terraform plan` en PR
   y `apply` aprobado.
3. **Sesión más segura en el frontend**: refresh token en cookie `httpOnly` + `SameSite`,
   rotación, y sacar el token de `localStorage`; estados optimistas y `AbortController`
   global.
4. **Escala del worker y observabilidad**: particionado de consumer group o `XAUTOCLAIM`
   para mensajes pendientes huérfanos, métricas Prometheus (`/metrics`) y trazas
   OpenTelemetry en los tres servicios.
5. **Contrato generado**: OpenAPI con `@nestjs/swagger`, cliente TypeScript generado y Zod
   para validar respuestas en runtime; compartir la tabla de transiciones entre API y web.
6. **AWS de verdad**: VPC endpoints para ECS→S3/Secrets sin salir a Internet, WAF,
   blue/green o canary con CodeDeploy, autoescalado por CPU/requests y entorno `staging`.
7. **Seguridad y resiliencia**: rotación automática de secretos (Lambda + `master_user_secret`
   de RDS) con doble aceptación de JWT durante la ventana, y runbook de backups/restore
   probado.

---

## 📁 Estructura del repositorio

```text
.
├── README.md                 ← carta de presentación (este documento)
├── env.example               ← variables de entorno (copiar a .env)
├── docker-compose.yml        ← 5 servicios, healthchecks, volúmenes, red
├── setup.sh / deploy.sh      ← automatización Linux y despliegue ECR/ECS
├── nginx/taskflow.conf       ← proxy inverso de host (TLS, rate limit, headers)
├── docs/
│   ├── contracts.md          ← fuente de verdad entre servicios
│   ├── architecture.md       ← C4, secuencias, estados, ERD, patrones (Mermaid)
│   ├── aws-architecture.md   ← arquitectura AWS, IAM, secretos, costos, despliegue
│   ├── verification.md       ← runbook paso a paso + checklist de verificación
│   ├── linux.md              ← decisión y uso de los scripts Linux/Nginx
│   ├── screenshots/          ← captura real de la UI
│   └── adr/0001…0006-*.md    ← decisiones con alternativas descartadas
├── services/
│   ├── api/                  ← NestJS + TS (JWT, CRUD, SOLID) — puerto 3000
│   ├── worker/               ← Python + FastAPI (eventos, reportes) — puerto 8000
│   └── web/                  ← React 19 + Vite + TanStack Query + Nginx — puerto 8080
└── terraform/
    ├── modules/              ← network, ecr, secret-management, rds, elasticache, s3, iam, ecs, observability
    └── envs/{dev,prod}       ← composiciones por ambiente
```

**Convenciones de commit:** Conventional Commits, una unidad de trabajo revisable por
commit (servicio, infra o documentación) con tests y docs junto al comportamiento:

```text
chore: scaffold taskflow-architect repo and shared contracts
docs: add architecture diagrams and ADRs
feat(api): add NestJS JWT task API with layered SOLID design and unit tests
feat(worker): add Python analytics worker with Redis Streams consumer and JSON/CSV reports
feat(web): add React TanStack Query client for tasks and reports
feat(infra): add Docker Compose stack, Linux setup/deploy scripts and Nginx proxy
feat(terraform): add AWS Terraform stack with ECS, IAM, S3 and observability
fix(api): track reports proxy module and its unit tests
fix(terraform): close review findings on HTTPS redirect, Redis TLS and IAM scope
fix(api): keep the pool alive when PostgreSQL drops idle connections
fix(worker): expose application INFO logs and honor WORKER_PORT
fix(web): re-resolve the api upstream through Docker DNS
fix(compose): keep container ports fixed and derive DATABASE_URL from POSTGRES_*
docs: write Spanish README as the challenge presentation and verification runbook
```

---

<div align="center">

Hecho con foco en **arquitectura limpia, buenas prácticas y comunicación clara**.
¿Preguntas sobre cualquier decisión? Los ADR y `docs/contracts.md` tienen la respuesta,
y `docs/verification.md` te permite comprobar cada afirmación en tu máquina.

</div>
