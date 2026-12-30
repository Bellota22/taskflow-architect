# ADR-0003 — Worker Python con proyección de lectura y estrategias de notificación

- **Estado**: aceptado
- **Fecha**: 2026-01
- **Contexto**: servicio B del reto: recibir/consultar eventos, generar un reporte JSON/CSV
  (pendientes vs. completadas, tiempo promedio de resolución) y simular una notificación.

## Decisión

Un servicio **Python 3.12 + FastAPI** con tres responsabilidades separadas en módulos
puros y testeables:

1. **Consumer Redis Streams** (`consumer.py`): consumer group + `XREADGROUP`/`XACK`, con
   registro de handlers por tipo de evento. Actualiza la proyección (`projection.py`):
   - protocolo `ProjectionStore` con `RedisProjectionStore` (hash `taskflow:projection`)
     e `InMemoryProjectionStore` para tests;
   - upsert idempotente por `taskId`; `task.deleted` borra el campo.
2. **Reportes** (`metrics.py`, `reports.py`):
   - `compute_metrics(tasks)` es una función pura: totales por estado, tasa de
     completadas, tiempo promedio de resolución en minutos/horas (redondeo a 2
     decimales, `null` si no hay completadas), conteo por prioridad;
   - `format_csv(metrics)` produce `metric,value` plano;
   - `ReportBuilder` arma el envelope del contrato, genera `reportId = rpt-<uuid>` y
     persiste `<reportId>.json|.csv` en `REPORTS_DIR` (volumen Docker; en AWS sería S3).
   - **Seed** desde el snapshot interno de la API (`GET /api/v1/internal/tasks/snapshot`
     con `x-internal-token`) cuando la proyección está vacía y `REPORT_SOURCE=auto`: así
     un worker que arranca tarde nunca reporta ceros falsos. Si el seed falla, el
     reporte se devuelve igual y el fallo queda logueado.
3. **Notificaciones** (`notifications.py`): `NotificationChannel` con estrategias
   `log` (default, "envío simulado" visible en stdout) y `webhook` (POST HTTP con timeout).
   La selección se hace por `NOTIFY_CHANNEL`/`NOTIFY_WEBHOOK_URL`; un fallo del canal se
   loguea y nunca corta el consumer. Se dispara con `task.completed`.

La API expone tres endpoints: `GET /health`, `GET /reports/summary` y `POST /reports`.
El consumer corre como tarea de fondo en el lifespan de FastAPI (se desactiva en tests).

## Alternativas consideradas

- **Script/Cron que consulta la API**: no demuestra eventos ni tiempo real.
- **Worker con SQLite propio**: válido, pero Redis ya es dependencia del stack y el hash
  es suficiente para la proyección del reto; en producción AWS la propuesta es S3 para
  artefactos y RDS/Redshift si crece el volumen analítico.
- **Celery**: añade otro broker y complejidad innecesaria.

## Consecuencias

- **Positivas**: lógica de métricas y reportes pura y testeable; consumidor resiliente
  (reconexión con backoff, eventos malformados no lo tumban); canal de notificación
  extensible.
- **Negativas**: la proyección en Redis es efímera si Redis pierde datos (se reconstruye
  con el seed o re-consumiendo); at-least-once implica idempotencia obligatoria.
- **Verificación**: suite `pytest` sobre métricas, CSV, proyección, handlers de eventos,
  fábrica de notificaciones, builder de reportes y rutas FastAPI con `TestClient`.
