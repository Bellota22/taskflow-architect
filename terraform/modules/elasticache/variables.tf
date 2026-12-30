variable "name_prefix" {
  type = string
}

variable "subnet_ids" {
  type = list(string)
}

variable "security_group_id" {
  type = string
}

variable "node_type" {
  type = string
}

variable "num_cache_clusters" {
  type    = number
  default = 1

  validation {
    condition     = var.num_cache_clusters >= 1 && var.num_cache_clusters <= 6
    error_message = "num_cache_clusters must be between 1 and 6."
  }
}

variable "multi_az" {
  type    = bool
  default = false

  validation {
    condition     = !var.multi_az || var.num_cache_clusters >= 2
    error_message = "ElastiCache Multi-AZ requires at least two cache clusters."
  }
}
