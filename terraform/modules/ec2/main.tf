resource "aws_instance" "this" {
  ami                         = var.ami_id
  instance_type               = var.instance_type
  subnet_id                   = var.subnet_id
  vpc_security_group_ids      = var.security_group_ids
  key_name                    = var.key_name
  associate_public_ip_address = var.associate_public_ip_address #checkov:skip=CKV_AWS_88:Public EC2 (bastion) can Public IP theo yeu cau bai lab
  iam_instance_profile        = var.iam_instance_profile
  monitoring                  = true # Lab 2 (Checkov CKV_AWS_126): detailed monitoring
  ebs_optimized               = true # Lab 2 (Checkov CKV_AWS_135)

  # Bat buoc IMDSv2 (chong tan cong SSRF lay credentials)
  metadata_options {
    http_endpoint = "enabled"
    http_tokens   = "required"
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = var.root_volume_size
    encrypted   = true
  }

  tags = { Name = var.name }
}
