#!/usr/bin/env bash
set -euo pipefail

DRY_RUN=false

usage() {
  cat <<'EOF'
Usage: sudo ./setup.sh [--dry-run]

Provision TaskFlow host users, directories, Nginx, logrotate and systemd.
Environment: DOMAIN (default taskflow.example.com), WEB_PORT (default 8080).

Options:
  --dry-run  Print privileged changes without applying them; root is not required.
  -h, --help Show this help.
EOF
}

while (($# > 0)); do
  case "$1" in
    --dry-run)
      DRY_RUN=true
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      printf 'Unknown option: %s\n' "$1" >&2
      usage >&2
      exit 2
      ;;
  esac
  shift
done

step() {
  printf '\n[step] %s\n' "$*"
}

log() {
  printf '[setup] %s\n' "$*"
}

warn() {
  printf '[warn] %s\n' "$*" >&2
}

run() {
  if [[ "$DRY_RUN" == true ]]; then
    printf '[dry-run]'
    printf ' %q' "$@"
    printf '\n'
  else
    "$@"
  fi
}

systemd_is_running() {
  command -v systemctl >/dev/null 2>&1 && [[ -d /run/systemd/system ]]
}

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
ENV_TEMPLATE="${SCRIPT_DIR}/env.example"
NGINX_TEMPLATE="${SCRIPT_DIR}/nginx/taskflow.conf"
NGINX_SITE=/etc/nginx/sites-available/taskflow
DOMAIN="${DOMAIN:-taskflow.example.com}"
__DOMAIN__="$DOMAIN"
__UPSTREAM__="127.0.0.1:${WEB_PORT:-8080}"
export __DOMAIN__ __UPSTREAM__

if ((EUID != 0)) && [[ "$DRY_RUN" != true ]]; then
  printf 'setup.sh must run as root (EUID 0). Use sudo or --dry-run.\n' >&2
  exit 1
fi

for required_file in "$ENV_TEMPLATE" "$NGINX_TEMPLATE"; do
  if [[ ! -f "$required_file" ]]; then
    printf 'Required template is missing: %s\n' "$required_file" >&2
    exit 1
  fi
done

if [[ "$DRY_RUN" != true ]]; then
  for required_command in getent groupadd useradd install envsubst; do
    if ! command -v "$required_command" >/dev/null 2>&1; then
      printf 'Required command is missing: %s\n' "$required_command" >&2
      exit 1
    fi
  done
fi

step "Check execution mode"
if [[ "$DRY_RUN" == true ]]; then
  log "Dry run: no users, files, services or system configuration will be changed."
else
  log "Running as root; host configuration will be changed."
fi

step "Create the taskflow system group and user"
if getent group taskflow >/dev/null 2>&1; then
  log "Group taskflow already exists."
else
  run groupadd --system taskflow
fi
if id -u taskflow >/dev/null 2>&1; then
  log "User taskflow already exists."
else
  run useradd --system --no-create-home --shell /usr/sbin/nologin --gid taskflow taskflow
fi

step "Create application, data and log directories"
run install -d -o root -g taskflow -m 0750 /opt/taskflow
run install -d -o taskflow -g taskflow -m 0750 /var/lib/taskflow /var/log/taskflow

step "Install the environment file with restrictive permissions"
if [[ ! -f /opt/taskflow/.env ]]; then
  run install -o root -g taskflow -m 0640 "$ENV_TEMPLATE" /opt/taskflow/.env
else
  log "/opt/taskflow/.env already exists; preserving it."
fi
if [[ "$DRY_RUN" == true ]]; then
  warn "After provisioning, replace every default password, JWT secret and internal token in /opt/taskflow/.env."
elif grep -Eq '^(POSTGRES_PASSWORD=taskflow_local_password|JWT_SECRET=change-me-in-production|INTERNAL_TOKEN=dev-internal-token)$' /opt/taskflow/.env; then
  warn "Default secrets remain in /opt/taskflow/.env; replace them before starting the stack."
fi

step "Render and enable the Nginx site"
run install -d -o root -g root -m 0755 /etc/nginx/sites-available /etc/nginx/sites-enabled
if [[ "$DRY_RUN" == true ]]; then
  printf '[dry-run] envsubst __DOMAIN__=%q __UPSTREAM__=%q < %q > %q\n' \
    "$__DOMAIN__" "$__UPSTREAM__" "$NGINX_TEMPLATE" "$NGINX_SITE"
else
  envsubst "\${__DOMAIN__} \${__UPSTREAM__}" < "$NGINX_TEMPLATE" > "$NGINX_SITE"
  chown root:root "$NGINX_SITE"
  chmod 0644 "$NGINX_SITE"
fi
run ln -sfn "$NGINX_SITE" /etc/nginx/sites-enabled/taskflow
if command -v nginx >/dev/null 2>&1; then
  run nginx -t
  if systemd_is_running; then
    run systemctl reload nginx
  else
    run nginx -s reload
  fi
else
  log "Nginx is not installed; skipping nginx -t and reload."
fi

step "Install log rotation for TaskFlow host logs"
run install -d -o root -g root -m 0755 /etc/logrotate.d
if [[ "$DRY_RUN" == true ]]; then
  printf '[dry-run] install logrotate policy at /etc/logrotate.d/taskflow (daily, rotate 14)\n'
else
  cat > /etc/logrotate.d/taskflow <<'EOF'
/var/log/taskflow/*.log {
    daily
    rotate 14
    compress
    delaycompress
    missingok
    notifempty
    su taskflow taskflow
    create 0640 taskflow taskflow
}
EOF
  chown root:root /etc/logrotate.d/taskflow
  chmod 0644 /etc/logrotate.d/taskflow
fi

step "Install and enable the TaskFlow systemd unit"
run install -d -o root -g root -m 0755 /etc/systemd/system
if [[ "$DRY_RUN" == true ]]; then
  printf '[dry-run] install hardened compose unit at /etc/systemd/system/taskflow.service\n'
else
  cat > /etc/systemd/system/taskflow.service <<'EOF'
[Unit]
Description=TaskFlow Docker Compose stack
Requires=docker.service
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
User=taskflow
Group=taskflow
WorkingDirectory=/opt/taskflow
ExecStart=/usr/bin/docker compose up -d
ExecStop=/usr/bin/docker compose down
Restart=on-failure
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF
  chown root:root /etc/systemd/system/taskflow.service
  chmod 0644 /etc/systemd/system/taskflow.service
fi
if systemd_is_running; then
  run systemctl daemon-reload
  run systemctl enable taskflow.service
else
  log "systemd is not running; skipping daemon-reload and enable."
fi

step "Summary"
log "Domain: ${__DOMAIN__}; upstream: ${__UPSTREAM__}."
log "Configuration: /opt/taskflow/.env (0640 root:taskflow)."
log "Site: ${NGINX_SITE}; logs: /var/log/nginx/taskflow.*.log."
log "Install docker-compose.yml and the service build contexts under /opt/taskflow before starting taskflow.service."
if [[ "$DRY_RUN" == true ]]; then
  log "Dry run complete; no changes were applied."
else
  log "Setup complete. Start the stack with: systemctl start taskflow.service"
fi
