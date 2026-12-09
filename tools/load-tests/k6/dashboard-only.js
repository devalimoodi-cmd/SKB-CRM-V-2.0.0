// ============================================================
// dashboard-only.js
// ایزوله‌شده برای دو اندپوینت اصلاح‌شدهٔ داشبورد کارشناس.
// اجرا: $env:VUS=20; $env:DURATION="30s"; k6 run ...
// ============================================================
import http from "k6/http";
import { check, sleep } from "k6";
import { Rate } from "k6/metrics";

const BASE = (__ENV.BASE_URL || "http://127.0.0.1:5100").replace(/\/$/, "");
const fixtures = JSON.parse(open("../fixtures/jwts.json"));
if (fixtures.schemaVersion !== 2) {
  throw new Error(
    `fixtures/jwts.json has schema ${fixtures.schemaVersion} — run: node tools/load-tests/setup/make-jwt.mjs`,
  );
}
const staff = (fixtures.staff || []).find((item) => item.role === "admin");
if (!staff) throw new Error("admin JWT fixture missing — run: node tools/load-tests/setup/make-jwt.mjs");

const apiFailed = new Rate("api_failed");
const headers = { Authorization: `Bearer ${staff.token}` };

export const options = {
  scenarios: {
    dashboard: {
      executor: "constant-vus",
      vus: Number(__ENV.VUS || 20),
      duration: __ENV.DURATION || "30s",
      gracefulStop: "10s",
    },
  },
  discardResponseBodies: true,
  thresholds: {
    http_req_failed: ["rate<0.01"],
    api_failed: ["rate<0.01"],
    "http_req_duration{endpoint:dashboard_summary}": ["p(95)<500"],
    "http_req_duration{endpoint:dashboard_flocks}": ["p(95)<500"],
    "http_req_duration{endpoint:dashboard_cards_normal}": ["p(95)<800"],
  },
  summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max"],
};

const get = (path, endpoint) => {
  const response = http.get(`${BASE}${path}`, {
    headers,
    tags: { endpoint },
  });
  const ok = check(response, {
    [`${endpoint} 2xx`]: (r) => r.status >= 200 && r.status < 300,
  });
  apiFailed.add(!ok);
};

export default function () {
  get("/api/dashboard/summary", "dashboard_summary");
  get("/api/dashboard/flocks?page=1&limit=20", "dashboard_flocks");
  get(
    "/api/dashboard/flock-cards?status=danger&page=1&limit=5",
    "dashboard_cards_danger",
  );
  get(
    "/api/dashboard/flock-cards?status=success&page=1&limit=5",
    "dashboard_cards_success",
  );
  get(
    "/api/dashboard/flock-cards?status=normal&page=1&limit=5",
    "dashboard_cards_normal",
  );
  sleep(0.2);
}
