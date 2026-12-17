# NT548 – Bài tập thực hành 02

**Quản lý và triển khai hạ tầng AWS và ứng dụng microservices với Terraform, CloudFormation, GitHub Actions, AWS CodePipeline và Jenkins**

| Phần | Nội dung | Công cụ | Thư mục |
|---|---|---|---|
| 1 (3đ) | VPC, Route Tables, NAT Gateway, EC2, Security Groups (mã nguồn Lab 1) | Terraform, GitHub Actions, Checkov | [`terraform/`](terraform), [`.github/workflows/terraform.yml`](.github/workflows/terraform.yml) |
| 2 (3đ) | Cùng hạ tầng trên, CloudFormation nested stacks (Lab 1) | CloudFormation, CodeBuild (cfn-lint, Taskcat), CodePipeline, CodeCommit | [`cloudformation/`](cloudformation) |
| 3 (4đ) | CI/CD cho ứng dụng microservices | Jenkins, Docker, Kubernetes, SonarQube, Trivy | [`microservices/`](microservices), [`k8s/`](k8s), [`jenkins/`](jenkins), [`Jenkinsfile`](Jenkinsfile) |

---

## Mục lục
1. [Cấu trúc thư mục](#1-cấu-trúc-thư-mục)
2. [Chuẩn bị môi trường](#2-chuẩn-bị-môi-trường)
3. [Phần 1 – Terraform + GitHub Actions + Checkov](#3-phần-1--terraform--github-actions--checkov)
4. [Phần 2 – CloudFormation + CodeBuild + CodePipeline](#4-phần-2--cloudformation--codebuild--codepipeline)
5. [Phần 3 – Jenkins CI/CD cho microservices](#5-phần-3--jenkins-cicd-cho-microservices)
6. [Dọn dẹp tài nguyên](#6-dọn-dẹp-tài-nguyên)

---

## 1. Cấu trúc thư mục

Hạ tầng của Câu 1 và Câu 2 **dùng lại mã nguồn Lab 1 của nhóm** ([NT148_Lab01_Nhom7](https://github.com/ssaw2705/NT148_Lab01_Nhom7)): cùng các module, cùng test case. Lab 2 bổ sung phần CI/CD, kiểm tra bảo mật và một số cấu hình hardening.

```
.
├── .github/workflows/
│   ├── terraform.yml        # [Lab 2] CI/CD Terraform: fmt → validate → test → Checkov → plan → apply
│   └── ci.yml               # [Lab 1] test offline Terraform + CloudFormation
├── terraform/               # [Lab 1] module + test, [Lab 2] backend S3, Flow Logs, IAM, Checkov
│   ├── versions.tf  main.tf  variables.tf  outputs.tf  iam.tf
│   ├── terraform.tfvars.example  .checkov.yaml
│   ├── scripts/bootstrap-backend.sh
│   ├── modules/{vpc,nat_gateway,route_tables,security_groups,ec2}/
│   └── tests/*.tftest.hcl   # unit test từng module (mock provider)
├── cloudformation/          # [Lab 1] nested stacks + test, [Lab 2] CodeBuild/CodePipeline/Taskcat
│   ├── main.yaml  templates/{vpc,nat-gateway,route-tables,security-groups,ec2}.yaml
│   ├── scripts/deploy.sh  destroy.sh   tests/test_templates.py
│   ├── .cfnlintrc  .taskcat.yml
│   └── ci/{buildspec.yml,pipeline.yaml,params-dev.json}
├── tests/test_deployed_infra.py   # [Lab 1] test hạ tầng thật (18 case, dùng cho cả 2 công cụ)
├── microservices/           # [Câu 3] user-service (Node), product-service (Python), frontend (Nginx)
├── k8s/  jenkins/  Jenkinsfile  sonar-project.properties
└── docs/BaoCao_Lab02_NT548.docx
```

### Kiến trúc hạ tầng (giống Lab 1)

```
                         Internet
                            │
                    ┌───────┴────────┐
                    │ Internet GW    │
                    └───────┬────────┘
 VPC 10.0.0.0/16            │
 ┌──────────────────────────┼──────────────────────────────────┐
 │ Public Subnet 10.0.1.0/24│  (Public RT: 0.0.0.0/0 → IGW)    │
 │   ┌──────────────┐   ┌───┴─────────┐                        │
 │   │ Public EC2   │   │ NAT Gateway │ (Elastic IP)           │
 │   │ SG: SSH 22   │   └───┬─────────┘                        │
 │   │ từ IP/32     │       │                                  │
 │   └──────┬───────┘       │                                  │
 │          │ SSH           │                                  │
 │ Private Subnet 10.0.2.0/24 (Private RT: 0.0.0.0/0 → NAT)    │
 │   ┌──────▼───────┐                                          │
 │   │ Private EC2  │  SG: chỉ nhận SSH/ICMP từ Public EC2 SG  │
 │   └──────────────┘                                          │
 │ Default Security Group: chỉ cho phép traffic nội bộ trong SG│
 │ [Lab 2] VPC Flow Logs → CloudWatch Logs (mã hoá KMS)        │
 └─────────────────────────────────────────────────────────────┘
```

---

## 2. Chuẩn bị môi trường

| Công cụ | Phiên bản gợi ý | Dùng cho |
|---|---|---|
| AWS account + AWS CLI v2 | 2.x | Câu 1, 2 |
| Terraform | ≥ 1.7 (đã test 1.9.8) | Câu 1 |
| Python 3.12 + `pip install -r tests/requirements.txt checkov taskcat` | | Câu 1, 2 |
| Docker + Docker Compose v2 | 24+ | Câu 3 |
| Minikube (hoặc kind / Docker Desktop K8s) + kubectl | 1.30+ | Câu 3 |
| Node.js 22 | | chạy test local Câu 3 |

```bash
aws configure            # region ap-southeast-1
```

```bash
ssh-keygen -t ed25519 -f ~/.ssh/nt548-lab2 -N ""
```

---

## 3. Phần 1 – Terraform + GitHub Actions + Checkov

### 3.1. Mã nguồn (dùng lại Lab 1)

| Module | Tài nguyên | Bổ sung ở Lab 2 |
|---|---|---|
| `vpc` | VPC, Public/Private Subnet, IGW, Default SG (chỉ cho phép traffic nội bộ) | VPC Flow Logs → CloudWatch Logs mã hoá KMS, lưu 365 ngày |
| `nat_gateway` | Elastic IP + NAT Gateway trong Public Subnet | |
| `route_tables` | Public RT → IGW, Private RT → NAT, association | |
| `security_groups` | Public SG: SSH 22 từ 1 IP `/32`; Private SG: SSH + ICMP từ Public SG | |
| `ec2` | 1 module dùng 2 lần (Public/Private), AMI Amazon Linux 2023 từ SSM, IMDSv2, EBS mã hoá | Detailed monitoring, EBS optimized, IAM instance profile (SSM) |
| root | Key pair, ghép module | Backend S3 + DynamoDB, `public_key` truyền qua biến (cho CI), IAM role EC2 (`iam.tf`) |

### 3.2. Chạy trên máy

```bash
./terraform/scripts/bootstrap-backend.sh nt548-tfstate-<mssv> ap-southeast-1
```

```bash
cd terraform && cp terraform.tfvars.example terraform.tfvars   # sửa allowed_ssh_cidr = "<IP của bạn>/32"
```

```bash
terraform init -backend=false && terraform fmt -check -recursive && terraform validate && terraform test
```

```bash
checkov -d . --config-file .checkov.yaml
```

```bash
terraform init -reconfigure \
  -backend-config="bucket=nt548-tfstate-<mssv>" \
  -backend-config="key=nt548-lab2/terraform.tfstate" \
  -backend-config="region=ap-southeast-1" \
  -backend-config="dynamodb_table=nt548-terraform-locks"
```

```bash
terraform plan -out tfplan && terraform apply tfplan && terraform output
```

### 3.3. Tự động hoá bằng GitHub Actions

Workflow [`.github/workflows/terraform.yml`](.github/workflows/terraform.yml):

1. **Format & Validate**: `terraform fmt -check`, `validate`, **`terraform test`** (17 unit test của Lab 1, mock provider).
2. **Checkov security scan**: `bridgecrewio/checkov-action`, xuất CLI + SARIF lên tab *Security → Code scanning*, **fail** nếu có check không đạt.
3. **Terraform Plan**: init backend S3, `terraform plan`, comment plan vào Pull Request, lưu plan làm artifact.
4. **Terraform Apply/Destroy**: khi push lên `main` hoặc chạy tay (`workflow_dispatch`: `plan`/`apply`/`destroy`), qua environment `production` (có thể bật *Required reviewers*).

**Secrets/Variables** (Settings → Secrets and variables → Actions):

| Loại | Tên | Giá trị |
|---|---|---|
| Secret | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Access key IAM |
| Secret | `AWS_SESSION_TOKEN` | (chỉ cần với credential tạm / AWS Academy) |
| Secret | `TF_STATE_BUCKET` | Bucket tạo ở bước bootstrap |
| Secret | `ALLOWED_SSH_CIDR` | VD `203.0.113.10/32` |
| Secret | `EC2_PUBLIC_KEY` | Nội dung `~/.ssh/nt548-lab2.pub` |
| Variable | `AWS_REGION` | `ap-southeast-1` (mặc định) |
| Variable | `TF_LOCK_TABLE` | `nt548-terraform-locks` (mặc định) |

Tạo thêm environment `production` (Settings → Environments).

### 3.4. Checkov

Kết quả local: **78 passed, 0 failed, 8 skipped**. Mỗi check bỏ qua đều có ghi chú `#checkov:skip` kèm lý do ngay trong mã:

| Check | Lý do |
|---|---|
| CKV_AWS_88 | Public EC2 (bastion) cần Public IP theo yêu cầu bài lab |
| CKV_AWS_130 | Thiết kế Lab 1: Public Subnet tự gán Public IP |
| CKV2_AWS_12 | Thiết kế Lab 1: Default SG chỉ cho phép traffic nội bộ, không mở CIDR nào |
| CKV2_AWS_5 (×2) | SG được gắn vào EC2 ở module khác, Checkov không theo dõi qua module |
| CKV_AWS_277 | Rule ICMP chỉ từ Public SG (referenced SG), không mở 0.0.0.0/0 |
| CKV_AWS_394 | Chỉ lấy AZ đầu tiên |
| CKV_AWS_382 (config) | Egress ra Internet để EC2 cập nhật gói |

### 3.5. Kiểm tra kết quả

```bash
cd .. && IAC_TOOL=terraform AWS_REGION=ap-southeast-1 SSH_KEY_PATH=~/.ssh/nt548-lab2 pytest -v tests/test_deployed_infra.py
```

Bộ test của Lab 1 (18 case) kiểm tra VPC, NAT, Route Table, SG, EC2 trên AWS thật, SSH vào Public EC2, SSH qua bastion vào Private EC2, và Private EC2 ra Internet đúng bằng Elastic IP của NAT.

---

## 4. Phần 2 – CloudFormation + CodeBuild + CodePipeline

### 4.1. Thành phần

- **Template (Lab 1)**: `main.yaml` ghép 5 nested stack trong `templates/`, unit test `tests/test_templates.py` (20 test).
- **`ci/buildspec.yml`** (CodeBuild):
  1. `cfn-lint` cho toàn bộ template và `ci/pipeline.yaml`,
  2. `pytest cloudformation/tests` (xuất JUnit vào CodeBuild Reports),
  3. `aws cloudformation package`: đẩy template con lên S3 artifact bucket, tạo `build/packaged.yaml`,
  4. `aws cloudformation validate-template`,
  5. `taskcat test run`: deploy thử `packaged.yaml` ở `ap-southeast-1`, kiểm tra `CREATE_COMPLETE` rồi tự xoá.
- **`ci/pipeline.yaml`**: CodeCommit repo, S3 artifact bucket, CodeBuild project, IAM roles, CodePipeline **Source → Build → (Approval) → Deploy** (CloudFormation `CREATE_UPDATE` stack `nt548-lab2-cfn` với `packaged.yaml` + `params-dev.json`), EventBridge rule tự kích hoạt khi push.

### 4.2. Kiểm tra local

```bash
cd cloudformation && cfn-lint && cfn-lint ci/pipeline.yaml && cd .. && pytest -v cloudformation/tests
```

### 4.3. Tạo pipeline

Import key pair (dùng cho Taskcat và stack deploy):

```bash
aws ec2 import-key-pair --region ap-southeast-1 --key-name nt548-lab2-key --public-key-material fileb://~/.ssh/nt548-lab2.pub
```

```bash
aws cloudformation deploy --region ap-southeast-1 \
  --stack-name nt548-lab2-pipeline \
  --template-file cloudformation/ci/pipeline.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides RepositoryName=nt548-lab2 CreateRepository=true BranchName=main RunTaskcat=true
```

> Nếu tài khoản không tạo được CodeCommit repo mới, tạo repo trên console trước rồi dùng `CreateRepository=false`.

Sửa `cloudformation/ci/params-dev.json` (`AllowedSshCidr`, `AvailabilityZone`, `KeyName`), rồi đẩy mã nguồn lên CodeCommit:

```bash
pip install git-remote-codecommit
```

```bash
git remote add codecommit codecommit::ap-southeast-1://nt548-lab2 && git push codecommit HEAD:main
```

Theo dõi pipeline theo URL trong output `PipelineConsoleUrl`; log cfn-lint/pytest/Taskcat ở **CodeBuild → Build history**, kết quả test ở **CodeBuild → Reports**, báo cáo Taskcat trong artifact `BuildOutput/taskcat_outputs/`.

### 4.4. Kiểm tra kết quả

```bash
aws cloudformation describe-stacks --region ap-southeast-1 --stack-name nt548-lab2-cfn --query "Stacks[0].[StackStatus,Outputs]"
```

```bash
IAC_TOOL=cloudformation STACK_NAME=nt548-lab2-cfn AWS_REGION=ap-southeast-1 SSH_KEY_PATH=~/.ssh/nt548-lab2 pytest -v tests/test_deployed_infra.py
```

> Có thể deploy tay không qua pipeline bằng script của Lab 1: `AWS_REGION=ap-southeast-1 KEY_NAME=nt548-lab2-key ./cloudformation/scripts/deploy.sh`.

---

## 5. Phần 3 – Jenkins CI/CD cho microservices

### 5.1. Ứng dụng

| Service | Công nghệ | Cổng | API |
|---|---|---|---|
| `user-service` | Node.js 22, Express, Jest | 3001 | `GET/POST /api/users`, `GET/DELETE /api/users/:id`, `/health` |
| `product-service` | Python 3.12, Flask, Gunicorn, Pytest | 5000 | `GET/POST /api/products`, `GET/DELETE /api/products/:id`, `/health` |
| `frontend` | Nginx (unprivileged) | 8080 | Trang web + reverse proxy `/api/*` |

Chạy thử local:

```bash
cd microservices && docker compose up -d --build
```

```bash
curl http://localhost:8080/api/users && curl http://localhost:8080/api/products
```

### 5.2. Pipeline ([`Jenkinsfile`](Jenkinsfile))

```
Checkout → Unit Test (song song Node/Python, JUnit + coverage)
        → SonarQube Analysis → Quality Gate
        → Trivy FS Scan (dependency, secret, misconfig)
        → Build Docker Images → Trivy Image Scan (fail nếu có CRITICAL)
        → Integration Test on Docker (docker compose)
        → Push Images (Docker Hub)
        → Deploy to Kubernetes (rolling update) → Smoke Test
```

### 5.3. Cài đặt Jenkins + SonarQube

```bash
minikube start --cpus 2 --memory 4096        # cluster Kubernetes local
```

```bash
cd jenkins && docker compose up -d --build   # Jenkins: http://localhost:8081, SonarQube: http://localhost:9000
```

```bash
docker exec jenkins cat /var/jenkins_home/secrets/initialAdminPassword
```

Nếu Jenkins không truy cập được API server của minikube (do chạy trong container), cho container vào cùng mạng: `docker network connect minikube jenkins`, và dùng kubeconfig có `server: https://minikube:8443` (hoặc IP từ `minikube ip`).

**SonarQube**
1. Đăng nhập `admin/admin`, đổi mật khẩu.
2. *My Account → Security* → tạo token.
3. *Administration → Configuration → Webhooks* → thêm `http://jenkins:8080/sonarqube-webhook/` (để Quality Gate báo về Jenkins).

**Jenkins**
1. Hoàn tất setup wizard (plugin đã được cài sẵn qua `plugins.txt`).
2. *Manage Jenkins → Credentials* thêm:
   - `sonarqube-token` – Secret text (token SonarQube)
   - `dockerhub-creds` – Username/password Docker Hub (password = access token)
   - `kubeconfig` – Secret file (file kubeconfig, ví dụ `minikube kubectl -- config view --flatten > kubeconfig`)
3. *Manage Jenkins → System → SonarQube servers*: Name `SonarQube`, URL `http://sonarqube:9000`, token `sonarqube-token`.
4. *New Item → Pipeline* (hoặc *Multibranch Pipeline*), SCM: Git, URL repo GitHub này, Script Path: `Jenkinsfile`.
5. (Tuỳ chọn) Bật GitHub webhook `http://<jenkins-host>/github-webhook/` để build tự động khi push.
6. *Build with Parameters*: nhập `DOCKER_REGISTRY` = username Docker Hub.

### 5.4. Kiểm tra kết quả

- Jenkins: Stage View tất cả stage xanh, tab *Tests* có kết quả JUnit, artifact `trivy-*.txt`.
- SonarQube: project `nt548-lab02-microservices` có Quality Gate **Passed**, coverage được hiển thị.
- Docker Hub: image `user-service`, `product-service`, `frontend` với tag `<build>-<commit>`.
- Kubernetes:

```bash
kubectl -n nt548 get deploy,pods,svc
```

```bash
minikube service frontend -n nt548 --url
```

Mở URL trả về để xem trang web hiển thị danh sách users và products.

Chạy unit test local:

```bash
cd microservices/user-service && npm ci && npm test
```

```bash
cd microservices/product-service && pip install -r requirements-dev.txt && pytest --cov=app
```

---

## 6. Dọn dẹp tài nguyên

NAT Gateway và EC2 tính phí theo giờ, xoá sau khi chụp kết quả:

```bash
cd terraform && terraform destroy      # hoặc chạy workflow với action = destroy
```

```bash
aws cloudformation delete-stack --region ap-southeast-1 --stack-name nt548-lab2-cfn
```

```bash
aws s3 rm s3://<ArtifactBucketName> --recursive && aws cloudformation delete-stack --region ap-southeast-1 --stack-name nt548-lab2-pipeline
```

```bash
kubectl delete namespace nt548 && minikube stop
```

```bash
cd jenkins && docker compose down -v
```
