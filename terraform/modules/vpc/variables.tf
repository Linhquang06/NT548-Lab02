variable "name" {
  type = string
}

variable "vpc_cidr" {
  type = string

  validation {
    condition     = can(cidrhost(var.vpc_cidr, 0))
    error_message = "vpc_cidr phai la CIDR hop le."
  }
}

variable "public_subnet_cidr" {
  type = string
}

variable "private_subnet_cidr" {
  type = string
}

variable "availability_zone" {
  type = string
}

variable "flow_log_retention_days" {
  description = "So ngay luu VPC Flow Logs (Lab 2)"
  type        = number
  default     = 365
}
