variable "region" {
  description = "AWS region for the production stack."
  type        = string
  default     = "us-east-1"
}

variable "enable_https" {
  description = "Enable HTTPS listener on the ALB (requires acm_certificate_arn)."
  type        = bool
  default     = false
}

variable "acm_certificate_arn" {
  description = "ACM certificate ARN for the ALB HTTPS listener."
  type        = string
  default     = ""
}

variable "alarm_email" {
  description = "Email address subscribed to CloudWatch alarm notifications."
  type        = string
  default     = ""
}

variable "image_tag" {
  description = "Immutable container image tag to deploy (set by CI)."
  type        = string
  default     = "latest"
}
