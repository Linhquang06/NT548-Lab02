FROM nginxinc/nginx-unprivileged:stable-alpine
# Cập nhật các gói Alpine đã có bản vá (giảm lỗ hổng Trivy)
USER root
RUN apk upgrade --no-cache
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html /usr/share/nginx/html/index.html
EXPOSE 8080
# Image unprivileged đã chạy bằng user nginx (uid 101); khai báo rõ để Trivy/Checkov không báo DS-0002
USER 101
