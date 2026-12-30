variable "name_prefix" {
  description = "Prefix matching the ECS cluster and log groups."
  type        = string
}

variable "region" {
  description = "AWS region for the dashboard URL."
  type        = string
}

variable "cluster_name" {
  description = "ECS cluster name."
  type        = string
}

variable "service_names" {
  description = "ECS service names keyed by logical service."
  type        = map(string)
}

variable "alb_arn_suffix" {
  description = "ALB ARN suffix used as a CloudWatch dimension."
  type        = string
}

variable "target_group_arn_suffixes" {
  description = "Target group ARN suffixes keyed by service."
  type        = map(string)
}

variable "db_instance_id" {
  description = "RDS instance identifier."
  type        = string
}

variable "redis_cluster_ids" {
  description = "ElastiCache cluster ids to monitor."
  type        = list(string)
}

variable "alarm_email" {
  description = "Optional email subscribed to alarm notifications."
  type        = string
  default     = ""
}
