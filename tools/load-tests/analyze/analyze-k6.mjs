#!/usr/bin/env node
// Aggregate a k6 --out json (JSON-lines) file per endpoint.
// Usage: node tools/load-tests/analyze/analyze-k6.mjs <file.json> [out.json]
import fs from "node:fs";
import readline from "node:readline";

const input = process.argv[2];
if (!input || !fs.existsSync(input)) {
  console.error("Usage: node analyze-k6.mjs <k6-json-lines> [out.json]");
  process.exit(1);
}

const byEndpoint = new Map();
const get = (name) => {
  if (!byEndpoint.has(name)) {
    byEndpoint.set(name, { endpoint: name, durations: [], failed: 0, statuses: {} });
  }
  return byEndpoint.get(name);
};

const rl = readline.createInterface({
  input: fs.createReadStream(input, "utf8"),
  crlfDelay: Infinity,
});

for await (const line of rl) {
  if (!line.trim()) continue;
  let point;
  try {
    point = JSON.parse(line);
  } catch {
    continue;
  }
  const tags = point?.data?.tags || {};
  const endpoint = tags.endpoint || "(untagged)";

  if (point.metric === "http_req_duration") {
    get(endpoint).durations.push(Number(point.data.value) || 0);
  } else if (point.metric === "http_req_failed") {
    if (Number(point.data.value) === 1) get(endpoint).failed += 1;
  } else if (point.metric === "http_reqs") {
    const status = tags.status || "?";
    const bucket = get(endpoint);
    bucket.statuses[status] = (bucket.statuses[status] || 0) + 1;
  }
}

const percentile = (sorted, p) => {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
};

const rows = [...byEndpoint.values()]
  .filter((row) => row.durations.length)
  .map((row) => {
    const sorted = [...row.durations].sort((a, b) => a - b);
    const total = sorted.length;
    const sum = sorted.reduce((acc, value) => acc + value, 0);
    const reqs = Object.values(row.statuses).reduce((acc, value) => acc + value, 0);
    return {
      endpoint: row.endpoint,
      requests: total,
      rps: null,
      avg_ms: Number((sum / total).toFixed(2)),
      p50_ms: Number(percentile(sorted, 50).toFixed(2)),
      p95_ms: Number(percentile(sorted, 95).toFixed(2)),
      p99_ms: Number(percentile(sorted, 99).toFixed(2)),
      max_ms: Number(sorted[sorted.length - 1].toFixed(2)),
      failed: row.failed,
      error_rate_pct: reqs ? Number(((row.failed / reqs) * 100).toFixed(2)) : 0,
      statuses: row.statuses,
    };
  })
  .sort((a, b) => b.p95_ms - a.p95_ms);

console.table(
  rows.map(({ statuses, ...rest }) => rest),
);

if (process.argv[3]) {
  fs.writeFileSync(process.argv[3], JSON.stringify(rows, null, 2), "utf8");
  console.log(`Wrote ${process.argv[3]}`);
}
