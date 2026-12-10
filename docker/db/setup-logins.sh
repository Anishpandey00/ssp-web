#!/bin/sh
# Gives auth, task and quiz their own PostgreSQL login, each allowed to open
# only its own database. The db-setup step in docker-compose.yml runs this as
# the admin login before those services start, on every `docker compose up`,
# so it also works on an existing volume. Safe to run again.
set -eu

setup() { # setup <login> <database> <password>
  LOGIN_PASSWORD="$3" psql -v ON_ERROR_STOP=1 -q -v login="$1" -v database="$2" -f /setup/service-login.sql
  echo "$1 can open $2 only"
}

setup auth_service auth_db "${AUTH_DB_PASSWORD:?}"
setup task_service task_db "${TASK_DB_PASSWORD:?}"
setup quiz_service quiz_db "${QUIZ_DB_PASSWORD:?}"

# No database is open to every login any more (by default PostgreSQL lets any
# login connect to any database). The admin login is a superuser and still can.
psql -v ON_ERROR_STOP=1 -q <<'SQL'
SELECT format('REVOKE CONNECT ON DATABASE %I FROM PUBLIC', datname)
FROM pg_database
WHERE datallowconn \gexec
SQL
echo "Database logins are set up."
