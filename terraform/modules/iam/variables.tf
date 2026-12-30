variable "name_prefix" {
  description = "Prefix applied to IAM role names."
  type        = string
}

variable "region" {
  description = "AWS region used to scope CloudWatch Logs permissions."
  type        = string
}

variable "ecr_repository_arns" {
  description = "Exact ECR repository ARNs from which the execution role may pull."
  type        = list(string)
}

variable "db_credentials_secret_arn" {
  description = "Secrets Manager ARN holding the Postgres credentials and DATABASE_URL."
  type        = string
}

variable "jwt_secret_arn" {
  description = "Secrets Manager ARN holding the JWT signing secret."
  type        = string
}

variable "internal_token_secret_arn" {
  description = "Secrets Manager ARN holding the API/worker internal token."
  type        = string
}

variable "reports_bucket_arn" {
  description = "ARN of the S3 bucket that stores generated reports."
  type        = string
}
