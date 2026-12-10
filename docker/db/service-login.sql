-- One service's own PostgreSQL login and database. setup-logins.sh runs this
-- as the admin login for auth, task and quiz, with
--   -v login=task_service -v database=task_db   and the password in LOGIN_PASSWORD.
-- Every statement is safe to run again, on a new or an existing volume.
\getenv password LOGIN_PASSWORD

-- The login: no superuser, cannot create databases or other logins.
SELECT format('CREATE ROLE %I', :'login')
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'login') \gexec
ALTER ROLE :"login" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'password';

-- The database, owned by that login. Only the owner (and the admin) may connect.
SELECT format('CREATE DATABASE %I OWNER %I', :'database', :'login')
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'database') \gexec
ALTER DATABASE :"database" OWNER TO :"login";
REVOKE ALL ON DATABASE :"database" FROM PUBLIC;

-- Tables the service created before it had its own login belong to the admin.
\connect :"database"
SELECT format('ALTER TABLE public.%I OWNER TO %I', tablename, :'login')
FROM pg_tables
WHERE schemaname = 'public' AND tableowner <> :'login' \gexec
