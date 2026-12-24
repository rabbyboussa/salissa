#!/usr/bin/env bash
# Sauvegarde PostgreSQL chiffrée (AES-256, PBKDF2). Lancée depuis la racine du dépôt.
#   BACKUP_PASSPHRASE=... ./scripts/backup.sh [dossier-de-sortie]
# Variables : COMPOSE_FILE (défaut compose.yaml), PGUSER (défaut salissa), PGDATABASE (défaut salissa).
set -euo pipefail

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE requis (ne jamais le stocker à côté de la sauvegarde)}"
out_dir="${1:-backups}"
compose=(docker compose -f "${COMPOSE_FILE:-compose.yaml}")
user="${PGUSER:-salissa}"
db="${PGDATABASE:-salissa}"

mkdir -p "$out_dir"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
file="$out_dir/salissa-$stamp.sql.gz.enc"

"${compose[@]}" exec -T postgres pg_dump -U "$user" -d "$db" --no-owner --format=plain \
  | gzip -9 \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass env:BACKUP_PASSPHRASE \
  > "$file"

# Une sauvegarde vide ou tronquée est pire que pas de sauvegarde : on vérifie qu'elle se relit.
openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass env:BACKUP_PASSPHRASE -in "$file" | gzip -t
echo "Sauvegarde créée et vérifiée : $file ($(wc -c < "$file") octets)"
