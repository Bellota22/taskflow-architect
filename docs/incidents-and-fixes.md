# Incidentes encontrados y correcciones

Registro de los problemas reales detectados durante la verificación punta a punta del
proyecto, con su causa, la corrección aplicada y cómo comprobar que quedó resuelto.
Todos están cubiertos por tests o por pasos reproducibles en
[`verification.md`](verification.md).

## 1. Error 500 al crear una tarea con sesión vieja (base recreada)

| | |
| --- | --- |
| **Síntoma** | La UI se abre ya logueada con una lista de tareas vacía y, al crear una tarea, muestra “An unexpected error occurred”. En logs: `insert or update on table "tasks" violates foreign key constraint "tasks_user_id_fkey"`. |
| **Causa** | El navegador conserva en `localStorage` un JWT de una sesión anterior; al recrear el volumen de PostgreSQL (`docker compose down -v`) el usuario del token ya no existe. El JWT es stateless, así que el guard lo aceptaba, `GET /tasks` devolvía vacío y el `INSERT` fallaba por clave foránea → 500. |
| **Fix** | `JwtAuthGuard` verifica que el `sub` del token exista en `users` (`UserRepository.findById`, con validación de UUID). Si no existe responde `401 UNAUTHORIZED`; el frontend (`api-client`) emite `auth-expired`, limpia `localStorage` y muestra el login. Commit `c5c2543`. |
| **Verificación** | Borrar el usuario de un token activo y llamar `GET /tasks` o `POST /tasks` devuelve `401` (0 errores 500 en logs). Con un token viejo en `localStorage`, la UI redirige al login y borra la clave `taskflow.token`. Tests: `jwt-auth.guard.spec.ts` (usuario inexistente → 401). |

## 2. Reporte con error 503 cuando el worker no está corriendo

| | |
| --- | --- |
| **Síntoma** | Al pedir un reporte con el worker detenido, la UI muestra un error y la API responde `503`. |
| **Causa / comportamiento esperado** | El endpoint `POST /api/v1/reports` proxea al worker por HTTP; si el worker no responde en 5 s, la API traduce la falla a `503 WORKER_UNAVAILABLE`. Es un comportamiento diseñado, no un bug: el frontend muestra el mensaje de error. |
| **Fix / operación** | Verificar el servicio con `docker compose ps` y `docker compose logs worker`; levantarlo con `docker compose up -d worker`. El mensaje de UI está en español neutro (`fix(web)` `6414675`). |
| **Verificación** | `docker compose stop worker` + pedir reporte → `503 WORKER_UNAVAILABLE`; `docker compose start worker` → el mismo reporte responde `200`. |

## 3. La API se caía al reiniciar PostgreSQL

| | |
| --- | --- |
| **Síntoma** | `docker compose restart db` terminaba con la API reiniciándose y un stack trace de `node:events`. |
| **Causa** | El `pg.Pool` no tenía listener para el evento `error` de clientes inactivos; al cerrarse las conexiones desde Postgres (`terminating connection due to administrator command`) Node lanzaba un `error` no manejado. |
| **Fix** | `createDatabasePool()` registra `pool.on('error')` y loguea un warning sin tumbar el proceso (`4f10ba4`). |
| **Verificación** | `docker compose restart db`; la API sigue con el mismo arranque (`Nest application successfully started` una sola vez), loguea `Idle PostgreSQL client error (pool will reconnect)` y vuelve a responder `200` en `/health`. Test: `pg-pool.factory.spec.ts`. |

## 4. La notificación `task.completed` no aparecía en los logs del worker

| | |
| --- | --- |
| **Síntoma** | Al completar una tarea no se veía la notificación simulada en `docker compose logs worker`. |
| **Causa** | El logger `app.notifications` quedaba en nivel WARNING por defecto y el `task_id`/`user_id` iban en `extra` (que el formato no imprime). |
| **Fix** | Configuración de logging desde `LOG_LEVEL` (INFO por defecto) en `configure_logging()` y mensaje `task completed notification: task_id=… user_id=…` (`3273ef9`, `cd2d2d5`). |
| **Verificación** | Completar una tarea y ejecutar `docker compose logs worker | grep "task completed notification"`. Tests: `test_logging.py`, `test_notifications.py`. |

## 5. 502 Bad Gateway en la web tras recrear el contenedor `api`

| | |
| --- | --- |
| **Síntoma** | Después de `docker compose up --build -d api`, la UI mostraba errores al pedir la API. |
| **Causa** | Nginx resolvía el hostname `api` una sola vez al arrancar; el contenedor recreado tenía otra IP en la red de Compose y el proxy seguía apuntando a la anterior. |
| **Fix** | `resolver 127.0.0.11 valid=10s ipv6=off` (DNS interno de Docker) y `proxy_pass` con variable `$api_upstream` para re-resolver en runtime (`7c3a1f1`). |
| **Verificación** | Recrear `api` sin tocar `web` y comprobar que `http://localhost:8080/api/v1/health` sigue devolviendo `200`. |

## 6. Puertos y credenciales de Compose desacoplados

| | |
| --- | --- |
| **Síntoma** | Cambiar `API_PORT`/`WORKER_PORT` o `POSTGRES_*` en el archivo de entorno rompía el arranque o la conexión a la base. |
| **Causa** | El contenedor `api` usaba `API_PORT` para escuchar y el mapeo de puertos asumía 3000; el healthcheck del worker asumía 8000; `DATABASE_URL` era fijo y `WORKER_URL` no seguía a `WORKER_PORT`. |
| **Fix** | La API escucha siempre en 3000 (solo cambia el puerto publicado); `DATABASE_URL` se deriva de `POSTGRES_*` si no se define; el worker honra `WORKER_PORT` en comando y healthcheck; `WORKER_URL` se deriva de `WORKER_PORT` si queda vacío (`71fef0a`, `c9dfffd`). |
| **Verificación** | `API_PORT=3001 WORKER_PORT=9123 docker compose config` muestra `published: "3001"`, `API_PORT: "3000"` dentro del contenedor y `WORKER_URL: http://worker:9123`. |

## 7. El módulo de reportes de la API no estaba en Git

| | |
| --- | --- |
| **Síntoma** | Un clon limpio del repo fallaba al compilar la API por faltar `services/api/src/reports`. |
| **Causa** | La regla `.gitignore` `reports/` (sin anclar) ignoraba cualquier carpeta llamada `reports`, incluida la del código fuente. |
| **Fix** | Reglas ancladas a la raíz (`/reports/`, `/logs/`) y `.uv-cache/`/`.uv-python/` ignorados (`632ff91`). |
| **Verificación** | `git ls-files services/api/src/reports` lista los 5 archivos y `npm run build` compila en un clon limpio. |

## 8. Hallazgos de la revisión de Terraform

| | |
| --- | --- |
| **Síntomas** | (a) El listener HTTP servía `/api/*` en claro aunque `enable_https=true`; (b) `ignore_changes = [task_definition]` anulaba deploys y rollback por Terraform; (c) `REDIS_URL` usaba `redis://` contra ElastiCache con cifrado en tránsito; (d) la política administrada de ECS incluía `Resource: "*"`; (e) la documentación mencionaba Route 53 sin recurso. |
| **Fix** | Regla `/api/*` solo en HTTP cuando HTTPS está apagado; se quitó `ignore_changes`; `rediss://`; políticas IAM acotadas a repositorios, log groups y secretos exactos (solo `ecr:GetAuthorizationToken` es account-wide); docs ajustadas sin Route 53 (`5e875a4`). |
| **Verificación** | `terraform fmt -check -recursive` y `terraform validate` en `terraform/`, `envs/dev` y `envs/prod`. |

## 9. Notificaciones en la UI: toast y sonido

| | |
| --- | --- |
| **Comportamiento** | Cuando el worker procesa un `task.completed` nuevo (detectado por el polling de `GET /activity` cada 3 s), la web muestra un **toast** “Tarea completada” con el título de la tarea y reproduce un **chime corto** (dos notas con Web Audio API, sin archivos de audio). |
| **Control** | El botón **Sonido** del panel “Actividad del worker” activa/desactiva el chime (`aria-pressed`), y la preferencia se guarda en `localStorage` (`taskflow.sound`). El toast se cierra solo a los 6 s o con la ×; al recargar la página no se repiten notificaciones de eventos anteriores. |
| **Verificación** | Completar una tarea en la UI: aparece el toast, el chime suena si está activado y el panel muestra “Tarea completada”. Tests: `activity-notifications.test.ts` (solo `task.completed` nuevos, fallback de título, merge de ids vistos). |
