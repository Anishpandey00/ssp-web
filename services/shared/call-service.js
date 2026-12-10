// Calls another service with the student's own login token, so that service
// applies its usual checks. Throws when it fails, answers late (after
// SERVICE_TIMEOUT_MS, 3 seconds by default) or says not ok.
export async function callService(url, authorization) {
  const timeoutMs = Number(process.env.SERVICE_TIMEOUT_MS) || 3000;
  const res = await fetch(url, { headers: { Authorization: authorization }, signal: AbortSignal.timeout(timeoutMs) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) throw new Error(`${url} answered ${res.status}`);
  return data;
}
