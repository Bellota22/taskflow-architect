variable "region" {
  description = "AWS region."
  type        = string
  default     = "us-east-1"
}

variable "project" {
  description = "Project name used in resource names."
  type        = string
  default     = "taskflow"
}

variable "environment" {
  description = "Deployment environment."
  type        = string
  default     = "dev"
}

variable "vpc_cidr" {
  description = "CIDR block for the VPC."
  type        = string
  default     = "10.20.0.0/16"
}

variable "az_count" {
  description = "Number of availability zones (2 or 3)."
  type        = number
  default     = 2

  validation {
    condition     = var.az_count >= 2 && var.az_count <= 3
    error_message = "az_count must be 2 or 3."
  }
}

variable "nat_gateway_count" {
  description = "Number of NAT gateways; use one per AZ for high availability."
  type        = number
  default     = 1
}

variable "db_instance_class" {
  description = "RDS instance class."
  type        = string
  default     = "db.t4g.micro"
}

variable "db_allocated_storage" {
  description = "Initial RDS storage in GiB."
  type        = number
  default     = 20
}

variable "db_max_allocated_storage" {
  description = "Maximum RDS autoscaling storage in GiB."
  type        = number
  default     = 100
}

variable "redis_node_type" {
  description = "ElastiCache node type."
  type        = string
  default     = "cache.t4g.micro"
}

variable "redis_num_cache_clusters" {
  description = "Number of Redis cache clusters, including the primary."
  type        = number
  default     = 1
}

variable "api_desired_count" {
  description = "Desired number of API tasks."
  type        = number
  default     = 1
}

variable "worker_desired_count" {
  description = "Desired number of worker tasks."
  type        = number
  default     = 1
}

variable "web_desired_count" {
  description = "Desired number of web tasks."
  type        = number
  default     = 1
}

variable "api_cpu" {
  description = "API task CPU units."
  type        = number
  default     = 512
}

variable "api_memory" {
  description = "API task memory in MiB."
  type        = number
  default     = 1024
}

variable "worker_cpu" {
  description = "Worker task CPU units."
  type        = number
  default     = 512
}

variable "worker_memory" {
  description = "Worker task memory in MiB."
  type        = number
  default     = 1024
}

variable "web_cpu" {
  description = "Web task CPU units."
  type        = number
  default     = 256
}

variable "web_memory" {
  description = "Web task memory in MiB."
  type        = number
  default     = 512
}

variable "multi_az" {
  description = "Enable Multi-AZ for RDS and ElastiCache."
  type        = bool
  default     = false
}

variable "enable_https" {
  description = "Enable the HTTPS listener and redirect HTTP to HTTPS."
  type        = bool
  default     = false
}

variable "acm_certificate_arn" {
  description = "ACM certificate ARN required when HTTPS is enabled."
  type        = string
  default     = ""

  validation {
    condition     = !var.enable_https || length(var.acm_certificate_arn) > 0
    error_message = "acm_certificate_arn is required when enable_https is true."
  }
}

variable "alarm_email" {
  description = "Optional email subscribed to CloudWatch alarm notifications."
  type        = string
  default     = ""
}

variable "reports_bucket_name" {
  description = "Globally unique prefix for the reports bucket; a random suffix is added."
  type        = string
  default     = "taskflow-dev-reports"
}

variable "recovery_window_days" {
  description = "Secrets Manager recovery window; use 0 only for disposable environments."
  type        = number
  default     = 0

  validation {
    condition     = var.recovery_window_days == 0 || (var.recovery_window_days >= 7 && var.recovery_window_days <= 30)
    error_message = "recovery_window_days must be 0 or between 7 and 30."
  }
}

variable "deletion_protection" {
  description = "Protect RDS from deletion."
  type        = bool
  default     = false
}

variable "skip_final_snapshot" {
  description = "Skip the final RDS snapshot; safe only for disposable environments."
  type        = bool
  default     = true
}

variable "backup_retention_period" {
  description = "RDS automated backup retention in days."
  type        = number
  default     = 1
}

variable "s3_sse_algorithm" {
  description = "S3 server-side encryption algorithm."
  type        = string
  default     = "AES256"

  validation {
    condition     = contains(["AES256", "aws:kms"], var.s3_sse_algorithm)
    error_message = "s3_sse_algorithm must be AES256 or aws:kms."
  }
}

variable "log_retention_days" {
  description = "CloudWatch log retention in days."
  type        = number
  default     = 14
}

variable "image_tag" {
  description = "Container image tag deployed to all services; CI should use an immutable tag."
  type        = string
  default     = "latest"
}
