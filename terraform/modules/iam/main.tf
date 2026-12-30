data "aws_partition" "current" {}

locals {
  ecs_tasks_trust = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect    = "Allow"
        Principal = { Service = "ecs-tasks.amazonaws.com" }
        Action    = "sts:AssumeRole"
      }
    ]
  })

  secret_arns = [
    var.db_credentials_secret_arn,
    var.jwt_secret_arn,
    var.internal_token_secret_arn,
  ]
}

# Execution role used by the ECS agent to pull images, write logs and inject secrets.
resource "aws_iam_role" "execution" {
  name               = "${var.name_prefix}-ecs-execution"
  assume_role_policy = local.ecs_tasks_trust
}

resource "aws_iam_role_policy_attachment" "execution_managed" {
  role       = aws_iam_role.execution.name
  policy_arn = "arn:${data.aws_partition.current.partition}:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy"
}

# Least privilege: the execution role can read only the three TaskFlow secrets.
resource "aws_iam_role_policy" "execution_secrets" {
  name = "${var.name_prefix}-ecs-execution-secrets"
  role = aws_iam_role.execution.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ReadTaskFlowSecrets"
        Effect   = "Allow"
        Action   = ["secretsmanager:GetSecretValue"]
        Resource = local.secret_arns
      }
    ]
  })
}

# API task role: the API only reads the generated reports it proxies.
resource "aws_iam_role" "api_task" {
  name               = "${var.name_prefix}-api-task"
  assume_role_policy = local.ecs_tasks_trust
}

resource "aws_iam_role_policy" "api_reports_read" {
  name = "${var.name_prefix}-api-reports-read"
  role = aws_iam_role.api_task.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ListReports"
        Effect   = "Allow"
        Action   = ["s3:ListBucket"]
        Resource = var.reports_bucket_arn
        Condition = {
          StringLike = { "s3:prefix" = ["reports/*"] }
        }
      },
      {
        Sid      = "ReadReports"
        Effect   = "Allow"
        Action   = ["s3:GetObject"]
        Resource = "${var.reports_bucket_arn}/reports/*"
      }
    ]
  })
}

# Worker task role: the worker writes report artifacts and reads the latest ones.
resource "aws_iam_role" "worker_task" {
  name               = "${var.name_prefix}-worker-task"
  assume_role_policy = local.ecs_tasks_trust
}

resource "aws_iam_role_policy" "worker_reports" {
  name = "${var.name_prefix}-worker-reports"
  role = aws_iam_role.worker_task.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid      = "ListReports"
        Effect   = "Allow"
        Action   = ["s3:ListBucket"]
        Resource = var.reports_bucket_arn
        Condition = {
          StringLike = { "s3:prefix" = ["reports/*"] }
        }
      },
      {
        Sid      = "ReadWriteReports"
        Effect   = "Allow"
        Action   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
        Resource = "${var.reports_bucket_arn}/reports/*"
      }
    ]
  })
}
