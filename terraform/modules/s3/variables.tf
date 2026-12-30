variable "bucket_prefix" {
  description = "Globally unique prefix for the reports bucket; a random suffix is added."
  type        = string
}

variable "sse_algorithm" {
  description = "Server-side encryption algorithm (AES256 or aws:kms)."
  type        = string
  default     = "AES256"
}
