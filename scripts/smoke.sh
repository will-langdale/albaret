#!/bin/sh
set -eu
image=${1:-albaret:test}
volume=$(docker volume create)
container=
cleanup() {
  if [ -n "$container" ]; then docker rm -f "$container" >/dev/null; fi
  docker volume rm "$volume" >/dev/null
}
trap cleanup EXIT
launch() {
  container=$(docker run -d --read-only -e APP_AUTH_MODE=development -v "$volume:/data" -p 127.0.0.1::8080 "$image")
  url=http://$(docker port "$container" 8080/tcp | head -1)
  curl --retry 6 --retry-connrefused -fsS "$url/healthz"
  curl -fsS "$url/" | grep -q '<title>Albaret'
}
test "$(docker inspect --format '{{.Config.User}}' "$image")" = '10001:10001'
launch
curl -fsS -H 'X-Albaret: 1' -H 'Content-Type: application/json' -d '{"ID":"smoke","Base":0,"Source":"manual","Inserted":"smoke test"}' "$url/api/document"
docker stop "$container" >/dev/null
docker rm "$container" >/dev/null
container=
launch
curl -fsS "$url/api/document" | grep -q 'smoke test'
