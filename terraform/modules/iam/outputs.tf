output "execution_role_arn" {
  description = "ARN of the ECS task execution role."
  value       = aws_iam_role.execution.arn
}

output "api_task_role_arn" {
  description = "ARN of the API container task role."
  value       = aws_iam_role.api_task.arn
}

output "worker_task_role_arn" {
  description = "ARN of the worker container task role."
  value       = aws_iam_role.worker_task.arn
}
