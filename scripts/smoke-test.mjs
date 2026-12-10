// Smoke test: checks that a running Smart Study Planner works end to end,
// through the same URLs the browser uses.
//
//   node scripts/smoke-test.mjs http://localhost:3000
//       Full check. Creates a test student, a task and a quiz score.
//   node scripts/smoke-test.mjs https://ssp-web-lilac.vercel.app --health-only
//       Home page and /api/health only. Changes nothing, so it is safe to run
//       against the live site.
//
// CI runs the full check against the Docker Compose stack on every push and
// pull request, and the health-only check after each Vercel deployment and
// every 30 minutes (uptime monitoring). Exits with code 1 at the first failure.

const args = process.argv.slice(2);
const baseUrl = (args.find((arg) => !arg.startsWith("--")) || "http://localhost:3000").replace(/\/+$/, "");
const healthOnly = args.includes("--health-only");
// The first two steps are retried: a serverless function or a sleeping
// database can take a while to answer the first request.
const attempts = Number(process.env.SMOKE_ATTEMPTS) || 3;

async function request(method, path, { token, body, timeoutMs = 30_000 } = {}) {
  const res = await fetch(baseUrl + path, {
    method,
    headers: {
      ...(body && { "Content-Type": "application/json" }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    // Not JSON (the home page, or an error page): callers check `text`.
  }
  return { status: res.status, data, text };
}

function expect(condition, message) {
  if (!condition) throw new Error(message);
}

function expectOk(res, what) {
  expect(res.data?.ok === true, `${what} answered ${res.status}: ${res.data?.error || res.text.slice(0, 200)}`);
  return res.data;
}

let step = 0;
async function check(name, fn, { tries = 1 } = {}) {
  step += 1;
  for (let attempt = 1; ; attempt += 1) {
    const started = Date.now();
    try {
      await fn();
      console.log(`ok ${step} - ${name} (${Date.now() - started} ms)`);
      return;
    } catch (err) {
      if (attempt < tries) {
        console.log(`   ${name}: ${err.message}; trying again in 10 s`);
        await new Promise((resolve) => setTimeout(resolve, 10_000));
        continue;
      }
      console.error(`not ok ${step} - ${name}: ${err.message}`);
      process.exit(1);
    }
  }
}

console.log(`Smoke test against ${baseUrl}${healthOnly ? " (health only)" : ""}`);

await check("home page loads", async () => {
  const res = await request("GET", "/");
  expect(res.status === 200, `answered ${res.status}`);
  expect(res.text.includes('id="root"'), "the answer is not the React page");
}, { tries: attempts });

await check("API health check passes", async () => {
  expectOk(await request("GET", "/api/health"), "/api/health");
}, { tries: attempts });

if (!healthOnly) {
  const email = `smoke-${Date.now()}@example.com`;
  const password = "smoke-test-password";
  let user;
  let token;
  let task;
  let quiz;

  await check("unknown API paths answer with a JSON 404", async () => {
    const res = await request("GET", "/api/does-not-exist");
    expect(res.status === 404 && res.data?.ok === false, `answered ${res.status}`);
  });

  await check("sign up a new student", async () => {
    const data = expectOk(await request("POST", "/api/register", { body: { name: "Smoke Test", email, password } }), "sign up");
    expect(data.user?.id && data.token, "no user or token returned");
  });

  await check("log in", async () => {
    ({ user, token } = expectOk(await request("POST", "/api/login", { body: { email, password } }), "log in"));
    expect(user?.id && token, "no user or token returned");
  });

  await check("requests without a login are refused", async () => {
    const res = await request("GET", `/api/tasks/${user.id}`);
    expect(res.status === 401, `answered ${res.status}, expected 401`);
  });

  await check("another student's tasks are refused", async () => {
    const res = await request("GET", "/api/tasks/someone-else", { token });
    expect(res.status === 403, `answered ${res.status}, expected 403`);
  });

  await check("add a study task (Task service)", async () => {
    ({ task } = expectOk(await request("POST", `/api/tasks/${user.id}`, {
      token,
      body: { title: "Smoke test task", subject: "DevOps", priority: "HIGH" },
    }), "add task"));
    expect(task?.id, "no task returned");
  });

  await check("invalid input answers 400", async () => {
    const res = await request("POST", `/api/tasks/${user.id}`, { token, body: { title: " " } });
    expect(res.status === 400 && res.data?.ok === false, `answered ${res.status}, expected 400`);
  });

  await check("mark the task as done", async () => {
    const { tasks } = expectOk(await request("PATCH", `/api/tasks/${user.id}/${task.id}/toggle`, { token }), "toggle task");
    expect(tasks.length === 1 && tasks[0].completed === true, "the task is not marked as done");
  });

  await check("load the quizzes (Quiz service)", async () => {
    const { quizzes } = expectOk(await request("GET", "/api/quizzes", { token }), "quizzes");
    quiz = quizzes.find((q) => q.questions?.length);
    expect(quiz, "no quiz with questions; the seed data is missing");
  });

  await check("save a quiz score", async () => {
    expectOk(await request("POST", `/api/scores/${user.id}`, { token, body: { quizId: quiz.id, score: 1 } }), "save score");
  });

  await check("progress combines tasks and scores (Progress service)", async () => {
    const { progress } = expectOk(await request("GET", `/api/progress/${user.id}`, { token }), "progress");
    expect(progress.totalTasks === 1 && progress.completedTasks === 1, "wrong task numbers");
    expect(progress.completionRate === 100, `completion rate is ${progress.completionRate}`);
    expect(progress.quizzesTaken === 1 && !progress.scoresUnavailable, "the quiz score is missing");
  });

  await check("study tips answer, from the AI or the rules (AI service)", async () => {
    // Without Ollama (as in CI) the tips come from the rules written in code.
    const data = expectOk(await request("GET", "/api/ai/study-tips", { token, timeoutMs: 150_000 }), "study tips");
    expect(["ai", "rules"].includes(data.source) && data.focus, "no tips returned");
  });

  await check("delete the task", async () => {
    const { tasks } = expectOk(await request("DELETE", `/api/tasks/${user.id}/${task.id}`, { token }), "delete task");
    expect(tasks.length === 0, "the task is still there");
  });

  await check("a task that does not exist answers 404", async () => {
    const res = await request("PATCH", `/api/tasks/${user.id}/${task.id}/toggle`, { token });
    expect(res.status === 404 && res.data?.error === "Task not found.", `answered ${res.status}, expected 404`);
  });
}

console.log(`All ${step} checks passed.`);
