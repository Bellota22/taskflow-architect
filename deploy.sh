#!/usr/bin/env bash
set -Eeuo pipefail

DRY_RUN=false

usage() {
  cat <<'EOF'
Usage: ./deploy.sh [--dry-run]

Build and push service images to ECR, then force ECS deployments.
Required tools: aws, docker and git. AWS_REGION may come from AWS config.
Environment overrides: IMAGE_TAG, AWS_ACCOUNT_ID, AWS_REGION, ECR_REGISTRY,
ECS_CLUSTER (default taskflow), ECS_SERVICES and DOCKER_PLATFORM.

Options:
  --dry-run  Print push and deployment commands without executing them.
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

run() {
  if [[ "$DRY_RUN" == true ]]; then
    printf '[dry-run]'
    printf ' %q' "$@"
    printf '\n'
  else
    "$@"
  fi
}

deployment_failed() {
  local status=$?
  trap - ERR
  printf '[error] Deployment failed with exit code %d.\n' "$status" >&2
  printf '[hint] ECS does not roll back automatically. Set IMAGE_TAG to the previous known-good tag and rerun deploy.sh to roll back.\n' >&2
  exit "$status"
}

for required_command in aws docker git; do
  if ! command -v "$required_command" >/dev/null 2>&1; then
    printf 'Required command is missing: %s\n' "$required_command" >&2
    exit 1
  fi
done

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
IMAGE_TAG="${IMAGE_TAG:-$(git -C "$ROOT_DIR" rev-parse --short HEAD)}"
AWS_REGION="${AWS_REGION:-${AWS_DEFAULT_REGION:-}}"
if [[ -z "$AWS_REGION" ]]; then
  AWS_REGION="$(aws configure get region || true)"
fi
if [[ -z "$AWS_REGION" ]]; then
  printf 'Set AWS_REGION or AWS_DEFAULT_REGION, or configure an AWS CLI region.\n' >&2
  exit 1
fi

if [[ -z "${AWS_ACCOUNT_ID:-}" ]]; then
  if [[ "$DRY_RUN" == true ]]; then
    AWS_ACCOUNT_ID=000000000000
  else
    AWS_ACCOUNT_ID="$(aws sts get-caller-identity --query Account --output text)"
  fi
fi
ECR_REGISTRY="${ECR_REGISTRY:-${AWS_ACCOUNT_ID}.dkr.ecr.${AWS_REGION}.amazonaws.com}"
ECS_CLUSTER="${ECS_CLUSTER:-taskflow}"
ECS_SERVICES="${ECS_SERVICES:-taskflow-api taskflow-worker taskflow-web}"
DOCKER_PLATFORM="${DOCKER_PLATFORM:-linux/amd64}"
read -r -a ECS_SERVICE_LIST <<< "$ECS_SERVICES"

printf '[deploy] Image tag: %s\n' "$IMAGE_TAG"
printf '[deploy] ECR registry: %s\n' "$ECR_REGISTRY"
printf '[deploy] ECS cluster: %s\n' "$ECS_CLUSTER"
printf '[deploy] ECS services: %s\n' "$ECS_SERVICES"
if [[ "$DRY_RUN" == true ]]; then
  printf '[deploy] Dry run: no images will be pushed and no ECS services will be changed.\n'
fi

trap deployment_failed ERR

step "Authenticate Docker with ECR"
if [[ "$DRY_RUN" == true ]]; then
  printf '[dry-run] aws ecr get-login-password --region %q | docker login --username AWS --password-stdin %q\n' \
    "$AWS_REGION" "$ECR_REGISTRY"
else
  aws ecr get-login-password --region "$AWS_REGION" | \
    docker login --username AWS --password-stdin "$ECR_REGISTRY"
fi

step "Build and push service images"
for service in api worker web; do
  image="${ECR_REGISTRY}/taskflow-${service}:${IMAGE_TAG}"
  run docker buildx build --push --platform "$DOCKER_PLATFORM" \
    --tag "$image" "${ROOT_DIR}/services/${service}"
done

step "Force new ECS deployments"
for service in "${ECS_SERVICE_LIST[@]}"; do
  run aws ecs update-service --cluster "$ECS_CLUSTER" --service "$service" \
    --force-new-deployment --region "$AWS_REGION"
done

step "Wait for ECS services to stabilize"
run aws ecs wait services-stable --cluster "$ECS_CLUSTER" \
  --services "${ECS_SERVICE_LIST[@]}" --region "$AWS_REGION"

printf '[deploy] Deployment completed for image tag %s.\n' "$IMAGE_TAG"
