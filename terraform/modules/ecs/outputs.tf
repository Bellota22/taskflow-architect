output "cluster_name" {
  description = "ECS cluster name."
  value       = aws_ecs_cluster.this.name
}

output "service_names" {
  description = "ECS service names keyed by logical service."
  value = {
    api    = aws_ecs_service.api.name
    worker = aws_ecs_service.worker.name
    web    = aws_ecs_service.web.name
  }
}

output "alb_dns_name" {
  description = "Public DNS name of the application load balancer."
  value       = aws_lb.this.dns_name
}

output "alb_arn_suffix" {
  description = "ALB ARN suffix used as a CloudWatch dimension."
  value       = aws_lb.this.arn_suffix
}

output "target_group_arn_suffixes" {
  description = "Target group ARN suffixes keyed by service."
  value = {
    api    = aws_lb_target_group.api.arn_suffix
    worker = aws_lb_target_group.worker.arn_suffix
    web    = aws_lb_target_group.web.arn_suffix
  }
}
