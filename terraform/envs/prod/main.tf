terraform {
  required_version = ">= 1.6.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.60"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.6"
    }
  }

  # To use the S3 remote backend, copy backend.tf.example to backend.tf in this
  # directory, fill the placeholders and run: terraform init -migrate-state
}

module "taskflow" {
  source = "../../"

  region                   = var.region
  project                  = "taskflow"
  environment              = "prod"
  vpc_cidr                 = "10.30.0.0/16"
  az_count                 = 3
  nat_gateway_count        = 3
  db_instance_class        = "db.r6g.large"
  db_allocated_storage     = 100
  db_max_allocated_storage = 500
  redis_node_type          = "cache.r6g.large"
  redis_num_cache_clusters = 2
  api_desired_count        = 2
  worker_desired_count     = 2
  web_desired_count        = 2
  api_cpu                  = 1024
  api_memory               = 2048
  worker_cpu               = 1024
  worker_memory            = 2048
  web_cpu                  = 512
  web_memory               = 1024
  multi_az                 = true
  enable_https             = var.enable_https
  acm_certificate_arn      = var.acm_certificate_arn
  alarm_email              = var.alarm_email
  reports_bucket_name      = "taskflow-prod-reports"
  recovery_window_days     = 30
  deletion_protection      = true
  skip_final_snapshot      = false
  backup_retention_period  = 14
  s3_sse_algorithm         = "aws:kms"
  log_retention_days       = 90
  image_tag                = var.image_tag
}

output "alb_dns_name" {
  description = "Public ALB DNS name."
  value       = module.taskflow.alb_dns_name
}

output "ecr_repository_urls" {
  description = "ECR repository URLs keyed by service."
  value       = module.taskflow.ecr_repository_urls
}

output "cluster_name" {
  description = "ECS cluster name."
  value       = module.taskflow.cluster_name
}

output "reports_bucket" {
  description = "S3 reports bucket."
  value       = module.taskflow.reports_bucket
}

output "cloudwatch_dashboard_url" {
  description = "CloudWatch dashboard URL."
  value       = module.taskflow.cloudwatch_dashboard_url
}
