provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = "TaskFlow"
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}
