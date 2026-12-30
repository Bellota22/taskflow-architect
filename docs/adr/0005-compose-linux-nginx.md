# ADR-0005 — Docker Compose como único comando y Nginx + scripts Linux como operación

- **Estado**: aceptado
- **Fecha**: 2026-01
- **Contexto**: el reto pide `docker compose up --build` sin dependencias locales y
  demostrar manejo de Linux (usuarios/permisos, proxy inverso, automatización).

## Decisión

**Compose** orquesta `db` (PostgreSQL 16), `redis` (Redis 7 con AOF), `api`, `worker` y
`web`. Cada servicio tiene healthcheck real y los arranques se ordenan con
`depends_on: condition: service_healthy`:

- `db`: `pg_isready`.
- `redis`: `redis-cli ping`.
- `api`: `GET /api/v1/health` (comprueba además DB y Redis).
- `worker`: `GET /health` (consumer en estado `running`).
- `web`: `GET /` en el Nginx unprivileged (puerto 8080).

Las variables usan `${VAR:-default}` en el propio `docker-compose.yml`, de modo que el
comando único funciona incluso sin `.env`; `env.example` documenta los valores. Las
imágenes son multi-stage, basadas en `node:22-alpine`, `python:3.12-slim` y
`nginx-unprivileged:1.27-alpine`, y corren con usuario no root. Volúmenes nombrados:
`pg_data`, `redis_data`, `reports_data`. Red dedicada `taskflow`.

**Linux** (fuera del contenedor), en `setup.sh` y `deploy.sh`:

- `setup.sh` idempotente y con `--dry-run`: crea el usuario de sistema `taskflow`
  (`nologin`), directorios `/opt/taskflow`, `/var/lib/taskflow`, `/var/log/taskflow` con
  permisos mínimos, instala la plantilla de entorno en modo `640 root:taskflow`,
  renderiza `nginx/taskflow.conf` (TLS, HSTS, cabeceras de seguridad, rate limit en
  `/api/v1/auth/`), valida con `nginx -t`, instala `logrotate` y una unidad systemd
  endurecida (`NoNewPrivileges`, `PrivateTmp`).
- `deploy.sh`: build y push a ECR por servicio, `aws ecs update-service
  --force-new-deployment` y `wait services-stable`, con `--dry-run` seguro.

## Alternativas consideradas

- **Kubernetes/ECS local**: sobredimensionado para un reto que pide un único comando.
- **Nginx como contenedor separado**: duplica el proxy que ya cumple el contenedor `web`
  y agrega un salto; el Nginx de host queda para el despliegue en VPS y el de contenedor
  para el proxy `/api`.
- **Scripts con `docker run` manuales**: más frágiles que Compose.

## Consecuencias

- **Positivas**: un comando levanta todo; troubleshooting guiado por healthchecks;
  operación en VPS documentada con mínimos privilegios.
- **Negativas**: el proyecto no puede acoplarse a un orquestador sin reescribir el
  despliegue (ya cubierto por Terraform/ECS en `terraform/`).
- **Verificación**: YAML validado con PyYAML (el plugin `docker compose` no está instalado
  en este entorno), `bash -n`/`shellcheck` sobre los scripts.
