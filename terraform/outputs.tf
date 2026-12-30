output "alb_dns_name" {
  description = "Public DNS name of the application load balancer."
  value       = module.ecs.alb_dns_name
}

output "ecr_repository_urls" {
  description = "ECR repository URLs keyed by service."
  value       = module.ecr.repository_urls
}

output "rds_endpoint" {
  description = "RDS connection endpoint."
  value       = module.rds.endpoint
  sensitive   = true
}

output "redis_endpoint" {
  description = "ElastiCache Redis primary endpoint."
  value       = module.elasticache.primary_endpoint_address
}

output "reports_bucket" {
  description = "Name of the S3 reports bucket."
  value       = module.s3.bucket_name
}

output "cluster_name" {
  description = "ECS cluster name."
  value       = module.ecs.cluster_name
}

output "cloudwatch_dashboard_url" {
  description = "CloudWatch dashboard URL."
  value       = module.observability.dashboard_url
}
