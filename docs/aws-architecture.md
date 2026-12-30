# TaskFlow Architect — Arquitectura AWS (Teórico / IaC)

> **Nota:** esta arquitectura es **teórica y verificable con Terraform**: el código
> de `terraform/` se valida con `terraform validate` sin gastar dinero ni crear
> recursos. El despliegue real (`plan` / `apply`) requiere credenciales de AWS y
> queda bajo control del operador o del pipeline de CI.

El objetivo es llevar a producción el mismo sistema de 3 servicios que corre con
Docker Compose, reemplazando el plano local por servicios gestionados de AWS:
**VPC + ALB + ECS Fargate + RDS PostgreSQL + ElastiCache Redis + S3 + Secrets
Manager + CloudWatch + ECR + Cloud Map**, con **IAM de mínimo privilegio** y
**cero secretos en el repositorio**.

## 1. Diagrama de arquitectura

```mermaid
flowchart TB
    user["Usuario / Evaluador<br/>(navegador)"]

    subgraph aws["Cuenta AWS — VPC 10.20.0.0/16 (dev) / 10.30.0.0/16 (prod)"]
        route53["DNS / Route 53 + ACM<br/>(externo, opcional)"]
        alb["Application Load Balancer<br/>(subredes públicas, :80/:443)"]

        subgraph app["Subredes privadas de aplicación (NAT)"]
            web["ECS Fargate · web<br/>Nginx unprivileged :8080<br/>(SPA estática)"]
            api["ECS Fargate · api<br/>NestJS :3000<br/>(/api/v1)"]
            worker["ECS Fargate · worker<br/>FastAPI + consumer :8000"]
        end

        subgraph data["Subredes privadas de datos (sin ruta a internet)"]
            rds[("RDS PostgreSQL 16<br/>Multi-AZ en prod")]
            redis[("ElastiCache Redis<br/>Streams + proyección")]
        end

        s3[("S3 · reportes<br/>SSE + versioning<br/>Block Public Access")]
        secrets["Secrets Manager<br/>db-credentials · jwt-secret<br/>internal-token"]
        cloudmap["Cloud Map · taskflow.local<br/>api · worker"]
        ecr["ECR<br/>api · worker · web"]
        cw["CloudWatch<br/>Logs + Métricas + Alarmas<br/>Dashboard + SNS"]
    end

    user -->|"HTTPS :443"| alb
    route53 -.->|"DNS + ARN del certificado"| alb
    alb -->|"/ (default)"| web
    alb -->|"/api/* → TG api"| api
    web -.->|"fetch /api/* (mismo origen vía ALB)"| alb
    api -->|"SQL :5432"| rds
    api -->|"XADD taskflow:events"| redis
    worker -->|"XREADGROUP + proyección"| redis
    api -->|"HTTP http://worker.taskflow.local:8000"| worker
    worker -->|"seed /internal/tasks/snapshot"| api
    worker -->|"reports/*"| s3
    api -.->|"GET reportes"| s3
    api -->|"GetSecretValue (inyectado por ECS)"| secrets
    worker -->|"GetSecretValue (inyectado por ECS)"| secrets
    api --- cloudmap
    worker --- cloudmap
    ecr -.->|"pull de imágenes"| app
    app -.->|"logs y métricas"| cw
    rds -.-> cw
    redis -.-> cw
    alb -.-> cw
    cw -.->|"alertas email"| user
```

## 2. Red y aislamiento

```mermaid
flowchart LR
    subgraph vpc["VPC"]
        igw["Internet Gateway"]
        subgraph pub["Subredes públicas (1 por AZ)"]
            alb2["ALB"]
            nat["NAT Gateway(s)"]
        end
        subgraph appsub["Subredes de aplicación (1 por AZ)"]
            tasks["ECS Fargate<br/>api · worker · web"]
        end
        subgraph datasub["Subredes de datos (aisladas, sin IGW/NAT)"]
            rds2[("RDS")]
            redis2[("ElastiCache")]
        end
    end
    internet["Internet"] --> igw --> alb2 --> tasks
    tasks --> nat --> igw
    tasks -->|"5432"| rds2
    tasks -->|"6379"| redis2
    tasks -.->|"443 a ECR / Secrets Manager / S3 / CloudWatch"| nat
```

- **3 capas de subredes por AZ**: `public` (ALB + NAT), `app` (Fargate, salida solo
  vía NAT para ECR/Secrets/S3/CloudWatch) y `data` (RDS y Redis, **sin ruta a
  internet**).
- **Security Groups encadenados, no CIDR abiertos**:
  - `alb-sg`: 80/443 desde `0.0.0.0/0`.
  - `ecs-sg`: 3000 (api), 8000 (worker) y 8080 (web) **solo desde `alb-sg`**, más
    self-ingress para llamadas servicio-a-servicio vía Cloud Map.
  - `rds-sg`: 5432 solo desde `ecs-sg`.
  - `redis-sg`: 6379 solo desde `ecs-sg`.
- **Cloud Map** (`taskflow.local`) da DNS privado `api.taskflow.local` y
  `worker.taskflow.local`, que es cómo el API encuentra al worker (`WORKER_URL`) y
  el worker al API (`API_URL`) sin IPs fijas.
- **ALB**: público, enruta `/api/*` al target group de `api` y el resto (SPA) a
  `web`. El worker **no se expone** al ALB ni tiene puerto público; solo es
  alcanzable dentro de la VPC. Con `enable_https=true` el listener 80 **solo
  redirige** a 443 (la regla `/api/*` en HTTP no se crea, para que el tráfico
  autenticado nunca viaje en claro), el listener 443 usa el certificado ACM y
  Redis se consume con `rediss://` (TLS, acorde al cifrado en tránsito de
  ElastiCache). Route 53 no se gestiona en este stack: el DNS es externo y ACM es
  un ARN provisto por variable.

## 3. Flujo de una request

```mermaid
sequenceDiagram
    autonumber
    participant U as Navegador
    participant ALB as ALB
    participant W as web (Nginx/SPA)
    participant A as api (NestJS)
    participant R as RDS PostgreSQL
    participant RD as Redis Streams
    participant WK as worker (Python)

    U->>ALB: HTTPS GET /
    ALB->>W: forward web-tg :8080
    W-->>U: index.html + bundle React
    U->>ALB: POST /api/v1/auth/login
    ALB->>A: forward api-tg :3000
    A->>R: SELECT usuario + verificación bcrypt
    A-->>U: JWT (Bearer, 1h)
    U->>ALB: POST /api/v1/tasks (Bearer)
    ALB->>A: forward
    A->>R: INSERT task
    A-)RD: XADD taskflow:events task.created (MAXLEN ~10000)
    A-->>U: 201 Task
    RD-)WK: XREADGROUP task.created
    WK->>WK: upsert en hash taskflow:projection
    U->>ALB: POST /api/v1/reports {format: json}
    ALB->>A: forward
    A->>WK: HTTP POST http://worker.taskflow.local:8000/reports
    WK->>RD: HGETALL taskflow:projection
    WK->>WK: métricas + persistencia (S3/local)
    WK-->>A: envelope del reporte
    A-->>U: 200 envelope (503 WORKER_UNAVAILABLE si cae el worker)
```

## 4. Flujo de eventos y reportes (asíncrono)

```mermaid
sequenceDiagram
    autonumber
    participant A as api
    participant RD as Redis Streams (taskflow:events)
    participant WK as worker (grupo "worker")
    participant S3 as S3 (reports/)
    participant N as Canal de notificación

    A->>RD: XADD task.created / task.status_changed / task.completed / task.deleted
    loop consumer loop (XREADGROUP BLOCK)
        RD-->>WK: evento(s)
        WK->>WK: proyecta hash taskflow:projection (idempotente)
        alt type = task.deleted
            WK->>WK: HDEL taskId de la proyección
        else type = task.completed
            WK->>N: notificación (log o webhook)
        end
        WK->>RD: XACK
    end
    Note over WK: Si la proyección está vacía y REPORT_SOURCE=auto,<br/>hace seed con GET /api/v1/internal/tasks/snapshot<br/>(header x-internal-token)
    WK->>S3: PutObject reports/<reportId>.<json|csv>
```

## 5. Servicios AWS y por qué

| Necesidad | Servicio | Por qué (y alternativa descartada) |
| --- | --- | --- |
| Cómputo de los 3 contenedores | **ECS Fargate** | Los servicios ya están containerizados; Fargate evita administrar nodos EC2, parcheo y capacidad. Descartado EKS por costo operativo innecesario para 3 servicios. |
| Entrada pública y enrutamiento | **ALB** | Termina TLS, health checks por target group y ruteo por path `/api/*` sin exponer `web` ni el worker directamente. |
| Base de datos | **RDS PostgreSQL 16** | Motor del contrato, backups automáticos, storage autoscaling, cifrado en reposo, Multi-AZ en `prod`, sin acceso público. |
| Cola de eventos | **ElastiCache Redis** | Ya usado localmente (Streams + consumer group). Redis gestionado con cifrado y subred privada. |
| Reportes y artefactos | **S3** | Versionado, cifrado (SSE-S3 o KMS), Block Public Access, lifecycle a 90 días y policy que niega tránsito sin TLS. |
| Imágenes | **ECR** | Scan on push, lifecycle (10 tags / 14 días untagged) y permisos IAM acotados al repositorio. |
| Descubrimiento de servicios | **Cloud Map** | `api.taskflow.local` / `worker.taskflow.local` privado; evita IPs fijas y mantiene el contrato `WORKER_URL`/`API_URL`. |
| Secretos | **Secrets Manager** | Credenciales generadas por Terraform (`random_password`) e inyectadas por ECS en runtime; nunca en imágenes, repo ni tfvars. |
| Observabilidad | **CloudWatch + SNS** | Logs por servicio con retención configurable, métricas de ECS/ALB/RDS/Redis, metric filters de `ERROR`/`Traceback`, alarmas con email y dashboard único. |

## 6. Manejo de secretos

1. **Nada real en el repo.** Solo `env.example` (local) y
   `terraform/terraform.tfvars.example` / `terraform/envs/prod/terraform.tfvars.example`
   con placeholders.
2. **Generación en Terraform.** `random_password` crea la contraseña de la base y la
   contraseña del JWT / token interno (módulo `secret-management`). El módulo
   exporta **solo ARNs**, jamás valores.
3. **Inyección en runtime.** Las task definitions usan `secrets.valueFrom` con las
   claves del JSON del secreto (`database_url`, `jwt_secret`, `internal_token`); el
   agente de ECS las inyecta como variables de entorno. No aparecen en
   `environment`, en la imagen ni en logs.
4. **IAM mínimo para leer secretos.** Solo el *execution role* (`GetSecretValue`
   sobre exactamente 3 ARNs) puede leerlos.
5. **Rotación.** `recovery_window_days` = 0 en `dev` y 30 en `prod`. La rotación
   productiva (rotar clave sin invalidar sesiones activas: aceptar JWT anterior
   durante la ventana, rotar password de RDS con `master_user_secret`) queda como
   tarea operativa documentada en `terraform/README.md`.
6. **Estado remoto.** `backend.tf.example` define backend S3 (cifrado con KMS +
   DynamoDB lock). El estado contiene secretos generados: bucket privado, IAM
   restringido y logs de CI protegidos. El bootstrap de ese bucket/KMS/tabla se hace
   una sola vez fuera de este stack.

## 7. IAM de mínimo privilegio

| Rol | Permisos | Para qué |
| --- | --- | --- |
| **ECS execution** (`taskflow-<env>-ecs-execution`) | `ecr:GetAuthorizationToken` (única acción account-wide posible, aislada), pull (`BatchCheckLayerAvailability`, `BatchGetImage`, `GetDownloadUrlForLayer`) sobre los 3 repositorios, `logs:CreateLogStream`/`PutLogEvents` sobre los 3 log groups y `secretsmanager:GetSecretValue` sobre los 3 ARNs | Pull de imagen, logs a CloudWatch e inyección de secretos. No se usa la política administrada `AmazonECSTaskExecutionRolePolicy` para no ampliar permisos. |
| **API task** (`taskflow-<env>-api-task`) | `s3:GetObject` en `reports/*` + `s3:ListBucket` con prefijo `reports/*` | Leer reportes generados. Sin secretos (los inyecta el agente de ECS). |
| **Worker task** (`taskflow-<env>-worker-task`) | `s3:GetObject/PutObject/DeleteObject` en `reports/*` + `s3:ListBucket` prefijo `reports/*` | Persistir y rotar reportes. |
| **Web task** | Sin *task role* | Nginx/SPA no llama APIs de AWS. |

No hay usuarios IAM con access keys de larga vida. El pipeline de deploy y los
operadores usan roles asumibles (OIDC/SSO) documentados fuera del repo.

## 8. Observabilidad

- **Logs**: `/ecs/taskflow-<env>/{api,worker,web}` con retención `log_retention_days`
  (14 en dev, 90 en prod).
- **Métricas y alarmas** (`modules/observability`):
  - `HTTPCode_Target_5XX_Count` y `TargetResponseTime` p95 por target group (api, web).
  - `CPUUtilization` por servicio ECS (cluster + service).
  - RDS: `CPUUtilization` y `FreeStorageSpace < 5 GiB`.
  - Redis: `CPUUtilization` por nodo.
  - Metric filters `ERROR` (api) y `Traceback` (worker) → alarmas de conteo.
  - Todo notifica a un topic SNS con suscripción email opcional (`alarm_email`).
- **Dashboard** `taskflow-<env>-overview` con widgets de ALB, latencia, CPU ECS,
  RDS y errores de aplicación.

## 9. Alta disponibilidad, escalado y recuperación

- **dev**: 2 AZ, 1 NAT, instancias pequeñas, single-AZ en RDS/Redis, sin deletion
  protection. Barato y desechable.
- **prod**: 3 AZ, 3 NAT, RDS/Redis Multi-AZ, `backup_retention_period = 14`,
  `deletion_protection = true`, snapshot final, SSE-KMS, 2 tareas por servicio.
- **Rollback**: `deployment_circuit_breaker` (enable + rollback) en los 3 servicios
  ECS; el deploy usa tags inmutables (`deploy.sh` publica el SHA de git y hace
  `ecs update-service --wait`).
- **Escalado**: deseado por servicio es parametrizable; el paso natural siguiente es
  Application Auto Scaling por CPU/requests (documentado como mejora).
- **DR**: snapshots RDS + versionado S3 + estado remoto versionado. RTO/RPO reales
  quedan para un runbook productivo.

## 10. Costos aproximados (dev, us-east-1, orden de magnitud)

| Recurso | Estimación mensual |
| --- | --- |
| NAT Gateway (1) | ~USD 35 + tráfico |
| Fargate (3 tareas pequeñas 24×7) | ~USD 45–60 |
| RDS db.t4g.micro (20 GiB) | ~USD 15–20 |
| ElastiCache cache.t4g.micro | ~USD 15 |
| ALB | ~USD 18 |
| S3 + CloudWatch + ECR | ~USD 5–10 |
| **Total dev** | **~USD 130–160 / mes** |

En prod con Multi-AZ y 2 tareas por servicio el costo se multiplica ~2.5–3×. Para
ahorrar en entornos efímeros se puede usar Fargate Spot para el worker y apagar
`dev` fuera de horario.

## 11. Despliegue paso a paso

1. **Bootstrap (una vez):** crear bucket S3 de estado (versionado, KMS, público
   bloqueado), tabla DynamoDB de locks y rol de despliegue con permisos acotados.
2. **Backend remoto:** copiar `terraform/envs/<env>/backend.tf.example` a
   `backend.tf` y completar bucket/key/región/KMS/tabla.
3. **Infraestructura:**
   ```bash
   cd terraform/envs/dev          # o prod
   terraform init
   terraform plan -out=tfplan
   terraform apply tfplan
   ```
   `prod` toma los valores de `terraform.tfvars` (copiado del `.example`).
4. **Imágenes y servicios:** `deploy.sh` hace login a ECR, construye y publica las
   3 imágenes con `docker buildx`, y actualiza los servicios ECS con
   `--wait services-stable`.
5. **Verificación:** `terraform output alb_dns_name`, abrir `http://<alb>/` y
   `/api/v1/health`; revisar el dashboard de CloudWatch.

Sin credenciales AWS, la verificación disponible es local y no destructiva:

```bash
terraform fmt -recursive -check
terraform -chdir=terraform/envs/dev init -backend=false && terraform -chdir=terraform/envs/dev validate
terraform -chdir=terraform/envs/prod init -backend=false && terraform -chdir=terraform/envs/prod validate
```

## 12. Decisiones y trade-offs

- **Fargate vs EC2**: más simple y sin parcheo; a cambio, más caro por hora. Para
  este tamaño el costo operativo manda.
- **Un ALB para web y api**: un solo punto de entrada y TLS; `/api/*` va directo a
  NestJS sin pasar por Nginx, mientras que en Compose el Nginx de `web` proxea
  `/api/` al contenedor `api`.
- **Worker sin ALB**: solo consume Redis y expone FastAPI para el proxy de reportes
  del API dentro de la VPC; superficie pública cero.
- **Proyección en Redis** (hash) en vez de una base analítica: suficiente para
  métricas en tiempo casi real y cero infraestructura extra. Para históricos se
  agregaría Redshift/Athena o S3 + Glue como mejora.
- **Terraform sin módulo `envs` propio repetido**: las envs son composiciones
  delgadas sobre el módulo raíz; evita divergencia entre entornos.
- **Sin secretos en outputs**: Terraform nunca exporta valores de Secrets Manager;
  el estado sigue siendo sensible y por eso se exige backend remoto cifrado y
  bloqueado.

## 13. Qué mejoraría con una semana más (AWS)

- Pipeline CI/CD con OIDC a AWS: `terraform plan` en PR, `apply` aprobado, build y
  `deploy.sh` automático con tags inmutables por SHA.
- Application Auto Scaling por CPU/requests y alarmas de SLO (error budget).
- Rotación automática de secretos (Lambda + `master_user_secret` de RDS) y
  aceptación doble de JWT durante la ventana.
- WAF delante del ALB, rate limiting distribuido y reglas en Route 53.
- Reportes en S3 con athena/Glue y notificaciones reales vía SES/SNS.
- Pruebas de carga (k6) y chaos básico (matar tareas) para validar HA.
