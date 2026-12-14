#!/usr/bin/env bash
set -euo pipefail

IMAGE_TAG="${1:?Usage: ./deploy.sh <commit-sha>}"
ACTIVE_SLOT_FILE=".active_slot"

if [ -f "$ACTIVE_SLOT_FILE" ]; then
  CURRENT_SLOT=$(cat "$ACTIVE_SLOT_FILE")
else
  CURRENT_SLOT="blue"
fi

if [ "$CURRENT_SLOT" = "blue" ]; then
  TARGET_SLOT="green"
else
  TARGET_SLOT="blue"
fi

echo "Current slot: $CURRENT_SLOT -> Deploying to target slot: $TARGET_SLOT (tag: $IMAGE_TAG)"

export IMAGE_TAG
docker compose --profile "$TARGET_SLOT" pull
docker compose --profile "$TARGET_SLOT" up -d

echo "Waiting for backend-$TARGET_SLOT readiness..."
READY=0
for i in $(seq 1 30); do
  if docker compose exec -T "backend-$TARGET_SLOT" wget -qO- http://localhost:3000/health | grep -q '"status":"ok"'; then
    READY=1
    break
  fi
  sleep 2
done

if [ "$READY" -ne 1 ]; then
  echo "Readiness check failed for $TARGET_SLOT. Keeping $CURRENT_SLOT active."
  docker compose --profile "$TARGET_SLOT" stop
  exit 1
fi

echo "Backend $TARGET_SLOT is healthy. Switching Caddy traffic..."
cat > upstream.caddy <<EOF
handle /api/* {
  uri strip_prefix /api
  reverse_proxy backend-${TARGET_SLOT}:3000
}

handle /version {
  reverse_proxy backend-${TARGET_SLOT}:3000
}

handle /health {
  reverse_proxy backend-${TARGET_SLOT}:3000
}

handle {
  reverse_proxy frontend-${TARGET_SLOT}:80
}
EOF

docker compose exec -T caddy caddy reload --config /etc/caddy/Caddyfile

echo "$TARGET_SLOT" > "$ACTIVE_SLOT_FILE"
echo "Traffic switched to $TARGET_SLOT. Stopping old slot $CURRENT_SLOT..."
docker compose --profile "$CURRENT_SLOT" stop

echo "Deployment of $IMAGE_TAG to $TARGET_SLOT completed successfully."
