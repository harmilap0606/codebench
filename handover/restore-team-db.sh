#!/bin/sh
set -eu
# Run ONLY inside the team-db container, on its empty development database.
if [ "${1:-}" != '--confirm-empty-team-database' ]; then
  echo 'Explicit empty-team-database confirmation required.' >&2; exit 1
fi
archive=/tmp/team-handover.dump
[ -s "$archive" ] || { echo 'Trusted handover archive missing.' >&2; exit 1; }
count=$(psql -U postgres -d recruitlab -At --set ON_ERROR_STOP=1 -c "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','S','f')")
[ "$count" = 0 ] || { echo 'Refusing restore: team database is not empty. No reset or overwrite is provided.' >&2; exit 1; }
list=$(mktemp)
trap 'rm -f "$list"' EXIT
# Bootstrap already created the public schema with restricted ownership/grants.
# Skip only its schema CREATE entry; retain all table/data/function/trigger entries.
pg_restore --list "$archive" | awk '!/ SCHEMA - public /' > "$list"
pg_restore --exit-on-error --single-transaction --no-owner --no-acl \
  --use-list "$list" --role recruitlab_migrator -U postgres -d recruitlab "$archive"
psql -U postgres -d recruitlab --set ON_ERROR_STOP=1 <<'SQL'
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO recruitlab_migrator;
GRANT USAGE ON SCHEMA public TO recruitlab_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO recruitlab_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO recruitlab_app;
REVOKE ALL ON TABLE public."_prisma_migrations" FROM recruitlab_app;
REVOKE UPDATE, DELETE ON TABLE public."AuditLog" FROM recruitlab_app;
SQL
rm -f "$archive"
echo 'Trusted development backup restored. Runtime restrictions reapplied. Run migration preflight/status and db-check before starting workers.'
