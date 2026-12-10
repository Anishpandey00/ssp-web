import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { requestLogger } from "../services/shared/request-log.js";

// Runs one fake request through the logger and returns the lines it wrote.
function logRequest({ method = "GET", url = "/api/tasks/u1", status = 200 } = {}) {
  const lines = [];
  const req = { method, originalUrl: url };
  const res = Object.assign(new EventEmitter(), { statusCode: status });
  let nextCalled = false;
  requestLogger("task-service", (line) => lines.push(JSON.parse(line)))(req, res, () => {
    nextCalled = true;
  });
  res.emit("finish");
  return { lines, nextCalled };
}

test("writes one JSON line with the request details", () => {
  const { lines, nextCalled } = logRequest({ method: "POST", url: "/api/tasks/u1", status: 200 });
  assert.equal(nextCalled, true);
  assert.equal(lines.length, 1);
  const [line] = lines;
  assert.equal(line.level, "info");
  assert.equal(line.service, "task-service");
  assert.equal(line.method, "POST");
  assert.equal(line.path, "/api/tasks/u1");
  assert.equal(line.status, 200);
  assert.equal(typeof line.ms, "number");
  assert.ok(!Number.isNaN(Date.parse(line.time)));
});

test("leaves out the query string", () => {
  const { lines } = logRequest({ url: "/api/ai/study-tips?fresh=1" });
  assert.equal(lines[0].path, "/api/ai/study-tips");
});

test("marks client errors as warn and server errors as error", () => {
  assert.equal(logRequest({ status: 401 }).lines[0].level, "warn");
  assert.equal(logRequest({ status: 404 }).lines[0].level, "warn");
  assert.equal(logRequest({ status: 500 }).lines[0].level, "error");
  assert.equal(logRequest({ status: 503 }).lines[0].level, "error");
});

test("skips successful Docker health checks but logs failing ones", () => {
  assert.equal(logRequest({ url: "/health", status: 200 }).lines.length, 0);
  assert.equal(logRequest({ url: "/health", status: 503 }).lines.length, 1);
});

test("logs a request once even when it passes through several services", () => {
  const lines = [];
  const write = (line) => lines.push(JSON.parse(line));
  const req = { method: "GET", originalUrl: "/api/progress/u1" };
  const res = Object.assign(new EventEmitter(), { statusCode: 200 });
  requestLogger("api", write)(req, res, () => {});
  requestLogger("auth-service", write)(req, res, () => {});
  requestLogger("progress-service", write)(req, res, () => {});
  res.emit("finish");
  assert.equal(lines.length, 1);
  assert.equal(lines[0].service, "api");
});
