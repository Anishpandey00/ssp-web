// Vercel entry point: runs all five Smart Study Planner services in one
// serverless function. vercel.json sends every /api/... request here, and each
// service answers its own paths exactly as it does when run on its own.
//
// Progress and AI tips read data from the Task and Quiz services over HTTP.
// Here those calls go to a small server on 127.0.0.1 inside this same
// function, so the /internal/... routes are never reachable from the internet.
import http from "node:http";
import express from "express";
import { errorHandler, notFound } from "../services/shared/app.js";
import { jwtSecret } from "../services/shared/auth.js";
import { requestLogger } from "../services/shared/request-log.js";
import { service as auth } from "../services/auth-service/index.js";
import { service as task } from "../services/task-service/index.js";
import { service as quiz } from "../services/quiz-service/index.js";
import { service as progress } from "../services/progress-service/index.js";
import { service as ai } from "../services/ai-service/index.js";

const services = [auth, task, quiz, progress, ai];

// A function that has been idle starts cold and can be slower than the usual
// 3 second limit for one service asking another.
process.env.SERVICE_TIMEOUT_MS ||= "10000";

const app = express();
const publicApp = express();

// One log line per request here, including the internal calls Progress and AI
// make, so the services' own loggers stay quiet (see request-log.js).
app.use(requestLogger("api"));

// Creates the tables (and seeds quizzes) once per function instance, then
// starts the internal server. A failed start is retried on the next request.
let ready = null;
function start() {
  ready ||= (async () => {
    jwtSecret();
    await Promise.all(services.map((s) => s.init?.()));
    const port = await new Promise((resolve, reject) => {
      const server = http.createServer(app).listen(0, "127.0.0.1", () => resolve(server.address().port));
      server.on("error", reject);
    });
    process.env.TASK_SERVICE_URL = `http://127.0.0.1:${port}`;
    process.env.QUIZ_SERVICE_URL = `http://127.0.0.1:${port}`;
  })().catch((err) => {
    ready = null;
    throw err;
  });
  return ready;
}

app.use((req, res, next) => {
  start().then(() => next(), next);
});

app.get("/api/health", async (req, res) => {
  const checks = await Promise.allSettled(services.map((s) => s.health?.()));
  const failed = services.filter((s, i) => checks[i].status === "rejected").map((s) => s.name);
  res.status(failed.length ? 503 : 200).json({ ok: !failed.length, ...(failed.length && { failed }) });
});

for (const s of services) app.use(s.app);
app.use(notFound);
app.use(errorHandler("api"));

// Outside requests may not reach the /internal/... routes.
publicApp.use("/internal", notFound);
publicApp.use(app);

export default publicApp;
