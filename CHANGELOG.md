# Changelog

Notable changes to Smart Study Planner, newest first.

## 2026-11 · Database logins and HTTP status codes

### Added
- One PostgreSQL login per data service in Docker Compose (`auth_service`, `task_service`, `quiz_service`), each the owner of its own database and unable to open any other (`permission denied for database`). A one-off `db-setup` step ([`docker/db/setup-logins.sh`](docker/db/setup-logins.sh)) sets them up before the services start, on new and existing volumes. New `.env` values: `AUTH_DB_PASSWORD`, `TASK_DB_PASSWORD`, `QUIZ_DB_PASSWORD`.
- Unit tests for the `400` replies (`tests/status-codes.test.js`) and two smoke-test steps (`400` for invalid input, `404` for a missing task): 36 unit tests and a 16-step smoke test.

### Changed
- Error replies from Auth, Task and Quiz now use the matching HTTP status instead of `200`: `400` invalid input, `401` wrong email or password, `403` changing your own admin status, `404` task, quiz or user not found, `409` email already registered. The messages shown in the app are unchanged.
- A service checks its own database first and uses the admin database only to create a missing one, so it never needs to open another database.

## 2026-11 · DevOps pipeline

### Added
- CI/CD workflow: unit tests and build, then an integration test that starts all seven containers and runs a 14-step smoke test, then (on `main`) publishes the Docker images to GitHub Container Registry and deploys to Vercel.
- Vercel deployment in `main`: `api/index.js` runs the five services in one function; `vercel.json` routes `/api/*` to it.
- Smoke test script (`npm run smoke`), with a health-only mode for the live site.
- Uptime check of the live site every 30 minutes.
- One JSON log line per request in every service.
- DevOps and Vercel deployment guides.

### Changed
- Services start on their own only when run directly, so the Vercel function can import them.
- The database settings fall back to the `PG*` variables that Neon sets.

## 2026-11 · Microservices and AI

### Added
- AI service (fifth microservice) using a local Ollama model.
  - **Plan my study with AI** on the Tasks page turns a goal into suggested tasks.
  - **Today's focus** on the Dashboard gives tips based on tasks and quiz scores, with rule-based tips when the AI is offline.
- Requirement traceability matrix, RACI matrix, presentations and final reports in `docs/`.
- Project documentation: planning, design, implementation and deployment guides.
- MIT license, contributing guide, security policy, issue and pull request templates, Dependabot.

### Changed
- Backend split into Auth, Task, Quiz and Progress microservices, each with its own database.
- nginx frontend now acts as the API gateway.
- Frontend Dockerfiles and nginx configs moved into `docker/`.

## 2026-10 · Containers and Azure

### Added
- Separate Docker containers for the frontend, backend and PostgreSQL.
- Azure Container Apps deployment with three apps (frontend, backend, PostgreSQL).
- Explicit Docker networks with an internal data network, and a network demo script.
- Due dates limited to today through two months ahead, on the form and the API.
- GitHub Actions checks for tests, build and Compose validation.

### Changed
- Redesigned welcome, login, sign-up and navigation; shared icon set.

### Fixed
- Task, quiz and login bugs; stale pages after a new deploy.

## 2026-06 · First version

### Added
- React + Vite frontend with login, dashboard, tasks, quizzes and progress.
- Express backend with JWT authentication and PostgreSQL storage.
- Admin panel for quizzes and users.
