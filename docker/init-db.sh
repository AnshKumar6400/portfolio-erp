#!/bin/bash
set -e
echo "==> Running ERP migrations..."
for f in $(ls /docker-entrypoint-initdb.d/migrations/*.sql | sort); do
    echo "  Applying: $(basename $f)"
    psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f "$f"
done
echo "==> Seeding local data..."
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -f /docker-entrypoint-initdb.d/seed.sql
echo "==> Done."
