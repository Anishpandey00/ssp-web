// Progress service: the Dashboard and Progress numbers. It has no database;
// it asks the Task and Quiz services at the same time and combines the answers.
import "dotenv/config";
import { createService, isMain, startService } from "../shared/app.js";
import { requireAuth, requireOwner } from "../shared/auth.js";
import { callService } from "../shared/call-service.js";
import { combineProgress } from "./progress.js";

// Read on each request: the combined Vercel function sets them after it starts.
const taskServiceUrl = () => process.env.TASK_SERVICE_URL || "http://localhost:4002";
const quizServiceUrl = () => process.env.QUIZ_SERVICE_URL || "http://localhost:4003";
const app = createService("progress-service");

app.get("/api/progress/:userId", requireAuth, requireOwner, async (req, res) => {
  const userId = encodeURIComponent(req.params.userId);
  const authorization = req.headers.authorization;
  const [tasks, scores] = await Promise.allSettled([
    callService(`${taskServiceUrl()}/internal/tasks/${userId}/summary`, authorization),
    callService(`${quizServiceUrl()}/internal/scores/${userId}`, authorization),
  ]);

  if (tasks.status === "rejected") {
    console.error("[progress-service] task-service unavailable:", tasks.reason.message);
    return res.status(503).json({ ok: false, error: "Progress is unavailable right now. Please try again." });
  }
  if (scores.status === "rejected") {
    console.error("[progress-service] quiz-service unavailable:", scores.reason.message);
  }
  return res.json({
    ok: true,
    progress: combineProgress(tasks.value, scores.status === "fulfilled" ? scores.value.scores : null),
  });
});

// Imported by the combined Vercel function (api/index.js); started on its own
// when run with `node progress-service/index.js`.
export const service = { app, name: "progress-service" };
if (isMain(import.meta.url)) startService(app, { ...service, port: Number(process.env.PORT) || 4004 });
