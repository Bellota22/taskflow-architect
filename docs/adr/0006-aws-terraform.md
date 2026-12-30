# ADR-0006 — AWS con Terraform: ECS Fargate, RDS, ElastiCache, S3 y secretos gestionados

- **Estado**: aceptado
- **Fecha**: 2026-01
- **Contexto**: el reto pide AWS de forma teórica: diagrama + IaC que explique un
  despliegue de producción con IAM de mínimo privilegio.

## Decisión

Terraform con módulos reutilizables (`network`, `ecr`, `secrets`, `rds`, `elasticache`,
`s3`, `iam`, `ecs`, `observability`) instanciados por `envs/dev` y `envs/prod`:

- **Cómputo**: ECS Fargate con tres servicios (`api`, `worker`, `web`) detrás de un ALB
  público; tareas en subredes privadas. Sin servidores que administrar y con escalado
  declarativo.
- **Datos**: RDS PostgreSQL 16 y ElastiCache Redis 7 en subredes privadas de datos, sin
  acceso público, cifrado en reposo y en tránsito.
- **Almacenamiento**: bucket S3 privado para reportes (block public access, versionado,
  cifrado, lifecycle de 90 días, política que niega transporte sin TLS).
- **Secretos**: contraseña de RDS, secreto JWT y token interno generados con
  `random_password` y almacenados en **AWS Secrets Manager**; las task definitions los
  inyectan con `valueFrom` (sintaxis de clave JSON), nunca en texto plano en el entorno ni
  en el repositorio. El estado remoto de Terraform se cifra y bloquea (S3 + KMS +
  DynamoDB), con acceso restringido.
- **IAM de mínimo privilegio**: rol de ejecución de ECS limitado a leer *solo* los tres
  secretos concretos; rol de tarea de la API solo `jwt-secret` e `internal-token`; rol de
  la tarea del worker solo `internal-token` y `s3:PutObject/GetObject/ListBucket` sobre el
  prefijo de reportes del bucket. Sin wildcards de recursos.
- **Descubrimiento**: AWS Cloud Map (`api.taskflow.local`, `worker.taskflow.local`) para
  que la API hable con el worker y el worker con la API sin IPs fijas.
- **Observabilidad**: CloudWatch Logs por servicio con retención, dashboard de métricas
  (ALB, ECS, RDS, Redis) y alarmas con SNS opcional.
- **Entrega**: ECR con escaneo de imágenes y lifecycle; `deploy.sh` publica y fuerza
  nuevo despliegue con circuit breaker y rollback automático.

## Alternativas consideradas

- **EC2 + Docker**: más control pero implica administrar sistema operativo, parches y
  autoescalado; mal encaje para el perfil del reto.
- **Lambda para el worker**: el consumer de stream en Lambda es viable, pero el modelo de
  contenedores mantiene paridad con Compose y evita límites de tiempo.
- **App Runner**: cómodo, pero con menos control de red/IAM que ECS Fargate.

## Consecuencias

- **Positivas**: infraestructura reproducible por ambiente, secretos fuera del repo,
  permisos acotados y observabilidad desde el primer despliegue.
- **Negativas**: coste base no trivial (NAT, RDS, ALB) que se documenta en la estimación
  y se reduce en `dev`; mayor superficie de Terraform que mantener.
- **Verificación**: `terraform fmt -check` e `init -backend=false` + `validate` por
  ambiente; la propuesta **no se aplica** contra ninguna cuenta AWS (el reto es teórico).
