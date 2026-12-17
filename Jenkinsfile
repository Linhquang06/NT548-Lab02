// =====================================================================
// NT548 Lab02 - CI/CD cho ứng dụng microservices
// Build -> Test -> SonarQube -> Trivy -> Docker -> Kubernetes
// =====================================================================
pipeline {
    agent any

    options {
        timestamps()
        buildDiscarder(logRotator(numToKeepStr: '15'))
        timeout(time: 60, unit: 'MINUTES')
        disableConcurrentBuilds()
    }

    parameters {
        string(name: 'DOCKER_REGISTRY', defaultValue: 'your-dockerhub-username',
               description: 'Docker Hub username / registry prefix')
        booleanParam(name: 'DEPLOY_K8S', defaultValue: true, description: 'Deploy lên Kubernetes')
        booleanParam(name: 'FAIL_ON_CRITICAL', defaultValue: true,
                     description: 'Dừng pipeline nếu Trivy phát hiện lỗ hổng CRITICAL trong image')
    }

    environment {
        IMAGE_TAG     = "${env.BUILD_NUMBER}-${env.GIT_COMMIT ? env.GIT_COMMIT.take(7) : 'local'}"
        SERVICES      = 'user-service product-service frontend'
        K8S_NAMESPACE = 'nt548'
        COMPOSE_PROJECT_NAME = "nt548ci${env.BUILD_NUMBER}"
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
                sh 'git log -1 --oneline'
            }
        }

        stage('Unit Test') {
            parallel {
                stage('user-service (Node.js)') {
                    steps {
                        dir('microservices/user-service') {
                            sh 'npm ci && npm test'
                        }
                    }
                    post {
                        always { junit allowEmptyResults: true, testResults: 'microservices/user-service/reports/junit.xml' }
                    }
                }
                stage('product-service (Python)') {
                    steps {
                        dir('microservices/product-service') {
                            sh '''
                                python3 -m venv .venv
                                . .venv/bin/activate
                                pip install -q -r requirements-dev.txt
                                pytest --junitxml=reports/junit.xml --cov=app --cov-report=xml:coverage.xml
                            '''
                        }
                    }
                    post {
                        always { junit allowEmptyResults: true, testResults: 'microservices/product-service/reports/junit.xml' }
                    }
                }
            }
        }

        stage('SonarQube Analysis') {
            steps {
                withSonarQubeEnv('SonarQube') {
                    sh 'sonar-scanner -Dsonar.projectVersion=${IMAGE_TAG}'
                }
            }
        }

        stage('Quality Gate') {
            steps {
                timeout(time: 10, unit: 'MINUTES') {
                    waitForQualityGate abortPipeline: true
                }
            }
        }

        stage('Trivy FS Scan') {
            steps {
                // Quét dependency, secret và cấu hình (Dockerfile, k8s manifest)
                sh '''
                    trivy fs --scanners vuln,secret,misconfig \
                        --severity HIGH,CRITICAL --exit-code 0 \
                        --skip-dirs microservices/product-service/.venv \
                        --format table -o trivy-fs-report.txt .
                '''
            }
            post {
                always { archiveArtifacts artifacts: 'trivy-fs-report.txt', allowEmptyArchive: true }
            }
        }

        stage('Build Docker Images') {
            steps {
                script {
                    env.SERVICES.split(' ').each { svc ->
                        sh "docker build -t ${params.DOCKER_REGISTRY}/${svc}:${IMAGE_TAG} -t ${params.DOCKER_REGISTRY}/${svc}:latest microservices/${svc}"
                    }
                }
            }
        }

        stage('Trivy Image Scan') {
            steps {
                script {
                    def exitCode = params.FAIL_ON_CRITICAL ? 1 : 0
                    env.SERVICES.split(' ').each { svc ->
                        sh """
                            trivy image --severity HIGH,CRITICAL --ignore-unfixed \
                                --format table -o trivy-image-${svc}.txt \
                                ${params.DOCKER_REGISTRY}/${svc}:${IMAGE_TAG}
                            trivy image --severity CRITICAL --ignore-unfixed --exit-code ${exitCode} \
                                ${params.DOCKER_REGISTRY}/${svc}:${IMAGE_TAG}
                        """
                    }
                }
            }
            post {
                always { archiveArtifacts artifacts: 'trivy-image-*.txt', allowEmptyArchive: true }
            }
        }

        stage('Integration Test on Docker') {
            steps {
                dir('microservices') {
                    sh '''
                        export DOCKER_REGISTRY=${DOCKER_REGISTRY} TAG=${IMAGE_TAG}
                        # Bỏ publish port để tránh trùng cổng trên máy chạy Jenkins
                        cat > compose.ci.yml <<EOC
services:
  user-service:    { ports: !reset [] }
  product-service: { ports: !reset [] }
  frontend:        { ports: !reset [] }
EOC
                        docker compose -f docker-compose.yml -f compose.ci.yml up -d --no-build
                        NET="${COMPOSE_PROJECT_NAME}_default"
                        for i in $(seq 1 20); do
                          docker run --rm --network "$NET" curlimages/curl -fs http://frontend:8080/healthz && break
                          sleep 3
                        done
                        docker run --rm --network "$NET" curlimages/curl -fsS http://frontend:8080/api/users
                        docker run --rm --network "$NET" curlimages/curl -fsS http://frontend:8080/api/products
                    '''
                }
            }
            post {
                always {
                    dir('microservices') {
                        sh 'docker compose -f docker-compose.yml -f compose.ci.yml down -v --remove-orphans || true'
                    }
                }
            }
        }

        stage('Push Images') {
            steps {
                withCredentials([usernamePassword(credentialsId: 'dockerhub-creds',
                                                  usernameVariable: 'DOCKER_USER',
                                                  passwordVariable: 'DOCKER_PASS')]) {
                    sh 'echo "$DOCKER_PASS" | docker login -u "$DOCKER_USER" --password-stdin'
                    script {
                        env.SERVICES.split(' ').each { svc ->
                            sh "docker push ${params.DOCKER_REGISTRY}/${svc}:${IMAGE_TAG}"
                            sh "docker push ${params.DOCKER_REGISTRY}/${svc}:latest"
                        }
                    }
                }
            }
        }

        stage('Deploy to Kubernetes') {
            when { expression { return params.DEPLOY_K8S } }
            steps {
                withKubeConfig([credentialsId: 'kubeconfig']) {
                    sh '''
                        mkdir -p k8s-rendered
                        for f in k8s/*.yaml; do
                          sed -e "s#IMAGE_REGISTRY#${DOCKER_REGISTRY}#g" \
                              -e "s#IMAGE_TAG#${IMAGE_TAG}#g" "$f" > "k8s-rendered/$(basename $f)"
                        done
                        kubectl apply -f k8s-rendered/namespace.yaml
                        kubectl apply -f k8s-rendered/
                        for d in user-service product-service frontend; do
                          kubectl -n ${K8S_NAMESPACE} rollout status deployment/$d --timeout=180s
                        done
                        kubectl -n ${K8S_NAMESPACE} get pods,svc -o wide
                    '''
                }
            }
        }

        stage('Smoke Test (K8s)') {
            when { expression { return params.DEPLOY_K8S } }
            steps {
                withKubeConfig([credentialsId: 'kubeconfig']) {
                    sh '''
                        kubectl -n ${K8S_NAMESPACE} exec deploy/frontend -- wget -qO- http://user-service:3001/health
                        kubectl -n ${K8S_NAMESPACE} exec deploy/frontend -- wget -qO- http://product-service:5000/health
                        kubectl -n ${K8S_NAMESPACE} exec deploy/frontend -- wget -qO- http://localhost:8080/api/products
                    '''
                }
            }
        }
    }

    post {
        success {
            echo "Pipeline thành công - phiên bản ${IMAGE_TAG} đã được triển khai."
        }
        failure {
            echo 'Pipeline thất bại - xem log các stage ở trên.'
        }
        always {
            sh 'docker logout || true'
            cleanWs(deleteDirs: true, notFailBuild: true)
        }
    }
}
