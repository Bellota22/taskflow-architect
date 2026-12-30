variable "repositories" {
  description = "ECR repositories keyed by logical service name."
  type        = map(string)
  default = {
    api    = "taskflow-api"
    worker = "taskflow-worker"
    web    = "taskflow-web"
  }
}
