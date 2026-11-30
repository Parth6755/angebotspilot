# One small Cloud Run service. Secrets live in Secret Manager.
# Terraform writes the secret values to its state file: keep terraform.tfstate private, it is git ignored.
terraform {
  required_version = ">= 1.9"
  required_providers {
    google = { source = "hashicorp/google", version = "~> 7.0" }
  }
}

variable "project" { type = string }
variable "region" {
  type    = string
  default = "europe-west1"
}
variable "image" { type = string }
variable "database_url" {
  type      = string
  sensitive = true
}
variable "llm_api_key" {
  type      = string
  sensitive = true
  default   = ""
}
variable "llm_base_url" {
  type    = string
  default = ""
}
variable "llm_model" {
  type    = string
  default = ""
}

provider "google" {
  project = var.project
  region  = var.region
}

locals {
  secret_names = toset(nonsensitive(var.llm_api_key != "") ? ["database-url", "llm-api-key"] : ["database-url"])
  secret_data  = { "database-url" = var.database_url, "llm-api-key" = var.llm_api_key }
}

resource "google_service_account" "run" { account_id = "angebotspilot-run" }

resource "google_secret_manager_secret" "s" {
  for_each  = local.secret_names
  secret_id = "angebotspilot-${each.key}"
  replication {
    user_managed {
      replicas { location = var.region }
    }
  }
}

resource "google_secret_manager_secret_version" "v" {
  for_each    = local.secret_names
  secret      = google_secret_manager_secret.s[each.key].id
  secret_data = local.secret_data[each.key]
}

resource "google_secret_manager_secret_iam_member" "read" {
  for_each  = local.secret_names
  secret_id = google_secret_manager_secret.s[each.key].id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.run.email}"
}

resource "google_cloud_run_v2_service" "app" {
  name                = "angebotspilot"
  location            = var.region
  deletion_protection = false
  template {
    service_account                  = google_service_account.run.email
    max_instance_request_concurrency = 20
    timeout                          = "120s"
    scaling {
      min_instance_count = 0
      max_instance_count = 1 # hard cost cap, and the rate limit is per instance
    }
    containers {
      image = var.image
      resources {
        limits            = { cpu = "2", memory = "1Gi" }
        cpu_idle          = true
        startup_cpu_boost = true
      }
      startup_probe {
        http_get { path = "/api/health" }
        period_seconds    = 5
        failure_threshold = 24
      }
      env {
        name  = "LLM_BASE_URL"
        value = var.llm_base_url
      }
      env {
        name  = "LLM_MODEL"
        value = var.llm_model
      }
      dynamic "env" {
        for_each = local.secret_names
        content {
          name = env.key == "database-url" ? "DATABASE_URL" : "LLM_API_KEY"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.s[env.key].secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }
  depends_on = [google_secret_manager_secret_iam_member.read, google_secret_manager_secret_version.v]
}

resource "google_cloud_run_v2_service_iam_member" "public" {
  name     = google_cloud_run_v2_service.app.name
  location = var.region
  role     = "roles/run.invoker"
  member   = "allUsers"
}

output "url" { value = google_cloud_run_v2_service.app.uri }
