output "bucket_arn" {
  description = "ARN of the reports bucket."
  value       = aws_s3_bucket.reports.arn
}

output "bucket_name" {
  description = "Name of the reports bucket."
  value       = aws_s3_bucket.reports.bucket
}

output "bucket_id" {
  description = "ID of the reports bucket."
  value       = aws_s3_bucket.reports.id
}
