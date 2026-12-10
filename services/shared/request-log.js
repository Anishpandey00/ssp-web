// Request logging: one JSON line per request (method, path, status and time
// taken), so the logs in Docker, Azure or Vercel can be searched and filtered.
// Successful /health checks are left out: Docker runs one every few seconds.
export function requestLogger(service, write = (line) => console.log(line)) {
  return (req, res, next) => {
    // The combined Vercel function passes each request through every
    // service's app; only the first logger that sees it writes the line.
    if (req.requestLogged) return next();
    req.requestLogged = true;

    const start = process.hrtime.bigint();
    res.on("finish", () => {
      const path = req.originalUrl.split("?")[0];
      if (path === "/health" && res.statusCode < 400) return;
      const status = res.statusCode;
      write(JSON.stringify({
        time: new Date().toISOString(),
        level: status >= 500 ? "error" : status >= 400 ? "warn" : "info",
        service,
        method: req.method,
        path,
        status,
        ms: Math.round(Number(process.hrtime.bigint() - start) / 1e6),
      }));
    });
    next();
  };
}
