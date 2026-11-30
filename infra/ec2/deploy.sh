#!/bin/sh
# Pulls a new image tag and restarts Rating Badhao. Run on the server (GitHub Actions calls it through SSM):
#   sudo /opt/ratingbadhao/deploy.sh <image-tag>
set -eu
cd /opt/ratingbadhao
TAG="${1:?usage: deploy.sh <image-tag>}"
. ./deploy.env   # ECR_REGISTRY, AWS_REGION

aws ecr get-login-password --region "$AWS_REGION" | docker login --username AWS --password-stdin "$ECR_REGISTRY" >/dev/null
export ECR_REGISTRY IMAGE_TAG="$TAG"
docker compose pull api web
docker compose up -d --remove-orphans
echo "$TAG" > .current-tag

# Wait for the API (it runs migrations first), then clean up old images.
for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:4100/api/health >/dev/null; then
    docker image prune -af --filter "until=168h" >/dev/null || true
    echo "Rating Badhao $TAG is up"
    exit 0
  fi
  sleep 5
done
echo "API did not become healthy; recent logs:" >&2
docker compose logs --tail 80 api >&2
exit 1
