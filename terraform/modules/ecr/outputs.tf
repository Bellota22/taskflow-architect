output "repository_urls" {
  description = "Repository URLs keyed by logical service name."
  value       = { for service, repository in aws_ecr_repository.this : service => repository.repository_url }
}

output "repository_arns" {
  description = "Repository ARNs keyed by logical service name."
  value       = { for service, repository in aws_ecr_repository.this : service => repository.arn }
}
