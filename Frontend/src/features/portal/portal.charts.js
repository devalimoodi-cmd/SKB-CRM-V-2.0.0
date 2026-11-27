// ============================================================
// features/portal/portal.charts.js
// ✅ موج ۱۳.۲۳ — نمودارهای واقعی پورتال مشتری با Chart.js
// ------------------------------------------------------------
//  چرا؟
//   • تا ۱۳.۲۲ پورتال فقط SVG دست‌ساز داشت (`renderWeeklyChart`):
//     بدون tooltip تعاملی، بدون legend، بدون بزرگ‌نمایی و بدون
//     ریسپانسیو سیال؛ کارشناس اما از ۱۳.۲ همان Chart.js را دارد.
//   • حالا مشتری همان تجربه را می‌بیند (همان کتابخانهٔ node_modules،
//     همان تم `chart-theme.service` که app.service.init می‌کند).
//
//  🔒 قواعد:
//   ۱) هیچ import/CDN در این فایل نیست؛ کتابخانه از HTML و از
//      node_modules می‌آید (`window.Chart`).
//   ۲) اگر `window.Chart` نبود (آفلاین/بلاک‌شده)، همهٔ سازنده‌ها
//      `""` برمی‌گردانند و رندرر SVG قبلی جایش را می‌گیرد ⇒ هیچ
//      بخشی از پورتال به کتابخانه وابسته نمی‌شود.
//   ۳) هر canvas پیش از ساخت دوباره destroy می‌شود (ضد نشتی حافظه).
//   ۴) شماره‌ها با `faNumber` فارسی می‌شوند؛ برچسب‌ها متن ثابت
//      همین فایل‌اند (هیچ متن کاربر بدون escape در HTML نمی‌نشیند).
//   ۵) سری‌های داده از `portal.renderer.js` می‌آید (یک منبع با
//      نمودار SVG) ⇒ دو نسخهٔ واگرا نداریم.
// ============================================================
import { escapeHtml } from "../../core/utils/string.utils.js";
import { faNumber, farmChartSeries } from "./portal.renderer.js";

// نام کتابخانه برای گارد/مستندات (منبع حقیقت: package.json)
export const PORTAL_CHART_LIB = "chart.js";
export const PORTAL_CHART_SELECTOR = "canvas[id]";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

// رجیستری نمودارهای زنده: canvasId → Chart (برای destroy/resize)
const REGISTRY = new Map();

const chartLib = () =>
  typeof window !== "undefined" && window.Chart ? window.Chart : null;

export const hasChartJs = () => Boolean(chartLib());

// ============================================================
// ✅ بارگذاری تنبل کتابخانه (بازبینی UI)
// ------------------------------------------------------------
// پیش از این chart.umd.min.js در HTML صفحه بود ⇒ ۲۰۴KB روی **هر**
// بازدید دانلود و پارس می‌شد، حتی اگر مشتری هیچ نموداری نداشته باشد.
// حالا فقط وقتی تبی که نمودار دارد باز شود این تابع صدا زده می‌شود.
// 🔒 قواعد:
//   ۱) مسیر هم‌مبدأ (node_modules خودِ سرور) — نه CDN؛ CSP پورتال
//      برای اسکریپت فقط 'self' را می‌پذیرد.
//   ۲) فقط یک‌بار تلاش می‌شود؛ نتیجه (موفق/ناموفق) در ماژول می‌ماند.
//   ۳) شکست یا تایم‌اوت ⇒ false و بدون پرتاب خطا؛ همان SVG دست‌ساز
//      ۱۳.۴ جایگزین می‌شود (هیچ بخشی نمی‌شکند).
// ============================================================
export const CHART_SCRIPT_PATH =
  "/node_modules/chart.js/dist/chart.umd.min.js";

let chartLoadPromise = null;

export const ensureChartJs = (timeoutMs = 5000) => {
  if (hasChartJs()) return Promise.resolve(true);
  if (chartLoadPromise) return chartLoadPromise;
  if (typeof document === "undefined" || !document.createElement) {
    return Promise.resolve(false);
  }

  chartLoadPromise = new Promise((resolve) => {
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      resolve(Boolean(ok) && hasChartJs());
    };

    const selector = `script[src="${CHART_SCRIPT_PATH}"]`;
    const existing = document.querySelector(selector);
    const script = existing || document.createElement("script");
    script.addEventListener("load", () => finish(true), { once: true });
    script.addEventListener("error", () => finish(false), { once: true });

    if (!existing) {
      script.src = CHART_SCRIPT_PATH;
      script.async = true;
      document.head.appendChild(script);
    }

    setTimeout(() => finish(hasChartJs()), timeoutMs);
  });

  // شکست ⇒ اجازهٔ تلاش دوباره در باز شدن تبِ بعدی
  chartLoadPromise.then((ok) => {
    if (!ok) chartLoadPromise = null;
  });

  return chartLoadPromise;
};

const reduceMotion = () => {
  try {
    return Boolean(
      typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia(REDUCED_MOTION_QUERY).matches,
    );
  } catch {
    return false;
  }
};

// خواندن رنگ‌های تم از CSS (بدون ورود به جزئیات تم روشن/تیره)
const cssVar = (name, fallback) => {
  try {
    if (typeof document === "undefined" || !document.documentElement) return fallback;
    const value = window
      .getComputedStyle(document.documentElement)
      .getPropertyValue(name);
    return String(value || "").trim() || fallback;
  } catch {
    return fallback;
  }
};

export const chartThemeColors = () => ({
  primary: cssVar("--primary", "#2c7a6e"),
  primarySoft: cssVar("--primary-soft", "rgba(44, 122, 110, 0.16)"),
  text: cssVar("--text-main", "#0f172a"),
  muted: cssVar("--text-light", "#64748b"),
  border: cssVar("--border", "#e2e8f0"),
  danger: cssVar("--danger", "#dc2626"),
  warning: cssVar("--warning", "#d97706"),
  success: cssVar("--success", "#16a34a"),
});

export const SERIES_PALETTE = [
  "#2f6fed",
  "#16a34a",
  "#d97706",
  "#7c3aed",
  "#dc2626",
];

// پاک‌سازی متن برای درج در HTML پوسته (هم‌قاعده با رندرر اصلی)

// ============================================================
// ۱) گزینه‌های مشترک (RTL + فارسی + ریسپانسیو + حرکت احترام‌آمیز)
// ============================================================
export const baseOptions = ({ unit = "", legend = false, decimals = 0 } = {}) => {
  const colors = chartThemeColors();
  const digits = Math.max(0, Math.min(3, Number(decimals) || 0));
  const formatValue = (value) => {
    const number = Number(value);
    if (!Number.isFinite(number)) return "—";
    return faNumber(number, { digits, group: digits === 0 });
  };
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: reduceMotion() ? false : { duration: 500 },
    interaction: { mode: "index", intersect: false },
    layout: { padding: 2 },
    plugins: {
      legend: {
        display: Boolean(legend),
        position: "bottom",
        rtl: true,
        labels: {
          boxWidth: 10,
          boxHeight: 10,
          usePointStyle: true,
          color: colors.text,
        },
      },
      tooltip: {
        rtl: true,
        textDirection: "rtl",
        backgroundColor: colors.text,
        // ✅ موج ۱۳.۲۶ — حباب tooltip خواندنی‌تر (فاصلهٔ داخلی + گوشهٔ گرد)
        padding: 10,
        cornerRadius: 8,
        titleFont: { family: "inherit" },
        bodyFont: { family: "inherit" },
        callbacks: {
          label: (context) => {
            const text = formatValue(context.parsed && context.parsed.y);
            return ` ${text}${unit ? ` ${unit}` : ""}`;
          },
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        ticks: {
          color: colors.muted,
          font: { family: "inherit" },
          // ✅ موج ۱۳.۲۵ — با ۲۰ هفته برچسب‌ها روی هم می‌افتادند
          autoSkip: true,
          maxTicksLimit: 8,
          maxRotation: 0,
          minRotation: 0,
        },
      },
      y: {
        beginAtZero: true,
        // ✅ موج ۱۳.۲۶ — خطوط راهنمای نقطه‌چین تا داده پیش‌زمینه نماند
        grid: { color: colors.border, borderDash: [4, 4], drawTicks: false },
        border: { display: false },
        ticks: {
          color: colors.muted,
          font: { family: "inherit" },
          // ✅ موج ۱۳.۲۵ — عددهای محور با جداکنندهٔ هزارگان («۱٬۲۰۰»)
          //    و حداکثر ۶ خط تا برچسب‌ها شلوغ نشوند.
          maxTicksLimit: 6,
          callback: (value) => formatValue(value),
        },
      },
    },
  };
};

// ============================================================
// ۲) پوستهٔ canvas (فقط HTML؛ mount جدا انجام می‌شود)
// ============================================================
// ============================================================
// ۲.۱) جدول دادهٔ نمودار (fallback متنی + دسترس‌پذیری)
// ------------------------------------------------------------
// ✅ موج ۱۳.۲۵ — چرا؟
//   • canvas برای صفحه‌خوان فقط «تصویر» است؛ عددها در tooltip هستند
//     و tooltip با لمس/کیبورد باز نمی‌شود.
//   • اگر Chart.js بارگذاری نشود (آفلاین/بلاک)، داده نباید گم شود.
//   • «معنای داده فقط با رنگ» هم از بین می‌رود (کوررنگی).
//  ورودی: همان spec خالص. خروجی: [{ label, values: [{name, value}] }]
export const specSummaryRows = (spec) => {
  const labels = Array.isArray(spec?.data?.labels) ? spec.data.labels : [];
  const datasets = Array.isArray(spec?.data?.datasets) ? spec.data.datasets : [];
  if (!labels.length || !datasets.length) return [];

  return labels.map((label, index) => ({
    label: String(label ?? ""),
    values: datasets.map((dataset) => ({
      name: String(dataset?.label || ""),
      value: Array.isArray(dataset?.data) ? dataset.data[index] : null,
    })),
  }));
};

// جدول <details> از ردیف‌های بالا (بدون ردیف ⇒ رشتهٔ خالی ⇒ بدون تغییر در پوسته)
const chartDataTableHtml = (title, rows, decimals = 0) => {
  const list = (Array.isArray(rows) ? rows : []).filter(
    (row) => row && Array.isArray(row.values) && row.values.some((cell) => cell && cell.name),
  );
  if (!list.length) return "";

  const heads = list[0].values
    .filter((cell) => cell && cell.name)
    .map((cell) => String(cell.name));

  const body = list
    .map((row) => {
      const cells = row.values
        .filter((cell) => cell && cell.name)
        .map(
          (cell) =>
            `<td>${escapeHtml(
              faNumber(cell.value, {
                digits: Math.max(0, Math.min(3, Number(decimals) || 0)),
                group: !Number(decimals),
              }),
            )}</td>`,
        )
        .join("");
      return `<tr><td>${escapeHtml(row.label)}</td>${cells}</tr>`;
    })
    .join("");

  return `<details class="portal-chart__data">
        <summary>دادهٔ این نمودار (${faNumber(list.length)} ردیف)</summary>
        <div class="portal-chart__data-wrap">
          <table class="portal-table">
            <caption>${escapeHtml(title)}</caption>
            <thead>
              <tr><th scope="col">هفته</th>${heads
                .map((head) => `<th scope="col">${escapeHtml(head)}</th>`)
                .join("")}</tr>
            </thead>
            <tbody>${body}</tbody>
          </table>
        </div>
      </details>`;
};

export const chartShellHtml = ({
  id,
  title,
  range = "",
  hint = "",
  height = "",
  rows = [],
  decimals = 0,
}) => {
  const key = String(id || "").trim();
  if (!key) return "";
  const dataTable = chartDataTableHtml(title, rows, decimals);
  return `
    <figure class="portal-chart portal-chart--live" data-chart-id="${escapeHtml(key)}">
      <figcaption class="portal-chart__head">
        <span class="portal-chart__title">${escapeHtml(title)}</span>
        ${range ? `<span class="portal-chart__range">${escapeHtml(range)}</span>` : ""}
      </figcaption>
      <div class="portal-chart__box"${height ? ` style="height:${escapeHtml(height)}"` : ""}>
        <canvas id="${escapeHtml(key)}" role="img" aria-label="${escapeHtml(title)}"></canvas>
      </div>
      ${hint ? `<p class="portal-chart__hint">${escapeHtml(hint)}</p>` : ""}
      ${dataTable}
    </figure>`;
};

// ============================================================
// ۳) مشخصات نمودارها (spec) — خالص و قابل تست بدون DOM واقعی
// ============================================================
export const weeklyWeightSpec = (items = []) => {
  const rows = (Array.isArray(items) ? items : [])
    .filter((row) => Number.isFinite(Number(row.weekly_weight)))
    .slice(-20)
    .map((row, index) => ({
      label: `هفتهٔ ${faNumber(Number(row.week_number) || index + 1)}`,
      value: Number(row.weekly_weight),
    }));

  if (rows.length < 2) return null;
  const colors = chartThemeColors();

  return {
    type: "line",
    data: {
      labels: rows.map((row) => row.label),
      datasets: [
        {
          label: "وزن هفتگی (کیلوگرم)",
          data: rows.map((row) => row.value),
          borderColor: colors.primary,
          backgroundColor: colors.primarySoft,
          borderWidth: 2,
          tension: 0.35,
          fill: true,
          pointRadius: 3,
          pointHoverRadius: 6,
          pointBackgroundColor: colors.primary,
        },
      ],
    },
    options: baseOptions({ unit: "کیلوگرم" }),
  };
};

// سری‌های داشبورد — هر کلید فقط اگر سرور مجاز داده باشد
const DASHBOARD_SERIES = [
  { key: "weight", title: "وزن هفتگی (کیلوگرم)", unit: "کیلوگرم", type: "line", source: "weight" },
  { key: "gain", title: "افزایش وزن هفتگی (کیلوگرم)", unit: "کیلوگرم", type: "line", source: "gain" },
  { key: "mortality", title: "تلفات هفتگی (قطعه)", unit: "", type: "bar", source: "loss" },
  {
    key: "feed",
    title: "مصرف دان هفتگی (کیلوگرم)",
    unit: "کیلوگرم",
    type: "bar",
    source: "feed",
  },
  {
    key: "fcr",
    title: "ضریب تبدیل غذایی تجمعی",
    unit: "",
    type: "line",
    source: "fcr",
    decimals: 3,
  },
];

const seriesToDatasets = ({ series, type }) => {
  return (Array.isArray(series) ? series : [])
    .filter((row) => Array.isArray(row.values) && row.values.some((v) => Number(v) > 0))
    .map((row, index) => {
      const color = SERIES_PALETTE[index % SERIES_PALETTE.length];
      const base = {
        label: row.name || "گله",
        data: row.values.map((value) => Number(value) || 0),
        borderWidth: 2,
        tension: 0.3,
      };
      if (type === "bar") {
        return {
          type: "bar",
          ...base,
          backgroundColor: color,
          borderColor: color,
          // ✅ موج ۱۳.۲۶ — گوشهٔ گرد و میلهٔ باریک‌تر برای ظاهر تمیزتر
          borderRadius: 8,
          borderSkipped: false,
          maxBarThickness: 28,
        };
      }
      return {
        type: "line",
        ...base,
        borderColor: color,
        backgroundColor: "transparent",
        pointRadius: 2,
        pointHoverRadius: 5,
        borderDash: index === 0 ? [] : [4, 3],
        spanGaps: true,
      };
    });
};

export const dashboardSpecs = (data = {}, flags = {}) => {
  const flocks = Array.isArray(data.flocks) ? data.flocks : [];
  if (!flocks.length) return [];

  return DASHBOARD_SERIES.filter((item) => {
    // وزن/تلفات/دان پیش‌فرض باز؛ بقیه فقط با پرچم صریح سرور
    if (item.key === "weight" || item.key === "mortality" || item.key === "feed") {
      return flags[item.key] !== false;
    }
    return Boolean(flags[item.key]);
  })
    .map((item) => {
      const source = farmChartSeries[item.source];
      const series = typeof source === "function" ? source(flocks) : [];
      const datasets = seriesToDatasets({ ...item, series });
      if (!datasets.length) return null;
      const count = Math.max(...datasets.map((row) => row.data.length));
      return {
        key: item.key,
        title: item.title,
        unit: item.unit,
        decimals: item.decimals || 0,
        spec: {
          type: item.type,
          data: {
            labels: Array.from(
              { length: count },
              (_, index) => `هفتهٔ ${faNumber(index + 1)}`,
            ),
            datasets,
          },
          options: baseOptions({
            unit: item.unit,
            legend: datasets.length > 1,
            decimals: item.decimals || 0,
          }),
        },
      };
    })
    .filter(Boolean);
};

// نام نمایشی یک گله در نمودار استاندارد (بدون HTML خام)
const standardsFlockName = (row, index = 0) => {
  const info = (row && row.flock) || {};
  const parts = [];
  if (info.flockNumber) parts.push(`گلهٔ ${faNumber(info.flockNumber)}`);
  else parts.push(`گلهٔ ${faNumber(index + 1)}`);
  if (info.hallName) parts.push(String(info.hallName));
  return parts.join(" · ");
};

const standardsFlockId = (row) => {
  const id = Number(row && row.flock && row.flock.id);
  return Number.isInteger(id) && id > 0 ? id : null;
};

// انتخاب گله‌ها: پیش‌فرض «گلهٔ اول تحلیل» (آخرین دوره)، حداکثر ۵ گله.
const standardsSelectedIds = (analysis, options = {}) => {
  const source = analysis && typeof analysis === "object" ? analysis : {};
  const flocks = Array.isArray(source.flocks) ? source.flocks : [];
  const allIds = flocks.map(standardsFlockId).filter(Boolean);
  const requested = Array.isArray(options.selectedIds)
    ? options.selectedIds.map(Number).filter((id) => allIds.includes(id))
    : [];
  const chosen = requested.length ? requested : allIds.slice(0, 1);
  return chosen.slice(0, 5);
};

// کنترل‌های انتخاب گله + بازهٔ حداقل/حداکثر (HTML خالص و escaped)
export const renderStandardsControls = (analysis = {}, options = {}) => {
  const source = analysis && typeof analysis === "object" ? analysis : {};
  const flocks = Array.isArray(source.flocks) ? source.flocks : [];
  if (!flocks.length) return "";
  const selected = new Set(standardsSelectedIds(analysis, options));
  const atLimit = selected.size >= 5;

  // ✅ گروه‌بندی بر اساس گله؛ هر گروه، سالن‌های همان گله را در چند چیپ
  // کوچک نشان می‌دهد. خودِ data-standards-flock (شناسهٔ سری) تغییر نکرده
  // تا منطق انتخاب/رندر نمودار در portal.extra.js دست‌نخورده بماند.
  const groups = new Map();
  flocks.forEach((row, index) => {
    const id = standardsFlockId(row);
    if (!id) return;
    const info = (row && row.flock) || {};
    const flockNumber = info.flockNumber ?? info.flock_number ?? info.id;
    const groupKey = String(flockNumber ?? "").trim() || `row-${index}`;
    if (!groups.has(groupKey)) {
      groups.set(groupKey, {
        label: flockNumber ? `گلهٔ ${faNumber(flockNumber)}` : "گله",
        rows: [],
      });
    }
    groups.get(groupKey).rows.push({ row, index, id });
  });

  const items = Array.from(groups.values())
    .map(
      (group) => `
      <div class="portal-chart__flock-group">
        <div class="portal-chart__flock-group-title">${escapeHtml(group.label)}</div>
        <div class="portal-chart__flock-halls">
          ${group.rows
            .map(({ row, index, id }) => {
              const checked = selected.has(id);
              const hallName =
                String((row && row.flock && row.flock.hallName) ?? "").trim() ||
                standardsFlockName(row, index);
              return `<label class="portal-chart__filter-item">
                <input type="checkbox" data-standards-flock="${id}"${
                  checked ? " checked" : ""
                }${!checked && atLimit ? " disabled" : ""}>
                <span>${escapeHtml(hallName)}</span>
              </label>`;
            })
            .join("")}
        </div>
      </div>`,
    )
    .join("");

  return `<details class="portal-chart__filters portal-chart__filters--collapsible" data-standards-controls>
    <summary class="portal-chart__filter-head">
      <span class="portal-chart__filter-title">انتخاب گله و سالن</span>
      <span class="portal-chart__filter-note">${faNumber(selected.size)} انتخاب از حداکثر ۵</span>
    </summary>
    <div class="portal-chart__flock-list">${items}</div>
    <label class="portal-chart__filter-item portal-chart__filter-item--wide">
      <input type="checkbox" data-standards-band${options.showBand ? " checked" : ""}>
      <span>نمایش بازهٔ حداقل/حداکثر استاندارد</span>
    </label>
  </details>`;
};

export const standardsSpec = (analysis = {}, flags = {}, options = {}) => {
  if (flags && flags.standards === false) return null;
  const source = analysis && typeof analysis === "object" ? analysis : {};
  const flocks = Array.isArray(source.flocks) ? source.flocks : [];
  if (!flocks.length) return null;
  const colors = chartThemeColors();
  const selected = new Set(standardsSelectedIds(analysis, options));

  // محور هفته‌ها = اجتماع هفته‌های واقعی و استانداردِ گله‌های انتخابی
  const weekSet = new Set();
  flocks.forEach((row) => {
    if (!selected.has(standardsFlockId(row))) return;
    (Array.isArray(row.weeks) ? row.weeks : []).forEach((week) => {
      const num = Number(week.week_number);
      if (Number.isInteger(num) && num > 0) weekSet.add(num);
    });
    (Array.isArray(row.standards) ? row.standards : []).forEach((standard) => {
      const num = Number(standard.week_number);
      if (Number.isInteger(num) && num > 0) weekSet.add(num);
    });
  });
  const weekNumbers = [...weekSet].sort((a, b) => a - b);
  if (!weekNumbers.length) return null;

  const datasets = [];
  let firstSelected = true;
  flocks.forEach((row, index) => {
    if (!selected.has(standardsFlockId(row))) return;
    const name = standardsFlockName(row, index);
    const color = SERIES_PALETTE[index % SERIES_PALETTE.length];
    const actualByWeek = new Map(
      (Array.isArray(row.weeks) ? row.weeks : []).map((week) => [
        Number(week.week_number),
        Number(week.weekly_weight) || 0,
      ]),
    );
    const standardByWeek = new Map(
      (Array.isArray(row.standards) ? row.standards : []).map((standard) => [
        Number(standard.week_number),
        standard,
      ]),
    );

    const actual = weekNumbers.map((week) => actualByWeek.get(week) || 0);
    const target = weekNumbers.map((week) => {
      const standard = standardByWeek.get(week);
      return standard ? Number(standard.target_weight) || 0 : 0;
    });
    const minBand = weekNumbers.map((week) => {
      const standard = standardByWeek.get(week);
      return standard ? Number(standard.min_weight) || 0 : 0;
    });
    const maxBand = weekNumbers.map((week) => {
      const standard = standardByWeek.get(week);
      return standard ? Number(standard.max_weight) || 0 : 0;
    });

    if (actual.some((value) => Number(value) > 0)) {
      datasets.push({
        type: "line",
        label: `${name} — واقعی`,
        data: actual,
        borderColor: color,
        backgroundColor: "transparent",
        borderWidth: 2,
        pointRadius: 2,
        pointHoverRadius: 5,
        tension: 0.3,
        spanGaps: true,
      });
    }
    if (target.some((value) => Number(value) > 0)) {
      datasets.push({
        type: "line",
        label: `${name} — استاندارد نژاد`,
        data: target,
        borderColor: colors.muted,
        backgroundColor: "transparent",
        borderWidth: 2,
        borderDash: [5, 4],
        pointRadius: 0,
        tension: 0.3,
        spanGaps: true,
      });
    }

    // بازهٔ حداقل/حداکثر فقط برای اولین گلهٔ انتخابی (خوانایی با چند گله)
    if (firstSelected && options.showBand && maxBand.some((value) => Number(value) > 0)) {
      datasets.push({
        type: "line",
        label: `${name} — حداکثر استاندارد`,
        data: maxBand,
        borderColor: "rgba(100, 116, 139, 0.35)",
        backgroundColor: "rgba(100, 116, 139, 0.12)",
        borderWidth: 1,
        pointRadius: 0,
        fill: "+1",
        tension: 0.3,
      });
      datasets.push({
        type: "line",
        label: `${name} — حداقل استاندارد`,
        data: minBand,
        borderColor: "rgba(100, 116, 139, 0.35)",
        backgroundColor: "transparent",
        borderWidth: 1,
        borderDash: [2, 3],
        pointRadius: 0,
        tension: 0.3,
      });
    }
    firstSelected = false;
  });

  if (!datasets.length) return null;
  return {
    type: "line",
    data: {
      labels: weekNumbers.map((week) => `هفتهٔ ${faNumber(week)}`),
      datasets,
    },
    options: baseOptions({ unit: "کیلوگرم", legend: true }),
  };
};

// ============================================================
// ۴) mount / destroy / resize
// ============================================================
export const mountChart = (canvas, spec) => {
  const Lib = chartLib();
  if (!Lib || !canvas || !spec || typeof canvas.getContext !== "function") return null;
  const id = String(canvas.id || "");
  destroyChart(id);
  try {
    const chart = new Lib(canvas.getContext("2d"), spec);
    if (id) REGISTRY.set(id, chart);
    return chart;
  } catch (error) {
    console.warn("⚠️ رسم نمودار پورتال ناموفق بود:", error && error.message);
    return null;
  }
};

export const mountChartById = (id, spec) => {
  if (typeof document === "undefined" || !document.getElementById) return null;
  return mountChart(document.getElementById(String(id || "")), spec);
};

export const destroyChart = (id) => {
  const chart = REGISTRY.get(String(id || ""));
  if (!chart) return false;
  try {
    chart.destroy();
  } catch {
    /* نمودار نیمه‌ساخته — بی‌صدا رد می‌شود */
  }
  REGISTRY.delete(String(id || ""));
  return true;
};

// پاک‌سازی همهٔ نمودارهای داخل یک ظرف (پیش از innerHTML تازه)
export const destroyChartsIn = (root) => {
  if (!root || typeof root.querySelectorAll !== "function") return 0;
  let count = 0;
  root.querySelectorAll(PORTAL_CHART_SELECTOR).forEach((canvas) => {
    if (destroyChart(canvas.id)) count += 1;
  });
  return count;
};

export const chartCount = () => REGISTRY.size;

export const destroyAllCharts = () => {
  Array.from(REGISTRY.keys()).forEach((id) => destroyChart(id));
  return REGISTRY.size;
};

// بعد از نمایان‌شدن پنل (canvas پنهان ارتفاع صفر می‌گیرد)
export const resizeCharts = () => {
  if (typeof window === "undefined") return 0;
  let count = 0;
  REGISTRY.forEach((chart) => {
    if (!chart || typeof chart.resize !== "function") return;
    try {
      chart.resize();
      count += 1;
    } catch {
      /* پنل هنوز پنهان است — تلاش بعدی */
    }
  });
  return count;
};

// ============================================================
// ۵) اتصال به داده‌های واقعی پورتال
// ============================================================
// تب «هفته‌های مدیریتی»: پوسته + mount (رشتهٔ خالی ⇒ SVG قبلی)
export const renderWeeklyLiveChart = (items = []) => {
  if (!hasChartJs()) return "";
  const spec = weeklyWeightSpec(items);
  if (!spec) return "";
  const values = spec.data.datasets[0].data;
  return chartShellHtml({
    rows: specSummaryRows(spec),
    id: "portalChartWeight",
    title: "روند وزن هفتگی (کیلوگرم)",
    range: `${faNumber(Math.min(...values))} تا ${faNumber(Math.max(...values))}`,
    hint: `${faNumber(values.length)} هفتهٔ آخر از دادهٔ همین صفحه — با نشانگر روی هر نقطه مقدار دقیق را ببینید.`,
  });
};

export const mountWeeklyLiveChart = (items = []) =>
  mountChartById("portalChartWeight", weeklyWeightSpec(items));

// داشبورد تحلیلی: شبکهٔ نمودارها
export const renderDashboardLiveCharts = (data = {}, flags = {}) => {
  if (!hasChartJs()) return "";
  return dashboardSpecs(data, flags)
    .map((item) =>
      chartShellHtml({
        rows: specSummaryRows(item.spec),
        id: `portalDashChart-${item.key}`,
        title: item.title,
        height: "220px",
        decimals: item.decimals || 0,
      }),
    )
    .join("");
};

export const mountDashboardLiveCharts = (data = {}, flags = {}) => {
  let mounted = 0;
  dashboardSpecs(data, flags).forEach((item) => {
    if (mountChartById(`portalDashChart-${item.key}`, item.spec)) mounted += 1;
  });
  return mounted;
};

// مقایسه با استاندارد نژاد
export const renderStandardsLiveChart = (analysis = {}, flags = {}, options = {}) => {
  if (!hasChartJs()) return "";
  const spec = standardsSpec(analysis, flags, options);
  if (!spec) return "";
  return chartShellHtml({
    rows: specSummaryRows(spec),
    id: "portalChartStandards",
    title: "وزن واقعی در برابر استاندارد نژاد (کیلوگرم)",
    height: "260px",
  });
};

export const mountStandardsLiveChart = (analysis = {}, flags = {}, options = {}) =>
  mountChartById("portalChartStandards", standardsSpec(analysis, flags, options));

