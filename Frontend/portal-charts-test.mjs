// ============================================================
//  گارد «نمودارهای پورتال (Chart.js)» — موج ۱۳.۲۳
// ------------------------------------------------------------
//  چه چیزی را قفل می‌کند؟
//   ۱) نمودارهای پورتال واقعاً از Chart.js می‌آیند (نه SVG تنها):
//      * مشخصات هر نمودار (spec) **ساخته و اجرا** می‌شوند.
//      * ساخت/نابودی/تغییر اندازهٔ نمونه‌ها با یک Chart قلابی سنجیده
//        می‌شود (ضد نشتی: mount دوباره = destroy قبلی).
//   ۲) اگر `window.Chart` نبود، هیچ‌چیز نمی‌شکند و همان SVG ۱۳.۴
//      جایش را می‌گیرد (fallback اجباری).
//   ۳) فقط کتابخانهٔ Chart.js مجاز است؛ d3/apexcharts/echarts/highcharts
//      در پورتال ممنوع‌اند (هم‌راستا با گارد ۱۳.۲۳ اصلی).
//   ۴) هر canvas جعبهٔ ارتفاع‌دار دارد (تلهٔ «نمودار نامرئی»).
//
//  اجرا:  npm run test:portal-charts      (در پوشهٔ Frontend)
// ============================================================
import fs from "node:fs";
import path from "node:path";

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

const HTML = read("Frontend/src/pages/portal.html");
const CHARTS = read("Frontend/src/features/portal/portal.charts.js");
const CSS = read("Frontend/src/features/portal/portal.charts.css");
const SERVICE = read("Frontend/src/features/portal/portal.service.js");
const EXTRA = read("Frontend/src/features/portal/portal.extra.js");
// ✅ بازبینی UI — گروه «داشبورد تحلیلی» در فایل جدا است؛ هر دو با هم
//    سنجیده می‌شوند (یک واحد معنایی).
const EXTRA_DASH = read(
  "Frontend/src/features/portal/portal.extra.dashboard.js",
);
const EXTRA_ALL = EXTRA + "\n" + EXTRA_DASH;
const RENDERER = read("Frontend/src/features/portal/portal.renderer.js");
const PKG = read("Frontend/package.json");
const GATE = read("tools/gate.mjs");
const GATE_PS1 = read("tools/gate.ps1");

// ============================================================
// ۰) Chart قلابی + قلاب‌های DOM (بدون مرورگر)
// ============================================================
class FakeChart {
  static instances = [];
  constructor(ctx, spec) {
    this.ctx = ctx;
    this.spec = spec;
    this.destroyed = false;
    this.resized = 0;
    FakeChart.instances.push(this);
  }

  destroy() {
    this.destroyed = true;
  }

  resize() {
    this.resized += 1;
  }
}

globalThis.window = {
  Chart: FakeChart,
  matchMedia: () => ({ matches: false, addEventListener: () => undefined }),
  addEventListener: () => undefined,
  removeEventListener: () => undefined,
  getComputedStyle: () => ({ getPropertyValue: () => "" }),
  location: { hash: "", pathname: "/portal" },
};
globalThis.document = {
  documentElement: {},
  getElementById: (id) =>
    String(id) === "portalChartWeight" ? canvasOf("portalChartWeight") : null,
  querySelector: () => null,
  querySelectorAll: () => [],
  body: { appendChild: () => undefined, classList: { add: () => undefined, remove: () => undefined } },
};

const charts = await import("../Frontend/src/features/portal/portal.charts.js");
const renderer = await import("../Frontend/src/features/portal/portal.renderer.js");
const trend = await import("../Frontend/src/features/portal/portal.trend.js");

const canvasOf = (id = "portalChartWeight") => ({
  id,
  getContext: () => ({ canvas: { id } }),
});

const weeklyRows = [
  { week_number: 1, weekly_weight: 180 },
  { week_number: 2, weekly_weight: 420 },
  { week_number: 3, weekly_weight: 760 },
];

// ✅ ۱۴.۳ — fixture روند: دو گله؛ گلهٔ ۲ جدیدتر است (پیش‌فرض انتخاب)
const trendRows = [
  { chick_placement_id: 11, flock_group_id: 5, flock_number: 1, week_number: 1, weekly_weight: 180, weekly_feed_intake: 100, weekly_mortality: 0, total_chicks_count: 1000, placement_date: "2026-01-01", is_active: false },
  { chick_placement_id: 11, flock_group_id: 5, flock_number: 1, week_number: 2, weekly_weight: 420, weekly_feed_intake: 120, weekly_mortality: 0, total_chicks_count: 1000, placement_date: "2026-01-01", is_active: false },
  { chick_placement_id: 21, flock_group_id: 6, flock_number: 2, week_number: 1, weekly_weight: 200, weekly_feed_intake: 90, weekly_mortality: 0, total_chicks_count: 900, placement_date: "2026-03-01", is_active: true },
  { chick_placement_id: 21, flock_group_id: 6, flock_number: 2, week_number: 2, weekly_weight: 450, weekly_feed_intake: 110, weekly_mortality: 0, total_chicks_count: 900, placement_date: "2026-03-01", is_active: true },
  { chick_placement_id: 21, flock_group_id: 6, flock_number: 2, week_number: 3, weekly_weight: 800, weekly_feed_intake: 130, weekly_mortality: 0, total_chicks_count: 900, placement_date: "2026-03-01", is_active: true },
];

// ✅ ۱۴.۳ — fixture خطی برای تست mount/destroy (جای weeklyWeightSpec حذف‌شده)
const lineSpec = () => ({
  type: "line",
  data: {
    labels: ["هفتهٔ ۱", "هفتهٔ ۲", "هفتهٔ ۳"],
    datasets: [{ label: "روند", data: [1, 2, 3] }],
  },
  options: charts.baseOptions({ unit: "کیلوگرم" }),
});

// ============================================================
// ۱) کتابخانه و مشخصات خالص
// ============================================================
check(
  "۱۳.۲۳ · Chart.js در دسترس است و نام کتابخانه درست اعلام شده",
  charts.hasChartJs() === true && charts.PORTAL_CHART_LIB === "chart.js",
);

check(
  "۱۴.۳ · trendSpec: بدون داده/هفته ⇒ null (بی‌نمودار)",
  trend.trendSpec([]) === null &&
    trend.trendSpec(null) === null &&
    trend.trendSpec([{ weekly_weight: 100 }]) === null,
);

check(
  "۱۴.۳ · روند وزن: یک سری برای هر گله، پیش‌فرض آخرین گله، هفته‌به‌هفته",
  (() => {
    const spec = trend.trendSpec(trendRows, { indicator: "weight" });
    if (!spec) return false;
    const labels = spec.data.labels;
    const datasets = spec.data.datasets;
    return (
      spec.type === "line" &&
      labels.length === 3 &&
      labels[0] === "هفتهٔ ۱" &&
      labels[2] === "هفتهٔ ۳" &&
      datasets.length === 1 &&
      datasets[0].label.includes("گلهٔ ۲") &&
      datasets[0].data.length === 3 &&
      datasets[0].data[2] > 0 &&
      spec.options.plugins.legend.display === true
    );
  })(),
);

check(
  "۱۴.۳ · انتخاب دو گله ⇒ دو سری مستقل روی همان محور هفته",
  (() => {
    const spec = trend.trendSpec(trendRows, {
      indicator: "weight",
      flockKeys: ["g:5", "g:6"],
    });
    return (
      spec.data.datasets.length === 2 &&
      spec.data.datasets[0].label !== spec.data.datasets[1].label &&
      spec.data.datasets[0].borderColor !== spec.data.datasets[1].borderColor
    );
  })(),
);

check(
  "۱۳.۲۳ · tooltip عدد را فارسی و با واحد نشان می‌دهد",
  (() => {
    const options = charts.baseOptions({ unit: "کیلوگرم" });
    const label = options.plugins.tooltip.callbacks.label({
      parsed: { y: 420 },
    });
    return label.includes("۴۲۰") && label.includes("کیلوگرم");
  })(),
);

check(
  "۱۳.۲۳ · chartShellHtml: شناسهٔ canvas + escape عنوان",
  (() => {
    const html = charts.chartShellHtml({
      id: "portalChartWeight",
      title: '<script>alert(1)</script>',
      range: "۱ تا ۲",
      hint: "راهنما",
    });
    return (
      html.includes('canvas id="portalChartWeight"') &&
      html.includes("portal-chart__box") &&
      !html.includes("<script>alert(1)</script>") &&
      html.includes("&lt;script&gt;") &&
      charts.chartShellHtml({ id: "", title: "x" }) === ""
    );
  })(),
);

// ============================================================
// ۲) داشبورد و استاندارد نژاد
// ============================================================
const flocksSample = [
  {
    flockInfo: { flockNumber: 1, hallName: "سالن A", totalChicks: 1000 },
    data: {
      weighting: [0.18, 0.42, 0.76],
      loss: [2, 1, 3],
      feed: [10, 25, 40],
    },
  },
  {
    flockInfo: { flockNumber: 2, hallName: "سالن B", totalChicks: 1200 },
    data: {
      weighting: [0.2, 0.46, 0.8],
      loss: [1, 0, 2],
      feed: [12, 22, 38],
    },
  },
];

check(
  "۱۳.۲۳ · dashboardSpecs: بدون گله ⇒ هیچ نموداری",
  charts.dashboardSpecs({}) .length === 0 &&
    charts.dashboardSpecs({ flocks: [] }).length === 0,
);

check(
  "۱۳.۲۳ · dashboardSpecs: وزن/تلفات/دان پیش‌فرض و بقیه فقط با پرچم",
  (() => {
    const def = charts.dashboardSpecs({ flocks: flocksSample }, {}).map((item) => item.key);
    const withFlags = charts.dashboardSpecs(
      { flocks: flocksSample },
      { gain: true, fcr: true },
    ).map((item) => item.key);
    const off = charts.dashboardSpecs(
      { flocks: flocksSample },
      { weight: false, mortality: false, feed: false },
    ).map((item) => item.key);
    return (
      def.join(",") === "weight,mortality,feed" &&
      withFlags.join(",") === "weight,gain,mortality,feed,fcr" &&
      off.length === 0
    );
  })(),
);

check(
  "۱۳.۲۳ · dashboardSpecs: هر spec چندسری با برچسب گله/سالن دارد",
  (() => {
    const weight = charts
      .dashboardSpecs({ flocks: flocksSample }, {})
      .find((item) => item.key === "weight");
    if (!weight) return false;
    return (
      weight.spec.data.datasets.length === 2 &&
      weight.spec.data.labels.length === 3 &&
      weight.spec.data.datasets[0].data.join(",") === "0.18,0.42,0.76" &&
      weight.spec.data.datasets[0].label.includes("سالن A") &&
      weight.spec.options.plugins.legend.display === true
    );
  })(),
);

check(
  "۱۴.۱ · standardsSpec: خروجی واقعی /dashboard/analysis + انتخاب چندگله و بازه",
  (() => {
    const analysis = {
      flocks: [
        {
          flock: { id: 11, flockNumber: 1, hallName: "سالن A" },
          weeks: [
            { week_number: 1, weekly_weight: 180 },
            { week_number: 2, weekly_weight: 420 },
          ],
          standards: [
            { week_number: 1, target_weight: 200, min_weight: 180, max_weight: 220 },
            { week_number: 2, target_weight: 450, min_weight: 420, max_weight: 480 },
          ],
        },
        {
          flock: { id: 12, flockNumber: 2, hallName: "سالن B" },
          weeks: [{ week_number: 1, weekly_weight: 190 }],
          standards: [
            { week_number: 1, target_weight: 200, min_weight: 180, max_weight: 220 },
          ],
        },
      ],
    };
    const off = charts.standardsSpec(analysis, { standards: false });
    const spec = charts.standardsSpec(analysis, { standards: true });
    const band = charts.standardsSpec(analysis, {}, { selectedIds: [11, 12], showBand: true });
    const controls = charts.renderStandardsControls(analysis, { selectedIds: [11] });
    return (
      off === null &&
      Boolean(spec) &&
      spec.data.datasets.length === 2 &&
      spec.data.datasets[0].label.includes("واقعی") &&
      spec.data.datasets[0].data.join(",") === "180,420" &&
      spec.data.datasets[1].label.includes("استاندارد") &&
      spec.data.datasets[1].data.join(",") === "200,450" &&
      spec.data.datasets[1].borderDash.length === 2 &&
      Boolean(band) &&
      band.data.datasets.length === 6 &&
      band.data.datasets.some((row) => row.fill === "+1") &&
      controls.includes('data-standards-flock="11"') &&
      controls.includes('data-standards-band') &&
      charts.standardsSpec({ flocks: [] }, {}) === null &&
      charts.standardsSpec(null, {}) === null
    );
  })(),
);

check(
  "۱۴.۱ · FCR: دان تجمعی ÷ (وزن × جوجهٔ زنده) با سه رقم اعشار",
  (() => {
    const series = renderer.farmChartSeries.fcr([
      {
        flockInfo: { flockNumber: 1, hallName: "سالن A", totalChicks: 1000 },
        data: { weighting: [0.5], loss: [0], feed: [670] },
      },
    ]);
    // 670 / (0.5kg × 1000) = 1.34
    return series[0].values.join(",") === "1.34";
  })(),
);

check(
  "۱۴.۱ · نمودار روند: چند گله/چند سالن با تجمیع دان و FCR تجمعی",
  (() => {
    const rows = [
      {
        week_number: 1,
        weekly_weight: 0.2,
        weekly_mortality: 0,
        weekly_feed_intake: 100,
        chick_placement_id: 1,
        flock_group_id: 7,
        flock_number: 3,
        total_chicks_count: 1000,
        hall_id: 1,
      },
      {
        week_number: 1,
        weekly_weight: 0.22,
        weekly_mortality: 0,
        weekly_feed_intake: 120,
        chick_placement_id: 2,
        flock_group_id: 7,
        flock_number: 3,
        total_chicks_count: 1000,
        hall_id: 2,
      },
      {
        week_number: 2,
        weekly_weight: 0.5,
        weekly_mortality: 10,
        weekly_feed_intake: 300,
        chick_placement_id: 1,
        flock_group_id: 7,
        flock_number: 3,
        total_chicks_count: 1000,
        hall_id: 1,
      },
      {
        week_number: 2,
        weekly_weight: 0.52,
        weekly_mortality: 10,
        weekly_feed_intake: 320,
        chick_placement_id: 2,
        flock_group_id: 7,
        flock_number: 3,
        total_chicks_count: 1000,
        hall_id: 2,
      },
    ];
    const options = trend.trendFlockOptions(rows);
    const weight = trend.trendSpec(rows, {
      indicator: "weight",
      flockKeys: ["g:7"],
    });
    const feed = trend.trendSpec(rows, {
      indicator: "feed",
      flockKeys: ["g:7"],
    });
    const fcr = trend.trendSpec(rows, {
      indicator: "fcr",
      flockKeys: ["g:7"],
    });
    const singleWeek = trend.trendSpec(rows, {
      indicator: "weight",
      flockKeys: ["g:7"],
      fromWeek: "2",
      toWeek: "2",
    });
    // بازهٔ کهنهٔ گلهٔ قبلی (هفتهٔ ۹) نباید نمودار را خالی کند
    const staleRange = trend.trendSpec(rows, {
      indicator: "weight",
      flockKeys: ["g:7"],
      fromWeek: "9",
      toWeek: "12",
    });
    const controls = trend.renderTrendControls(rows, {
      flockKeys: ["g:7"],
      fromWeek: "9",
    });
    return (
      options.length === 1 &&
      options[0].hallCount === 2 &&
      weight.data.datasets[0].data.join(",") === "0.21,0.51" &&
      feed.data.datasets[0].data.join(",") === "220,620" &&
      fcr.data.datasets[0].data.join(",") === "0.524,0.832" &&
      singleWeek.data.labels.join(",") === "هفتهٔ ۲" &&
      staleRange.data.labels.join(",") === "هفتهٔ ۲" &&
      /<option value="2" selected>هفتهٔ ۲<\/option>/.test(controls) &&
      trend.renderTrendControls(rows, { flockKeys: ["g:7"] }).includes('data-trend-indicator')
    );
  })(),
);

// ============================================================
// ۳) mount / destroy / resize (اجرای واقعی با Chart قلابی)
// ============================================================
check(
  "۱۳.۲۳ · mount: نمونه ساخته و ثبت می‌شود و spec درست می‌رسد",
  (() => {
    FakeChart.instances = [];
    const chart = charts.mountChart(
      canvasOf("portalChartWeight"),
      lineSpec(),
    );
    return (
      Boolean(chart) &&
      charts.chartCount() === 1 &&
      chart.spec.data.datasets[0].data.length === 3
    );
  })(),
);

check(
  "۱۳.۲۳ · mount دوباره ⇒ نمونهٔ قبلی destroy می‌شود (ضد نشتی)",
  (() => {
    const first = FakeChart.instances[0];
    charts.mountChart(canvasOf("portalChartWeight"), lineSpec());
    return (
      first.destroyed === true &&
      FakeChart.instances.length === 2 &&
      charts.chartCount() === 1
    );
  })(),
);

check(
  "۱۳.۲۳ · mount با canvas نامعتبر یا spec خالی ⇒ null و بدون استثنا",
  charts.mountChart(null, lineSpec()) === null &&
    charts.mountChart(canvasOf(), null) === null &&
    charts.mountChart({ id: "x" }, lineSpec()) === null,
);

check(
  "۱۳.۲۳ · destroyChart: ناموجود ⇒ false، موجود ⇒ true و خروج از رجیستری",
  (() => {
    const before = charts.chartCount();
    const missing = charts.destroyChart("nope");
    const ok = charts.destroyChart("portalChartWeight");
    return (
      before === 1 &&
      missing === false &&
      ok === true &&
      charts.chartCount() === 0 &&
      FakeChart.instances.every((item) => item.destroyed === true)
    );
  })(),
);

check(
  "۱۳.۲۳ · destroyChartsIn: همهٔ canvasهای یک ظرف پاک می‌شوند",
  (() => {
    charts.mountChart(canvasOf("portalDashChart-weight"), lineSpec());
    charts.mountChart(canvasOf("portalDashChart-feed"), lineSpec());
    const root = {
      querySelectorAll: () => [
        { id: "portalDashChart-weight" },
        { id: "portalDashChart-feed" },
        { id: "unknown" },
      ],
    };
    const destroyed = charts.destroyChartsIn(root);
    return destroyed === 2 && charts.chartCount() === 0 && charts.destroyChartsIn(null) === 0;
  })(),
);

check(
  "۱۳.۲۳ · resizeCharts: همهٔ نمونه‌های زنده resize می‌شوند",
  (() => {
    FakeChart.instances = [];
    const chart = charts.mountChart(
      canvasOf("portalChartStandards"),
      lineSpec(),
    );
    const resized = charts.resizeCharts();
    const cleared = charts.destroyAllCharts();
    return resized === 1 && chart.resized === 1 && cleared === 0 && charts.chartCount() === 0;
  })(),
);


// ============================================================
// ۴) fallback: بدون Chart.js هیچ‌چیز نمی‌شکند
// ============================================================
check(
  "۱۳.۲۳ · بدون window.Chart: سازنده‌ها رشتهٔ خالی می‌دهند (SVG جای آن)",
  (() => {
    const saved = globalThis.window.Chart;
    globalThis.window.Chart = undefined;
    const noLib = charts.hasChartJs();
    const weekly = trend.renderTrendLiveChart(trendRows, { indicator: "weight" }, "portalChartWeight");
    const dash = charts.renderDashboardLiveCharts({ flocks: flocksSample }, {});
    const standards = charts.renderStandardsLiveChart(
      { flocks: flocksSample.map((row) => ({ ...row, data: { weighting: [10, 20], target: [12, 22] } })) },
      {},
    );
    const mounted = charts.mountChartById("portalChartWeight", lineSpec());
    globalThis.window.Chart = saved;
    return (
      noLib === false &&
      weekly === "" &&
      dash === "" &&
      standards === "" &&
      mounted === null &&
      charts.hasChartJs() === true
    );
  })(),
);

check(
  "۱۳.۲۳ · با Chart.js: پوستهٔ نمودار هفته/داشبورد/استاندارد ساخته می‌شود",
  (() => {
    const weekly = trend.renderTrendLiveChart(trendRows, { indicator: "weight" }, "portalChartWeight");
    const dash = charts.renderDashboardLiveCharts({ flocks: flocksSample }, {});
    return (
      weekly.includes('canvas id="portalChartWeight"') &&
      weekly.includes("روند وزن هفتگی") &&
      dash.includes('canvas id="portalDashChart-weight"') &&
      dash.includes('canvas id="portalDashChart-feed"') &&
      !dash.includes("portalDashChart-fcr")
    );
  })(),
);

check(
  "۱۴.۳ · mountTrendLiveChart پوستهٔ واقعی کارت نمودار را پر می‌کند",
  (() => {
    FakeChart.instances = [];
    const chart = trend.mountTrendLiveChart(trendRows, { indicator: "weight" }, "portalChartWeight");
    const cleared = charts.destroyAllCharts();
    return Boolean(chart) && chart.spec.type === "line" && cleared === 0;
  })(),
);

// ============================================================
// ۵) سیم‌کشی صفحه/سرویس/استایل
// ============================================================
check(
  "۱۳.۲۳ · بارگذاری تنبل Chart.js از node_modules + ماژول + استایل",
  // ✅ بازبینی UI: تگ استاتیک <script src="…/chart.umd.min.js"> از HTML حذف شد
  //    (۲۰۴KB از مسیر اولیه بیرون رفت) و مسیر هم‌مبدأ در portal.charts.js است.
  !/<script[^>]+node_modules\/chart\.js/.test(HTML) &&
    /src="\/features\/portal\/portal\.charts\.js"/.test(HTML) &&
    /href="\/features\/portal\/portal\.charts\.css"/.test(HTML) &&
    /CHART_SCRIPT_PATH[\s\S]{0,40}"\/node_modules\/chart\.js\/dist\/chart\.umd\.min\.js"/.test(
      CHARTS,
    ) &&
    /export const ensureChartJs/.test(CHARTS) &&
    /await ensureChartJs\(\)/.test(SERVICE) &&
    /await ensureChartJs\(\)/.test(EXTRA_ALL) &&
    !/\b(apexcharts|echarts|highcharts)\b|\bd3\b/i.test(HTML),
);

check(
  "۱۳.۲۳ · portal.charts.css: جعبهٔ canvas ارتفاع صریح دارد (ضد نمودار نامرئی)",
  /\.portal-chart__box\s*\{[^}]*height:\s*\d+px/s.test(CSS) &&
    /\.portal-chart__box > canvas\s*\{/.test(CSS) &&
    /@media \(min-width: 768px\)/.test(CSS) &&
    !/position:\s*fixed/.test(CSS),
);

check(
  "۱۴.۳ · سرویس: نمودار وزن به‌تفکیک گله + fallback SVG چندخطی",
  /renderTrendLiveChart\(items, state, "portalChartWeight"\)/.test(SERVICE) &&
    /mountTrendLiveChart\(items, state, "portalChartWeight"\)/.test(SERVICE) &&
    /renderTrendFallback\(items, state\) \|\| renderWeeklyChart\(items\)/.test(
      SERVICE,
    ) &&
    /renderTrendControls\(items, state\)/.test(SERVICE) &&
    /resizeCharts\(\)/.test(SERVICE),
);

check(
  "۱۴.۱ · داشبورد: نمودارها/استاندارد/روند live هستند و SVG fallback دارند",
  /renderDashboardLiveCharts\(state\.charts, allowed\)/.test(EXTRA_ALL) &&
    /mountDashboardLiveCharts\(state\.charts, allowed\)/.test(EXTRA_ALL) &&
    /renderStandardsLiveChart\(state\.analysis \|\| \{\}, allowed, options\)/.test(EXTRA_ALL) &&
    /mountStandardsLiveChart\(state\.analysis \|\| \{\}, allowed, options\)/.test(EXTRA_ALL) &&
    /renderTrendLiveChart\(trend\.weeks, trend\)/.test(EXTRA_ALL) &&
    /mountTrendLiveChart\(trend\.weeks, trend\)/.test(EXTRA_ALL) &&
    /destroyChartsIn\(chartsBox\)/.test(EXTRA_ALL) &&
    /renderDashboardCharts\(state\.charts, \{ charts: allowed \}\)/.test(EXTRA_ALL),
);

check(
  "۱۳.۲۳ · سری‌های Chart.js از همان منبع SVG می‌آیند (بدون واگرایی عددی)",
  /export const farmChartSeries/.test(RENDERER) &&
    /farmChartSeries\b/.test(CHARTS) &&
    /weight: \(flocks = \[\]\) => seriesFrom\(flocks, "weighting"\)/.test(RENDERER),
);

// ============================================================
// ۶) ثبت در npm و دروازهٔ کیفیت
// ============================================================
check(
  "۱۳.۲۳ · اسکریپت npm و gate این گارد را می‌شناسند",
  (() => {
    try {
      const pkg = JSON.parse(PKG);
      return (
        pkg.scripts?.["test:portal-charts"] === "node portal-charts-test.mjs" &&
        /test:portal-charts/.test(GATE) &&
        /test:portal-charts/.test(GATE_PS1)
      );
    } catch {
      return false;
    }
  })(),
);

// ============================================================
// جمع‌بندی
// ============================================================
const passed = results.filter(Boolean).length;
console.log("");
console.log("============================================================");
console.log(`  نمودارهای پورتال (Chart.js) — ${passed}/${results.length} بررسی`);
console.log("============================================================");

if (passed !== results.length) {
  console.log(`\n❌ ${results.length - passed} بررسی ناموفق`);
  process.exitCode = 1;
  console.log("FAIL - گارد نمودارهای پورتال شکست خورد");
} else {
  console.log("GATE-PASS - نمودارهای پورتال سالم‌اند");
}

