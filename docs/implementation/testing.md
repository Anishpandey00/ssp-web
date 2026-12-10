# Testing

## Automated unit tests

Run with `npm test` (Node's built-in `node:test`, no extra framework). There are 36 tests in eight files.

| File | Covers |
|---|---|
| `tests/admin-seed.test.js` | No default admin; existing admins preserved; short passwords rejected; bcrypt hash and parameterised insert |
| `tests/due-date.test.js` | Due-date rule on client and server: valid range, malformed and out-of-range dates, month-end edge cases |
| `tests/tasks.test.js` | Due labels, task sorting, task form validation |
| `tests/progress.test.js` | Combining task and quiz numbers; Quiz-service outage |
| `tests/study-plan.test.js` | Goal validation, date handling, prompt calendar, cleaning model output, rate limiter |
| `tests/study-tips.test.js` | Facts worked out in code, prompt contents, rule tips, cleaning answers, cache |
| `tests/request-log.test.js` | One JSON log line per request, log levels, query strings left out, health checks skipped, no duplicate lines |
| `tests/status-codes.test.js` | Invalid input to Auth, Task and Quiz is refused with HTTP 400 and the message the UI shows (no database needed) |

## Integration (smoke) test

[`scripts/smoke-test.mjs`](../../scripts/smoke-test.mjs) tests a running system
end to end through the gateway, in 16 steps: home page, `/api/health`, JSON
404, sign up, log in, refusal without a login (401) and for another student's
data (403), add a task, invalid input (400), complete the task, load quizzes,
save a score, combined progress numbers, study tips, delete the task, and a
missing task (404).

```bash
docker compose up -d --build --wait
npm run smoke                       # full check on http://localhost:3000
```

`--health-only` runs just the first two steps and changes nothing; it is used
on the live site. Details in [DevOps](../deployment/devops.md#smoke-test).

## Continuous integration and deployment

[`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) runs on every push
to `main` and every pull request:

1. **Unit tests, build and config**: `npm ci`, `npm test`, `npm run build`,
   syntax check of every service file, the Vercel function and the scripts,
   and `docker compose config`.
2. **Integration test and Docker images**: build all images, start the seven
   containers, run the full smoke test. On `main`, publish the tested images to
   GitHub Container Registry.
3. **Deploy** (on `main` only, after 1 and 2 pass): deploy to Vercel and run
   the health-only smoke test on the live site.

[`.github/workflows/uptime.yml`](../../.github/workflows/uptime.yml) runs the
health-only check on the live site every 30 minutes. See
[DevOps](../deployment/devops.md).

## Manual tests

Manual functional tests (TC-01 to TC-44), with steps, expected results and
results, are in the [RTM and RACI workbook](../reports/SSP_RTM_RACI_Team_D_Final.xlsx).

Useful checks against the running stack:

```bash
# Gateway and service health
curl http://localhost:3000/api/health
docker compose ps

# Fault tolerance: stop the Quiz service and confirm tasks and progress still work
docker compose stop quiz-service
docker compose start quiz-service

# Network segmentation
bash scripts/network-demo.sh
```

Passing the automated checks does not replace checking the running containers
and the main user flows before a release.
