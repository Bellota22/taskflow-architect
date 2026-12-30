# ADR-0002 — Eventos entre API y worker por Redis Streams

- **Estado**: aceptado
- **Fecha**: 2026-01
- **Contexto**: el reto permite HTTP/REST o una cola (RabbitMQ/Redis) para la comunicación
  entre servicios y pide un worker que reaccione a la creación/completado de tareas.

## Decisión

La API publica eventos de dominio (`task.created`, `task.updated`, `task.status_changed`,
`task.completed`, `task.deleted`) en un **Redis Stream** (`taskflow:events`) mediante
`XADD` con `MAXLEN ~ 10000` y un único campo `event` con el JSON del contrato §5.
El worker los consume con un **consumer group** (`EVENTS_CONSUMER_GROUP`, default `worker`)
y confirma con `XACK` después de procesar.

Detalles:

- **Publicación best-effort**: el publisher captura errores, loguea un warning y el
  request de la persona usuaria igual termina bien. Una caída de Redis no debe perder una
  tarea ya guardada en PostgreSQL.
- **Idempotencia**: la proyección del worker es un hash Redis (`taskflow:projection`) con
  upsert por `taskId`, por lo que la entrega at-least-once converge al mismo estado. Los
  eventos malformados se descartan con log sin tumbar el consumer.
- **Estrategia intercambiable**: el puerto `EventPublisher` tiene estrategias `redis`
  (default), `http` (debug/alternativa) e `memory` (tests), elegidas por
  `EventPublisherFactory` según `EVENT_PUBLISHER`.
- **Por qué Streams y no Pub/Sub**: Pub/Sub no persiste mensajes ni permite consumer
  groups; si el worker está caído pierde eventos. Streams retiene hasta que el grupo
  confirma, y el grupo puede consultar su pendiente/lag.
- **Por qué HTTP sincrónico para reportes**: el usuario pide un reporte y espera el
  resultado en pantalla; un `POST /api/v1/reports` proxyado al worker evita inventar una
  máquina de sondeo para una operación acotada. Ambos canales conviven a propósito.

## Alternativas consideradas

- **Solo HTTP (API llama al worker en cada escritura)**: más simple, pero acopla la
  latencia y disponibilidad del worker al CRUD, y pierde la cola ante caídas. Descartado
  como canal principal.
- **RabbitMQ**: excelente broker, pero suma un contenedor y credenciales para el alcance
  del reto; Redis ya está en el stack.
- **Outbox transaccional**: garantiza entrega exacta, pero requiere tabla outbox,
  publisher separado y más superficie; se documenta como mejora en el README.

## Consecuencias

- **Positivas**: desacople real entre escritura y analítica, reintentos convergentes,
  operación observable con `XPENDING`/`XINFO`.
- **Negativas**: entrega best-effort puede perder un evento si Redis está caído en el
  instante de la escritura (el seed desde snapshot mitiga este hueco para métricas).
- **Verificación**: tests del worker sobre handlers de eventos, idempotencia de la
  proyección y el mapeo tipo→evento de la API.
