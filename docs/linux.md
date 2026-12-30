# Linux, Nginx and deployment operations

This document covers host provisioning with `setup.sh`, production image delivery
with `deploy.sh`, and their relationship with the local Docker Compose stack.
Neither script is needed for the local one-command startup.

## Local Compose versus host provisioning

From the repository root, the application stack is:

```bash
docker compose up --build
```

Compose supplies development defaults inline, so a `.env` file is optional. It
builds `api`, `worker` and `web`, starts PostgreSQL and Redis, waits for healthy
dependencies, and creates the `pg_data`, `redis_data` and `reports_data` volumes
on the dedicated `taskflow` bridge network. Only the API and web ports are
published; PostgreSQL, Redis and the worker remain internal to that network.

`setup.sh` instead configures a Linux VPS. It does not replace Compose: the
resulting systemd unit runs `docker compose up -d` from `/opt/taskflow`. Before
starting that unit, install `docker-compose.yml`, `.env` and the three service
build contexts under `/opt/taskflow`. The setup script installs `.env` if it is
missing, but deliberately does not overwrite an existing environment file or
copy application source.

## `setup.sh`: VPS provisioning

Preview the complete privileged workflow without root and without changing the
host:

```bash
./setup.sh --dry-run
sudo DOMAIN=tasks.example.com WEB_PORT=8080 ./setup.sh
```

`DOMAIN` defaults to `taskflow.example.com`; `WEB_PORT` defaults to `8080`.
Actual provisioning requires root (`EUID == 0`), Docker Engine with the Compose
plugin, and `envsubst` (normally supplied by the `gettext` package). Nginx and
systemd are detected: Nginx validation/reload is skipped with a message when
Nginx is absent, and systemd activation is skipped when systemd is not running.

Every stage prints a `[step]` line. Existing users and `.env` files are kept,
directory modes are reapplied deterministically, and the Nginx symlink and unit
installation are safe to repeat.

### 1. System identity and filesystem permissions

The script creates the `taskflow` system group and user with no home directory
and `/usr/sbin/nologin` as its shell. A system identity separates the service
from human accounts; `nologin` prevents interactive SSH/console login while
still allowing systemd to run the Compose CLI as that user.

| Path / identity | Owner | Mode | Reason |
| --- | --- | --- | --- |
| `/opt/taskflow` | `root:taskflow` | `0750` | Root controls deployment files; the service group can traverse/read them. |
| `/opt/taskflow/.env` | `root:taskflow` | `0640` | Root owns secrets; Compose can read them through the service group; other users cannot. |
| `/var/lib/taskflow` | `taskflow:taskflow` | `0750` | Private, service-writable host data. |
| `/var/log/taskflow` | `taskflow:taskflow` | `0750` | Private, service-writable host logs consumed by logrotate. |
| Nginx/logrotate/systemd config | `root:root` | `0644` | World-readable configuration, modifiable only by root. |

The repository `env.example` template is copied only when the destination is absent. Setup warns
when the local PostgreSQL password, JWT secret or internal token still has its
default value. Replace all development secrets before exposing the service.

The systemd identity also needs permission to talk to Docker. Either configure
rootless Docker for `taskflow` or deliberately grant access to the Docker socket
(for example, membership in the `docker` group). Docker socket access is
root-equivalent and must be treated as a privileged security decision; setup
does not grant it implicitly.

### 2. Nginx reverse proxy and TLS

Setup renders `nginx/taskflow.conf` with `envsubst`, replacing only
`__DOMAIN__` and `__UPSTREAM__`. The upstream is `127.0.0.1:${WEB_PORT:-8080}`,
where the Compose web container is published. The web container serves the SPA
and forwards `/api/` to the API container, so host Nginx has one upstream rather
than bypassing the web service.

The rendered site is installed as `/etc/nginx/sites-available/taskflow`, linked
from `/etc/nginx/sites-enabled/taskflow`, checked with `nginx -t`, and only then
reloaded. It provides:

- HTTP to HTTPS redirection and TLS 1.2/1.3 on the HTTPS server.
- HSTS, `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy`.
- Forwarded host/client/protocol headers, a 5 MiB request-body limit and gzip.
- A 10 MiB source-IP rate-limit zone for `/api/v1/auth/`, allowing 5 requests/s
  with a burst of 10 and returning 429 above the limit. This slows credential
  stuffing without throttling normal task traffic.
- Access and error logs at `/var/log/nginx/taskflow.access.log` and
  `/var/log/nginx/taskflow.error.log`.

The repository creates no certificates. Provision a real certificate for the
selected domain **before** running Nginx validation. The template expects
Let's Encrypt paths under `/etc/letsencrypt/live/<domain>/`; adjust the rendered
site if another certificate manager is used. Missing certificate files make
`nginx -t` fail intentionally rather than reloading a broken TLS configuration.
Restrict direct external access to the published web/API ports with the host
firewall so traffic uses the TLS proxy.

### 3. Log rotation

`/etc/logrotate.d/taskflow` rotates `/var/log/taskflow/*.log` daily, retains 14
rotations, compresses old files (delaying the newest rotation by one cycle), and
ignores missing or empty logs. New files are `0640 taskflow:taskflow`. This
bounds disk use without losing the previous day's uncompressed file. Docker's
own JSON container logs and Nginx logs retain their respective logging policies.

### 4. systemd lifecycle and hardening

The installed `taskflow.service` uses `User=taskflow`, `Group=taskflow` and
`WorkingDirectory=/opt/taskflow`. `Type=oneshot` plus `RemainAfterExit=yes`
models the detached Compose stack: start executes `docker compose up -d`, stop
executes `docker compose down`, and failures can be restarted. It starts after
Docker and network availability.

`NoNewPrivileges=true` prevents privilege escalation through setuid/file
capabilities, and `PrivateTmp=true` gives the service an isolated temporary
namespace. Setup runs `systemctl daemon-reload` and enables the unit, but does
not start it; inspect configuration and secrets first:

```bash
sudo systemctl start taskflow.service
sudo systemctl status taskflow.service
docker compose -f /opt/taskflow/docker-compose.yml ps
```

## `deploy.sh`: ECR images and ECS rollout

This script automates an existing AWS deployment; it does not create AWS
infrastructure. It checks for `aws`, `docker` and `git`, resolves the image tag
from `git rev-parse --short HEAD`, obtains the region from the environment or
AWS CLI configuration, and resolves the account with `aws sts
get-caller-identity` unless `AWS_ACCOUNT_ID` is supplied.

```bash
AWS_REGION=us-east-1 ECS_CLUSTER=taskflow ./deploy.sh --dry-run
AWS_REGION=us-east-1 ECS_CLUSTER=taskflow ./deploy.sh
```

Dry-run prints all mutating commands and performs no login, build, push or ECS
update. A placeholder account ID is used in dry-run when none is supplied, so no
AWS credentials are needed for that resolution. CLI tools must still be
installed. Defaults can be overridden with `IMAGE_TAG`, `AWS_ACCOUNT_ID`,
`AWS_REGION`, `ECR_REGISTRY`, `ECS_CLUSTER`, `ECS_SERVICES` and
`DOCKER_PLATFORM` (`linux/amd64` by default).

The actual deployment sequence is:

1. Authenticate Docker to ECR using `aws ecr get-login-password` and
   `docker login --password-stdin`, avoiding a password in command arguments.
2. Use `docker buildx build --push` for `services/api`, `services/worker` and
   `services/web`, tagging each image as
   `${ECR_REGISTRY}/taskflow-<service>:${IMAGE_TAG}`.
3. Force a new deployment for each name in `ECS_SERVICES` (default
   `taskflow-api taskflow-worker taskflow-web`) in `ECS_CLUSTER`.
4. Wait with `aws ecs wait services-stable` so the command fails rather than
   reporting success while tasks are still settling.

On failure the script prints a rollback hint. ECS does not automatically restore
the previous application image: set `IMAGE_TAG` to the previous known-good tag
and rerun the script. The task definitions and ECR repositories must already
reference these image names and permit the caller to push and update services.
