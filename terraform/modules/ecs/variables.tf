variable "name_prefix" {
  description = "Prefix applied to ECS, ALB and log resources."
  type        = string
}

variable "region" {
  description = "AWS region (used for the CloudWatch log configuration)."
  type        = string
}

variable "vpc_id" {
  description = "VPC where the ALB and services live."
  type        = string
}

variable "public_subnet_ids" {
  description = "Public subnets for the internet-facing ALB."
  type        = list(string)
}

variable "app_subnet_ids" {
  description = "Private application subnets for Fargate tasks."
  type        = list(string)
}

variable "alb_security_group_id" {
  description = "Security group attached to the ALB."
  type        = string
}

variable "ecs_security_group_id" {
  description = "Security group attached to the ECS tasks."
  type        = string
}

variable "api_repository_url" {
  description = "ECR repository URL for the API image."
  type        = string
}

variable "worker_repository_url" {
  description = "ECR repository URL for the worker image."
  type        = string
}

variable "web_repository_url" {
  description = "ECR repository URL for the web image."
  type        = string
}

variable "image_tag" {
  description = "Container image tag deployed to every service."
  type        = string
  default     = "latest"
}

variable "execution_role_arn" {
  description = "ECS task execution role ARN."
  type        = string
}

variable "api_task_role_arn" {
  description = "Task role ARN for the API container."
  type        = string
}

variable "worker_task_role_arn" {
  description = "Task role ARN for the worker container."
  type        = string
}

variable "db_credentials_secret_arn" {
  description = "Secrets Manager ARN with the database credentials JSON."
  type        = string
}

variable "jwt_secret_arn" {
  description = "Secrets Manager ARN with the JWT signing secret JSON."
  type        = string
}

variable "internal_token_secret_arn" {
  description = "Secrets Manager ARN with the internal token JSON."
  type        = string
}

variable "redis_endpoint" {
  description = "ElastiCache Redis primary endpoint hostname."
  type        = string
}

variable "reports_bucket_name" {
  description = "S3 bucket that stores report artifacts."
  type        = string
}

variable "api_discovery_service_arn" {
  description = "Cloud Map service ARN for the API."
  type        = string
}

variable "worker_discovery_service_arn" {
  description = "Cloud Map service ARN for the worker."
  type        = string
}

variable "api_desired_count" {
  type    = number
  default = 1
}

variable "worker_desired_count" {
  type    = number
  default = 1
}

variable "web_desired_count" {
  type    = number
  default = 1
}

variable "api_cpu" {
  type    = number
  default = 512
}

variable "api_memory" {
  type    = number
  default = 1024
}

variable "worker_cpu" {
  type    = number
  default = 512
}

variable "worker_memory" {
  type    = number
  default = 1024
}

variable "web_cpu" {
  type    = number
  default = 256
}

variable "web_memory" {
  type    = number
  default = 512
}

variable "log_retention_days" {
  type    = number
  default = 14
}

variable "enable_https" {
  type    = bool
  default = false
}

variable "acm_certificate_arn" {
  type    = string
  default = ""
}
