#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
DATA_DIR=$(docker compose config --environment | sed -n 's/^DATA_DIR=//p')
DATA_DIR=${DATA_DIR:-/srv/packpanel}
BACKUP_DIR=${BACKUP_DIR:-$DATA_DIR/backups}
umask 077
mkdir -p "$BACKUP_DIR"
ITEMS=(storage)
for item in builds public-config.json launcher-updates sftp; do
  if [ -e "$DATA_DIR/$item" ]; then ITEMS+=("$item"); fi
done
# Packs and launchers are already compressed: the backup is about as large as what it holds.
NEEDED=$(du -skc "${ITEMS[@]/#/$DATA_DIR/}" | tail -n 1 | cut -f 1); FREE=$(df -Pk "$BACKUP_DIR" | tail -n 1 | awk '{print $4}')
if [ "$NEEDED" -ge "$FREE" ]; then
  echo "The backup needs $((NEEDED / 1024)) MB in $BACKUP_DIR and $((FREE / 1024)) MB are free. Move older backups elsewhere." >&2
  exit 1
fi
TEMP_DIR=$(mktemp -d)
TARGET_FILE="$BACKUP_DIR/packpanel_backup_$(date -u +%Y%m%d_%H%M%S).tar.gz"
RUNNING_SERVICES=$(docker compose ps --status running --services | grep -E '^(api|worker)$' || true)
finish() {
  # A backup cut short must not be taken for a good one.
  [ -n "${VERIFIED:-}" ] || rm -f -- "$TARGET_FILE"
  rm -rf -- "$TEMP_DIR"
  if [ -n "$RUNNING_SERVICES" ]; then docker compose start $RUNNING_SERVICES >/dev/null; fi
}
trap finish EXIT
docker compose stop api worker >/dev/null
docker compose exec -T postgres sh -c 'pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$TEMP_DIR/database.dump"
cp .env "$TEMP_DIR/environment.env"
git rev-parse HEAD > "$TEMP_DIR/source-commit.txt" 2>/dev/null || printf 'source archive\n' > "$TEMP_DIR/source-commit.txt"
METADATA=(database.dump environment.env source-commit.txt)
if [ -s .packpanel-signing/launcher.pem ]; then
  cp .packpanel-signing/launcher.pem "$TEMP_DIR/launcher-signing.pem"
  METADATA+=(launcher-signing.pem)
fi
tar -czf "$TARGET_FILE" -C "$TEMP_DIR" "${METADATA[@]}" -C "$DATA_DIR" "${ITEMS[@]}"
tar -tzf "$TARGET_FILE" >/dev/null
VERIFIED=1
echo "Backup verified: $TARGET_FILE"
