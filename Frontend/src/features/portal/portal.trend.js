// ============================================================
// features/portal/portal.trend.js
// «نمودار روند شاخص‌ها» — چند گله / چند هفته (موج ۱۴.۱)
// ------------------------------------------------------------
//  چرا فایل جدا؟
//   • دادهٔ روند از /portal/weeks?all=1 می‌آید (همان اندپوینت موجود)
//     و منطق تجمیع چند سالنِ یک گله باید خالص و قابل تست بماند.
//   • Chart.js فقط از portal.charts.js می‌آید؛ این فایل هیچ کتابخانهٔ
//     تازه‌ای import نمی‌کند.
//
//  🔒 قواعد:
//   ۱) کلید گله = flock_group_id (دورهٔ گله)؛ برای ردیف‌های قدیمی بدون
//      flock_id از chick_placement_id استفاده می‌شود.
//   ۲) وزن = میانگین وزنی بر اساس «جوجهٔ زنده»؛ دان/تلفات = جمع سالن‌ها.
//   ۳) FCR = دان تجمعی ÷ (وزن زنده × جوجهٔ زنده)، نه دان هفتگی ÷ وزن.
//   ۴) هیچ شناسهٔ مشتری در درخواست یا برچسب نیست.
// ============================================================
import { escapeHtml } from "../../core/utils/string.utils.js";
import { faNumber } from "./portal.renderer.js";
import {
  baseOptions,
  chartShellHtml,
  hasChartJs,
  mountChartById,
  SERIES_PALETTE,
  specSummaryRows,
} from "./portal.charts.js";

export const TREND_MAX_FLOCKS = 5;

export const TREND_INDICATORS = [
  { key: "weight", label: "وزن هفتگی", unit: "کیلوگرم", type: "line", decimals: 3 },
  { key: "gain", label: "افزایش وزن", unit: "کیلوگرم", type: "line", decimals: 3 },
  { key: "feed", label: "دان مصرفی", unit: "کیلوگرم", type: "bar", decimals: 0 },
  { key: "mortality", label: "تلفات", unit: "قطعه", type: "bar", decimals: 0 },
  { key: "fcr", label: "FCR تجمعی", unit: "", type: "line", decimals: 3 },
];

const indicatorOf = (key) =>
  TREND_INDICATORS.find((item) => item.key === String(key || "")) ||
  TREND_INDICATORS[0];

const num = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

// کلید پایدار گله برای گروه‌بندی ردیف‌های هفتگی
export const trendFlockKey = (row = {}) => {
  const groupId = Number(row.flock_group_id);
  if (Number.isInteger(groupId) && groupId > 0) return `g:${groupId}`;
  const placementId = Number(row.chick_placement_id);
  if (Number.isInteger(placementId) && placementId > 0) return `p:${placementId}`;
  return "";
};

// فهرست گله‌های موجود در دادهٔ هفتگی (برای چک‌باکس‌ها)
export const trendFlockOptions = (rows = []) => {
  const map = new Map();
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const key = trendFlockKey(row);
    if (!key) return;
    if (!map.has(key)) {
      map.set(key, {
        key,
        flockNumber: Number(row.flock_number) || null,
        halls: new Set(),
        placements: new Set(),
        isActive: Boolean(row.is_active),
        placementDate: row.placement_date || null,
      });
    }
    const entry = map.get(key);
    if (row.hall_id != null) entry.halls.add(Number(row.hall_id));
    if (row.chick_placement_id != null) entry.placements.add(Number(row.chick_placement_id));
    entry.isActive = entry.isActive || Boolean(row.is_active);
    if (
      row.placement_date &&
      (!entry.placementDate || String(row.placement_date) > String(entry.placementDate))
    ) {
      entry.placementDate = row.placement_date;
    }
  });

  return [...map.values()]
    .map((entry) => ({
      key: entry.key,
      flockNumber: entry.flockNumber,
      hallCount: entry.halls.size,
      placementCount: entry.placements.size,
      isActive: entry.isActive,
      placementDate: entry.placementDate,
      label:
        (entry.flockNumber ? `گلهٔ ${faNumber(entry.flockNumber)}` : "گلهٔ بدون شماره") +
        (entry.halls.size > 1 ? ` · ${faNumber(entry.halls.size)} سالن` : ""),
    }))
    .sort((a, b) => {
      const dateOrder = String(b.placementDate || "").localeCompare(String(a.placementDate || ""));
      if (dateOrder) return dateOrder;
      return (b.flockNumber || 0) - (a.flockNumber || 0);
    });
};

const selectedTrendKeys = (options, state = {}) => {
  const available = new Set(options.map((row) => row.key));
  const requested = Array.isArray(state.flockKeys)
    ? state.flockKeys.filter((key) => available.has(key))
    : [];
  if (requested.length) return requested.slice(0, TREND_MAX_FLOCKS);
  return options.slice(0, 1).map((row) => row.key);
};

const weekNumbersOf = (rows = []) => {
  const set = new Set();
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const week = Number(row.week_number);
    if (Number.isInteger(week) && week > 0) set.add(week);
  });
  return [...set].sort((a, b) => a - b);
};

// بازهٔ انتخابی ممکن است از گلهٔ قبلی باقی مانده باشد؛ به بازهٔ همین
// انتخاب «محدود» می‌شود تا نمودار بی‌دلیل خالی نشود.
const clampWeekValue = (value, weeks) => {
  if (!Array.isArray(weeks) || !weeks.length) return "";
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return "";
  return String(Math.min(Math.max(number, weeks[0]), weeks[weeks.length - 1]));
};

// کنترل‌های انتخاب شاخص/گله/بازه (HTML خالص و escaped)
export const renderTrendControls = (rows = [], state = {}) => {
  const flocks = trendFlockOptions(rows);
  if (!flocks.length) return "";
  const selected = new Set(selectedTrendKeys(flocks, state));
  const selectedWeeks = weekNumbersOf(
    (Array.isArray(rows) ? rows : []).filter((row) => selected.has(trendFlockKey(row))),
  );
  const weeks = selectedWeeks.length ? selectedWeeks : weekNumbersOf(rows);
  const atLimit = selected.size >= TREND_MAX_FLOCKS;
  const indicator = indicatorOf(state.indicator);

  const indicatorOptions = TREND_INDICATORS.map(
    (item) =>
      `<option value="${escapeHtml(item.key)}"${
        item.key === indicator.key ? " selected" : ""
      }>${escapeHtml(item.label)}</option>`,
  ).join("");

  const flockItems = flocks
    .map((row) => {
      const checked = selected.has(row.key);
      return `<label class="portal-chart__filter-item">
        <input type="checkbox" data-trend-flock="${escapeHtml(row.key)}"${
          checked ? " checked" : ""
        }${!checked && atLimit ? " disabled" : ""}>
        <span>${escapeHtml(row.label)}</span>
      </label>`;
    })
    .join("");

  const fromValue = clampWeekValue(state.fromWeek, weeks);
  const toValue = clampWeekValue(state.toWeek, weeks);
  const weekOptions = (selectedValue) =>
    weeks
      .map(
        (week) =>
          `<option value="${week}"${
            String(week) === selectedValue ? " selected" : ""
          }>هفتهٔ ${faNumber(week)}</option>`,
      )
      .join("");

  return `<div class="portal-chart__filters" data-trend-controls>
    <div class="portal-chart__filter-head">
      <span class="portal-chart__filter-title">روند شاخص‌ها</span>
      <span class="portal-chart__filter-note">حداکثر ۵ گله</span>
    </div>
    <label class="portal-chart__filter-field">
      <span>شاخص</span>
      <select data-trend-indicator>${indicatorOptions}</select>
    </label>
    <div class="portal-chart__flock-list">${flockItems}</div>
    <div class="portal-chart__filter-range">
      <label class="portal-chart__filter-field">
        <span>از هفته</span>
        <select data-trend-from>
          <option value=""${fromValue ? "" : " selected"}>همه</option>
          ${weekOptions(fromValue)}
        </select>
      </label>
      <label class="portal-chart__filter-field">
        <span>تا هفته</span>
        <select data-trend-to>
          <option value=""${toValue ? "" : " selected"}>همه</option>
          ${weekOptions(toValue)}
        </select>
      </label>
    </div>
  </div>`;
};

const round = (value, digits = 0) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Number(number.toFixed(digits));
};

export const trendSpec = (rows = [], state = {}) => {
  const source = Array.isArray(rows) ? rows : [];
  const flocks = trendFlockOptions(source);
  if (!flocks.length) return null;
  const keys = selectedTrendKeys(flocks, state);
  if (!keys.length) return null;
  const indicator = indicatorOf(state.indicator);
  const allWeeks = weekNumbersOf(source.filter((row) => keys.includes(trendFlockKey(row))));
  if (!allWeeks.length) return null;

  let fromWeek = Number(state.fromWeek) || allWeeks[0];
  let toWeek = Number(state.toWeek) || allWeeks[allWeeks.length - 1];
  // محدودکردن به بازهٔ واقعی همین انتخاب (مثلاً بعد از حذف گلهٔ بلندتر)
  fromWeek = Math.min(Math.max(fromWeek, allWeeks[0]), allWeeks[allWeeks.length - 1]);
  toWeek = Math.min(Math.max(toWeek, allWeeks[0]), allWeeks[allWeeks.length - 1]);
  if (fromWeek > toWeek) [fromWeek, toWeek] = [toWeek, fromWeek];
  const weeks = allWeeks.filter((week) => week >= fromWeek && week <= toWeek);
  if (!weeks.length) return null;

  const datasets = keys.map((key, index) => {
    const groupRows = source.filter((row) => trendFlockKey(row) === key);
    const info = flocks.find((row) => row.key === key);

    // تلفات هفتگی هر سالن (برای محاسبهٔ جوجهٔ زندهٔ تجمعی)
    const placementMap = new Map();
    groupRows.forEach((row) => {
      const placementId = Number(row.chick_placement_id);
      if (!Number.isInteger(placementId) || placementId <= 0) return;
      if (!placementMap.has(placementId)) {
        placementMap.set(placementId, {
          totalChicks: Number(row.total_chicks_count) || 0,
          mortality: new Map(),
        });
      }
      const placement = placementMap.get(placementId);
      const week = Number(row.week_number);
      placement.mortality.set(
        week,
        (placement.mortality.get(week) || 0) + num(row.weekly_mortality),
      );
    });

    const placements = [...placementMap.entries()].map(([id, entry]) => ({
      id,
      totalChicks: entry.totalChicks,
      mortality: entry.mortality,
    }));

    const liveAt = (weekNumber) =>
      placements.reduce((sum, placement) => {
        let lost = 0;
        placement.mortality.forEach((value, week) => {
          if (week <= weekNumber) lost += value;
        });
        return sum + Math.max(0, placement.totalChicks - lost);
      }, 0);

    const byWeek = new Map();
    groupRows.forEach((row) => {
      const week = Number(row.week_number);
      if (!weeks.includes(week)) return;
      if (!byWeek.has(week)) {
        byWeek.set(week, { weightSum: 0, weightBirds: 0, feed: 0, loss: 0 });
      }
      const aggregate = byWeek.get(week);
      const weight = num(row.weekly_weight);
      if (weight > 0) {
        const live = liveAt(week);
        aggregate.weightSum += weight * live;
        aggregate.weightBirds += live;
      }
      aggregate.feed += num(row.weekly_feed_intake);
      aggregate.loss += num(row.weekly_mortality);
    });

    let cumulativeFeed = 0;
    let previousWeight = 0;
    const values = weeks.map((week) => {
      const aggregate = byWeek.get(week) || {
        weightSum: 0,
        weightBirds: 0,
        feed: 0,
        loss: 0,
      };
      cumulativeFeed += aggregate.feed;
      const weight =
        aggregate.weightBirds > 0 ? aggregate.weightSum / aggregate.weightBirds : 0;

      if (indicator.key === "gain") {
        const gain = previousWeight > 0 && weight > 0 ? Math.max(0, weight - previousWeight) : 0;
        if (weight > 0) previousWeight = weight;
        return round(gain, 3);
      }
      if (indicator.key === "weight") {
        if (weight > 0) previousWeight = weight;
        return round(weight, 3);
      }
      if (indicator.key === "feed") return round(aggregate.feed, 1);
      if (indicator.key === "mortality") return round(aggregate.loss, 0);

      // FCR تجمعی: دان تجمعی ÷ (وزن زنده × جوجهٔ زنده)
      const live = liveAt(week);
      const weightKg = weight;
      if (weightKg <= 0 || live <= 0) return 0;
      return round(cumulativeFeed / (weightKg * live), 3);
    });

    return { label: info ? info.label : "گله", values };
  });

  return {
    type: indicator.type,
    data: {
      labels: weeks.map((week) => `هفتهٔ ${faNumber(week)}`),
      datasets: datasets.map((row, index) => {
        const color = SERIES_PALETTE[index % SERIES_PALETTE.length];
        const base = {
          label: row.label,
          data: row.values,
          borderWidth: 2,
          tension: indicator.type === "line" ? 0.3 : 0,
        };
        if (indicator.type === "bar") {
          return {
            type: "bar",
            ...base,
            backgroundColor: color,
            borderColor: color,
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
          spanGaps: true,
        };
      }),
    },
    options: baseOptions({
      unit: indicator.unit,
      legend: true,
      decimals: indicator.decimals,
    }),
  };
};

// پوستهٔ نمودار + mount (همان Chart.js و همان جدول دادهٔ دسترس‌پذیر)
//  ✅ ۱۴.۳ — بدون Chart.js رشتهٔ خالی می‌دهد تا سرویس به SVG چندخطی
//  (`renderTrendFallback`) برگردد؛ پیش از این پوستهٔ canvas خالی می‌ساخت
//  و نمودار نامرئی می‌شد.
export const renderTrendLiveChart = (rows = [], state = {}, id = "portalTrendChartCanvas") => {
  if (!hasChartJs()) return "";
  const spec = trendSpec(rows, state);
  if (!spec) return "";
  const indicator = indicatorOf(state.indicator);
  const labels = spec.data.labels;
  return chartShellHtml({
    id,
    title: `روند ${indicator.label}${indicator.unit ? ` (${indicator.unit})` : ""}`,
    range: labels.length ? `${labels[0]} تا ${labels[labels.length - 1]}` : "",
    hint: "با نشانگر روی هر نقطه مقدار دقیق را ببینید؛ انتخاب چند گله و بازهٔ هفته‌ها از بالای نمودار ممکن است.",
    height: "280px",
    rows: specSummaryRows(spec),
    decimals: indicator.decimals,
  });
};

export const mountTrendLiveChart = (
  rows = [],
  state = {},
  id = "portalTrendChartCanvas",
) => mountChartById(id, trendSpec(rows, state));

// ============================================================
// ✅ ۱۴.۳ — fallback بدون Chart.js: یک خط برای **هر گله**
// ------------------------------------------------------------
//  چرا؟ پیش از این نمودار «روند وزن هفتگی» در نبود Chart.js یک خط
//  ترکیبی از همهٔ گله‌ها می‌کشید (۲۰ هفتهٔ آخر، بی‌تفکیک). حالا همان
//  spec چندسری‌ای که Chart.js می‌گیرد به SVG تبدیل می‌شود تا خروجی
//  در هر شرایطی «به‌تفکیک گله» بماند.
//  🔒 همهٔ برچسب‌ها escaped؛ هیچ کتابخانهٔ تازه‌ای import نمی‌شود.
// ============================================================
export const renderTrendFallback = (rows = [], state = {}) => {
  const spec = trendSpec(rows, state);
  if (!spec) return "";
  const labels = spec.data.labels;
  const datasets = (spec.data.datasets || []).map((row, index) => ({
    label: row.label,
    color: SERIES_PALETTE[index % SERIES_PALETTE.length],
    values: (Array.isArray(row.data) ? row.data : []).map((value) => Number(value)),
  }));
  if (!labels.length || !datasets.length) return "";

  const numbers = datasets
    .flatMap((row) => row.values)
    .filter((value) => Number.isFinite(value) && value > 0);
  if (!numbers.length) return "";

  const W = 640;
  const H = 220;
  const PAD_X = 36;
  const PAD_Y = 26;
  const maxY = Math.max(...numbers);
  const minY = Math.min(...numbers);
  const spanY = maxY - minY || 1;
  const stepX = (W - PAD_X * 2) / Math.max(1, labels.length - 1);
  const yOf = (value) => H - PAD_Y - ((value - minY) / spanY) * (H - PAD_Y * 2);

  const series = datasets
    .map((row) => {
      const points = row.values
        .map((value, index) => ({ value, index }))
        .filter((point) => Number.isFinite(point.value) && point.value > 0)
        .map((point) => ({
          cx: Number((PAD_X + stepX * point.index).toFixed(1)),
          cy: Number(yOf(point.value).toFixed(1)),
          label: labels[point.index],
          value: point.value,
        }));
      if (!points.length) return "";
      const polyline = points.map((point) => `${point.cx},${point.cy}`).join(" ");
      const dots = points
        .map(
          (point) =>
            `<circle class="portal-chart__dot" cx="${point.cx}" cy="${point.cy}" r="3" fill="${escapeHtml(
              row.color,
            )}"><title>${escapeHtml(row.label)} · ${escapeHtml(
              point.label,
            )}: ${escapeHtml(faNumber(point.value, { digits: 3, group: false }))}</title></circle>`,
        )
        .join("");
      return `<polyline fill="none" stroke="${escapeHtml(row.color)}" stroke-width="2" points="${polyline}" />${dots}`;
    })
    .join("");

  const legend = datasets
    .map(
      (row) =>
        `<span class="portal-chart__legend-item"><i style="background:${escapeHtml(
          row.color,
        )}"></i>${escapeHtml(row.label)}</span>`,
    )
    .join("");

  return `
    <div class="portal-chart__head">
      <span class="portal-chart__title">روند وزن هفتگی (کیلوگرم)</span>
      <span class="portal-chart__range">${faNumber(minY)} تا ${faNumber(maxY)}</span>
    </div>
    <svg class="portal-chart__svg" viewBox="0 0 ${W} ${H}" role="img"
      aria-label="روند وزن هفتگی به تفکیک گله">
      ${series}
    </svg>
    <div class="portal-chart__legend">${legend}</div>`;
};
