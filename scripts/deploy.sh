#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
test -f .env || { echo 'Configure .env before deploying.' >&2; exit 1; }
docker compose config --quiet
DATA_DIR=$(docker compose config --environment | sed -n 's/^DATA_DIR=//p')
DATA_DIR=${DATA_DIR:-/srv/packpanel}
mkdir -p "$DATA_DIR/storage/objects" "$DATA_DIR/storage/uploads" "$DATA_DIR/storage/endpoints" "$DATA_DIR/backups" "$DATA_DIR/launcher-updates"
chmod 750 "$DATA_DIR/storage/objects" "$DATA_DIR/storage/uploads"
chmod 755 "$DATA_DIR/storage/endpoints"
chmod 700 "$DATA_DIR/backups"
PACKPANEL_BUILD_REVISION=$(
  {
    find packages/launcher/src packages/engine/src packages/protocol/src -type f -print0
    printf '%s\0' package-lock.json packages/launcher/package.json packages/engine/package.json packages/protocol/package.json backend/src/build/desktop-package.ts backend/src/build/artwork.ts backend/src/build/windows-installer.ts scripts/copy-launcher-renderer.cjs
  } | LC_ALL=C sort -z | xargs -0 sha1sum | sha1sum | cut -d ' ' -f 1
)
export PACKPANEL_BUILD_REVISION
install -d -m 700 .packpanel-signing
if [ ! -s .packpanel-signing/launcher.pem ]; then
  test ! -e "$DATA_DIR/launcher-updates/windows-x64.json" || { echo 'Restore the launcher signing key before deploying.' >&2; exit 1; }
  (umask 077; openssl genpkey -algorithm ED25519 -out .packpanel-signing/launcher.pem)
fi
chmod 600 .packpanel-signing/launcher.pem
docker compose build
# Before anything stops: without room for the backup, the current version keeps running.
if docker compose ps --status running --services | grep -qx api; then
  bash scripts/backup.sh
fi
# Packing the Windows launcher needs the memory of the worker on a 2 GB machine. Killed halfway, it leaves its lock behind.
docker compose stop worker
if ! docker compose run --rm --no-deps worker node dist/build/runtime-release.js; then
  docker compose start worker
  echo 'The Windows launcher could not be prepared. If nothing else prepares one, remove launcher-updates/.publish-lock and deploy again.' >&2
  exit 1
fi
docker compose stop api worker
docker compose up -d --wait postgres
docker compose run --rm --no-deps api node dist/db/migrate.js
find "$DATA_DIR/storage/endpoints" -mindepth 1 -maxdepth 1 -type d -exec chmod 755 {} +
find "$DATA_DIR/storage/endpoints" -path '*/releases' -type d -exec chmod 755 {} +
find "$DATA_DIR/storage/endpoints" -path '*/releases/*' -type d -exec chmod 755 {} +
find "$DATA_DIR/storage/endpoints" -path '*/releases/*' -type f -exec chmod 644 {} +
docker compose up -d --no-build
# nginx keeps the address the API had before it was recreated, and the settings files it had when it started.
docker compose restart nginx
ADMIN=$(docker compose port nginx 8080 | head -n 1); ADMIN_PORT=${ADMIN##*:}
FILES_PORT=$(docker compose port nginx 8081 | head -n 1); FILES_PORT=${FILES_PORT##*:}
# The ports may be published on a single address of the machine.
HOST=${ADMIN%:*}; [ "$HOST" != 0.0.0.0 ] && [ "$HOST" != '[::]' ] || HOST=127.0.0.1
for attempt in $(seq 1 30); do
  if curl --fail --silent "http://$HOST:$ADMIN_PORT/api/health" >/dev/null; then break; fi
  sleep 1
done
bash scripts/smoke-test.sh "$HOST" "$ADMIN_PORT" "$FILES_PORT"
docker compose run --rm --no-deps worker node dist/build/runtime-release.js --activate
curl --fail --silent --show-error "http://$HOST:$FILES_PORT/launcher-updates/windows-x64.json" >/dev/null
echo "Deployment verified. Admin: http://$HOST:$ADMIN_PORT/"
