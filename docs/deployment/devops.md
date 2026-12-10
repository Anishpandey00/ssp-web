# DevOps

DevOps means the people who write the software also build, test, release and
run it, and the steps in between are automated. Every change goes through the
same pipeline, so small changes can go live often and safely.

## The DevOps loop in this project

| Stage | What happens | Where |
|---|---|---|
| **Plan** | Issues, requirements and traceability | Issue templates, [requirements](../planning/requirements.md), RTM workbook |
| **Code** | Feature branches, pull requests with a checklist | [CONTRIBUTING.md](../../CONTRIBUTING.md), PR template |
| **Build** | Production frontend build; one Docker image per service | `npm run build`, [`services/Dockerfile`](../../services/Dockerfile), [`docker/`](../../docker) |
| **Test** | 36 unit tests, then a 16-step smoke test on the full 7-container stack | [`tests/`](../../tests), [`scripts/smoke-test.mjs`](../../scripts/smoke-test.mjs) |
| **Release** | Tested images published to GitHub Container Registry, tagged with version and commit | CI/CD workflow, job 2 |
| **Deploy** | `main` goes live on Vercel automatically once every check passes | CI/CD workflow, job 3 |
| **Operate** | Health checks, automatic restarts, start order by health, serverless scaling | [`docker-compose.yml`](../../docker-compose.yml), Vercel |
| **Monitor** | Uptime check every 30 minutes; one JSON log line per request | [`uptime.yml`](../../.github/workflows/uptime.yml), [`request-log.js`](../../services/shared/request-log.js) |
| **Secure** | Dependabot updates, read-only CI token, secrets outside Git, non-root containers | [`dependabot.yml`](../../.github/dependabot.yml) |

## The pipeline

[`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) runs on every push
to `main` and every pull request.

```mermaid
flowchart LR
    push([Push or pull request]) --> check
    subgraph CI["Continuous integration"]
        check["1. Unit tests, build, syntax check, Compose check"] --> integ["2. Start 7 containers, smoke test"]
    end
    integ -->|main only| images["Publish images to ghcr.io"]
    integ -->|main only| deploy["3. Deploy to Vercel"]
    deploy --> live["Health check of the live site"]
    cron([Every 30 min]) --> uptime["Uptime check"]
```

1. **Unit tests, build and config**: `npm ci`, `npm test`, `npm run build`,
   syntax check of every service file, the Vercel function and the scripts, and
   `docker compose config`.
2. **Integration test and Docker images**: builds all images, starts the seven
   containers with `docker compose up --wait` and runs the
   [smoke test](#smoke-test) through the nginx gateway. Container logs are
   printed whether it passes or fails. On `main`, the tested images are pushed to
   `ghcr.io/anishpandey00/<image>`, tagged `<version>-<commit>` (for example
   `1.0.0-a1b2c3d`) and `main`.
3. **Deploy to Vercel (production)**: only on `main`, only after jobs 1 and 2
   pass. It deploys with the Vercel CLI, waits until the new version is live at
   https://ssp-web-lilac.vercel.app, then checks the home page and
   `/api/health`. Runs of this job are listed under the repository's
   **Environments → production**.

A pull request runs jobs 1 and 2 only, so nothing reaches the live site until it
is merged. Runs on `main` are never cancelled half way through a deployment.

### One-time setup: the Vercel token

The deploy job needs a Vercel access token stored as a GitHub secret.

1. In Vercel, open **Account Settings → Tokens** and create a token with access
   to the team that owns the `ssp-web` project.
2. In GitHub, open the repository's **Settings → Secrets and variables →
   Actions → New repository secret**. Name it `VERCEL_TOKEN` and paste the token.
3. Re-run the latest **CI/CD** run, or push to `main`.

Without the secret, the deploy job stops with a message that says what to add.
The team and project IDs in the workflow are identifiers, not secrets.

### Docker images

Published images start as **private** packages. To let anyone pull them, open
the package on GitHub (**Packages** on the repository page) → **Package
settings → Change visibility → Public**.

```bash
docker pull ghcr.io/anishpandey00/ssp-task-service:main
```

## Smoke test

[`scripts/smoke-test.mjs`](../../scripts/smoke-test.mjs) checks a running
system through the same URLs the browser uses, and exits with code 1 at the
first failure.

```bash
npm run smoke                                   # full check on http://localhost:3000
node scripts/smoke-test.mjs http://localhost:3000
node scripts/smoke-test.mjs https://ssp-web-lilac.vercel.app --health-only
```

The **full check** signs up a new test student, logs in, checks that requests
without a login and requests for another student's data are refused, adds and
completes a task, saves a quiz score, checks the combined progress numbers and
the study tips, and deletes the task. It touches all five services. Each run
leaves one `smoke-…@example.com` account behind, so use it on test systems only.

The **health-only check** loads the home page and `/api/health` and changes
nothing, so it is safe for the live site.

## Monitoring

- **Uptime check**: [`uptime.yml`](../../.github/workflows/uptime.yml) runs the
  health-only check against the live site every 30 minutes. A failed run shows
  a red mark under **Actions**, and GitHub emails whoever last changed the
  schedule. Use **Run workflow** to check by hand. GitHub may start scheduled
  runs a few minutes late, and pauses them after 60 days without activity in the
  repository.
- **Health endpoints**: each service answers `GET /health` (Docker uses it to
  restart and order containers). On Vercel, `GET /api/health` checks the
  database of every service at once.
- **Request logs**: every service writes one JSON line per request, with time,
  level, service, method, path, status and duration in milliseconds. Successful
  Docker health checks are left out.

  ```json
  {"time":"2026-11-26T01:41:32.539Z","level":"info","service":"task-service","method":"POST","path":"/api/tasks/0e68…","status":200,"ms":4}
  ```

  Read them with `docker compose logs -f task-service`, or in the Vercel
  dashboard under the project's **Logs**. `level` is `warn` for 4xx and `error`
  for 5xx answers, so filtering on `"level":"error"` shows only failures.

## Rolling back

- **Vercel**: in the project's **Deployments** list, open the earlier production
  deployment and choose **Instant Rollback** (or run `npx vercel rollback`). The
  site switches back in seconds, without a new build.
- **Code**: revert the commit on `main` (`git revert <commit>`) and push. The
  pipeline tests and deploys the reverted version.
- **Docker**: every published image keeps its `<version>-<commit>` tag, so an
  earlier image can still be pulled and run.

## Not automated

- **Azure Container Apps** is stopped and still runs the earlier three-container
  version. It is deployed by hand with
  [`deploy/azure/three-containers.sh`](../../deploy/azure/three-containers.sh)
  ([details](azure.md)).
- The AI features need Ollama on the student's own machine, so on Vercel the
  study plan is unavailable and the study tips come from the rules in code.
