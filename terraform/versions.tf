terraform {
  required_version = ">= 1.7.0"

  # Lab 2: state luu tren S3 + khoa bang DynamoDB de GitHub Actions va may ca nhan
  # dung chung. Thong so truyen qua -backend-config (xem README).
  backend "s3" {}

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project   = var.project_name
      ManagedBy = "Terraform"
      Course    = "NT548"
      Owner     = "linh"
    }
  }
}
