# ARNs are references, not secret material. Secret values never leave this module.
output "db_credentials_secret_arn" {
  value = aws_secretsmanager_secret.db_credentials.arn
}

output "jwt_secret_arn" {
  value = aws_secretsmanager_secret.jwt.arn
}

output "internal_token_secret_arn" {
  value = aws_secretsmanager_secret.internal_token.arn
}
