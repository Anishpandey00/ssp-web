// Invalid input is refused with HTTP 400 (not 200 with ok: false) before any
// database query, so these run without PostgreSQL. The 404 replies need a
// database and are checked by the smoke test (scripts/smoke-test.mjs).
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { service as auth } from "../services/auth-service/index.js";
import { service as task } from "../services/task-service/index.js";
import { service as quiz } from "../services/quiz-service/index.js";

process.env.JWT_SECRET = "status-codes-test-secret";
console.log = () => {}; // the services' request log lines

const servers = [];
const urls = {};
before(async () => {
  for (const s of [auth, task, quiz]) {
    const server = s.app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    servers.push(server);
    urls[s.name] = `http://127.0.0.1:${server.address().port}`;
  }
});
after(() => servers.forEach((server) => server.close()));

function tokenFor(user) {
  return jwt.sign(user, process.env.JWT_SECRET);
}

async function send(service, method, path, body, user) {
  const res = await fetch(urls[service] + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(user && { Authorization: `Bearer ${tokenFor(user)}` }),
    },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

const student = { id: "u1", name: "Ann", email: "ann@example.com", isAdmin: false };
const admin = { ...student, id: "a1", isAdmin: true };

test("auth-service answers 400 to invalid sign-up and log-in input", async () => {
  assert.deepEqual(await send("auth-service", "POST", "/api/register", {}), {
    status: 400,
    data: { ok: false, error: "Name, email, and password are required." },
  });
  const shortPassword = await send("auth-service", "POST", "/api/register", { name: "Ann", email: "ann@example.com", password: "123" });
  assert.equal(shortPassword.status, 400);
  assert.equal(shortPassword.data.error, "Password must be at least 6 characters.");
  const noPassword = await send("auth-service", "POST", "/api/login", { email: "ann@example.com" });
  assert.equal(noPassword.status, 400);
  assert.equal(noPassword.data.error, "Email and password are required.");
});

test("task-service answers 400 to a task without a title", async () => {
  assert.deepEqual(await send("task-service", "POST", "/api/tasks/u1", { title: " " }, student), {
    status: 400,
    data: { ok: false, error: "Task title is required." },
  });
});

test("quiz-service answers 400 to an invalid score or quiz", async () => {
  const score = await send("quiz-service", "POST", "/api/scores/u1", { quizId: "q1", score: "high" }, student);
  assert.equal(score.status, 400);
  assert.equal(score.data.error, "Quiz score payload is invalid.");
  const quiz = await send("quiz-service", "POST", "/api/admin/quizzes", { title: "" }, admin);
  assert.equal(quiz.status, 400);
  assert.equal(quiz.data.error, "Quiz title is required.");
  const question = await send("quiz-service", "POST", "/api/admin/quizzes/q1/questions", { text: "2 + 2?", options: ["4"] }, admin);
  assert.equal(question.status, 400);
  assert.equal(question.data.error, "Question text and at least 2 options are required.");
});
