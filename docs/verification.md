# Verificación paso a paso — TaskFlow Architect

Guía reproducible para comprobar, de punta a punta, que el sistema funciona y
**entender por qué** cada pieza está bien. Levantar y usar el sistema (pasos 1-5 y 7)
no requiere instalar Node/Python localmente: todo corre en contenedores. Solo el paso 6
(tests unitarios fuera de Docker) usa las toolchains locales (`npm`, `uv`).

## 0. Prerrequisitos (una sola vez)

| Requisito | Verificación | Si falta |
| --- | --- | --- |
| Docker Engine 24+ | `docker version` | Ubuntu: `sudo apt install docker.io` |
| Plugin Compose v2 (`docker compose`) | `docker compose version` | Ubuntu: `sudo apt install docker-compose-v2` |
| Puerto 8080 y 3000 libres | `ss -ltn \| grep -E ':(8080\|3000)'` | Cambia `WEB_PORT` / `API_PORT` en `.env` |

> Alternativa sin `sudo`: descarga el binario oficial como plugin de usuario.
> ```bash
> mkdir -p ~/.docker/cli-plugins
> curl -fsSL -o ~/.docker/cli-plugins/docker-compose \
>   https://github.com/docker/compose/releases/latest/download/docker-compose-linux-x86_64
> chmod +x ~/.docker/cli-plugins/docker-compose
> docker compose version
> ```

El repo **no necesita `.env`** para arrancar: `docker-compose.yml` trae defaults
seguros para desarrollo. Si quieres personalizar algo:

```bash
cp env.example .env
```

## 1. Levantar todo con un comando

```bash
cd 18-limasoft-technical-challenge
docker compose up --build -d        # sin -d para ver los logs en primer plano
docker compose ps
```

**Qué debes ver** (columna `STATUS`):

```
api     Up ... (healthy)
db      Up ... (healthy)
redis   Up ... (healthy)
web     Up ... (healthy)
worker  Up ... (healthy)
```

El orden de arranque es: `db` + `redis` sanos → `api` sana (aplica la migración
SQL y queda lista) → `worker` y `web` sanas. Los healthchecks reales son
`pg_isready`, `redis-cli ping`, `GET /api/v1/health`, `GET /health` en el worker
y `GET /` en Nginx.

Espera los logs de arranque de la API:

```bash
docker compose logs api | grep -E "Applied migration|successfully started"
```

## 2. Smoke test HTTP (2 minutos)

```bash
BASE=http://localhost:3000/api/v1

# Salud: debe responder {"status":"ok","db":"up","redis":"up"}
curl -s $BASE/health; echo

# Proxy inverso de Nginx (mismo resultado, mismo origen que usa el frontend)
curl -s http://localhost:8080/api/v1/health; echo

# Registro (201) y login (200) -> token JWT
curl -s -X POST $BASE/auth/register -H 'Content-Type: application/json' \
  -d '{"email":"demo@taskflow.dev","password":"password123","name":"Demo"}'; echo
TOKEN=$(curl -s -X POST $BASE/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"demo@taskflow.dev","password":"password123"}' \
  | sed -E 's/.*"accessToken":"([^"]+)".*/\1/')
echo "token: ${TOKEN:0:24}..."

# Email duplicado -> 409 EMAIL_TAKEN
curl -s -o /dev/null -w "duplicado: %{http_code}\n" -X POST $BASE/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@taskflow.dev","password":"password123","name":"Demo"}'

# Crear tarea (201, status pending) y guardar el id
TASK=$(curl -s -X POST $BASE/tasks -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Escribir README","description":"doc","priority":"high"}')
echo "$TASK"; echo
ID=$(echo "$TASK" | sed -E 's/.*"id":"([^"]+)".*/\1/')

# Transición inválida pending -> completed: 409 INVALID_TRANSITION
curl -s -X PATCH $BASE/tasks/$ID/status -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"status":"completed"}'; echo

# Transiciones válidas: pending -> in_progress -> completed (200)
curl -s -o /dev/null -w "in_progress: %{http_code}\n" -X PATCH $BASE/tasks/$ID/status \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"status":"in_progress"}'
curl -s -o /dev/null -w "completed: %{http_code}\n" -X PATCH $BASE/tasks/$ID/status \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' -d '{"status":"completed"}'

# Listado con filtro
curl -s "$BASE/tasks?status=completed" -H "Authorization: Bearer $TOKEN"; echo

# Reporte JSON y CSV (proxy API -> worker)
curl -s -X POST $BASE/reports -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"format":"json"}'; echo
curl -s -X POST $BASE/reports -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"format":"csv"}' | head -c 400; echo

# Snapshot interno: 401 sin token, 200 con x-internal-token
curl -s -o /dev/null -w "snapshot sin token: %{http_code}\n" $BASE/internal/tasks/snapshot
curl -s -o /dev/null -w "snapshot con token: %{http_code}\n" \
  -H 'x-internal-token: dev-internal-token' $BASE/internal/tasks/snapshot
```

**Qué mirar**: códigos HTTP esperados (201/200/401/409), envelope de error
`{statusCode, code, message, details, path, timestamp}`, y el reporte con
`metrics` completas (`totalTasks`, `completed`, `completionRate`,
`averageResolutionMinutes`, `averageResolutionHours`, `byPriority`). En CSV, el
`content` empieza con `metric,value`.

## 3. Verificar que el worker procesa eventos y notifica

```bash
# Eventos publicados por la API en Redis Streams y proyección del worker
docker compose exec redis redis-cli XLEN taskflow:events
docker compose exec redis redis-cli HLEN taskflow:projection
docker compose exec redis redis-cli HKEYS taskflow:projection

# El worker consumió el task.completed y simuló la notificación por log
docker compose logs worker | grep -i "task completed notification"

# Reportes persistidos en el volumen reports_data
docker compose exec worker ls -la /app/reports
```

**Qué mirar**: `XLEN` crece con cada operación de tareas (crear, cambiar estado,
eliminar); `HLEN` refleja las tareas proyectadas; aparece una línea
`task completed notification: task_id=<uuid> user_id=<uuid>`.

### 3.1 Cómo funcionan las notificaciones

La notificación se dispara únicamente cuando una tarea **pasa a `completed`**
(`task.completed`): la API lo publica en Redis Streams, el worker lo consume, hace
upsert en la proyección y llama al canal configurado por `NOTIFY_CHANNEL`:

| Canal | Configuración | Qué hace |
| --- | --- | --- |
| `log` (default) | `NOTIFY_CHANNEL=log` | Escribe una línea INFO en los logs del worker (`task completed notification: task_id=... user_id=...`). |
| `webhook` | `NOTIFY_CHANNEL=webhook` + `NOTIFY_WEBHOOK_URL=http://...` | Hace `POST` JSON `{"type":"task.completed","task":{...}}` con timeout de 5 s. Si falla (red o HTTP no-2xx) lo loguea como error y **no** rompe el procesamiento del evento. |

Otros cambios de estado (`pending → in_progress`, cancelar) **no** notifican; sí se ven
en el panel visual **Actividad del worker** de la UI, que muestra todos los eventos.

Probar el canal **`webhook`** con el receptor de demo incluido:

```bash
# 1) Arrancar el receptor de demo (perfil opcional "webhook", escucha en :5678)
docker compose --profile webhook up -d webhook-sink

# 2) Rearrancar el worker con el canal webhook apuntando al receptor
NOTIFY_CHANNEL=webhook NOTIFY_WEBHOOK_URL=http://webhook-sink:5678/hook \
  docker compose --profile webhook up -d worker

# 3) Completar una tarea (por UI o curl) y ver el payload recibido
docker compose --profile webhook logs -f webhook-sink
```

**Qué mirar**: en los logs de `webhook-sink` aparece algo como:
```json
{
  "type": "task.completed",
  "task": {
    "id": "<uuid>",
    "title": "Escribir el README",
    "status": "completed",
    "priority": "high",
    "completedAt": "2026-12-30T16:51:07.000Z"
  }
}
```
y una línea `POST /hook` por cada tarea completada. El puerto del receptor se publica
solo en localhost (`127.0.0.1:5678`), para pruebas desde tu equipo; el worker lo
alcanza por la red interna de Compose (`http://webhook-sink:5678/hook`). Para volver al canal `log`, levanta
el worker sin esas variables (`docker compose up -d worker`). Puedes variar el puerto del
receptor con `WEBHOOK_PORT` (por defecto 5678).

Probar el seed automático de la proyección (worker vacío → pide snapshot a la API):

```bash
docker compose exec redis redis-cli DEL taskflow:projection
curl -s -X POST $BASE/reports -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"format":"json"}' | head -c 300; echo
docker compose exec redis redis-cli HLEN taskflow:projection   # > 0
```

## 4. ¿Dónde viven los datos? (PostgreSQL real, no memoria)

Este proyecto **no** usa una base en memoria: levanta **PostgreSQL 16 real** y
**Redis 7 real** como contenedores con volúmenes nombrados de Docker.

| Dato | Contenedor | Volumen Docker | Persistencia |
| --- | --- | --- | --- |
| Usuarios, tareas, migraciones (`schema_migrations`) | `db` (`postgres:16-alpine`) | `pg_data` → `/var/lib/postgresql/data` | Sí, sobrevive a `restart`, `down`, rebuilds |
| Stream `taskflow:events` + proyección `taskflow:projection` | `redis` (`redis:7-alpine`, AOF `--appendonly yes`) | `redis_data` → `/data` | Sí |
| Reportes JSON/CSV generados | `worker` | `reports_data` → `/app/reports` | Sí |

Consecuencias prácticas:

- `docker compose down` (sin `-v`) **conserva** los datos.
- `docker compose down -v` **borra** los volúmenes → sistema limpio.
- Al arrancar, la API aplica la migración `001_create_users_and_tasks` de forma
  idempotente (`schema_migrations`); no hace falta correr nada a mano.

Para inspeccionar la base directamente:

```bash
docker compose exec db psql -U taskflow -d taskflow -c '\dt'
docker compose exec db psql -U taskflow -d taskflow -c 'select count(*) from tasks;'
docker compose exec db psql -U taskflow -d taskflow -c 'select * from schema_migrations;'
```

### Pruébalo tú mismo (persistencia real y resiliencia)

```bash
# Crear una tarea por API (ver paso 2). Contar arranques de la API ANTES:
BEFORE=$(docker compose logs api | grep -c "Nest application successfully started")

# 1) Reiniciar SOLO la base (no la API): la API debe reconectar sin crashear
docker compose restart db
docker compose ps                                   # db healthy de nuevo
curl -s http://localhost:3000/api/v1/health          # db: up
AFTER=$(docker compose logs api | grep -c "Nest application successfully started")
echo "$BEFORE -> $AFTER (igual = el proceso de la API no se cayó)"
docker compose logs api | grep "Idle PostgreSQL client error" | tail -1

# 2) Reiniciar Redis: el worker reconecta con backoff y sigue consumiendo
docker compose restart redis
docker compose logs worker | grep -i "Redis consumer disconnected" | tail -1

# 3) Persistencia: reiniciar todo y comprobar que los datos siguen ahí
docker compose restart api worker web
docker compose ps                                   # esperar todo healthy
# Login de nuevo y listar tareas: la tarea sigue ahí (volúmenes pg_data/redis_data/reports_data).
```

`BEFORE` y `AFTER` deben ser iguales: es la prueba de que Postgres cayéndose ya no tumba
el proceso de la API (warning en logs y reintento del pool), y de que el worker reconecta
al stream en lugar de morir.

## 5. Verificar el frontend a mano (checklist)

Abre <http://localhost:8080> y recorre:

- [ ] **Auth**: registrarse y entrar; recargar la página mantiene la sesión
      (token en `localStorage`). Credenciales inválidas muestran error inline.
- [ ] **Listado**: se ven las tareas del usuario, con filtro por estado y
      paginación; hay estados de *loading*, *vacío* y *error*.
- [ ] **Crear**: alta con título/prioridad; la lista se actualiza sin recargar.
- [ ] **Transiciones**: sólo se ofrecen transiciones válidas
      (`pending → in_progress | cancelled`, `in_progress → completed | cancelled`);
      completar/cancelar refleja el cambio.
- [ ] **Editar / eliminar**: edición de campos y borrado con confirmación.
- [ ] **Reporte**: botón "Generar reporte" JSON y CSV; muestra métricas y
      descarga el CSV (Blob). Si se detiene el worker
      (`docker compose stop worker`), el error `WORKER_UNAVAILABLE` se muestra
      en pantalla; al levantarlo de nuevo (`docker compose start worker`) vuelve.
- [ ] **Actividad del worker (visual, sin comandos)**: el panel inferior muestra
      los últimos eventos de Redis Streams (`Tarea creada`, `Estado cambiado`,
      `Tarea completada`, `Tarea eliminada`) con su hora y el contador
      `N en proyección`; se refresca solo cada 3 s al crear/cambiar tareas.
- [ ] **Toast y sonido**: al completar una tarea aparece un toast “Tarea completada”
      (se cierra solo a los 6 s o con la ×) y suena un chime corto si el botón
      **Sonido** del panel está activado (`aria-pressed`). El botón recuerda la
      preferencia en `localStorage` (`taskflow.sound`); al recargar la página no se
      repiten toasts de eventos anteriores.
- [ ] **401**: si el token expira o es inválido, la sesión se limpia y vuelve al
      login.
- [ ] **Consola del navegador** sin errores (CSP y headers de seguridad activos:
      `curl -sI http://localhost:8080/`).

## 6. Tests y validaciones automáticas (sin contenedores)

```bash
# API: 68 unit tests (jest) + build TypeScript
(cd services/api && npm ci && npm test && npm run build)

# Worker: 45 tests (pytest, deterministas)
(cd services/worker && uv venv --python 3.12 .venv \
  && uv pip install --python .venv/bin/python -r requirements-dev.txt \
  && .venv/bin/pytest -q)

# Web: 22 tests (vitest) + typecheck + build de producción
(cd services/web && npm ci && npm test && npm run typecheck && npm run build)

# Infra local
bash -n setup.sh && bash -n deploy.sh
shellcheck setup.sh deploy.sh
docker compose config -q && echo "compose válido"

# AWS (Terraform — se valida sin cuenta ni credenciales)
(cd terraform/envs/dev  && terraform init -backend=false && terraform validate)
(cd terraform/envs/prod && terraform init -backend=false && terraform validate)
```

## 7. Pruebas de resiliencia (opcionales, muy demostrativas)

| Escenario | Comando | Comportamiento esperado |
| --- | --- | --- |
| Reinicio de PostgreSQL | `docker compose restart db` | La API no crashea (warning en logs) y vuelve a `healthy`; los datos persisten |
| Reinicio de Redis | `docker compose restart redis` | El worker loguea la desconexión, reconecta con backoff y sigue consumiendo |
| Worker caído | `docker compose stop worker` y pedir un reporte | La API responde `503 {code:"WORKER_UNAVAILABLE"}`; el frontend muestra el error |
| Redis caído al escribir | `docker compose stop redis` y crear una tarea | La tarea se guarda igual (evento best-effort con warning en logs de la API) |

## 8. Troubleshooting rápido

> Los incidentes reales con su causa, fix y commit están en
> [`incidents-and-fixes.md`](incidents-and-fixes.md).

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| `docker: unknown command: docker compose` | Falta el plugin Compose | `sudo apt install docker-compose-v2` o instalación manual del paso 0 |
| `port is already allocated` | 8080/3000 ocupados | Cambia `WEB_PORT`/`API_PORT` en `.env` y levanta de nuevo |
| API no conecta a la base | Editaste `POSTGRES_*` y quedó un `DATABASE_URL` viejo en `.env` | Borra `DATABASE_URL` de `.env` (Compose lo deriva de `POSTGRES_*`) o ajústalo para que coincida |
| `/reports` devuelve 503 | Worker detenido o arrancando | `docker compose ps` / `docker compose logs worker` |
| Quieres empezar de cero | Datos viejos en volúmenes | `docker compose down -v && docker compose up --build` |
| La web se abre logueada pero la lista está vacía y crear una tarea falla con error 500 | Token JWT viejo tras recrear la base | Refresca la página: la API responde 401 y la web vuelve al login automáticamente (fix `c5c2543`) |
| Los reportes responden 503 | Worker detenido | `docker compose up -d worker` y reintenta |
