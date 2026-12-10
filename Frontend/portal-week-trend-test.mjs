// ============================================================
//  گارد «نمودار روند وزن به‌تفکیک گله» — موج ۱۴.۳
// ------------------------------------------------------------
//  چه چیزی را قفل می‌کند؟
//   ۱) پیش‌فرض نمودار = **آخرین گله** (نه ترکیب همهٔ گله‌ها).
//   ۲) هر گله یک سری جداست و محور x هفته‌به‌هفته است.
//   ۳) چند سالنِ یک گله در همان یک سری تجمیع می‌شوند.
//   ۴) انتخاب چند گله ⇒ چند سری رنگی مستقل.
//   ۵) نبودِ Chart.js ⇒ SVG چندخطی (نه خط ترکیبی، نه canvas خالی).
//
//  اجرا:  npm run test:portal:week-trend      (در پوشهٔ Frontend)
// ============================================================
import fs from "node:fs";
import path from "node:path";

// 🔒 ماژول‌های فرانت به window/document وابسته‌اند ⇒ استاب حداقلی
globalThis.window = {
  Chart: undefined,
  matchMedia: () => ({ matches: false, addEventListener: () => undefined }),
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  location: { hash: "", pathname: "/portal" },
};
globalThis.document = {
  getElementById: () => null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => undefined,
  // escapeHtml مسیر رشته‌ای را انتخاب کند (بدون DOM واقعی)
  createElement: undefined,
  body: { appendChild: () => undefined },
};

const here = import.meta.dirname;
const ROOT = path.join(here, "..");
const results = [];
const check = (name, ok, extra = "") => {
  results.push(Boolean(ok));
  console.log(`${ok ? "PASS" : "FAIL"} - ${name}${extra ? " :: " + extra : ""}`);
};

const read = (rel) => {
  try {
    return fs.readFileSync(path.join(ROOT, rel), "utf8").replace(/^\uFEFF/, "");
  } catch {
    return "";
  }
};

const trend = await import("../Frontend/src/features/portal/portal.trend.js");

// دو گله؛ گلهٔ ۲ جدیدتر (پیش‌فرض) و گلهٔ ۱ در دو سالن پخش شده
const rows = [
  { chick_placement_id: 101, flock_group_id: 1, flock_number: 1, week_number: 1, weekly_weight: 0.2, weekly_feed_intake: 100, weekly_mortality: 0, total_chicks_count: 1000, placement_date: "2026-01-01", is_active: false },
  { chick_placement_id: 101, flock_group_id: 1, flock_number: 1, week_number: 2, weekly_weight: 0.5, weekly_feed_intake: 120, weekly_mortality: 0, total_chicks_count: 1000, placement_date: "2026-01-01", is_active: false },
  { chick_placement_id: 102, flock_group_id: 1, flock_number: 1, week_number: 1, weekly_weight: 0.4, weekly_feed_intake: 90, weekly_mortality: 0, total_chicks_count: 1000, placement_date: "2026-01-01", is_active: false },
  { chick_placement_id: 102, flock_group_id: 1, flock_number: 1, week_number: 2, weekly_weight: 0.7, weekly_feed_intake: 110, weekly_mortality: 0, total_chicks_count: 1000, placement_date: "2026-01-01", is_active: false },
  { chick_placement_id: 201, flock_group_id: 2, flock_number: 2, week_number: 1, weekly_weight: 0.18, weekly_feed_intake: 80, weekly_mortality: 0, total_chicks_count: 800, placement_date: "2026-03-01", is_active: true },
  { chick_placement_id: 201, flock_group_id: 2, flock_number: 2, week_number: 2, weekly_weight: 0.42, weekly_feed_intake: 95, weekly_mortality: 0, total_chicks_count: 800, placement_date: "2026-03-01", is_active: true },
  { chick_placement_id: 201, flock_group_id: 2, flock_number: 2, week_number: 3, weekly_weight: 0.78, weekly_feed_intake: 105, weekly_mortality: 0, total_chicks_count: 800, placement_date: "2026-03-01", is_active: true },
];

const defaultSpec = trend.trendSpec(rows, { indicator: "weight" });

check(
  "۱۴.۳ · پیش‌فرض = آخرین گله (یک سری، نه ترکیب همه)",
  defaultSpec &&
    defaultSpec.data.datasets.length === 1 &&
    defaultSpec.data.datasets[0].label.includes("گلهٔ ۲"),
  defaultSpec
    ? defaultSpec.data.datasets.map((row) => row.label).join(" | ")
    : "null",
);

check(
  "۱۴.۳ · محور x هفته‌به‌هفتهٔ همان گله است (۱..۳)",
  defaultSpec &&
    defaultSpec.data.labels.join(",") === "هفتهٔ ۱,هفتهٔ ۲,هفتهٔ ۳",
  defaultSpec ? defaultSpec.data.labels.join(",") : "null",
);

check(
  "۱۴.۳ · هر گله یک سری جداست (انتخاب دو گله ⇒ دو dataset رنگی)",
  (() => {
    const spec = trend.trendSpec(rows, {
      indicator: "weight",
      flockKeys: ["g:1", "g:2"],
    });
    if (!spec) return false;
    return (
      spec.data.datasets.length === 2 &&
      spec.data.datasets[0].label !== spec.data.datasets[1].label &&
      spec.data.datasets[0].borderColor !== spec.data.datasets[1].borderColor
    );
  })(),
);

check(
  "۱۴.۳ · دو سالنِ یک گله در یک سری تجمیع می‌شوند (وزن میانگین وزنی)",
  (() => {
    const spec = trend.trendSpec(rows, {
      indicator: "weight",
      flockKeys: ["g:1"],
    });
    if (!spec) return false;
    const series = spec.data.datasets[0];
    // هفتهٔ ۱: (0.2×1000 + 0.4×1000) / 2000 = 0.3
    return (
      spec.data.datasets.length === 1 &&
      series.data[0] === 0.3 &&
      series.data.length === spec.data.labels.length
    );
  })(),
);

check(
  "۱۴.۳ · بدون Chart.js: renderTrendLiveChart رشتهٔ خالی می‌دهد",
  trend.renderTrendLiveChart(rows, { indicator: "weight" }, "portalChartWeight") === "",
);

check(
  "۱۴.۳ · fallback SVG: یک polyline برای هر گلهٔ انتخاب‌شده + راهنمای رنگ",
  (() => {
    const html = trend.renderTrendFallback(rows, {
      indicator: "weight",
      flockKeys: ["g:1", "g:2"],
    });
    const polylines = (html.match(/<polyline /g) || []).length;
    return (
      polylines === 2 &&
      html.includes("روند وزن هفتگی") &&
      html.includes("portal-chart__legend-item") &&
      html.includes("گلهٔ ۲") &&
      !html.includes("<canvas")
    );
  })(),
);

check(
  "۱۴.۳ · fallback بدون داده ⇒ رشتهٔ خالی (سرویس پیام «خالی» می‌گذارد)",
  trend.renderTrendFallback([], { indicator: "weight" }) === "",
);

// سیم‌کشی: فقط یک کارت نمودار در HTML و بدون کارت دوم
const PORTAL_HTML = read("Frontend/src/pages/portal.html");
const SERVICE = read("Frontend/src/features/portal/portal.service.js");

check(
  "۱۴.۳ · HTML: یک کارت نمودار با کنترل‌های خودش و بدون کارت دوم",
  PORTAL_HTML.includes('id="portalChartControls"') &&
    PORTAL_HTML.includes('id="portalChart"') &&
    !PORTAL_HTML.includes("portalWeekTrendSection"),
);

check(
  "۱۴.۳ · سرویس: کنترل‌ها + نمودار trend در همان کارت",
  /renderTrendControls\(items, state\)/.test(SERVICE) &&
    /data-week-trend-controls/.test(SERVICE) &&
    /renderTrendLiveChart\(items, state, "portalChartWeight"\)/.test(SERVICE) &&
    /renderTrendFallback\(items, state\)/.test(SERVICE) &&
    !/loadWeekTrend/.test(SERVICE),
);

// ============================================================
// نتیجه
// ============================================================
const passed = results.filter(Boolean).length;
console.log(`\n✅ portal-week-trend-test: ${passed}/${results.length} بررسی موفق`);
if (passed !== results.length) process.exitCode = 1;
