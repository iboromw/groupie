#!/usr/bin/env sh

# Simple shortcuts for building and running the Groupie Tracker container.
set -eu

image_name="groupie-tracker"
container_name="groupie-tracker"

case "${1:-}" in
  build)
    docker build -t "$image_name" .
    ;;
  run)
    docker run --rm --name "$container_name" -p 8080:8080 "$image_name"
    ;;
  start)
    docker build -t "$image_name" .
    docker run --rm --name "$container_name" -p 8080:8080 "$image_name"
    ;;
  *)
    echo "Usage: $0 {build|run|start}" >&2
    exit 1
    ;;
esac
