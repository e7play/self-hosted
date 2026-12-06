#!/usr/bin/env bash
# Push the locally built e7 images to a registry so a remote host (Dokploy) can pull them.
#   ./push-images.sh ghcr.io/<owner>/e7 <tag>        # e.g. ./push-images.sh ghcr.io/myorg/e7 2026-12-06
# Then set in Dokploy Environment: E7_IMAGE_PREFIX=ghcr.io/<owner>/e7  E7_IMAGE_TAG=<tag>  E7_WEB_IMAGE=ghcr.io/<owner>/e7/web:<tag>
# Login first: docker login ghcr.io
set -euo pipefail
cd "$(dirname "$0")"
PREFIX=${1:?usage: ./push-images.sh <registry/namespace> <tag>}
TAG=${2:?tag}
SERVICES="api events file-server proxy gifbox crond pushd voice-ingress"
for s in $SERVICES; do
  docker tag "e7/$s:local" "$PREFIX/$s:$TAG"
  docker push "$PREFIX/$s:$TAG"
done
docker tag e7/web:local "$PREFIX/web:$TAG"
docker push "$PREFIX/web:$TAG"
echo "done: $PREFIX/<svc>:$TAG and $PREFIX/web:$TAG"
echo "Dokploy Environment → E7_IMAGE_PREFIX=$PREFIX E7_IMAGE_TAG=$TAG E7_WEB_IMAGE=$PREFIX/web:$TAG"
