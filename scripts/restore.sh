#!/usr/bin/env bash
# Restaure une sauvegarde dans une base NEUVE (jamais par-dessus la base de production).
#   BACKUP_PASSPHRASE=... ./scripts/restore.sh backups/salissa-XXXX.sql.gz.enc [nom-de-base-cible]
set -euo pipefail

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE requis}"
file="${1:?Usage: restore.sh <fichier.sql.gz.enc> [base-cible]}"
target="${2:-salissa_restore}"
compose=(docker compose -f "${COMPOSE_FILE:-compose.yaml}")
user="${PGUSER:-salissa}"

if [ "$target" = "${PGDATABASE:-salissa}" ]; then
  echo "Refus : la base cible ne doit pas être la base active. Choisissez un autre nom." >&2
  exit 1
fi

"${compose[@]}" exec -T postgres psql -U "$user" -d postgres -v ON_ERROR_STOP=1 \
  -c "DROP DATABASE IF EXISTS \"$target\"" -c "CREATE DATABASE \"$target\""

openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$file" \
  | gunzip \
  | "${compose[@]}" exec -T postgres psql -U "$user" -d "$target" -v ON_ERROR_STOP=1 -q

echo "Restauration terminée dans la base « $target »."
"${compose[@]}" exec -T postgres psql -U "$user" -d "$target" -Atc \
  "SELECT 'tables: ' || count(*) FROM information_schema.tables WHERE table_schema='public'"
