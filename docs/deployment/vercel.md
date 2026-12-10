# Vercel deployment

The live site runs on Vercel's free Hobby plan with a free Neon PostgreSQL
database: **https://ssp-web-lilac.vercel.app**

Every push to `main` that passes the CI checks is deployed automatically (see
[DevOps](devops.md)).

## How it runs

| Part | On Vercel |
|---|---|
| React app | Static files built by `npm run build` into `dist/` |
| Five services | One serverless function, [`api/index.js`](../../api/index.js) |
| Database | Neon PostgreSQL; `auth_db`, `task_db` and `quiz_db` are created on first use |
| AI | Offline: there is no Ollama server, so study tips come from the rules in code |

[`vercel.json`](../../vercel.json) sends every `/api/...` request to the
function and every other path to the React app.

The function imports all five services and answers each one's paths exactly as
the service does on its own. Progress and the AI tips read data from the Task
and Quiz services over HTTP; inside the function those calls go to a small
server on `127.0.0.1`, so the `/internal/...` routes cannot be reached from the
internet.

Each service file still starts on its own with `node <service>/index.js` (as in
Docker): `isMain()` in [`services/shared/app.js`](../../services/shared/app.js)
tells the two cases apart.

[`.vercelignore`](../../.vercelignore) leaves documents, Docker files and tests
out of the upload.

## Settings in the Vercel project

| Variable | Set by |
|---|---|
| `PGHOST`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` | The Neon integration (Vercel **Storage** tab) |
| `JWT_SECRET` | Added by hand as a sensitive variable (Production) |

The services read `DB_HOST`, `DB_USER` and `DB_PASSWORD` first and fall back to
the `PG*` variables Neon sets.

## Deploying by hand

Automatic deployment covers normal changes. To deploy from your own machine
instead (for example to test a branch):

```bash
npx vercel link          # once: choose the ssp-web project
npx vercel deploy        # preview deployment with its own URL
npx vercel deploy --prod # production
```

Check the result with:

```bash
node scripts/smoke-test.mjs https://ssp-web-lilac.vercel.app --health-only
```
