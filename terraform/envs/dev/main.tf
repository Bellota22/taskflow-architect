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

  region                   = "us-east-1"
  project                  = "taskflow"
  environment              = "dev"
  vpc_cidr                 = "10.20.0.0/16"
  az_count                 = 2
  nat_gateway_count        = 1
  db_instance_class        = "db.t4g.micro"
  db_allocated_storage     = 20
  redis_node_type          = "cache.t4g.micro"
  redis_num_cache_clusters = 1
  api_desired_count        = 1
  worker_desired_count     = 1
  web_desired_count        = 1
  api_cpu                  = 512
  api_memory               = 1024
  worker_cpu               = 512
  worker_memory            = 1024
  web_cpu                  = 256
  web_memory               = 512
  multi_az                 = false
  enable_https             = false
  acm_certificate_arn      = ""
  alarm_email              = ""
  reports_bucket_name      = "taskflow-dev-reports"
  recovery_window_days     = 0
  deletion_protection      = false
  skip_final_snapshot      = true
  backup_retention_period  = 1
  s3_sse_algorithm         = "AES256"
  log_retention_days       = 14
  image_tag                = "latest"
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
