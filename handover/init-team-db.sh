#!/bin/sh
set -eu
# Runs only on first initialization of this isolated PostgreSQL volume.
psql --username "$POSTGRES_USER" --dbname postgres --set ON_ERROR_STOP=1 \
  --set app_password="$TEAM_APP_PASSWORD" --set migrator_password="$TEAM_MIGRATOR_PASSWORD" <<'SQL'
CREATE ROLE recruitlab_migrator LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD :'migrator_password';
CREATE ROLE recruitlab_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD :'app_password';
CREATE DATABASE recruitlab OWNER recruitlab_migrator TEMPLATE template0;
CREATE DATABASE recruitlab_shadow OWNER recruitlab_migrator TEMPLATE template0;
REVOKE ALL ON DATABASE recruitlab FROM PUBLIC;
GRANT CONNECT ON DATABASE recruitlab TO recruitlab_app;
REVOKE ALL ON DATABASE recruitlab_shadow FROM PUBLIC;
\connect recruitlab
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO recruitlab_migrator;
GRANT USAGE ON SCHEMA public TO recruitlab_app;
ALTER DEFAULT PRIVILEGES FOR ROLE recruitlab_migrator IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO recruitlab_app;
ALTER DEFAULT PRIVILEGES FOR ROLE recruitlab_migrator IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO recruitlab_app;
\connect recruitlab_shadow
REVOKE ALL ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO recruitlab_migrator;
SQL
