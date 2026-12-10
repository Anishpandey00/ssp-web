// A connection pool for one service's own database. All services can share
// one PostgreSQL server, but each one only ever opens its own database. In
// Docker Compose each service also has its own login (DB_USER), which
// PostgreSQL allows to open that database only.
import pg from "pg";

const DB_NAME = /^[a-z_][a-z0-9_]*$/;

export function createDb(database) {
  if (!DB_NAME.test(database)) throw new Error(`Invalid database name: ${database}`);

  // Falls back to the PG* variables that hosted databases such as Neon set.
  const host = process.env.DB_HOST || process.env.PGHOST || "localhost";
  const isRemoteDb = !host.match(/^(localhost|127\.|db)$/);
  // DB_SSL=true|false overrides the host-based guess (e.g. a Postgres container
  // reached by its Container App name has no SSL).
  const useSsl = process.env.DB_SSL !== undefined ? process.env.DB_SSL === "true" : isRemoteDb;
  const connection = {
    user: process.env.DB_USER || process.env.PGUSER || "postgres",
    host,
    password: process.env.DB_PASSWORD ?? process.env.PGPASSWORD,
    port: Number(process.env.DB_PORT || process.env.PGPORT) || 5432,
    ...(useSsl && { ssl: { rejectUnauthorized: false } }),
  };
  const pool = new pg.Pool({ ...connection, database });

  // Creates the service's database on first start, including on an existing
  // PostgreSQL volume where Docker's init scripts no longer run. In Docker
  // Compose the database already exists (made by db-setup) and the service's
  // own login may open nothing else, so the admin database is used only when
  // the service's database is missing (e.g. one shared login on Neon).
  async function ensureDatabase() {
    try {
      await pool.query("SELECT 1");
      return;
    } catch (err) {
      if (err.code !== "3D000") throw err; // 3D000: database does not exist
    }
    const admin = new pg.Client({ ...connection, database: process.env.DB_ADMIN_DATABASE || process.env.PGDATABASE || "postgres" });
    await admin.connect();
    try {
      const found = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [database]);
      if (found.rowCount === 0) {
        try {
          await admin.query(`CREATE DATABASE "${database}"`);
          console.log(`Created database ${database}`);
        } catch (err) {
          if (err.code !== "42P04") throw err; // another start created it first
        }
      }
    } finally {
      await admin.end();
    }
  }

  return { query: (text, params) => pool.query(text, params), ensureDatabase, pool };
}
