#!/usr/bin/env bash
# Respaldo diario de Padelea: base de datos (mysqldump) y archivos subidos (logos, flyers, fotos).
# Lo corre el cron del usuario «padel» (ver deploy/README o `crontab -l`). Guarda en ~/backups y
# conserva KEEP_DAYS días; los respaldos manuales (otros nombres) no se tocan.
set -euo pipefail

APP_DIR="${APP_DIR:-/var/www/padelea}"
DEST="${DEST:-$HOME/backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M)"
LOG="$DEST/backup.log"

mkdir -p "$DEST"
chmod 700 "$DEST"
umask 077

env_value() {
    # Lee una variable del .env (sin comillas envolventes).
    local v
    v="$(grep -E "^$1=" "$APP_DIR/.env" | tail -1 | cut -d= -f2-)"
    v="${v%\"}"; v="${v#\"}"; v="${v%\'}"; v="${v#\'}"
    printf '%s' "$v"
}

DB_HOST="$(env_value DB_HOST)"
DB_PORT="$(env_value DB_PORT)"
DB_DATABASE="$(env_value DB_DATABASE)"
DB_USERNAME="$(env_value DB_USERNAME)"
DB_PASSWORD="$(env_value DB_PASSWORD)"

# La clave va en un archivo temporal privado, no en la línea de comandos (no se ve con `ps`).
CNF="$(mktemp)"
trap 'rm -f "$CNF"' EXIT
printf '[client]\nhost=%s\nport=%s\nuser=%s\npassword="%s"\n' "${DB_HOST:-127.0.0.1}" "${DB_PORT:-3306}" "$DB_USERNAME" "$DB_PASSWORD" > "$CNF"

SQL="$DEST/padelea-diario-$STAMP.sql.gz"
FILES="$DEST/padelea-diario-archivos-$STAMP.tgz"

{
    echo "[$(date '+%F %T')] Inicio"
    mysqldump --defaults-extra-file="$CNF" --single-transaction --quick --routines --no-tablespaces "$DB_DATABASE" | gzip -9 > "$SQL.tmp"
    # Un respaldo sin el final de mysqldump está incompleto: se descarta.
    if ! gzip -dc "$SQL.tmp" | tail -1 | grep -q "Dump completed"; then
        rm -f "$SQL.tmp"
        echo "[$(date '+%F %T')] ERROR: el respaldo de la base quedó incompleto"
        exit 1
    fi
    mv "$SQL.tmp" "$SQL"
    tar -czf "$FILES" -C "$APP_DIR/storage/app" public
    find "$DEST" -maxdepth 1 -name 'padelea-diario-*' -mtime +"$KEEP_DAYS" -delete
    echo "[$(date '+%F %T')] OK $(du -h "$SQL" | cut -f1) base, $(du -h "$FILES" | cut -f1) archivos"
} >> "$LOG" 2>&1
