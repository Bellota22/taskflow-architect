locals {
  name_prefix = "${var.project}-${var.environment}"
}

module "network" {
  source = "./modules/network"

  name_prefix       = local.name_prefix
  vpc_cidr          = var.vpc_cidr
  az_count          = var.az_count
  nat_gateway_count = var.nat_gateway_count
}

module "ecr" {
  source = "./modules/ecr"
}

# The composition owns this value so the secrets module never has to export it.
resource "random_password" "db" {
  length  = 32
  special = false
}

module "rds" {
  source = "./modules/rds"

  name_prefix             = local.name_prefix
  subnet_ids              = module.network.data_subnet_ids
  security_group_id       = module.network.rds_security_group_id
  instance_class          = var.db_instance_class
  allocated_storage       = var.db_allocated_storage
  max_allocated_storage   = var.db_max_allocated_storage
  password                = random_password.db.result
  multi_az                = var.multi_az
  deletion_protection     = var.deletion_protection
  skip_final_snapshot     = var.skip_final_snapshot
  backup_retention_period = var.backup_retention_period
}

module "elasticache" {
  source = "./modules/elasticache"

  name_prefix        = local.name_prefix
  subnet_ids         = module.network.data_subnet_ids
  security_group_id  = module.network.redis_security_group_id
  node_type          = var.redis_node_type
  num_cache_clusters = var.redis_num_cache_clusters
  multi_az           = var.multi_az
}

module "s3" {
  source = "./modules/s3"

  bucket_prefix = var.reports_bucket_name
  sse_algorithm = var.s3_sse_algorithm
}

module "secret_management" {
  source = "./modules/secret-management"

  project              = var.project
  environment          = var.environment
  db_username          = "taskflow"
  db_password          = random_password.db.result
  db_host              = module.rds.address
  db_name              = "taskflow"
  recovery_window_days = var.recovery_window_days
}

module "iam" {
  source = "./modules/iam"

  name_prefix               = local.name_prefix
  region                    = var.region
  ecr_repository_arns       = values(module.ecr.repository_arns)
  db_credentials_secret_arn = module.secret_management.db_credentials_secret_arn
  jwt_secret_arn            = module.secret_management.jwt_secret_arn
  internal_token_secret_arn = module.secret_management.internal_token_secret_arn
  reports_bucket_arn        = module.s3.bucket_arn
}

module "ecs" {
  source = "./modules/ecs"

  name_prefix                  = local.name_prefix
  region                       = var.region
  vpc_id                       = module.network.vpc_id
  public_subnet_ids            = module.network.public_subnet_ids
  app_subnet_ids               = module.network.app_subnet_ids
  alb_security_group_id        = module.network.alb_security_group_id
  ecs_security_group_id        = module.network.ecs_security_group_id
  api_repository_url           = module.ecr.repository_urls["api"]
  worker_repository_url        = module.ecr.repository_urls["worker"]
  web_repository_url           = module.ecr.repository_urls["web"]
  image_tag                    = var.image_tag
  execution_role_arn           = module.iam.execution_role_arn
  api_task_role_arn            = module.iam.api_task_role_arn
  worker_task_role_arn         = module.iam.worker_task_role_arn
  db_credentials_secret_arn    = module.secret_management.db_credentials_secret_arn
  jwt_secret_arn               = module.secret_management.jwt_secret_arn
  internal_token_secret_arn    = module.secret_management.internal_token_secret_arn
  redis_endpoint               = module.elasticache.primary_endpoint_address
  reports_bucket_name          = module.s3.bucket_name
  api_discovery_service_arn    = module.network.api_discovery_service_arn
  worker_discovery_service_arn = module.network.worker_discovery_service_arn
  api_desired_count            = var.api_desired_count
  worker_desired_count         = var.worker_desired_count
  web_desired_count            = var.web_desired_count
  api_cpu                      = var.api_cpu
  api_memory                   = var.api_memory
  worker_cpu                   = var.worker_cpu
  worker_memory                = var.worker_memory
  web_cpu                      = var.web_cpu
  web_memory                   = var.web_memory
  log_retention_days           = var.log_retention_days
  enable_https                 = var.enable_https
  acm_certificate_arn          = var.acm_certificate_arn
}

module "observability" {
  source = "./modules/observability"

  name_prefix               = local.name_prefix
  region                    = var.region
  cluster_name              = module.ecs.cluster_name
  service_names             = module.ecs.service_names
  alb_arn_suffix            = module.ecs.alb_arn_suffix
  target_group_arn_suffixes = module.ecs.target_group_arn_suffixes
  db_instance_id            = module.rds.instance_id
  redis_cluster_ids         = module.elasticache.cache_cluster_ids
  alarm_email               = var.alarm_email
}
