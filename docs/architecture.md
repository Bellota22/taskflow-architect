# Arquitectura — TaskFlow Architect

Este documento describe la arquitectura de la solución: contenedores, flujos entre
servicios, modelo de datos y transiciones de estado. Los contratos exactos (endpoints,
envelope de error, esquema de eventos) están en [`contracts.md`](./contracts.md); las
decisiones puntuales con su justificación están en [`adr/`](./adr/).

## 1. Vista de contenedores (C4)

```mermaid
flowchart LR
  user["Persona usuaria<br/>(navegador)"]

  subgraph host["Docker Compose host (una máquina)"]
    proxy["<b>web</b><br/>Nginx unprivileged :8080<br/>React SPA + /api proxy"]
    api["<b>api</b><br/>NestJS :3000<br/>JWT · CRUD · SOLID"]
    worker["<b>worker</b><br/>FastAPI :8000<br/>consumer + reportes"]
    db[("PostgreSQL 16<br/>users · tasks")]
    redis[("Redis 7<br/>Stream taskflow:events<br/>Hash taskflow:projection")]
    reports[/"Volumen reports_data\n(o S3 en AWS)"/]
  end

  user -->|"HTTPS :8080"| proxy
  proxy -->|"/api/v1/* (proxy inverso)"| api
  api -->|"SQL (pg pool)"| db
  api -->|"XADD eventos (best-effort)"| redis
  api -->|"HTTP: POST /reports, GET /reports/summary"| worker
  worker -->|"XREADGROUP / XACK<br/>proyección en hash"| redis
  worker -->|"GET /api/v1/internal/tasks/snapshot<br/>seed si la proyección está vacía"| api
  worker -->|"escribe JSON/CSV"| reports
  worker -.->|"Strategy: log | webhook"| notify["Canal de notificación<br/>(stdout | webhook)"]
```

**Por qué tres servicios y dos canales de comunicación**

- **API (NestJS, TypeScript)**: dueño del estado transaccional y de las reglas de dominio.
  NestJS trae un contenedor de inyección de dependencias de primer nivel, que es la base
  para aplicar inversión de dependencias sin fricción.
- **Worker (Python)**: el análisis de datos y los reportes son responsabilidad separada.
  Consume el stream de eventos y mantiene su propia proyección de lectura (patrón CQRS
  ligero), de modo que un pico de carga analítica no frena las escrituras de la API.
- **Web (React + TanStack Query)**: cliente mínimo que consume solo la API. Nginx sirve
  el bundle estático y actúa de proxy inverso para `/api/`, así el navegador no necesita
  CORS ni conocer la topología interna.
- **Dos canales**: eventos asincrónicos por Redis Streams (analítica y notificaciones,
  desacopladas del request) y HTTP sincrónico para los reportes que la persona usuaria
  pide y espera en pantalla. Cada canal responde a una necesidad distinta.

## 2. Flujo: crear una tarea

```mermaid
sequenceDiagram
  autonumber
  actor U as Usuaria/o
  participant N as Nginx (web)
  participant A as API NestJS
  participant P as PostgreSQL
  participant R as Redis Streams
  participant W as Worker Python
  participant S as REPORTS_DIR / S3

  U->>N: POST /api/v1/tasks (Bearer JWT)
  N->>A: proxy /api/v1/tasks
  A->>A: JwtAuthGuard + ValidationPipe + Policy
  A->>P: INSERT task (owner = userId)
  P-->>A: fila creada
  A-->>R: XADD task.created (MAXLEN ~ 10000)
  Note right of A: best-effort: si Redis falla,<br/>loguea warning y la tarea igual se guarda
  A-->>N: 201 Task
  N-->>U: Task creada

  R-->>W: XREADGROUP task.created
  W->>W: upsert en hash taskflow:projection
  W-->>R: XACK
```

## 3. Flujo: completar una tarea y notificar

```mermaid
sequenceDiagram
  autonumber
  actor U as Usuaria/o
  participant A as API NestJS
  participant P as PostgreSQL
  participant R as Redis Streams
  participant W as Worker Python
  participant C as NotificationChannel

  U->>A: PATCH /api/v1/tasks/:id/status {status:"completed"}
  A->>A: TaskStatusTransitionPolicy: in_progress → completed (válida)
  A->>P: UPDATE status, completed_at = now(), updated_at = now()
  A-->>R: XADD task.completed
  A-->>U: 200 Task
  R-->>W: XREADGROUP task.completed
  W->>W: upsert proyección + calcula duración
  W->>C: notify("task.completed", …)
  alt NOTIFY_CHANNEL=webhook
    C->>C: POST NOTIFY_WEBHOOK_URL (timeout, errores logueados)
  else NOTIFY_CHANNEL=log (default)
    C->>C: log estructurado
  end
  W-->>R: XACK
```

## 4. Flujo: reporte solicitado desde el frontend

```mermaid
sequenceDiagram
  autonumber
  actor U as Usuaria/o
  participant Wb as React + TanStack Query
  participant A as API NestJS
  participant W as Worker Python
  participant R as Redis (proyección)
  participant Ap as API (snapshot interno)
  participant St as REPORTS_DIR / S3

  U->>Wb: click "Generar reporte" (JSON | CSV)
  Wb->>A: POST /api/v1/reports {format}
  A->>W: POST /reports {format}
  alt proyección vacía y REPORT_SOURCE=auto
    W->>Ap: GET /api/v1/internal/tasks/snapshot (x-internal-token)
    Ap-->>W: {tasks:[…]}
    W->>R: seed hash taskflow:projection
  end
  W->>W: compute_metrics() + format_csv() si corresponde
  W->>St: guarda <reportId>.json | .csv
  W-->>A: envelope {reportId, generatedAt, format, metrics, content?}
  A-->>Wb: 200 envelope
  Wb-->>U: métricas en pantalla + descarga CSV (Blob)
  Note over A,W: si el worker no responde → 503 WORKER_UNAVAILABLE
```

## 5. Ciclo de vida de una tarea (máquina de estados)

```mermaid
stateDiagram-v2
  [*] --> pending: POST /tasks
  pending --> in_progress: PATCH status
  pending --> cancelled: PATCH status
  in_progress --> completed: PATCH status
  in_progress --> cancelled: PATCH status
  completed --> [*]
  cancelled --> [*]
  note right of completed
    terminal · setea completedAt
    emite task.completed
  end note
  note right of cancelled
    terminal · emite task.status_changed
  end note
```

Cualquier otra transición es rechazada por `TaskStatusTransitionPolicy` con
`409 INVALID_TRANSITION`. La política vive en el dominio, no en el controller, y se
prueba de forma aislada.

## 6. Modelo de datos

```mermaid
erDiagram
  USERS ||--o{ TASKS : "owns"
  USERS {
    uuid id PK
    citext email UK "único"
    text password_hash
    varchar name
    timestamptz created_at
  }
  TASKS {
    uuid id PK
    uuid user_id FK
    varchar title
    text description
    varchar status "pending|in_progress|completed|cancelled"
    varchar priority "low|medium|high"
    timestamptz created_at
    timestamptz updated_at
    timestamptz completed_at "nullable"
  }
```

Índices: `tasks(user_id)`, `tasks(user_id, status)`, `tasks(user_id, priority)`. Los
nombres exactos los define la migración SQL del servicio `api`.

Proyección del worker (Redis hash `taskflow:projection`): campo `taskId` → snapshot
JSON `{id, title, status, priority, createdAt, completedAt, userId}`. Es una vista de
lectura derivada, reconstruible desde el snapshot de la API.

## 7. Patrones y principios (mapa rápido)

```mermaid
classDiagram
  direction LR
  class TasksController
  class CreateTaskUseCase
  class TaskRepository {
    <<interface>>
    +save(task)
    +findById(id)
    +listByUser(userId, filters)
    +delete(id)
  }
  class PostgresTaskRepository
  class InMemoryTaskRepository
  class EventPublisher {
    <<interface>>
    +publish(event)
  }
  class RedisStreamEventPublisher
  class HttpEventPublisher
  class InMemoryEventPublisher
  class EventPublisherFactory
  class TaskStatusTransitionPolicy
  class TaskFactory

  TasksController --> CreateTaskUseCase
  CreateTaskUseCase --> TaskRepository
  CreateTaskUseCase --> EventPublisher
  CreateTaskUseCase --> TaskStatusTransitionPolicy
  CreateTaskUseCase --> TaskFactory
  TaskRepository <|.. PostgresTaskRepository
  TaskRepository <|.. InMemoryTaskRepository
  EventPublisher <|.. RedisStreamEventPublisher
  EventPublisher <|.. HttpEventPublisher
  EventPublisher <|.. InMemoryEventPublisher
  EventPublisherFactory --> EventPublisher : selects by config
```

El detalle de cada patrón (propósito, dónde vive, cómo se prueba y qué alternativa se
descartó) está en el README y en los ADR `0001` a `0006`.

## 8. Resiliencia y límites conocidos

| Situación | Comportamiento |
| --- | --- |
| Redis caído durante un request de escritura | La operación se completa; evento se loguea como warning (entrega best-effort, ver ADR-0002) |
| Worker caído al pedir reporte | API responde `503 WORKER_UNAVAILABLE`; el frontend muestra el error |
| Evento duplicado (at-least-once) | La proyección hace upsert idempotente por `taskId` |
| Evento malformado en el stream | Se loguea y se descarta sin cortar el consumer |
| Worker arranca después de que existen tareas | `REPORT_SOURCE=auto` siembra la proyección desde el snapshot interno de la API |
| Dependencia caída al bootear | Healthchecks de Compose y `depends_on: service_healthy` ordenan el arranque |

**Límites admitidos** (para la entrevista técnica): entrega de eventos sin outbox
transaccional, token en `localStorage`, un solo worker sin particionado de consumer
group, y ausencia de WAF/blue-green en la propuesta AWS. Las mejoras están en el README.
