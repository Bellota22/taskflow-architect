resource "random_password" "jwt" {
  length  = 64
  special = false
}

resource "random_password" "internal_token" {
  length  = 48
  special = false
}

resource "aws_secretsmanager_secret" "db_credentials" {
  name                    = "${var.project}/${var.environment}/db-credentials"
  description             = "TaskFlow PostgreSQL credentials and connection URL"
  recovery_window_in_days = var.recovery_window_days
}

resource "aws_secretsmanager_secret_version" "db_credentials" {
  secret_id = aws_secretsmanager_secret.db_credentials.id
  secret_string = jsonencode({
    username     = var.db_username
    password     = var.db_password
    database_url = "postgresql://${var.db_username}:${urlencode(var.db_password)}@${var.db_host}:5432/${var.db_name}"
  })
}

resource "aws_secretsmanager_secret" "jwt" {
  name                    = "${var.project}/${var.environment}/jwt-secret"
  description             = "TaskFlow JWT signing secret"
  recovery_window_in_days = var.recovery_window_days
}

resource "aws_secretsmanager_secret_version" "jwt" {
  secret_id = aws_secretsmanager_secret.jwt.id
  secret_string = jsonencode({
    jwt_secret = random_password.jwt.result
  })
}

resource "aws_secretsmanager_secret" "internal_token" {
  name                    = "${var.project}/${var.environment}/internal-token"
  description             = "TaskFlow internal API and worker shared token"
  recovery_window_in_days = var.recovery_window_days
}

resource "aws_secretsmanager_secret_version" "internal_token" {
  secret_id = aws_secretsmanager_secret.internal_token.id
  secret_string = jsonencode({
    internal_token = random_password.internal_token.result
  })
}
